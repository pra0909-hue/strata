use super::*;

impl StrataWorld {
    pub fn inspect_tile(&mut self, x: usize, y: usize) {
        if x >= self.n || y >= self.n {
            self.inspect_packed.fill(0.0);
            return;
        }
        let i = y * self.n + x;
        self.inspect_packed = [
            x as f64,
            y as f64,
            self.soil_matter[i],
            self.strata_matter[i],
            self.trails[i] as f64,
            self.shared_scar[i] as f64,
            self.karma_scent[i] as f64,
            self.karma_fear[i] as f64,
            self.struct_alive[i] as f64,
            self.struct_mass[i],
            self.struct_v[i] as f64,
            self.struct_p[i] as f64,
            self.struct_m[i] as f64,
            self.struct_r[i] as f64,
            self.struct_c[i] as f64,
            self.struct_b[i] as f64,
        ];
    }

    /// Packs SoA state into zero-copy GPU-ready linear buffers for WebGL2 / Unity / Unreal.
    pub fn sync_render_buffers(&mut self) {
        let mut struct_count = 0usize;
        let mut bond_sum = 0usize;
        let mut bridge_count = 0usize;
        let mut courtyard_count = 0usize;
        let mut corridor_count = 0usize;
        let mut megastructure_count = 0usize;
        let mut dialect_sum = 0.0f64;
        let mut dialect_sq = 0.0f64;
        let mut s_c_count = 0usize;
        let mut t_c_count = 0usize;
        let mut forest_tiles = 0usize;
        let mut food_sum = 0.0f32;
        let mut granaries = 0u32;
        let mut ooparts_c = 0u32;
        let snow_mix = if self.weather_kind == 4 {
            self.weather_intensity.clamp(0.0, 1.0)
        } else if self.season == 4 {
            0.35
        } else {
            0.0
        };
        let n = self.n;

        self.occ_scratch.fill(0);
        for ag in &self.agents {
            let ci = ag.y * n + ag.x;
            if ci < self.cells {
                self.occ_scratch[ci] = self.occ_scratch[ci].saturating_add(1);
            }
        }

        for i in 0..self.cells {
            let gx = (i % n) as f32;
            let gz = (i / n) as f32;
            let elev = self.elevation[i];
            let water = self.water[i];
            let strata = self.strata_matter[i] as f32;
            food_sum += self.tile_food[i] + self.granary_food[i];
            let is_active_granary = self.struct_alive[i] == 1 && self.granary_food[i] > 0.40;
            if is_active_granary {
                granaries += 1;
            }
            let is_intact_oopart = self.is_intact_oopart(i);
            if is_intact_oopart {
                ooparts_c += 1;
            }

            let t_off = i * TILE_STRIDE;
            self.tile_packed[t_off] = elev;
            self.tile_packed[t_off + 1] = water;
            self.tile_packed[t_off + 2] = self.fertility[i];
            self.tile_packed[t_off + 3] = self.trails[i];
            self.tile_packed[t_off + 4] = self.shared_scar[i];
            self.tile_packed[t_off + 5] = strata;
            self.tile_packed[t_off + 6] = self.karma_scent[i];
            self.tile_packed[t_off + 7] = self.karma_fear[i];

            let s_off = i * STRUCT_STRIDE;
            let alive = self.struct_alive[i];
            let topo = self.struct_topo[i];
            let occ_heat = (self.occ_scratch[i] as f32 / 4.0).min(1.0);
            if alive != 0 {
                struct_count += 1;
                bond_sum += self.struct_bonds[i] as usize;
                let sd = self.struct_dialect[i] as f64;
                dialect_sum += sd;
                dialect_sq += sd * sd;
                if alive == 2 {
                    bridge_count += 1;
                }
                if topo == 2 {
                    corridor_count += 1;
                } else if topo == 3 {
                    megastructure_count += 1;
                }
                let mass_f = self.struct_mass[i] as f32;
                let sv = self.struct_v[i];
                let sp = self.struct_p[i];
                let sm = self.struct_m[i];
                let sr = self.struct_r[i];
                let sc = self.struct_c[i];
                let sb = self.struct_b[i];
                let s_en = self.struct_energy[i];
                let s_gs = self.struct_g_scar[i];
                let s_bd = self.struct_bonds[i] as f32;
                let s_bm = self.struct_bond_mask[i] as f32;
                // Encoded topology code for GPU shader:
                // 0=normal, 0.25=rare granary, 0.38=OOPArt granary, 0.42=OOPArt hall,
                // 1.0=closed bridge, 1.08=OOPArt closed bridge, 1.25=unclosed/collapsing bridge,
                // 2.0=corridor, 3.0=megastructure, 3.25=OOPArt megastructure
                let gpu_code = if alive == 2 {
                    if self.bridge_closed[i] == 1 {
                        if is_intact_oopart { 1.08 } else { 1.0 }
                    } else {
                        1.25
                    }
                } else if topo == 3 {
                    if is_intact_oopart { 3.25 } else { 3.0 }
                } else if topo == 2 {
                    2.0
                } else if is_active_granary {
                    if is_intact_oopart { 0.38 } else { 0.25 }
                } else if is_intact_oopart {
                    0.42
                } else {
                    0.0
                };
                let s_dial = self.struct_dialect[i];
                let t_rum = self.tile_rumor[i];
                let patina = (self.year.saturating_sub(self.struct_gen[i]) as f32 / 25.0).min(1.0);

                self.struct_packed[s_off] = mass_f;
                self.struct_packed[s_off + 1] = sv;
                self.struct_packed[s_off + 2] = sp;
                self.struct_packed[s_off + 3] = sm;
                self.struct_packed[s_off + 4] = sr;
                self.struct_packed[s_off + 5] = sc;
                self.struct_packed[s_off + 6] = sb;
                self.struct_packed[s_off + 7] = s_en;
                self.struct_packed[s_off + 8] = s_gs;
                self.struct_packed[s_off + 9] = s_bd;
                self.struct_packed[s_off + 10] = s_bm;
                self.struct_packed[s_off + 11] = gpu_code;
                self.struct_packed[s_off + 12] = s_dial;
                self.struct_packed[s_off + 13] = t_rum;
                self.struct_packed[s_off + 14] = occ_heat;
                self.struct_packed[s_off + 15] = patina;

                // Compact active-only instance buffer for 3-4x faster WebGL2 instanced rendering
                let c_off = s_c_count * COMPACT_STRUCT_STRIDE;
                self.struct_compact[c_off] = gx;
                self.struct_compact[c_off + 1] = gz;
                self.struct_compact[c_off + 2] = elev;
                self.struct_compact[c_off + 3] = water;
                self.struct_compact[c_off + 4] = strata;
                self.struct_compact[c_off + 5] = mass_f;
                self.struct_compact[c_off + 6] = sv;
                self.struct_compact[c_off + 7] = sp;
                self.struct_compact[c_off + 8] = sm;
                self.struct_compact[c_off + 9] = sr;
                self.struct_compact[c_off + 10] = sc;
                self.struct_compact[c_off + 11] = sb;
                self.struct_compact[c_off + 12] = s_gs;
                self.struct_compact[c_off + 13] = s_bd;
                self.struct_compact[c_off + 14] = s_bm;
                self.struct_compact[c_off + 15] = gpu_code;
                self.struct_compact[c_off + 16] = s_dial;
                self.struct_compact[c_off + 17] = t_rum;
                self.struct_compact[c_off + 18] = occ_heat;
                self.struct_compact[c_off + 19] = patina;
                s_c_count += 1;
            } else {
                self.struct_packed[s_off] = 0.0;
                if topo == 1 {
                    courtyard_count += 1;
                    self.struct_packed[s_off + 11] = -1.0; // Enclosed Courtyard marker
                } else {
                    self.struct_packed[s_off + 11] = 0.0;
                }
                self.struct_packed[s_off + 12] = self.struct_dialect[i];
                self.struct_packed[s_off + 13] = self.tile_rumor[i];
                self.struct_packed[s_off + 14] = occ_heat;
                self.struct_packed[s_off + 15] = 0.0;

                // Compact woodland tree buffer (empty dry fertile tiles with mature forest canopy)
                let f_den = self.forest[i];
                if water <= 0.68 && f_den >= 0.28 {
                    forest_tiles += 1;
                    if topo != 1 || f_den >= 0.38 {
                        let t_c_off = t_c_count * COMPACT_TREE_STRIDE;
                        let strata_lift = (strata * 0.55).min(1.8);
                        let seed_hash = (((i as u32).wrapping_mul(2_654_435_761) ^ self.seed) & 0xFFFF) as f32 / 65535.0;
                        self.tree_compact[t_c_off] = gx;
                        self.tree_compact[t_c_off + 1] = gz;
                        self.tree_compact[t_c_off + 2] = elev * 5.2 + strata_lift;
                        self.tree_compact[t_c_off + 3] = f_den;
                        self.tree_compact[t_c_off + 4] = (gx / (n as f32) - 0.5) * 1.6;
                        self.tree_compact[t_c_off + 5] = seed_hash;
                        self.tree_compact[t_c_off + 6] = (1.0 - self.shared_scar[i] * 1.6).clamp(0.15, 1.0);
                        self.tree_compact[t_c_off + 7] = snow_mix;
                        t_c_count += 1;
                    }
                }
            }
        }
        self.struct_compact_count = s_c_count;
        self.tree_compact_count = t_c_count;

        if struct_count > 1 {
            let dm = dialect_sum / (struct_count as f64);
            self.dialect_divergence = (dialect_sq / (struct_count as f64) - dm * dm).max(0.0).sqrt() as f32;
        } else {
            self.dialect_divergence = 0.0;
        }

        let mut g_sum = 0.0f64;
        let mut g_sq = 0.0f64;
        let mut pos_c = 0u32;
        let mut mid_c = 0u32;
        let mut neg_c = 0u32;
        let mut live_carriers = 0u32;
        let mut bonded_citizens = 0u32;
        let mut hungry_c = 0u32;

        let focused_id = self.focused_agent_id;
        let mut focused_xy: Option<(usize, usize)> = None;
        self.role_counts = [0; ROLE_COUNT];
        for (idx, ag) in self.agents.iter().enumerate() {
            self.role_counts[(ag.role_tag as usize).min(ROLE_COUNT - 1)] += 1;
            if ag.rumor_strength > 0.10 {
                live_carriers += 1;
            }
            if ag.bond_partner_id != 0 && ag.bond_strength > 0.15 {
                bonded_citizens += 1;
            }
            if ag.satiety < 0.32 {
                hungry_c += 1;
            }
            if focused_id != 0 && ag.id == focused_id {
                focused_xy = Some((ag.x, ag.y));
            }
            let a_off = idx * AGENT_STRIDE;
            if a_off + AGENT_STRIDE <= self.agent_packed.len() {
                let ci = ag.y * n + ag.x;
                let water = self.water[ci];
                let strata_lift = if water <= 0.68 { (self.strata_matter[ci] as f32 * 0.55).min(1.8) } else { 0.0 };
                let world_y = self.elevation[ci] * 5.2 + strata_lift + if self.struct_alive[ci] == 2 {
                    if self.bridge_closed[ci] == 1 { 1.04 } else { 0.80 }
                } else {
                    0.10
                };
                let rumor_signed = if ag.rumor_strength > 0.10 {
                    ag.rumor_strength * if ag.rumor_tone >= 0.0 { 1.0 } else { -1.0 }
                } else {
                    0.0
                };
                self.agent_packed[a_off] = ag.fx;
                self.agent_packed[a_off + 1] = ag.fy;
                self.agent_packed[a_off + 2] = ag.dna.g_scar as f32;
                let st_encoded = if focused_id != 0 && ag.id == focused_id {
                    (ag.state as f32) + 10.0
                } else {
                    ag.state as f32
                };
                self.agent_packed[a_off + 3] = st_encoded;
                self.agent_packed[a_off + 4] = world_y;
                self.agent_packed[a_off + 5] = ag.dna.dialect;
                self.agent_packed[a_off + 6] = rumor_signed;
                self.agent_packed[a_off + 7] = ag.walk_phase;
            }
            let g = ag.dna.g_scar;
            g_sum += g;
            g_sq += g * g;
            if g > 0.30 { pos_c += 1; } else if g < -0.10 { neg_c += 1; } else { mid_c += 1; }
        }
        self.active_rumor_carriers = live_carriers;
        if live_carriers > self.active_rumor_peak_carriers {
            self.active_rumor_peak_carriers = live_carriers;
        }

        // Pack up to MAX_DRAMA_MARKERS spatially separated non-verbal social drama indicators
        let mut d_count = 0usize;
        let mut picked_xy = [(0usize, 0usize); MAX_DRAMA_MARKERS];
        let push_drama = |ag: &Agent,
                          drama_packed: &mut [f32],
                          d_count: &mut usize,
                          picked_xy: &mut [(usize, usize); MAX_DRAMA_MARKERS]| {
            if *d_count >= MAX_DRAMA_MARKERS || ag.social_icon == 0 {
                return;
            }
            for &(px, py) in &picked_xy[..*d_count] {
                if px.abs_diff(ag.x) + py.abs_diff(ag.y) < 8 {
                    return;
                }
            }
            let ci = ag.y * n + ag.x;
            let water = self.water[ci];
            let strata_lift = if water <= 0.68 { (self.strata_matter[ci] as f32 * 0.55).min(1.8) } else { 0.0 };
            let world_y = self.elevation[ci] * 5.2 + strata_lift + if self.struct_alive[ci] == 2 { 1.45 } else { 0.72 };
            let o = *d_count * DRAMA_STRIDE;
            drama_packed[o] = ag.fx;
            drama_packed[o + 1] = ag.fy;
            drama_packed[o + 2] = world_y;
            drama_packed[o + 3] = ag.social_icon as f32;
            drama_packed[o + 4] = ag.id as f32;
            picked_xy[*d_count] = (ag.x, ag.y);
            *d_count += 1;
        };
        if let Some((fx, fy)) = focused_xy {
            for ag in &self.agents {
                if ag.social_icon != 0 && ag.x.abs_diff(fx) + ag.y.abs_diff(fy) <= 24 {
                    push_drama(ag, &mut self.drama_packed, &mut d_count, &mut picked_xy);
                }
            }
        }
        // Pass for high-priority icons (alert/rumor) then remaining social drama
        for &prio in &[2u8, 1u8, 4u8, 3u8, 5u8] {
            if d_count >= MAX_DRAMA_MARKERS {
                break;
            }
            for ag in &self.agents {
                if ag.social_icon == prio {
                    push_drama(ag, &mut self.drama_packed, &mut d_count, &mut picked_xy);
                    if d_count >= MAX_DRAMA_MARKERS {
                        break;
                    }
                }
            }
        }
        self.drama_count = d_count;

        let na = (self.agents.len().max(1)) as f64;
        let g_mean = g_sum / na;
        let g_std = (g_sq / na - g_mean * g_mean).max(0.0).sqrt();

        let (cat_active, cat_kind, cat_cx, cat_cy, cat_rad, cat_prog) = match &self.catastrophe {
            Some(c) => (
                1.0,
                c.kind as f64,
                c.cx as f64,
                c.cy as f64,
                c.radius,
                1.0 - (c.ticks_left as f64) / (c.total_ticks as f64),
            ),
            None => (0.0, 0.0, 0.0, 0.0, 0.0, 0.0),
        };

        self.telemetry_packed = [
            self.year as f64,
            self.season as f64,
            self.agents.len() as f64,
            struct_count as f64,
            (bond_sum / 2) as f64,
            bridge_count as f64,
            self.collapse_count as f64,
            self.srp.oov_count as f64,
            self.matter_error,
            self.live_oe,
            g_mean,
            g_std,
            pos_c as f64,
            mid_c as f64,
            neg_c as f64,
            self.pebble_budget as f64,
            cat_active,
            cat_kind,
            cat_cx,
            cat_cy,
            cat_rad,
            cat_prog,
            self.guard.verdict as u32 as f64,
            self.guard.blocked_interventions as f64,
            courtyard_count as f64,
            corridor_count as f64,
            megastructure_count as f64,
            ((courtyard_count + corridor_count + megastructure_count) as f64) / (struct_count.max(1) as f64),
            self.active_rumor_carriers as f64,
            self.active_rumor_peak_carriers as f64,
            self.active_rumor_tone as f64,
            self.active_rumor_gen_span as f64,
            self.dialect_divergence as f64,
            self.night_factor(),
            self.weather_kind as f64,
            self.weather_intensity as f64,
            forest_tiles as f64,
            bonded_citizens as f64,
            self.closed_bridges as f64,
            self.bridges_collapsed_total as f64,
            food_sum as f64,
            granaries as f64,
            hungry_c as f64,
            self.famine_years_total as f64,
            self.infected_count as f64,
            self.epidemic_waves_total as f64,
            self.plague_deaths_total as f64,
            ooparts_c as f64,
            self.ooparts_created_total as f64,
            self.ooparts_lost_total as f64,
            self.active_hub_count as f64,
            self.peak_hub_followers as f64,
            self.open_gathering_eras as f64,
            self.closed_enclosure_eras as f64,
        ];
        self.food_total_supply = food_sum;
        self.granary_count = granaries;
        self.hungry_citizens = hungry_c;
        self.active_ooparts = ooparts_c;

        self.sync_focus_packed();
    }

    /// Scans the focused resident's 5x5 physical surroundings & packs UZU micro-state for zero-jargon L3 chat.
    pub fn sync_focus_packed(&mut self) {
        self.focus_packed.fill(0.0);
        self.focus_packed[45] = self.day_of_year as f64;
        self.focus_packed[46] = self.day_seconds;
        self.focus_packed[53] = self.active_rumor_carriers as f64;
        self.focus_packed[54] = self.night_factor();
        self.focus_packed[60] = -1.0;
        self.focus_packed[61] = -1.0;
        self.focus_packed[64] = -1.0;
        self.focus_packed[65] = -1.0;
        self.focus_packed[66] = -1.0;
        self.focus_packed[80] = -1.0;
        self.focus_packed[81] = -1.0;
        self.focus_packed[82] = -1.0;
        if self.focused_agent_id == 0 {
            self.overheard_packed.fill(0.0);
            return;
        }
        let (ag_idx, ag) = match self
            .agents
            .iter()
            .enumerate()
            .find(|(_, a)| a.id == self.focused_agent_id)
        {
            Some(pair) => pair,
            None => {
                self.overheard_packed.fill(0.0);
                return;
            }
        };
        let n = self.n;
        let ci = ag.y * n + ag.x;
        let elev = self.elevation[ci] as f64;
        let water = self.water[ci] as f64;
        let strata = self.strata_matter[ci];
        let strata_lift = if water <= 0.68 { (strata * 0.55).min(1.8) } else { 0.0 };
        let world_y = elev * 5.2 + strata_lift + if self.struct_alive[ci] == 2 { 0.92 } else { 0.35 };

        let mut near_water = 0u32;
        let mut near_bridge = 0u32;
        let mut near_courtyard = 0u32;
        let mut near_corridor = 0u32;
        let mut near_mega = 0u32;
        let mut near_struct = 0u32;
        let mut near_people = 0u32;
        let mut near_rumor_carriers = 0u32;
        let mut near_forest = 0u32;
        let mut near_food_sum = 0.0_f64;
        let mut near_sick = 0u32;
        let mut near_ooparts = 0u32;
        let mut near_lost_ooparts = 0u32;

        let r: isize = 2;
        for dy in -r..=r {
            for dx in -r..=r {
                let nx = ag.x as isize + dx;
                let ny = ag.y as isize + dy;
                if nx < 0 || ny < 0 || nx >= n as isize || ny >= n as isize {
                    continue;
                }
                let ni = (ny as usize) * n + (nx as usize);
                near_food_sum += (self.tile_food[ni] + self.granary_food[ni]) as f64;
                if self.water[ni] > 0.68 { near_water += 1; }
                let al = self.struct_alive[ni];
                let tp = self.struct_topo[ni];
                if al != 0 {
                    near_struct += 1;
                    if al == 2 { near_bridge += 1; }
                    if tp == 2 { near_corridor += 1; }
                    if tp == 3 { near_mega += 1; }
                    let okind = self.struct_oopart_kind[ni];
                    if (okind & 0x7F) != 0 {
                        if self.struct_craft[ni] >= 0.25 && (okind & 0x80) == 0 {
                            near_ooparts += 1;
                        } else if (okind & 0x80) != 0 {
                            near_lost_ooparts += 1;
                        }
                    }
                } else {
                    if tp == 1 { near_courtyard += 1; }
                    if self.forest[ni] >= 0.28 { near_forest += 1; }
                }
            }
        }
        let mut partner_age = -1.0_f64;
        let mut partner_sex = -1.0_f64;
        let mut partner_fx = -1.0_f64;
        let mut partner_fy = -1.0_f64;
        let mut partner_wy = -1.0_f64;
        let mut follow_fx = -1.0_f64;
        let mut follow_fy = -1.0_f64;
        let mut follow_wy = -1.0_f64;
        let mut follow_stance = 0.0_f64;
        for other in &self.agents {
            if other.id == ag.bond_partner_id && ag.bond_partner_id != 0 {
                partner_age = other.age_years as f64;
                partner_sex = other.sex as f64;
                partner_fx = other.fx as f64;
                partner_fy = other.fy as f64;
                let pi = other.y * n + other.x;
                let pe = self.elevation[pi] as f64;
                let pw = self.water[pi] as f64;
                let ps = self.strata_matter[pi];
                let plift = if pw <= 0.68 { (ps * 0.55).min(1.8) } else { 0.0 };
                partner_wy = pe * 5.2 + plift + if self.struct_alive[pi] == 2 { 0.92 } else { 0.35 };
            }
            if other.id == ag.follow_id && ag.follow_id != 0 {
                follow_fx = other.fx as f64;
                follow_fy = other.fy as f64;
                let fi = other.y * n + other.x;
                let fe = self.elevation[fi] as f64;
                let fw = self.water[fi] as f64;
                let fs = self.strata_matter[fi];
                let flift = if fw <= 0.68 { (fs * 0.55).min(1.8) } else { 0.0 };
                follow_wy = fe * 5.2 + flift + if self.struct_alive[fi] == 2 { 0.92 } else { 0.35 };
                let eb = Self::compute_enclose_bias(other);
                follow_stance = if eb <= -0.15 { -1.0 } else if eb >= 0.22 { 1.0 } else { 0.0 };
            }
            if other.id != ag.id && other.x.abs_diff(ag.x) <= 3 && other.y.abs_diff(ag.y) <= 3 {
                near_people += 1;
                if other.rumor_strength > 0.10 {
                    near_rumor_carriers += 1;
                }
                if other.health_state == 2 {
                    near_sick += 1;
                }
            }
        }

        let here_topo = if self.struct_alive[ci] == 2 {
            4.0 // bridge
        } else if self.struct_topo[ci] == 3 {
            3.0 // megastructure
        } else if self.struct_topo[ci] == 2 {
            2.0 // express corridor
        } else if self.struct_topo[ci] == 1 {
            1.0 // enclosed courtyard
        } else if self.struct_alive[ci] == 1 {
            5.0 // regular building
        } else {
            0.0 // open lane / terrain
        };

        let eff_cog = ag.effective_cognition();
        // Strictly coarse qualitative tier (0=ordinary, 1=bright, 2=visionary) — ZERO numeric IQ exposed!
        let focus_mind_tier = if eff_cog >= 150.0 {
            2.0
        } else if eff_cog >= 122.0 {
            1.0
        } else {
            0.0
        };
        let hub_tier = if ag.followers_ema >= 12.0 {
            2.0
        } else if ag.followers_ema >= 5.0 {
            1.0
        } else {
            0.0
        };
        let my_eb = Self::compute_enclose_bias(ag);
        let hub_stance = if my_eb <= -0.15 {
            -1.0
        } else if my_eb >= 0.22 {
            1.0
        } else {
            0.0
        };

        self.focus_packed[0] = 1.0;
        self.focus_packed[1] = ag.id as f64;
        self.focus_packed[2] = ag.lineage_id as f64;
        self.focus_packed[3] = ag.dna.gen as f64;
        self.focus_packed[4] = self.focus_generation_hops as f64;
        self.focus_packed[5] = ag.fx as f64;
        self.focus_packed[6] = ag.fy as f64;
        self.focus_packed[7] = world_y;
        self.focus_packed[8] = ag.age_years as f64;
        self.focus_packed[9] = ag.energy;
        self.focus_packed[10] = ag.gut_tone;
        self.focus_packed[11] = ag.state as f64;
        self.focus_packed[12] = ag.dna.g_scar;
        self.focus_packed[13] = ag.dna.crowd_pref;
        self.focus_packed[14] = ag.dna.alpha_sens;
        self.focus_packed[15] = ag.dna.rho_stick;
        self.focus_packed[16] = ag.dna.niche[0];
        self.focus_packed[17] = ag.dna.niche[1];
        self.focus_packed[18] = ag.dna.niche[2];
        self.focus_packed[19] = ag.dna.arch[0];
        self.focus_packed[20] = ag.dna.arch[1];
        self.focus_packed[21] = ag.dna.arch[2];
        self.focus_packed[22] = ag.dna.arch[3];
        self.focus_packed[23] = ag.dna.arch[4];
        self.focus_packed[24] = ag.dna.arch[5];
        self.focus_packed[25] = ag.structures_built as f64;
        self.focus_packed[26] = ag.collapses_survived as f64;
        self.focus_packed[27] = self.focus_vortex_ttl as f64;
        self.focus_packed[28] = self.focus_bias_scent as f64;
        self.focus_packed[29] = self.focus_bias_fear as f64;
        self.focus_packed[30] = near_water as f64;
        self.focus_packed[31] = near_bridge as f64;
        self.focus_packed[32] = near_courtyard as f64;
        self.focus_packed[33] = near_corridor as f64;
        self.focus_packed[34] = near_mega as f64;
        self.focus_packed[35] = near_struct as f64;
        self.focus_packed[36] = near_people as f64;
        self.focus_packed[37] = self.shared_scar[ci] as f64;
        self.focus_packed[38] = strata;
        self.focus_packed[39] = self.trails[ci] as f64;
        self.focus_packed[40] = here_topo;
        self.focus_packed[41] = self.focus_last_ancestor_cause as f64;
        self.focus_packed[42] = self.focus_last_ancestor_age as f64;
        self.focus_packed[43] = self.focus_last_ancestor_builds as f64;
        self.focus_packed[44] = self.focus_last_ancestor_death_year as f64;
        self.focus_packed[45] = self.day_of_year as f64;
        self.focus_packed[46] = self.day_seconds;
        self.focus_packed[47] = self.focus_recent_events as f64;
        self.focus_packed[48] = ag.dna.dialect as f64;
        self.focus_packed[49] = ag.rumor_id as f64;
        self.focus_packed[50] = ag.rumor_strength as f64;
        self.focus_packed[51] = ag.rumor_tone as f64;
        self.focus_packed[52] = self.tile_rumor[ci] as f64;
        self.focus_packed[53] = self.active_rumor_carriers as f64;
        self.focus_packed[54] = self.night_factor();
        self.focus_packed[55] = near_rumor_carriers as f64;
        self.focus_packed[56] = ag.sex as f64;
        self.focus_packed[57] = ag.bond_partner_id as f64;
        self.focus_packed[58] = ag.bond_kind as f64;
        self.focus_packed[59] = ag.bond_strength as f64;
        self.focus_packed[60] = partner_age;
        self.focus_packed[61] = partner_sex;
        self.focus_packed[62] = near_forest as f64;
        self.focus_packed[63] = ag.role_tag as f64;
        self.focus_packed[64] = partner_fx;
        self.focus_packed[65] = partner_fy;
        self.focus_packed[66] = partner_wy;
        self.focus_packed[67] = ag.satiety as f64;
        self.focus_packed[68] = ag.last_meal_kind as f64;
        self.focus_packed[69] = near_food_sum;
        self.focus_packed[70] = ag.stress_cause as f64;
        self.focus_packed[71] = ag.health_state as f64;
        self.focus_packed[72] = near_sick as f64;
        self.focus_packed[73] = focus_mind_tier;
        self.focus_packed[74] = near_ooparts as f64;
        self.focus_packed[75] = near_lost_ooparts as f64;
        self.focus_packed[76] = ag.follow_id as f64;
        self.focus_packed[77] = ag.follow_strength as f64;
        self.focus_packed[78] = hub_tier;
        self.focus_packed[79] = hub_stance;
        self.focus_packed[80] = follow_fx;
        self.focus_packed[81] = follow_fy;
        self.focus_packed[82] = follow_wy;
        self.focus_packed[83] = follow_stance;
        let goal_dist = if ag.goal_kind != 0 {
            ag.x.abs_diff(ag.goal_x as usize) + ag.y.abs_diff(ag.goal_y as usize)
        } else {
            0
        };
        self.focus_packed[84] = ag.goal_kind as f64;
        self.focus_packed[85] = goal_dist as f64;

        self.focus_memorial_packed.fill(0.0);
        for idx_m in 0..self.focus_memorial_len.min(MAX_FOCUS_MEMORIALS) {
            let mem = self.focus_memorials[idx_m];
            let o = idx_m * MEMORIAL_STRIDE;
            self.focus_memorial_packed[o] = mem.seq as f64;
            self.focus_memorial_packed[o + 1] = mem.citizen_id as f64;
            self.focus_memorial_packed[o + 2] = mem.sex as f64;
            self.focus_memorial_packed[o + 3] = mem.role_tag as f64;
            self.focus_memorial_packed[o + 4] = mem.generation as f64;
            self.focus_memorial_packed[o + 5] = mem.birth_year as f64;
            self.focus_memorial_packed[o + 6] = mem.death_year as f64;
            self.focus_memorial_packed[o + 7] = mem.age_years as f64;
            self.focus_memorial_packed[o + 8] = mem.cause as f64;
            self.focus_memorial_packed[o + 9] = mem.structures_built as f64;
            self.focus_memorial_packed[o + 10] = mem.collapses_survived as f64;
            self.focus_memorial_packed[o + 11] = mem.place_code as f64;
            self.focus_memorial_packed[o + 12] = mem.heir_id as f64;
            self.focus_memorial_packed[o + 13] = mem.heir_relation as f64;
        }
        self.sync_overheard_pair(ag_idx);
    }

    /// Lightweight filtered & paginated resident roster query for UI tab A.
    /// Zero cognition/IQ data is packed into `roster_packed`.
    pub fn query_roster(
        &mut self,
        role_filter: i32,
        age_filter: i32,
        sex_filter: i32,
        cond_filter: i32,
        id_query: u32,
        offset: u32,
    ) -> u32 {
        let focused_id = self.focused_agent_id;
        let mut matched: Vec<usize> = Vec::with_capacity(self.agents.len().min(512));
        for (idx, ag) in self.agents.iter().enumerate() {
            if role_filter >= 0 && (ag.role_tag as i32) != role_filter {
                continue;
            }
            if age_filter >= 0 {
                let ok = match age_filter {
                    0 => ag.age_years < 15.0,
                    1 => ag.age_years >= 15.0 && ag.age_years < 30.0,
                    2 => ag.age_years >= 30.0 && ag.age_years < 55.0,
                    3 => ag.age_years >= 55.0,
                    _ => true,
                };
                if !ok {
                    continue;
                }
            }
            if sex_filter >= 0 && (ag.sex as i32) != sex_filter {
                continue;
            }
            if cond_filter > 0 {
                let ok = match cond_filter {
                    1 => ag.health_state == 1 || ag.health_state == 2,
                    2 => ag.satiety < 0.35,
                    3 => ag.bond_partner_id != 0,
                    4 => ag.rumor_strength > 0.14,
                    _ => true,
                };
                if !ok {
                    continue;
                }
            }
            if id_query > 0 && !id_contains_digits(ag.id, id_query) {
                continue;
            }
            matched.push(idx);
        }

        let agents = &self.agents;
        matched.sort_by(|&ia, &ib| {
            let a = &agents[ia];
            let b = &agents[ib];
            let fa = if focused_id != 0 && a.id == focused_id { 0u8 } else { 1u8 };
            let fb = if focused_id != 0 && b.id == focused_id { 0u8 } else { 1u8 };
            fa.cmp(&fb)
                .then_with(|| {
                    let pa = (a.health_state == 2) as u8;
                    let pb = (b.health_state == 2) as u8;
                    pb.cmp(&pa)
                })
                .then_with(|| b.structures_built.cmp(&a.structures_built))
                .then_with(|| a.id.cmp(&b.id))
        });

        self.roster_total_matched = matched.len() as u32;
        let start = (offset as usize).min(matched.len());
        let end = (start + MAX_ROSTER_ROWS).min(matched.len());
        let count = end - start;
        for (row, &idx) in matched[start..end].iter().enumerate() {
            let ag = &self.agents[idx];
            let o = row * ROSTER_STRIDE;
            self.roster_packed[o] = ag.id as f32;
            self.roster_packed[o + 1] = ag.age_years;
            self.roster_packed[o + 2] = ag.sex as f32;
            self.roster_packed[o + 3] = ag.role_tag as f32;
            self.roster_packed[o + 4] = ag.state as f32;
            self.roster_packed[o + 5] = ag.health_state as f32;
            self.roster_packed[o + 6] = ag.satiety;
            self.roster_packed[o + 7] = ag.gut_tone as f32;
            self.roster_packed[o + 8] = ag.structures_built as f32;
            self.roster_packed[o + 9] = ag.bond_partner_id as f32;
            self.roster_packed[o + 10] = ag.bond_kind as f32;
            self.roster_packed[o + 11] = ag.dna.dialect;
        }
        count as u32
    }

    /// Selects a single nearby ephemeral overheard pair `(A, B)` around the focused resident.
    /// Zero heap allocation, zero history storage, zero numeric cognition exposed.
    pub(super) fn sync_overheard_pair(&mut self, focus_idx: usize) {
        self.overheard_packed.fill(0.0);
        if self.agents.len() < 2 {
            return;
        }
        let n = self.n;
        let f_ag = &self.agents[focus_idx];
        let fx = f_ag.x;
        let fy = f_ag.y;

        // Collect up to 32 closest residents within Manhattan distance <= 7
        const MAX_CAND: usize = 32;
        let mut cands = [0usize; MAX_CAND];
        let mut cand_d = [999usize; MAX_CAND];
        let mut cand_len = 0usize;

        for (i, ag) in self.agents.iter().enumerate() {
            let d = ag.x.abs_diff(fx) + ag.y.abs_diff(fy);
            if d > 7 {
                continue;
            }
            if cand_len < MAX_CAND {
                cands[cand_len] = i;
                cand_d[cand_len] = d;
                cand_len += 1;
            } else {
                let mut worst = 0usize;
                for k in 1..MAX_CAND {
                    if cand_d[k] > cand_d[worst] {
                        worst = k;
                    }
                }
                if d < cand_d[worst] {
                    cands[worst] = i;
                    cand_d[worst] = d;
                }
            }
        }
        if cand_len < 2 {
            return;
        }

        let is_near_oopart = |x: usize, y: usize| -> bool {
            let x0 = (x as isize - 4).max(0) as usize;
            let x1 = (x as isize + 4).min(n as isize - 1) as usize;
            let y0 = (y as isize - 4).max(0) as usize;
            let y1 = (y as isize + 4).min(n as isize - 1) as usize;
            for ty in y0..=y1 {
                for tx in x0..=x1 {
                    if self.is_intact_oopart(ty * n + tx) {
                        return true;
                    }
                }
            }
            false
        };
        let is_near_bridge = |x: usize, y: usize| -> bool {
            let x0 = (x as isize - 2).max(0) as usize;
            let x1 = (x as isize + 2).min(n as isize - 1) as usize;
            let y0 = (y as isize - 2).max(0) as usize;
            let y1 = (y as isize + 2).min(n as isize - 1) as usize;
            for ty in y0..=y1 {
                for tx in x0..=x1 {
                    if self.struct_alive[ty * n + tx] == 2 {
                        return true;
                    }
                }
            }
            false
        };
        let is_near_granary = |x: usize, y: usize| -> bool {
            let x0 = (x as isize - 2).max(0) as usize;
            let x1 = (x as isize + 2).min(n as isize - 1) as usize;
            let y0 = (y as isize - 2).max(0) as usize;
            let y1 = (y as isize + 2).min(n as isize - 1) as usize;
            for ty in y0..=y1 {
                for tx in x0..=x1 {
                    if self.granary_food[ty * n + tx] > 0.35 {
                        return true;
                    }
                }
            }
            false
        };

        let weather_active = (self.weather_kind == 2 || self.weather_kind == 3 || self.weather_kind == 4)
            && self.weather_intensity > 0.30;
        let night = self.night_factor();
        let nonce = ((self.tick / 6) as u32) ^ ((self.day_seconds as u32) / 5);

        let mut best: Option<(f32, usize, usize, u8, f64, u8)> = None;
        for p in 0..cand_len {
            let ia = cands[p];
            let a = &self.agents[ia];
            for q in (p + 1)..cand_len {
                let ib = cands[q];
                let b = &self.agents[ib];
                let pair_d = a.x.abs_diff(b.x) + a.y.abs_diff(b.y);
                if pair_d > 3 {
                    continue;
                }
                let bond_kind = if a.bond_partner_id == b.id && a.bond_kind != 0 {
                    a.bond_kind
                } else if b.bond_partner_id == a.id && b.bond_kind != 0 {
                    b.bond_kind
                } else if a.lineage_id != 0 && a.lineage_id == b.lineage_id {
                    1
                } else {
                    0
                };

                let oopart_near = is_near_oopart(a.x, a.y) || is_near_oopart(b.x, b.y);
                let has_master = a.effective_cognition() >= 150.0 || b.effective_cognition() >= 150.0;
                let scarcity_now = ((self.hungry_citizens as f32) / (self.agents.len().max(1) as f32)) >= 0.10
                    || self.season == 4;
                let mut near_closed_hub = (a.followers_ema >= 5.0 && Self::compute_enclose_bias(a) >= 0.22)
                    || (b.followers_ema >= 5.0 && Self::compute_enclose_bias(b) >= 0.22);
                let mut near_open_hub = (a.followers_ema >= 5.0 && Self::compute_enclose_bias(a) <= -0.15)
                    || (b.followers_ema >= 5.0 && Self::compute_enclose_bias(b) <= -0.15);
                if scarcity_now && !near_closed_hub {
                    for hub in &self.active_hubs[..self.active_hub_count as usize] {
                        if hub.enclose_bias >= 0.22
                            && (a.x.abs_diff(hub.x) + a.y.abs_diff(hub.y) <= 4
                                || b.x.abs_diff(hub.x) + b.y.abs_diff(hub.y) <= 4)
                        {
                            near_closed_hub = true;
                            break;
                        }
                    }
                }
                if !near_open_hub {
                    for ag_f in [a, b] {
                        if ag_f.follow_id != 0 && ag_f.follow_strength >= 0.25 {
                            if let Some(s) = self.ht_slot(ag_f.follow_id) {
                                let (_, _, _, eb) = Self::ht_decode_meta(self.agent_ht_meta[s]);
                                if eb <= -0.15 {
                                    near_open_hub = true;
                                    break;
                                }
                            }
                        }
                    }
                }
                // v2.9.0 Collect ALL matching topics into a stack array to eliminate rigid priority lock-in
                let mut cand_topics: [(u8, f64, f32); 12] = [(0, 0.0, 0.0); 12];
                let mut t_len = 0usize;
                let mut push_topic = |id: u8, urg: f64, w: f32| {
                    if t_len < 12 {
                        cand_topics[t_len] = (id, urg, w);
                        t_len += 1;
                    }
                };
                if oopart_near || has_master {
                    push_topic(1, 1.0, 1.55);
                }
                if a.health_state == 1
                    || a.health_state == 2
                    || b.health_state == 1
                    || b.health_state == 2
                    || ((a.health_state == 3 || a.role_tag == 9 || b.health_state == 3 || b.role_tag == 9)
                        && self.infected_count >= 6)
                {
                    let severe = a.health_state == 2 || b.health_state == 2;
                    push_topic(2, 1.0, if severe { 2.6 } else { 1.6 });
                }
                if weather_active {
                    let urg = if self.weather_kind == 2 || self.weather_kind == 3 { 1.0 } else { 0.0 };
                    push_topic(3, urg, if self.weather_kind == 3 { 2.6 } else { 1.45 });
                }
                if a.role_tag == 8
                    || b.role_tag == 8
                    || is_near_bridge(a.x, a.y)
                    || is_near_bridge(b.x, b.y)
                {
                    let urg = if self.bridges_collapsed_total > 0 { 1.0 } else { 0.0 };
                    push_topic(4, urg, 1.40);
                }
                if a.satiety < 0.38
                    || b.satiety < 0.38
                    || a.role_tag == 5
                    || a.role_tag == 6
                    || a.role_tag == 7
                    || b.role_tag == 5
                    || b.role_tag == 6
                    || b.role_tag == 7
                    || is_near_granary(a.x, a.y)
                    || is_near_granary(b.x, b.y)
                {
                    let hungry = a.satiety < 0.25 || b.satiety < 0.25;
                    push_topic(5, if hungry { 1.0 } else { 0.0 }, if hungry { 2.6 } else { 1.35 });
                }
                if bond_kind != 0 {
                    push_topic(6, 0.0, 1.45);
                }
                if a.rumor_strength > 0.16 || b.rumor_strength > 0.16 {
                    push_topic(7, 0.0, 1.30);
                }
                if night > 0.45 || a.state == 4 || b.state == 4 {
                    push_topic(8, 0.0, 1.25);
                }
                if near_open_hub {
                    push_topic(10, 1.0, 1.50);
                }
                if near_closed_hub && scarcity_now {
                    push_topic(11, 1.0, 1.70);
                }
                if (a.goal_kind != 0 && a.goal_kind != 4) || (b.goal_kind != 0 && b.goal_kind != 4) {
                    push_topic(12, 0.0, 1.35);
                }
                push_topic(9, 0.0, 1.00);

                let pair_hash = a.id.wrapping_mul(2_654_435_761)
                    ^ b.id.wrapping_mul(2_246_822_519)
                    ^ nonce.wrapping_mul(0x9E37_79B9);
                let mut total_w = 0.0_f32;
                for &(_, _, w) in &cand_topics[..t_len] {
                    total_w += w;
                }
                let mut pick_w = ((pair_hash >> 8) & 0xFFFF) as f32 / 65535.0 * total_w;
                let (mut topic, mut urgent, mut base_score) = cand_topics[0];
                for &(tid, turg, tw) in &cand_topics[..t_len] {
                    pick_w -= tw;
                    if pick_w <= 0.0 {
                        topic = tid;
                        urgent = turg;
                        base_score = tw;
                        break;
                    }
                }

                let involves_focus = ia == focus_idx || ib == focus_idx;
                let focus_bonus = if involves_focus {
                    if bond_kind != 0 {
                        1.65
                    } else if pair_d <= 2 {
                        1.05
                    } else {
                        0.45
                    }
                } else {
                    0.0
                };
                let proximity = (4 - pair_d.min(3)) as f32 * 0.20;
                let jitter = (pair_hash & 0xFFFF) as f32 / 65535.0;
                let score = base_score + proximity + focus_bonus + jitter * 2.1;
                if best.map(|x| score > x.0).unwrap_or(true) {
                    best = Some((score, ia, ib, topic, urgent, bond_kind));
                }
            }
        }

        if let Some((_, ia, ib, topic, urgent, bond_kind)) = best {
            let (ia, ib) = if ib == focus_idx { (ib, ia) } else { (ia, ib) };
            let a = &self.agents[ia];
            let b = &self.agents[ib];
            let agent_wy = |ag: &Agent| -> f64 {
                let ci = ag.y * n + ag.x;
                let water = self.water[ci];
                let lift = if water <= 0.68 {
                    (self.strata_matter[ci] * 0.55).min(1.8)
                } else {
                    0.0
                };
                (self.elevation[ci] as f64) * 5.2
                    + lift
                    + if self.struct_alive[ci] == 2 {
                        if self.bridge_closed[ci] == 1 { 1.04 } else { 0.80 }
                    } else {
                        0.10
                    }
            };

            self.overheard_packed[0] = 1.0;
            self.overheard_packed[1] = topic as f64;
            self.overheard_packed[2] = urgent;
            self.overheard_packed[3] = a.id as f64;
            self.overheard_packed[4] = a.fx as f64;
            self.overheard_packed[5] = a.fy as f64;
            self.overheard_packed[6] = agent_wy(a);
            self.overheard_packed[7] = a.age_years as f64;
            self.overheard_packed[8] = a.sex as f64;
            self.overheard_packed[9] = a.role_tag as f64;
            self.overheard_packed[10] = a.health_state as f64;
            self.overheard_packed[11] = a.satiety as f64;
            self.overheard_packed[12] = b.id as f64;
            self.overheard_packed[13] = b.fx as f64;
            self.overheard_packed[14] = b.fy as f64;
            self.overheard_packed[15] = agent_wy(b);
            self.overheard_packed[16] = b.age_years as f64;
            self.overheard_packed[17] = b.sex as f64;
            self.overheard_packed[18] = b.role_tag as f64;
            self.overheard_packed[19] = b.health_state as f64;
            self.overheard_packed[20] = b.satiety as f64;
            self.overheard_packed[21] = bond_kind as f64;
            self.overheard_packed[22] = self.weather_kind as f64;
            self.overheard_packed[23] = ((a.dna.dialect + b.dna.dialect) * 0.5) as f64;
        }
    }
}

fn write_u32_digits(mut v: u32, buf: &mut [u8; 10]) -> usize {
    if v == 0 {
        buf[0] = b'0';
        return 1;
    }
    let mut tmp = [0u8; 10];
    let mut len = 0usize;
    while v > 0 {
        tmp[len] = b'0' + (v % 10) as u8;
        v /= 10;
        len += 1;
    }
    for i in 0..len {
        buf[i] = tmp[len - 1 - i];
    }
    len
}

fn id_contains_digits(id: u32, needle: u32) -> bool {
    if needle == 0 {
        return true;
    }
    let mut id_buf = [0u8; 10];
    let mut n_buf = [0u8; 10];
    let id_len = write_u32_digits(id, &mut id_buf);
    let n_len = write_u32_digits(needle, &mut n_buf);
    if n_len > id_len {
        return false;
    }
    for start in 0..=(id_len - n_len) {
        if id_buf[start..start + n_len] == n_buf[..n_len] {
            return true;
        }
    }
    false
}
