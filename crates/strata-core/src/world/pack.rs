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
        for (idx, ag) in self.agents.iter().enumerate() {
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
        if self.focused_agent_id == 0 {
            return;
        }
        let ag = match self.agents.iter().find(|a| a.id == self.focused_agent_id) {
            Some(a) => a,
            None => return,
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
    }
}
