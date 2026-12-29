use super::*;

impl StrataWorld {
    /// Zero-allocation 2-pass physical social bond formation, emergent roles, and drama icons.
    pub(super) fn step_social_bonds(&mut self, night: f64, is_macro: bool) {
        let n = self.n;
        let in_cat = self.catastrophe.is_some();
        let focused_id = self.focused_agent_id;
        let rain_active = (self.weather_kind == 2 || self.weather_kind == 3) && self.weather_intensity > 0.35;
        let decay = if is_macro { 0.997_f32 } else { 0.9997_f32 };
        let rate = if is_macro { 1.0_f32 } else { 0.25_f32 };
        let crisis = self.crisis_level();
        let max_hub_cap = (self.agents.len() / 12).clamp(12, 160) as u16;

        self.cell_rep_id.fill(0);
        self.cell_rep_state.fill(0);
        self.cell_rep_lineage.fill(0);
        self.cell_sick_scratch.fill(0);

        if is_macro {
            // Step A1: Rebuild live agent hash table (id -> pos, dialect, enclose_bias)
            self.agent_ht_id.fill(0);
            self.agent_ht_followers.fill(0);
            self.agent_ht_meta.fill(0);
            self.cell_anchor_id.fill(0);
            self.cell_anchor_score.fill(0.0);
            self.cell_anchor_follow.fill(0);
            for i in 0..self.agents.len() {
                let (id, x, y, dialect, eb) = {
                    let ag = &self.agents[i];
                    (ag.id, ag.x, ag.y, ag.dna.dialect, Self::compute_enclose_bias(ag))
                };
                self.ht_insert_agent(id, x, y, dialect, eb);
            }
            // Step A2: Validate living follow targets, apply crisis/peacetime decay, count followers
            for i in 0..self.agents.len() {
                let (fid, ax, ay) = (self.agents[i].follow_id, self.agents[i].x, self.agents[i].y);
                if fid == 0 {
                    continue;
                }
                let self_id = self.agents[i].id;
                let slot_opt = if fid == self_id { None } else { self.ht_slot(fid) };
                if let Some(slot) = slot_opt {
                    let (hx, hy, hd, heb) = Self::ht_decode_meta(self.agent_ht_meta[slot]);
                    let d = ax.abs_diff(hx) + ay.abs_diff(hy);
                    let crowded = self.occ_scratch[hy * n + hx] >= 7;
                    let ag = &mut self.agents[i];
                    ag.follow_strength *= if d > 16 || crowded {
                        0.84
                    } else if crisis >= 0.10 {
                        0.990
                    } else {
                        0.935
                    };
                    if ag.follow_strength < 0.12 {
                        ag.follow_id = 0;
                        ag.follow_strength = 0.0;
                    } else {
                        self.agent_ht_followers[slot] = self.agent_ht_followers[slot].saturating_add(1);
                        if d <= 4 && ag.follow_strength >= 0.25 {
                            ag.dna.dialect = (ag.dna.dialect + (hd - ag.dna.dialect) * 0.003).clamp(-1.0, 1.0);
                            if heb <= -0.15 {
                                ag.gut_tone = (ag.gut_tone + 0.006).clamp(-1.0, 1.0);
                            }
                        }
                    }
                } else {
                    // Hub died or disappeared — immediate dissolution!
                    let ag = &mut self.agents[i];
                    ag.follow_id = 0;
                    ag.follow_strength = 0.0;
                }
            }
            // Step A3: Update followers_ema & populate steady anchor cells + 1-hop referrals
            for i in 0..self.agents.len() {
                let (id, x, y, follow_id, follow_strength, age_y, health, satiety, gut, energy, rumor_s, builds) = {
                    let ag = &self.agents[i];
                    (
                        ag.id,
                        ag.x,
                        ag.y,
                        ag.follow_id,
                        ag.follow_strength,
                        ag.age_years,
                        ag.health_state,
                        ag.satiety,
                        ag.gut_tone,
                        ag.energy,
                        ag.rumor_strength,
                        ag.structures_built,
                    )
                };
                let ci = y * n + x;
                let cnt = self.ht_slot(id).map(|s| self.agent_ht_followers[s]).unwrap_or(0);
                let ema = {
                    let ag = &mut self.agents[i];
                    let v = ag.followers_ema * 0.88 + (cnt as f32) * 0.12;
                    ag.followers_ema = if v < 0.05 { 0.0 } else { v.min(256.0) };
                    ag.followers_ema
                };
                if age_y >= 18.0
                    && health != 2
                    && satiety >= 0.50
                    && gut > -0.10
                    && energy > 0.52
                    && follow_id == 0
                    && cnt < max_hub_cap
                {
                    let near_res = if self.granary_food[ci] > 0.35
                        || self.struct_topo[ci] == 1
                        || self.struct_alive[ci] == 2
                    {
                        0.45
                    } else {
                        0.0
                    };
                    let craft_res = if self.is_intact_oopart(ci) { 0.55 } else { 0.0 };
                    let exp_term = ((builds as f32).min(30.0) / 30.0) * 0.40
                        + ((age_y - 18.0).clamp(0.0, 42.0) / 42.0) * 0.30;
                    let steadiness = (satiety - 0.45).max(0.0) * 0.60
                        + (gut.max(0.0) as f32) * 0.35
                        + rumor_s * 0.45
                        + near_res
                        + craft_res
                        + exp_term
                        + (ema / 16.0).min(0.75);
                    if steadiness > self.cell_anchor_score[ci] {
                        self.cell_anchor_id[ci] = id;
                        self.cell_anchor_score[ci] = steadiness;
                    }
                }
                if follow_id != 0 && follow_strength >= 0.30 && self.cell_anchor_follow[ci] == 0 {
                    self.cell_anchor_follow[ci] = follow_id;
                }
            }
        }

        for ag in &mut self.agents {
            if ag.bond_strength > 0.0 {
                ag.bond_strength *= decay;
                if ag.bond_strength < 0.12 {
                    ag.bond_partner_id = 0;
                    ag.bond_kind = 0;
                    ag.bond_strength = 0.0;
                }
            }
            let ci = ag.y * n + ag.x;
            if ag.health_state == 1 || ag.health_state == 2 {
                self.cell_sick_scratch[ci] = 1;
            }
            if self.cell_rep_id[ci] == 0 || ag.state == 1 || ag.state == 4 {
                self.cell_rep_id[ci] = ag.id;
                self.cell_rep_state[ci] = ag.state;
                self.cell_rep_lineage[ci] = ag.lineage_id;
            }
        }

        for idx in 0..self.agents.len() {
            let role = self.compute_agent_role(&self.agents[idx]);
            let (ax, ay, ag_id, ag_fid, ag_fema, ag_sat, ag_hs, ag_gut) = {
                let ag = &mut self.agents[idx];
                ag.role_tag = role;
                (
                    ag.x,
                    ag.y,
                    ag.id,
                    ag.follow_id,
                    ag.followers_ema,
                    ag.satiety,
                    ag.health_state,
                    ag.gut_tone,
                )
            };
            // Step B: Crisis-driven directed followership & 1-hop peer referral (stateless hash, zero PRNG)
            if is_macro && crisis >= 0.10 && ag_fid == 0 && ag_fema < 2.0 {
                let personal_distress = ag_sat < 0.36 || ag_hs == 1 || ag_hs == 2 || ag_gut < -0.28 || in_cat;
                if personal_distress || ag_sat < 0.52 || ag_gut < 0.05 {
                    let mut best_id = 0u32;
                    let mut best_score = 0.0_f32;
                    let y0 = (ay as isize - 2).max(0) as usize;
                    let y1 = (ay as isize + 2).min(n as isize - 1) as usize;
                    let x0 = (ax as isize - 2).max(0) as usize;
                    let x1 = (ax as isize + 2).min(n as isize - 1) as usize;
                    for ty in y0..=y1 {
                        for tx in x0..=x1 {
                            let ni = ty * n + tx;
                            let cid = self.cell_anchor_id[ni];
                            if cid != 0 && cid != ag_id && self.cell_anchor_score[ni] > best_score {
                                if let Some(slot) = self.ht_slot(cid) {
                                    let (hx, hy, _, _) = Self::ht_decode_meta(self.agent_ht_meta[slot]);
                                    if self.agent_ht_followers[slot] < max_hub_cap
                                        && self.occ_scratch[hy * n + hx] < 7
                                    {
                                        best_score = self.cell_anchor_score[ni];
                                        best_id = cid;
                                    }
                                }
                            }
                        }
                    }
                    if best_id == 0 && crisis >= 0.14 {
                        let fy0 = (ay as isize - 1).max(0) as usize;
                        let fy1 = (ay as isize + 1).min(n as isize - 1) as usize;
                        let fx0 = (ax as isize - 1).max(0) as usize;
                        let fx1 = (ax as isize + 1).min(n as isize - 1) as usize;
                        'ref_scan: for ty in fy0..=fy1 {
                            for tx in fx0..=fx1 {
                                let cid = self.cell_anchor_follow[ty * n + tx];
                                if cid != 0 && cid != ag_id {
                                    if let Some(slot) = self.ht_slot(cid) {
                                        let (hx, hy, _, _) = Self::ht_decode_meta(self.agent_ht_meta[slot]);
                                        if ax.abs_diff(hx) + ay.abs_diff(hy) <= 14
                                            && self.agent_ht_followers[slot] < max_hub_cap
                                            && self.occ_scratch[hy * n + hx] < 7
                                        {
                                            best_id = cid;
                                            break 'ref_scan;
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if best_id != 0 {
                        let h = (ag_id.wrapping_mul(2_654_435_761)
                            ^ (self.tick as u32).wrapping_mul(2_246_822_519)
                            ^ best_id.wrapping_mul(374_761_393)) as f32
                            / (u32::MAX as f32);
                        if h < (0.14 + 0.32 * crisis) {
                            if let Some(slot) = self.ht_slot(best_id) {
                                let ag = &mut self.agents[idx];
                                ag.follow_id = best_id;
                                ag.follow_strength = (0.45 + 0.35 * crisis).min(0.88);
                                self.agent_ht_followers[slot] =
                                    self.agent_ht_followers[slot].saturating_add(1);
                            }
                        }
                    }
                }
            }

            let ag = &mut self.agents[idx];
            let ci = ag.y * n + ag.x;
            let other_id = self.cell_rep_id[ci];
            let other_state = self.cell_rep_state[ci];
            let other_lineage = self.cell_rep_lineage[ci];
            let topo = self.struct_topo[ci];
            let occ = self.occ_scratch[ci];

            if other_id != 0 && other_id != ag.id {
                let (enc_kind, delta) = if other_lineage == ag.lineage_id && ag.lineage_id != 0 {
                    (1u8, 0.20_f32 * rate)
                } else if ag.state == 1 && other_state == 1 {
                    (2u8, 0.22_f32 * rate)
                } else if ag.state == 4 || topo == 1 || night > 0.5 {
                    (3u8, 0.16_f32 * rate)
                } else {
                    (0u8, 0.0_f32)
                };

                if enc_kind > 0 && (ag.bond_partner_id == other_id || ag.bond_strength < 0.35) {
                    let prev_str = ag.bond_strength;
                    let prev_id = ag.bond_partner_id;
                    ag.bond_partner_id = other_id;
                    ag.bond_kind = enc_kind;
                    ag.bond_strength = (ag.bond_strength + delta).min(1.0);
                    if focused_id != 0 && ag.id == focused_id && (prev_id != other_id || (prev_str <= 0.5 && ag.bond_strength > 0.5)) {
                        self.focus_recent_events |= 1 << 12; // bonded_encounter
                    }
                }
            }

            ag.social_icon = if in_cat || ag.state == 3 || ag.state == 2 {
                2 // alert
            } else if ag.rumor_strength > 0.22 {
                1 // rumor
            } else if ag.state == 1 && occ >= 2 {
                4 // co_build
            } else if ag.state == 4 && occ >= 2 {
                3 // hearth_gather
            } else if rain_active && self.struct_alive[ci] != 0 {
                5 // rain_shelter
            } else if ag.satiety > 0.76 && self.granary_food[ci] > 0.40 {
                6 // granary_share
            } else {
                0
            };
        }

        // Step C: Rebuild sorted top active_hubs & update open/closed era counters
        if is_macro {
            self.active_hubs = [ActiveHub::default(); MAX_ACTIVE_HUBS];
            let mut h_len = 0usize;
            let mut peak = 0u32;
            let era_thresh = ((self.agents.len() as f32) * 0.012).clamp(6.0, 14.0);
            let mut saw_open_era = false;
            let mut saw_closed_era = false;
            for ag in &self.agents {
                let p_round = ag.followers_ema.round() as u32;
                if p_round > peak {
                    peak = p_round;
                }
                if ag.followers_ema >= 5.0 && ag.health_state != 2 {
                    let eb = Self::compute_enclose_bias(ag);
                    if ag.followers_ema >= era_thresh {
                        if eb <= -0.15 {
                            saw_open_era = true;
                        } else if eb >= 0.22 {
                            saw_closed_era = true;
                        }
                    }
                    let hub = ActiveHub {
                        id: ag.id,
                        x: ag.x,
                        y: ag.y,
                        dialect: ag.dna.dialect,
                        enclose_bias: eb,
                        followers_ema: ag.followers_ema,
                    };
                    if h_len < MAX_ACTIVE_HUBS {
                        self.active_hubs[h_len] = hub;
                        h_len += 1;
                    } else if hub.followers_ema > self.active_hubs[MAX_ACTIVE_HUBS - 1].followers_ema {
                        self.active_hubs[MAX_ACTIVE_HUBS - 1] = hub;
                    }
                    let mut k = h_len - 1;
                    while k > 0 && self.active_hubs[k].followers_ema > self.active_hubs[k - 1].followers_ema {
                        self.active_hubs.swap(k, k - 1);
                        k -= 1;
                    }
                }
            }
            self.active_hub_count = h_len as u32;
            self.peak_hub_followers = peak;
            if saw_open_era && self.year >= self.era_open_counted_year.saturating_add(5) {
                self.open_gathering_eras = self.open_gathering_eras.saturating_add(1);
                self.era_open_counted_year = self.year;
            }
            if saw_closed_era && self.year >= self.era_closed_counted_year.saturating_add(5) {
                self.closed_enclosure_eras = self.closed_enclosure_eras.saturating_add(1);
                self.era_closed_counted_year = self.year;
            }
        }
    }

    /// Zero-allocation 2-pass physical rumor contagion across co-located & adjacent citizens.
    pub(super) fn step_rumor_contagion(&mut self, night: f64, is_macro: bool) {
        let n = self.n;
        let focused_id = self.focused_agent_id;
        let decay = if is_macro { 0.9965_f32 } else { 0.9996_f32 };
        let base_spread = if night > 0.5 { 0.36_f64 } else { 0.14_f64 };
        let rate_scale = if is_macro { 1.0_f64 } else { 0.25_f64 };

        // Pass 1: Decay rumors & deposit strongest carrier per cell + subtle tile_rumor imprint
        self.rumor_cell_str.fill(0.0);
        self.rumor_cell_id.fill(0);
        self.rumor_cell_tone.fill(0.0);

        let mut carriers = 0u32;
        for ag in &mut self.agents {
            if ag.rumor_strength > 0.0 {
                ag.rumor_strength *= decay;
                if ag.rumor_strength < 0.06 {
                    ag.rumor_id = 0;
                    ag.rumor_strength = 0.0;
                    ag.rumor_tone = 0.0;
                }
            }
            if ag.rumor_strength > 0.10 {
                carriers += 1;
            }
            if ag.rumor_strength > 0.12 && ag.rumor_id != 0 {
                let ci = ag.y * n + ag.x;
                if ag.rumor_strength > self.rumor_cell_str[ci] {
                    self.rumor_cell_str[ci] = ag.rumor_strength;
                    self.rumor_cell_id[ci] = ag.rumor_id;
                    self.rumor_cell_tone[ci] = ag.rumor_tone;
                }
                let imp = ag.rumor_tone * ag.rumor_strength * if is_macro { 0.045 } else { 0.015 };
                self.tile_rumor[ci] = (self.tile_rumor[ci] + imp).clamp(-0.85, 0.85);
            }
        }

        // Pass 2: Adjacent proximity contagion (strongest in courtyards & at night hearths!)
        let dirs: [(isize, isize); 5] = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)];
        let mut newly_infected = 0u32;
        for a_idx in 0..self.agents.len() {
            let (ax, ay, cur_str, crowd_pref, is_focused, cur_id) = {
                let ag = &self.agents[a_idx];
                (ag.x, ag.y, ag.rumor_strength, ag.dna.crowd_pref, focused_id != 0 && ag.id == focused_id, ag.rumor_id)
            };
            let ci = ay * n + ax;
            let mut best_str = 0.0_f32;
            let mut best_id = 0u16;
            let mut best_tone = 0.0_f32;
            for &(dx, dy) in &dirs {
                let nx = ax as isize + dx;
                let ny = ay as isize + dy;
                if nx < 0 || ny < 0 || nx >= n as isize || ny >= n as isize {
                    continue;
                }
                let ni = (ny as usize) * n + (nx as usize);
                if self.rumor_cell_str[ni] > best_str && self.rumor_cell_id[ni] != 0 {
                    best_str = self.rumor_cell_str[ni];
                    best_id = self.rumor_cell_id[ni];
                    best_tone = self.rumor_cell_tone[ni];
                }
            }

            if best_id != 0 && best_str * 0.78 > cur_str + 0.05 {
                let topo_boost = if self.struct_topo[ci] == 1 { 0.36_f64 } else { base_spread };
                let p = topo_boost * (best_str as f64) * (0.65 + 0.35 * crowd_pref.max(0.0)) * rate_scale;
                if self.agent_rng.next_f64() < p {
                    let drift = (self.agent_rng.next_f32() - 0.5) * 0.14;
                    let ag = &mut self.agents[a_idx];
                    if ag.rumor_strength <= 0.10 {
                        newly_infected += 1;
                    }
                    ag.rumor_id = best_id;
                    ag.rumor_strength = (best_str * 0.78).clamp(0.0, 0.95);
                    ag.rumor_tone = (best_tone + drift).clamp(-1.0, 1.0);
                    if is_focused {
                        self.focus_recent_events |= 1 << 10; // heard_rumor
                    }
                }
            } else if is_focused && cur_id != 0 && cur_str > 0.20 && self.occ_scratch[ci] > 1 {
                self.focus_recent_events |= 1 << 10;
            }

            // Tiny bounded whisper echo onto L3 karma & cultural dialect
            if is_macro {
                let r_str = self.agents[a_idx].rumor_strength;
                if r_str > 0.12 {
                    let r_tone = self.agents[a_idx].rumor_tone;
                    if r_tone >= 0.0 {
                        self.karma_scent[ci] = (self.karma_scent[ci] + 0.006 * r_str * r_tone).clamp(0.0, 1.0);
                    } else {
                        self.karma_fear[ci] = (self.karma_fear[ci] + 0.006 * r_str * (-r_tone)).clamp(0.0, 1.0);
                    }
                    let ag = &mut self.agents[a_idx];
                    ag.dna.dialect = (ag.dna.dialect + 0.002 * r_tone * r_str).clamp(-1.0, 1.0);
                }
            }
        }

        self.active_rumor_carriers = carriers.saturating_add(newly_infected);
        if self.active_rumor_carriers > self.active_rumor_peak_carriers {
            self.active_rumor_peak_carriers = self.active_rumor_carriers;
        }
    }

    pub(super) fn refresh_agent_goal(&mut self, a_idx: usize, night: f64, in_cat: bool) {
        if in_cat {
            self.agents[a_idx].goal_kind = 0;
            self.agents[a_idx].goal_ttl = 0;
            return;
        }
        let n = self.n;
        let (ax, ay, satiety, gx, gy, ttl, kind) = {
            let ag = &self.agents[a_idx];
            (
                ag.x,
                ag.y,
                ag.satiety,
                ag.goal_x as usize,
                ag.goal_y as usize,
                ag.goal_ttl,
                ag.goal_kind,
            )
        };
        let arrived = kind != 0 && ax.abs_diff(gx) + ay.abs_diff(gy) <= 2;
        let urgent_hunger = satiety < 0.36 && kind != 1;
        if kind != 0 && ttl > 1 && !arrived && !urgent_hunger {
            self.agents[a_idx].goal_ttl = ttl - 1;
            return;
        }

        let want_kind: u8 = if satiety < 0.45 {
            1 // granary/food
        } else if night > 0.55 {
            4 // courtyard/hearth
        } else {
            let r = self.agent_rng.next_f64();
            if self.bridge_crossing_count > 0 && r < 0.28 {
                2 // cross-bank journey
            } else if r < 0.55 {
                3 // river/forest outing
            } else if r < 0.78 {
                4 // courtyard/hearth visit
            } else {
                5 // long roam
            }
        };

        let mut best_xy = (ax, ay);
        let mut found = false;

        if want_kind == 2 && self.bridge_crossing_count > 0 {
            let bi = self.agent_rng.range_usize(0, self.bridge_crossing_count);
            let (bx, by) = self.bridge_crossings[bi];
            let bxi = bx as isize;
            let byi = by as isize;
            let mut dx = bxi - ax as isize;
            let mut dy = byi - ay as isize;
            if dx.abs() + dy.abs() < 4 {
                // Standing near/on the bridge: aim cleanly perpendicular or forward toward opposite bank
                let d_pick = self.agent_rng.range_usize(0, 4);
                let (ux, uy) = match d_pick {
                    0 => (1isize, 0isize),
                    1 => (-1, 0),
                    2 => (0, 1),
                    _ => (0, -1),
                };
                dx = ux;
                dy = uy;
            }
            let mag = ((dx * dx + dy * dy) as f64).sqrt().max(1.0);
            let push = self.agent_rng.range_usize(12, 26) as f64;
            for attempt in 0..8 {
                let jitter_x = if attempt == 0 { 0 } else { self.agent_rng.range_usize(0, 17) as isize - 8 };
                let jitter_y = if attempt == 0 { 0 } else { self.agent_rng.range_usize(0, 17) as isize - 8 };
                let tx = (bxi + ((dx as f64 / mag) * push).round() as isize + jitter_x)
                    .clamp(2, n as isize - 3) as usize;
                let ty = (byi + ((dy as f64 / mag) * push).round() as isize + jitter_y)
                    .clamp(2, n as isize - 3) as usize;
                let ti = ty * n + tx;
                if self.water[ti] <= 0.68 {
                    let b_cur = self.bank_id[ay * n + ax];
                    let b_tgt = self.bank_id[ti];
                    best_xy = (tx, ty);
                    found = true;
                    if b_cur >= 0 && b_tgt >= 0 && b_cur != b_tgt {
                        break;
                    }
                }
            }
        }

        if !found {
            let (min_d, max_d) = if want_kind == 4 && night > 0.55 {
                (8isize, 22isize)
            } else if want_kind == 1 {
                (3isize, 22isize)
            } else if want_kind == 5 {
                (14isize, 44isize)
            } else {
                (12isize, 36isize)
            };
            let mut fallback = None;
            for _ in 0..12 {
                let ang = self.agent_rng.next_f64() * core::f64::consts::TAU;
                let dist = self.agent_rng.range_usize(min_d as usize, max_d as usize + 1) as f64;
                let tx = (ax as f64 + ang.cos() * dist).round().clamp(2.0, (n - 3) as f64) as usize;
                let ty = (ay as f64 + ang.sin() * dist).round().clamp(2.0, (n - 3) as f64) as usize;
                let ti = ty * n + tx;
                if self.water[ti] > 0.68 && self.struct_alive[ti] == 0 {
                    continue;
                }
                if fallback.is_none() {
                    fallback = Some((tx, ty));
                }
                let ok = match want_kind {
                    1 => self.granary_food[ti] > 0.12 || self.tile_food[ti] > 0.14,
                    3 => self.forest[ti] > 0.25 || self.near_river_land[ti] == 1,
                    4 => self.struct_topo[ti] == 1 || self.struct_alive[ti] == 1,
                    _ => true,
                };
                if ok {
                    best_xy = (tx, ty);
                    found = true;
                    break;
                }
            }
            if !found {
                if let Some(fb) = fallback {
                    best_xy = fb;
                    found = true;
                }
            }
        }

        let ag = &mut self.agents[a_idx];
        if found && best_xy != (ax, ay) {
            let d = best_xy.0.abs_diff(ax) + best_xy.1.abs_diff(ay);
            ag.goal_x = best_xy.0 as u16;
            ag.goal_y = best_xy.1 as u16;
            ag.goal_kind = want_kind;
            ag.goal_ttl = (d.saturating_mul(4)).clamp(40, 180) as u16;
        } else {
            ag.goal_kind = 0;
            ag.goal_ttl = 0;
        }
    }

    #[inline]
    pub(super) fn nav_waypoint_for(&self, ax: usize, ay: usize, gx: usize, gy: usize) -> (usize, usize) {
        if self.bridge_crossing_count == 0 {
            return (gx, gy);
        }
        let n = self.n;
        let ba = self.bank_id[ay * n + ax];
        let bg = self.bank_id[gy * n + gx];
        if ba >= 0 && bg >= 0 && ba != bg {
            let mut best = (gx, gy);
            let mut best_cost = usize::MAX;
            for &(bx, by) in &self.bridge_crossings[..self.bridge_crossing_count] {
                let bxu = bx as usize;
                let byu = by as usize;
                let cost = ax.abs_diff(bxu) + ay.abs_diff(byu) + gx.abs_diff(bxu) + gy.abs_diff(byu);
                if cost < best_cost {
                    best_cost = cost;
                    best = (bxu, byu);
                }
            }
            if ax.abs_diff(best.0) + ay.abs_diff(best.1) > 1 {
                return best;
            }
        }
        (gx, gy)
    }

    pub(super) fn step_agents(&mut self) {
        let n = self.n;
        let dirs: [(isize, isize); 5] = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)];
        let zeit = self.srp.axes;
        let cat_info = self.catastrophe.as_ref().map(|c| (c.cx as f64, c.cy as f64, c.radius));
        let in_cat = cat_info.is_some();
        let years_per_tick = 1.0_f32 / ((self.ticks_per_season * 4) as f32);
        let focused_id = self.focused_agent_id;
        let f_scent = self.focus_bias_scent as f64;
        let f_fear = self.focus_bias_fear as f64;
        let night = self.night_factor();

        for a_idx in 0..self.agents.len() {
            let (ax, ay, cur_idx, is_focused);
            {
                let ag = &mut self.agents[a_idx];
                ag.age = ag.age.saturating_add(1);
                ag.age_years += years_per_tick;
                ax = ag.x;
                ay = ag.y;
                cur_idx = ay * n + ax;
                is_focused = focused_id != 0 && ag.id == focused_id;
            }

            if is_focused && in_cat && self.focus_counted_catastrophe_id != self.collapse_count {
                self.agents[a_idx].collapses_survived = self.agents[a_idx].collapses_survived.saturating_add(1);
                self.focus_counted_catastrophe_id = self.collapse_count;
                self.focus_recent_events |= 1 << 6; // fled_collapse
            }

            let occ = self.occ_scratch[cur_idx] as f64;
            let local_crowd = self.occ_scratch[cur_idx].saturating_sub(2) as f64;
            let local_scar = self.shared_scar[cur_idx] as f64;
            let topo = self.struct_topo[cur_idx];
            let alive = self.struct_alive[cur_idx];
            let forest_v = self.forest[cur_idx];
            let fert_v = self.fertility[cur_idx];
            let weather_kind = self.weather_kind;
            let weather_int = self.weather_intensity as f64;

            // L1 hidden somatic state (bidirectional homeostasis: personality-aware comfort vs stress)
            let gut_noise = self.l1_rng.gauss() * 0.11;
            let (gut_tone, g_scar, rho_stick, crowd_pref, niche) = {
                let ag = &mut self.agents[a_idx];
                let g_scar = ag.dna.g_scar;
                let crowd_pref = ag.dna.crowd_pref;
                let s_crowd_wx = (0.25 - crowd_pref).max(0.0) * local_crowd.min(6.0) * 0.028
                    + if crowd_pref > 0.20 && occ <= 1.0 { 0.008 } else { 0.0 }
                    + if weather_kind == 3 && alive == 0 && topo != 1 { 0.026 * weather_int } else if weather_kind == 2 && alive == 0 && topo != 1 { 0.007 * weather_int } else { 0.0 };
                let s_cat_scar = g_scar.max(0.0) * local_scar * 0.052 + if in_cat { 0.055 } else { 0.0 };
                let s_hunger = (0.32 - ag.satiety as f64).max(0.0) * 0.055;
                let s_illness = if ag.health_state == 2 { 0.062 } else { 0.0 };
                let stress = s_crowd_wx + s_cat_scar + (0.48 - ag.energy).max(0.0) * 0.095 + s_hunger + s_illness;
                let max_s = s_illness.max(s_hunger).max(s_cat_scar).max(s_crowd_wx);
                ag.stress_cause = if max_s < 0.015 {
                    0
                } else if s_illness >= max_s {
                    2
                } else if s_hunger >= max_s {
                    1
                } else if s_cat_scar >= max_s {
                    3
                } else {
                    4
                };
                let comfort = (crowd_pref - 0.10).max(0.0) * local_crowd.min(4.0) * 0.011
                    + (-g_scar).max(0.0) * local_scar * 0.014
                    + (ag.energy - 0.85).clamp(0.0, 0.60) * 0.006
                    + (ag.satiety as f64 - 0.78).max(0.0) * 0.008
                    + if topo == 1 { 0.014 } else { 0.0 }
                    + if ag.state == 4 { 0.018 } else { 0.0 }
                    + if forest_v > 0.25 || (fert_v > 0.72 && local_scar < 0.15) { 0.005 } else { 0.0 }
                    + 0.006 * (ag.bond_strength as f64);
                ag.gut_tone = (ag.gut_tone * (-ag.dna.lambda_rec * 1.8).exp()
                    + ag.dna.alpha_sens * gut_noise
                    + comfort
                    - stress)
                    .clamp(-1.0, 1.0);
                if ag.hesitate_ticks > 0 {
                    ag.hesitate_ticks -= 1;
                    ag.state = 2;
                    continue;
                }
                (ag.gut_tone, g_scar, ag.dna.rho_stick, crowd_pref, ag.dna.niche)
            };

            if self.karma_fear[cur_idx] > 0.36
                && g_scar > 0.20
                && self.agent_rng.next_f64() < 0.028 * rho_stick
            {
                let ag = &mut self.agents[a_idx];
                ag.hesitate_ticks = 3;
                ag.state = 2;
                if is_focused {
                    self.focus_recent_events |= 1 << 5; // hesitated_scar
                }
                continue;
            }

            // v2.9.0 Refresh purposeful errand destination & cross-bank bridge waypoint
            self.refresh_agent_goal(a_idx, night, in_cat);
            let (goal_kind, goal_x, goal_y, last_dir) = {
                let ag = &self.agents[a_idx];
                (ag.goal_kind, ag.goal_x as usize, ag.goal_y as usize, ag.last_dir)
            };
            let waypoint = if goal_kind != 0 && !in_cat {
                Some(self.nav_waypoint_for(ax, ay, goal_x, goal_y))
            } else {
                None
            };
            let on_bridge_now = alive == 2;
            let rev_dir = opposite_dir(last_dir);

            // pymdp Active Inference Policy Precision: P(u) = softmax(gamma(b_gut) * neg_efe + lnE_L3)
            let gamma = (1.85 * (0.42 * gut_tone).exp()).clamp(0.75, 4.2);
            let [w_fert, w_strata, w_trail] = niche;
            let cur_satiety = self.agents[a_idx].satiety as f64;
            let hunger_drive = (0.72 - cur_satiety).clamp(0.0, 0.72) * 2.5;
            let (ag_id, ag_follow_id, ag_follow_strength, ag_dialect) = {
                let ag = &self.agents[a_idx];
                (ag.id, ag.follow_id, ag.follow_strength, ag.dna.dialect)
            };
            let scarcity_active = ((self.hungry_citizens as f32) / (self.agents.len().max(1) as f32)) >= 0.10
                || self.season == 4
                || in_cat;
            let follow_target = if ag_follow_id != 0 && ag_follow_strength > 0.15 {
                self.ht_slot(ag_follow_id).map(|s| {
                    let (hx, hy, _, _) = Self::ht_decode_meta(self.agent_ht_meta[s]);
                    (hx, hy)
                })
            } else {
                None
            };
            let mut logits = [-1e9f64; 5];
            let mut max_logit = -1e9f64;
            let cur_elev = self.elevation[cur_idx] as f64;

            for (d, &(dx, dy)) in dirs.iter().enumerate() {
                let nx_i = ax as isize + dx;
                let ny_i = ay as isize + dy;
                if nx_i < 0 || ny_i < 0 || nx_i >= n as isize || ny_i >= n as isize {
                    continue;
                }
                let nx = nx_i as usize;
                let ny = ny_i as usize;
                let ni = ny * n + nx;
                let alive = self.struct_alive[ni];

                if self.water[ni] > 0.68 && alive == 0 {
                    logits[d] = -7.0;
                    if logits[d] > max_logit {
                        max_logit = logits[d];
                    }
                    continue;
                }

                let topo = self.struct_topo[ni];
                let cap = if alive != 0 {
                    let base = 2.0 + (self.struct_v[ni] * 2.5 + self.struct_p[ni] * 2.5 + (self.struct_bonds[ni] as f32) * 0.6).round() as f64;
                    if topo == 3 { base * 2.2 } else { base }
                } else {
                    if topo == 1 { 5.0 } else { 2.0 } // Enclosed courtyards act as spacious plazas!
                };
                let occ_n = self.occ_scratch[ni] as f64;
                let crowd_pen = (occ_n - cap).max(0.0) * (1.0 - crowd_pref * 0.42);
                let social_pull = if occ_n > 0.0 {
                    crowd_pref * occ_n.min(3.0) * 0.18
                } else {
                    0.0
                };

                let rain_like = (self.weather_kind == 2 || self.weather_kind == 3) && self.weather_intensity > 0.25;
                let night_pull = if night > 0.45 && !in_cat {
                    if topo == 1 {
                        0.75 * night
                    } else if alive == 1 {
                        0.55 * night
                    } else {
                        0.0
                    }
                } else {
                    0.0
                } + if rain_like && !in_cat && alive == 1 {
                    0.48 * (self.weather_intensity as f64)
                } else {
                    0.0
                };

                let st_bonus = if alive != 0 {
                    (self.struct_p[ni] as f64) * 0.28
                        + (self.struct_r[ni] as f64) * rho_stick * 0.45
                        + if alive == 2 {
                            if on_bridge_now {
                                0.0 // Do not trap residents on bridges once already crossing!
                            } else if self.bridge_closed[ni] == 1 {
                                0.48
                            } else {
                                0.14
                            }
                        } else {
                            0.0
                        }
                        + if topo == 2 { 0.42 } else if topo == 3 { 0.50 } else { 0.0 }
                } else if topo == 1 {
                    0.42 // Enclosed courtyard attraction without trapping
                } else {
                    0.0
                } + night_pull;

                // v2.9.0 Anti-trapping bridge crossing + goal steering + directional momentum
                let mut bridge_flow = 0.0_f64;
                if on_bridge_now {
                    if d == 0 {
                        bridge_flow = -0.75;
                    } else if last_dir != 0 && d as u8 == last_dir {
                        bridge_flow = 1.15;
                    } else if alive != 2 && self.water[ni] <= 0.68 && (last_dir == 0 || d as u8 != rev_dir) {
                        bridge_flow = 0.95;
                    } else if last_dir != 0 && d as u8 == rev_dir {
                        bridge_flow = -0.90;
                    }
                }
                let inertia = if !on_bridge_now && last_dir != 0 {
                    if d as u8 == last_dir {
                        0.26
                    } else if d as u8 == rev_dir {
                        -0.55
                    } else {
                        0.0
                    }
                } else {
                    0.0
                };
                let goal_steer = if let Some((wx, wy)) = waypoint {
                    if d == 0 {
                        -0.65
                    } else {
                        let d_cur = ax.abs_diff(wx) + ay.abs_diff(wy);
                        let d_new = nx.abs_diff(wx) + ny.abs_diff(wy);
                        if d_new < d_cur {
                            1.30
                        } else if d_new > d_cur {
                            -0.45
                        } else {
                            0.0
                        }
                    }
                } else {
                    0.0
                };

                let food_avail = (self.tile_food[ni] + self.granary_food[ni].min(1.0)) as f64;
                let bridge_forage = if !on_bridge_now && alive == 2 && self.bridge_closed[ni] == 1 && cur_satiety < 0.50 {
                    0.35 * hunger_drive
                } else {
                    0.0
                };

                let mut follow_steer = 0.0_f64;
                if let Some((hx, hy)) = follow_target {
                    let d_cur = ax.abs_diff(hx) + ay.abs_diff(hy);
                    let d_new = nx.abs_diff(hx) + ny.abs_diff(hy);
                    if (3..=16).contains(&d_cur) && d_new < d_cur {
                        follow_steer = 0.38 * (ag_follow_strength as f64);
                    }
                }
                let mut enclose_pen = 0.0_f64;
                if scarcity_active {
                    for hub in &self.active_hubs[..self.active_hub_count as usize] {
                        if hub.enclose_bias >= 0.22
                            && hub.followers_ema >= 6.0
                            && nx.abs_diff(hub.x) + ny.abs_diff(hub.y) <= 3
                            && ag_id != hub.id
                            && ag_follow_id != hub.id
                            && (ag_dialect - hub.dialect).abs() > 0.32
                        {
                            enclose_pen = enclose_pen.max(0.55 * (hub.enclose_bias as f64));
                        }
                    }
                }

                let c_term = if alive != 0 { (self.struct_c[ni] as f64) * 1.1 } else { 0.0 };
                let neg_efe = w_fert * (self.fertility[ni] as f64) * 2.2
                    + w_strata * (self.strata_matter[ni].min(3.0) * 1.15 + (self.shared_scar[ni] as f64) * 1.6)
                    + w_trail * ((self.trails[ni] as f64) * 1.9 + c_term)
                    + hunger_drive * food_avail
                    + bridge_forage
                    + social_pull
                    + follow_steer
                    + bridge_flow
                    + inertia
                    + goal_steer
                    - enclose_pen
                    - crowd_pen
                    - 0.55 * (self.soil_fatigue[ni] as f64)
                    - 1.70 * g_scar * (self.shared_scar[ni] as f64)
                    + st_bonus
                    - ((self.elevation[ni] as f64) - cur_elev).abs();

                let fear_couple = g_scar.max(0.1);
                let mut k_scent = self.karma_scent[ni] as f64;
                let mut k_fear = self.karma_fear[ni] as f64;
                if is_focused {
                    k_scent = (k_scent + f_scent).clamp(0.0, 1.0);
                    k_fear = (k_fear + f_fear).clamp(0.0, 1.0);
                }
                let ln_e = 0.95 * (k_scent - 1.15 * fear_couple * k_fear);

                let mut v_pull = 0.0;
                for v in &self.vortices {
                    let dist = (v.x.abs_diff(nx) + v.y.abs_diff(ny)) as f64;
                    if dist <= 6.0 {
                        v_pull += (v.strength / (1.0 + dist)) * (0.65 + 0.35 * gut_tone);
                    }
                }
                let mut cat_pen = 0.0;
                if let Some((ccx, ccy, crad)) = cat_info {
                    let cd = ((nx as f64 - ccx).powi(2) + (ny as f64 - ccy).powi(2)).sqrt();
                    if cd < crad + 3.0 {
                        cat_pen = 4.2 * (1.0 - cd / (crad + 3.0)).max(0.0);
                    }
                }

                let val = gamma * (neg_efe + v_pull - cat_pen) + ln_e;
                logits[d] = val;
                if val > max_logit {
                    max_logit = val;
                }
            }

            let mut sum_exp = 0.0;
            for d in 0..5 {
                if logits[d] < -1e8 {
                    logits[d] = 0.0;
                } else {
                    logits[d] = (logits[d] - max_logit).max(-20.0).exp();
                    sum_exp += logits[d];
                }
            }
            let mut r_pick = self.agent_rng.next_f64() * sum_exp;
            let mut chosen = 0usize;
            for d in 0..5 {
                r_pick -= logits[d];
                if r_pick <= 0.0 {
                    chosen = d;
                    break;
                }
            }

            let mut nx = (ax as isize + dirs[chosen].0) as usize;
            let mut ny = (ay as isize + dirs[chosen].1) as usize;
            let moved = nx != ax || ny != ay;
            // v0.3 Express Corridor Topology: linear spine (topo==2) enables 2-tile rapid transit!
            if moved && self.struct_topo[ny * n + nx] == 2 {
                let nx2 = nx as isize + dirs[chosen].0;
                let ny2 = ny as isize + dirs[chosen].1;
                if nx2 >= 0 && ny2 >= 0 && nx2 < n as isize && ny2 < n as isize {
                    let i2 = (ny2 as usize) * n + (nx2 as usize);
                    if self.water[i2] <= 0.68 || self.struct_alive[i2] != 0 {
                        nx = nx2 as usize;
                        ny = ny2 as usize;
                    }
                }
            }
            let new_idx = ny * n + nx;
            if moved {
                self.occ_scratch[cur_idx] = self.occ_scratch[cur_idx].saturating_sub(1);
                self.occ_scratch[new_idx] = self.occ_scratch[new_idx].saturating_add(1);
                let ag = &mut self.agents[a_idx];
                ag.x = nx;
                ag.y = ny;
                ag.target_x = nx;
                ag.target_y = ny;
                ag.fx += (nx as f32 - ag.fx) * 0.35;
                ag.fy += (ny as f32 - ag.fy) * 0.35;
                ag.last_dir = chosen as u8;
            }

            self.trails[new_idx] = (self.trails[new_idx] + 0.045).min(1.0);
            if self.karma_fear[new_idx] > 0.42 && g_scar > 0.25 {
                self.shared_scar[new_idx] = (self.shared_scar[new_idx] + 0.014).min(1.0);
            }

            // Smooth continuous simplex ecological metabolism (zero hardcoded species classes!)
            let alive = self.struct_alive[new_idx];
            let topo_here = self.struct_topo[new_idx];
            let resting_hearth = night > 0.45 && !in_cat && !moved && (alive == 1 || topo_here == 1);
            if is_focused {
                if alive == 2 { self.focus_recent_events |= 1 << 1; }
                if topo_here == 1 { self.focus_recent_events |= 1 << 2; }
                if topo_here == 2 { self.focus_recent_events |= 1 << 3; }
                if topo_here == 3 { self.focus_recent_events |= 1 << 4; }
                if resting_hearth { self.focus_recent_events |= 1 << 11; }
                if (self.weather_kind == 2 || self.weather_kind == 3) && self.weather_intensity > 0.30 && alive == 1 {
                    self.focus_recent_events |= 1 << 13; // sheltered_rain
                }
            }
            let cleanliness = (1.0 - (self.shared_scar[new_idx] as f64) * 1.30).max(0.08);
            let fert = self.fertility[new_idx] as f64;
            let st_fert = if alive != 0 {
                (self.struct_m[new_idx] as f64) * 0.056 + (self.struct_p[new_idx] as f64) * 0.028
            } else if topo_here == 1 {
                0.040 // Courtyard oasis bonus
            } else {
                0.0
            };
            let fert_harvest = w_fert * (fert * 0.118 + st_fert) * cleanliness;

            let strata_avail = (self.strata_matter[new_idx] * 0.90 + (self.shared_scar[new_idx] as f64) * 0.75).min(1.8);
            let st_r = if alive != 0 {
                (self.struct_r[new_idx] as f64) * if topo_here == 3 { 0.068 } else { 0.044 }
            } else {
                0.0
            };
            let strata_harvest = w_strata * (strata_avail * 0.095 + fert * 0.032 + st_r);

            let st_c = if alive != 0 {
                (self.struct_c[new_idx] as f64) * 0.055
                    + if alive == 2 { 0.045 } else { 0.0 }
                    + if topo_here == 2 { 0.038 } else { 0.0 }
            } else {
                0.0
            };
            let trail_harvest = w_trail
                * (fert * 0.048
                    + (self.trails[new_idx] as f64) * 0.082
                    + if moved { 0.034 } else { 0.0 }
                    + st_c);

            let st_e_draw = if alive != 0 {
                let avail = self.struct_energy[new_idx] as f64;
                if avail > 0.08 {
                    self.struct_energy[new_idx] = (avail - 0.012).max(0.0) as f32;
                }
                (avail * 0.045).min(0.028)
            } else {
                0.0
            };

            // v2.3.1 Calibrated organic meal foraging & rare granary feeding (strictly decoupled from mineral f64 mass!)
            let sat_drain = 0.012_f32
                + if moved { 0.003 } else { 0.0 }
                + if self.season == 4 { 0.006 } else { 0.0 }
                + if self.agents[a_idx].health_state == 2 { 0.005 } else { 0.0 };
            let mut meal_energy = 0.0_f64;
            let mut ate_event = false;
            let mut hungry_event = false;
            let mut enclosure_ev = false;
            let mut guided_ev = false;
            let hunger_cost;
            let is_symptomatic = self.agents[a_idx].health_state == 2;
            let ag_cog = self.agents[a_idx].effective_cognition();
            let ag_age_y = self.agents[a_idx].age_years;
            let ag_health = self.agents[a_idx].health_state;
            let mut granary_src: Option<usize> = None;
            if self.granary_food[new_idx] >= 0.06 {
                granary_src = Some(new_idx);
            } else if self.agents[a_idx].satiety < 0.70 {
                for &(dx, dy) in &[(1isize, 0isize), (-1, 0), (0, 1), (0, -1)] {
                    let gxi = nx as isize + dx;
                    let gyi = ny as isize + dy;
                    if gxi >= 0 && gyi >= 0 && gxi < n as isize && gyi < n as isize {
                        let gi = (gyi as usize) * n + (gxi as usize);
                        if self.granary_food[gi] >= 0.06 {
                            granary_src = Some(gi);
                            break;
                        }
                    }
                }
            }
            {
                let ag = &mut self.agents[a_idx];
                ag.satiety = (ag.satiety - sat_drain).max(0.0);
                let prev_sat = ag.satiety;
                let mut ate_bite = 0.0_f32;
                if ag.satiety < 0.78 && self.tile_food[new_idx] >= 0.04 {
                    let bite = (0.90 - ag.satiety).min(0.32).min(self.tile_food[new_idx]);
                    self.tile_food[new_idx] -= bite;
                    ag.satiety = (ag.satiety + bite * 1.50).min(1.0);
                    if self.tile_food_kind[new_idx] != 0 {
                        ag.last_meal_kind = self.tile_food_kind[new_idx];
                    }
                    ate_bite = bite;
                    meal_energy = (bite as f64) * 0.14;
                } else if ag.satiety < 0.70 {
                    if let Some(gi) = granary_src {
                        let gx = gi % n;
                        let gy = gi / n;
                        let mut mult = 1.0_f32;
                        if scarcity_active {
                            let mut closed_hit = false;
                            let mut open_hit = false;
                            for hub in &self.active_hubs[..self.active_hub_count as usize] {
                                if hub.followers_ema >= 6.0 && gx.abs_diff(hub.x) + gy.abs_diff(hub.y) <= 3 {
                                    if hub.enclose_bias >= 0.22
                                        && ag.id != hub.id
                                        && ag.follow_id != hub.id
                                        && (ag.dna.dialect - hub.dialect).abs() > 0.32
                                    {
                                        closed_hit = true;
                                        break;
                                    } else if hub.enclose_bias <= -0.15 {
                                        open_hit = true;
                                    }
                                }
                            }
                            if closed_hit {
                                mult = 0.62;
                                enclosure_ev = true;
                            } else if open_hit {
                                mult = 1.12;
                                guided_ev = true;
                            }
                        }
                        let bite = ((0.86 - ag.satiety).min(0.30) * mult).min(self.granary_food[gi]);
                        self.granary_food[gi] -= bite;
                        ag.satiety = (ag.satiety + bite * 1.55).min(1.0);
                        ag.last_meal_kind = 4;
                        ate_bite = bite;
                        meal_energy = (bite as f64) * 0.15;
                    }
                } else if ag.satiety > 0.82
                    && self.season != 4
                    && alive == 1
                    && self.granary_food[new_idx] > 0.40
                {
                    let g_cap = if self.struct_craft[new_idx] >= 0.25 && (self.struct_oopart_kind[new_idx] & 0x7F) == 1 {
                        14.0_f32
                    } else {
                        8.0_f32
                    };
                    if self.granary_food[new_idx] < g_cap {
                        let deposit = 0.08_f32.min(g_cap - self.granary_food[new_idx]);
                        self.granary_food[new_idx] += deposit;
                    }
                }
                if ate_bite >= 0.08 {
                    ag.hunger_ticks = 0;
                    if prev_sat < 0.58 {
                        ate_event = true;
                    }
                }
                if ag.satiety < 0.28 {
                    ag.hunger_ticks = ag.hunger_ticks.saturating_add(1);
                    if ag.hunger_ticks >= 4 {
                        hungry_event = true;
                    }
                }
                hunger_cost = if ag.satiety < 0.25 { 0.011 } else { 0.0 };
            }
            if is_focused {
                if ate_event { self.focus_recent_events |= 1 << 15; }
                if hungry_event { self.focus_recent_events |= 1 << 16; }
                if enclosure_ev { self.focus_recent_events |= 1 << 22; }
                if guided_ev { self.focus_recent_events |= 1 << 23; }
            }

            // Gifted visionary passively refines existing structure/bridge/granary they walk onto
            if alive != 0 && ag_cog >= 150.0 && ag_age_y >= 18.0 && self.agents[a_idx].satiety > 0.48 && ag_health == 0 {
                if self.is_intact_oopart(new_idx) {
                    self.struct_craft[new_idx] = 1.0;
                } else {
                    let oopart_r: isize = if alive == 2 { 2 } else if n >= 96 { 10 } else { 5 };
                    if self.agent_rng.next_f64() < 0.22 && !self.has_nearby_intact_oopart(nx, ny, oopart_r) {
                        let kind = if alive == 2 {
                            2u8
                        } else if self.granary_food[new_idx] > 0.40 {
                            1u8
                        } else {
                            3u8
                        };
                        self.ooparts_created_total = self.ooparts_created_total.saturating_add(1);
                        self.struct_craft[new_idx] = 1.0;
                        self.struct_oopart_kind[new_idx] = kind;
                        self.struct_b[new_idx] = (self.struct_b[new_idx] * 0.80).clamp(0.04, 0.98);
                        self.struct_r[new_idx] = (self.struct_r[new_idx] + 0.14).min(0.96);
                        if is_focused {
                            self.focus_recent_events |= 1 << 20; // crafted_oopart
                        }
                    }
                }
            }

            let friction = local_crowd * 0.12 + g_scar.max(0.0) * local_scar * 0.14;
            let crowd_cost = (self.occ_scratch[new_idx].saturating_sub(2) as f64) * 0.012;
            let cost = 0.031 + friction * 0.014 + crowd_cost + self.l1_miasma * 0.009;

            let new_energy = {
                let ag = &mut self.agents[a_idx];
                ag.energy = (ag.energy
                    + (fert_harvest + strata_harvest + trail_harvest) * 0.90
                    + meal_energy
                    + st_e_draw
                    - cost
                    - hunger_cost)
                    .clamp(0.0, 1.45);
                ag.state = if in_cat {
                    3
                } else if resting_hearth || (is_symptomatic && (alive == 1 || topo_here == 1)) {
                    4
                } else {
                    0
                };
                ag.energy
            };

            // v0.3 Organic Street & Courtyard Preservation:
            // Well-worn thoroughfares (trails > 0.56) and Enclosed Courtyards (topo == 1) resist being paved over!
            let is_preserved_open = alive == 0
                && (topo_here == 1 || (self.trails[new_idx] > 0.56 && self.agents[a_idx].dna.arch[4] < 0.72));

            let build_night_mod = (1.0 - 0.28 * night).max(0.72);
            let build_chance = (0.024 + (new_energy - 0.52).max(0.0) * 0.07)
                * (1.0 + (zeit[0] as f64) * 0.18)
                * build_night_mod;
            if !in_cat
                && !is_symptomatic
                && !is_preserved_open
                && new_energy > 0.52
                && self.water[new_idx] < 0.68
                && self.agent_rng.next_f64() < build_chance
            {
                let (arch, g_sc, gen_id, gt, dialect) = {
                    let ag = &self.agents[a_idx];
                    (ag.dna.arch, ag.dna.g_scar, ag.dna.gen, ag.gut_tone, ag.dna.dialect)
                };
                if self.deposit_conserved_morphogenesis(new_idx, arch, g_sc, gen_id, gt, dialect, zeit) {
                    if ag_cog >= 150.0 && ag_age_y >= 18.0 && self.agents[a_idx].satiety > 0.48 && ag_health == 0 {
                        if self.is_intact_oopart(new_idx) {
                            self.struct_craft[new_idx] = 1.0;
                        } else {
                            let oopart_r: isize = if self.struct_alive[new_idx] == 2 { 2 } else if n >= 96 { 10 } else { 5 };
                            if !self.has_nearby_intact_oopart(nx, ny, oopart_r) {
                                let kind = if self.struct_alive[new_idx] == 2 {
                                    2u8
                                } else if self.granary_food[new_idx] > 0.40 {
                                    1u8
                                } else {
                                    3u8
                                };
                                self.ooparts_created_total = self.ooparts_created_total.saturating_add(1);
                                self.struct_craft[new_idx] = 1.0;
                                self.struct_oopart_kind[new_idx] = kind;
                                self.struct_b[new_idx] = (self.struct_b[new_idx] * 0.80).clamp(0.04, 0.98);
                                self.struct_r[new_idx] = (self.struct_r[new_idx] + 0.14).min(0.96);
                                if is_focused {
                                    self.focus_recent_events |= 1 << 20;
                                }
                            }
                        }
                    } else if ag_cog < 118.0 && self.is_intact_oopart(new_idx) {
                        // Comprehension gap: ordinary tinkering gradually degrades fine OOPArt tolerances
                        self.struct_craft[new_idx] *= 0.78;
                        if self.struct_craft[new_idx] < 0.25 {
                            self.struct_oopart_kind[new_idx] |= 0x80;
                            self.ooparts_lost_total = self.ooparts_lost_total.saturating_add(1);
                        }
                        if is_focused {
                            self.focus_recent_events |= 1 << 21; // failed_oopart_repair
                        }
                    }
                    let ag = &mut self.agents[a_idx];
                    ag.energy -= 0.14;
                    ag.state = 1;
                    ag.structures_built = ag.structures_built.saturating_add(1);
                    if is_focused {
                        self.focus_recent_events |= 1 << 0; // built_structure
                    }
                    self.season_build_count = self.season_build_count.saturating_add(1);
                }
            }
        }

        // Physical proximity rumor contagion & social bond formation across citizens
        self.step_rumor_contagion(night, true);
        self.step_social_bonds(night, true);
    }

}
