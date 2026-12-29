use super::*;

impl StrataWorld {
    /// Minimal User Intervention via Markspace BoundaryGuard (P40/P42 atomic).
    /// tool_id: 1 = 27s curiosity vortex, 2 = micro-spring, 3 = surface breeze.
    pub fn apply_minimal_intervention(&mut self, tool_id: u32, gx: usize, gy: usize) -> InterventionError {
        let in_bounds = gx < self.n && gy < self.n;
        let auth = self.guard.authorize_intervention(
            self.catastrophe.is_some(),
            self.pebble_budget,
            in_bounds,
            tool_id,
        );
        if auth != InterventionError::Ok {
            return auth; // P42 atomic refusal — zero side effects!
        }

        let rad: isize = if self.n >= 64 { 3 } else { 1 };
        match tool_id {
            1 => {
                self.vortices.push(Vortex {
                    x: gx,
                    y: gy,
                    ttl: 42,
                    max_ttl: 42,
                    strength: 0.60,
                });
                self.pebble_budget -= 1;
            }
            2 => {
                for dy in -rad..=rad {
                    for dx in -rad..=rad {
                        let nx = gx as isize + dx;
                        let ny = gy as isize + dy;
                        if nx < 0 || ny < 0 || nx >= self.n as isize || ny >= self.n as isize {
                            continue;
                        }
                        let dist = ((dx * dx + dy * dy) as f32).sqrt();
                        if dist <= rad as f32 + 0.5 {
                            let i = (ny as usize) * self.n + (nx as usize);
                            let boost = 0.28 * (1.0 - dist / (rad as f32 + 1.0));
                            self.fertility[i] = (self.fertility[i] + boost).min(1.0);
                        }
                    }
                }
                self.pebble_budget -= 1;
            }
            3 => {
                for dy in -rad..=rad {
                    for dx in -rad..=rad {
                        let nx = gx as isize + dx;
                        let ny = gy as isize + dy;
                        if nx < 0 || ny < 0 || nx >= self.n as isize || ny >= self.n as isize {
                            continue;
                        }
                        let i = (ny as usize) * self.n + (nx as usize);
                        // Weather surface traces only — CANNOT erase L3 internal karma!
                        self.shared_scar[i] *= 0.72;
                        self.trails[i] *= 0.80;
                    }
                }
                self.pebble_budget -= 1;
            }
            _ => return InterventionError::UnknownTool,
        }
        InterventionError::Ok
    }

    // =========================================================================
    // v0.5 Focused Citizen UZU Micro-Layer & Real-Time Unified Clock APIs
    // =========================================================================

    fn bind_focus_index(&mut self, idx: usize) -> u32 {
        let ag = &self.agents[idx];
        self.focused_agent_id = ag.id;
        self.focused_lineage_id = ag.lineage_id;
        self.focus_generation_hops = 0;
        self.focus_last_ancestor_cause = 0;
        self.focus_last_ancestor_age = 0.0;
        self.focus_last_ancestor_builds = 0;
        self.focus_last_ancestor_death_year = 0;
        self.focus_vortex_ttl = 0.0;
        self.focus_bias_scent = 0.0;
        self.focus_bias_fear = 0.0;
        self.focus_recent_events = 0;
        self.focus_counted_catastrophe_id = self.collapse_count;
        self.focus_memorials = [FocusMemorial::default(); MAX_FOCUS_MEMORIALS];
        self.focus_memorial_len = 0;
        self.focus_memorial_seq = 0;
        self.focus_memorial_packed.fill(0.0);
        let id = ag.id;
        self.sync_focus_packed();
        id
    }

    pub fn focus_nearest(&mut self, gx: f32, gy: f32) -> u32 {
        if self.agents.is_empty() {
            return 0;
        }
        let mut best_i = 0usize;
        let mut best_d2 = f32::MAX;
        for (i, ag) in self.agents.iter().enumerate() {
            let dx = ag.fx - gx;
            let dy = ag.fy - gy;
            let d2 = dx * dx + dy * dy;
            if d2 < best_d2 {
                best_d2 = d2;
                best_i = i;
            }
        }
        self.bind_focus_index(best_i)
    }

    pub fn focus_by_id(&mut self, agent_id: u32) -> u32 {
        if agent_id == 0 {
            return 0;
        }
        if let Some(idx) = self.agents.iter().position(|a| a.id == agent_id) {
            self.bind_focus_index(idx)
        } else {
            0
        }
    }

    pub fn lookup_agent_pos(&mut self, agent_id: u32) -> *const f32 {
        self.agent_pos_scratch.fill(0.0);
        if agent_id != 0 {
            if let Some(ag) = self.agents.iter().find(|a| a.id == agent_id) {
                let ci = ag.y * self.n + ag.x;
                let water = self.water[ci];
                let strata_lift = if water <= 0.68 {
                    (self.strata_matter[ci] as f32 * 0.55).min(1.8)
                } else {
                    0.0
                };
                let world_y = self.elevation[ci] * 5.2
                    + strata_lift
                    + if self.struct_alive[ci] == 2 {
                        if self.bridge_closed[ci] == 1 { 1.04 } else { 0.80 }
                    } else {
                        0.10
                    };
                self.agent_pos_scratch = [1.0, ag.fx, ag.fy, world_y];
            }
        }
        self.agent_pos_scratch.as_ptr()
    }

    /// Selects a vivid resident standing near emergent topology (bridges, courtyards, megastructures).
    /// Encourages sampling across distinct age cohorts and genders on repeated clicks.
    pub fn focus_pick_interesting(&mut self) -> u32 {
        if self.agents.is_empty() {
            return 0;
        }
        let cohort = |age: f32| -> u8 {
            if age < 15.0 { 0 } else if age < 30.0 { 1 } else if age < 55.0 { 2 } else { 3 }
        };
        self.focus_pick_nonce = self.focus_pick_nonce.wrapping_add(1);
        let nonce = self.focus_pick_nonce;
        let target_coh = (nonce & 3) as u8;
        let target_sex = ((nonce >> 2) & 1) as u8;
        let prev_info = self
            .agents
            .iter()
            .find(|a| a.id == self.focused_agent_id)
            .map(|a| (a.sex, cohort(a.age_years), a.x, a.y));

        let n = self.n;
        let mut best_i = 0usize;
        let mut best_score = -1e9f64;
        for (i, ag) in self.agents.iter().enumerate() {
            if ag.id == self.focused_agent_id && self.agents.len() > 1 {
                continue;
            }
            let ci = ag.y * n + ag.x;
            let topo = self.struct_topo[ci];
            let alive = self.struct_alive[ci];
            let mut score = (ag.structures_built as f64).min(20.0) * 0.18
                + (ag.dna.gen as f64) * 0.25
                + if ag.age_years >= 9.0 && ag.age_years <= 74.0 { 1.4 } else { 0.4 }
                + (self.trails[ci] as f64) * 0.45
                + (self.strata_matter[ci].min(2.0)) * 0.55
                - (self.occ_scratch[ci].saturating_sub(3) as f64) * 0.22;
            if cohort(ag.age_years) == target_coh { score += 3.2; }
            if ag.sex == target_sex { score += 2.4; }
            if let Some((p_sex, p_coh, px, py)) = prev_info {
                if ag.sex != p_sex { score += 1.3; }
                if cohort(ag.age_years) != p_coh { score += 1.5; }
                if ag.x.abs_diff(px) + ag.y.abs_diff(py) > 12 { score += 0.9; }
            }
            if alive == 2 { score += 1.5; }
            if topo == 3 { score += 1.8; }
            if topo == 1 { score += 1.6; }
            if topo == 2 { score += 1.1; }
            // Deterministic nonce-mixed tie-breaker so repeated clicks cycle across distinct neighborhoods & personas
            let mut h = ag.id.wrapping_mul(2_654_435_761)
                ^ (self.tick as u32).wrapping_mul(1_597_334_677)
                ^ self.focused_agent_id.wrapping_mul(2_246_822_519)
                ^ nonce.wrapping_mul(0x9E37_79B9);
            h ^= h >> 16;
            h = h.wrapping_mul(0x7FEB_352D);
            h ^= h >> 15;
            let jitter = ((h & 0xFFFF) as f64) / 65535.0;
            score += jitter * 6.5;
            if score > best_score {
                best_score = score;
                best_i = i;
            }
        }
        self.bind_focus_index(best_i)
    }

    pub fn focus_clear(&mut self) {
        self.focused_agent_id = 0;
        self.focused_lineage_id = 0;
        self.focus_generation_hops = 0;
        self.focus_last_ancestor_cause = 0;
        self.focus_last_ancestor_age = 0.0;
        self.focus_last_ancestor_builds = 0;
        self.focus_last_ancestor_death_year = 0;
        self.focus_vortex_ttl = 0.0;
        self.focus_bias_scent = 0.0;
        self.focus_bias_fear = 0.0;
        self.focus_recent_events = 0;
        self.focus_memorials = [FocusMemorial::default(); MAX_FOCUS_MEMORIALS];
        self.focus_memorial_len = 0;
        self.focus_memorial_seq = 0;
        self.focus_memorial_packed.fill(0.0);
        self.focus_packed.fill(0.0);
        self.overheard_packed.fill(0.0);
    }

    /// Matches WebGL2 computeAtmosphere() nightMix exactly (0.0 = midday, 1.0 = deep night).
    #[inline]
    pub fn night_factor(&self) -> f64 {
        let phase = ((self.day_seconds / 86_400.0) - 0.25).rem_euclid(1.0);
        let sun_elev = (phase * core::f64::consts::TAU).sin();
        (0.5 - sun_elev * 0.75).clamp(0.0, 1.0)
    }

    /// UZU L3 -> L2 Safety-Braked Voice Write-Back (clamped [-0.18, +0.18], blocked during Sovereign Catastrophe).
    pub fn focus_receive_voice(
        &mut self,
        valence: f32,
        arousal: f32,
        scent_delta: f32,
        fear_delta: f32,
    ) -> u32 {
        if self.focused_agent_id == 0 {
            return 1;
        }
        // Sovereign Catastrophe Lockout (P40): voice cannot pacify or override catastrophe behavior!
        if self.catastrophe.is_some() {
            self.focus_recent_events |= 1 << 7; // heard_voice (even while fleeing)
            self.sync_focus_packed();
            return 2;
        }

        let ds = scent_delta.clamp(-0.18, 0.18);
        let df = fear_delta.clamp(-0.18, 0.18);
        self.focus_bias_scent = (self.focus_bias_scent + ds).clamp(-0.18, 0.18);
        self.focus_bias_fear = (self.focus_bias_fear + df).clamp(-0.18, 0.18);
        // Trigger genuine UZU 27.0-second personal memory vortex
        self.focus_vortex_ttl = 27.0;
        self.focus_recent_events |= 1 << 7; // heard_voice

        // Seed a physical alley rumor wave from the focused resident (propagates via proximity & generations)
        self.rumor_seq = self.rumor_seq.wrapping_add(1);
        if self.rumor_seq == 0 {
            self.rumor_seq = 1;
        }
        let tone = (valence * 0.55 + (ds - df) * 2.5).clamp(-1.0, 1.0);
        let rid = self.rumor_seq;
        self.active_rumor_id = rid;
        self.active_rumor_tone = tone;
        self.active_rumor_seed_year = self.year;
        self.active_rumor_peak_carriers = 1;
        self.active_rumor_gen_span = 0;

        if let Some(ag) = self.agents.iter_mut().find(|a| a.id == self.focused_agent_id) {
            let v = valence.clamp(-1.0, 1.0) as f64;
            let ar = arousal.clamp(0.0, 1.0) as f64;
            // Subtle somatic ripple gated by L0 sensitivity (anti-Skinner box: cannot directly force mood!)
            ag.gut_tone = (ag.gut_tone + v * 0.06 * ag.dna.alpha_sens).clamp(-1.0, 1.0);
            ag.rumor_id = rid;
            ag.rumor_tone = tone;
            ag.rumor_strength = 0.88;
            if ar > 0.55 || df > 0.08 {
                ag.hesitate_ticks = ag.hesitate_ticks.max(2);
                ag.state = 2;
            }
        }
        self.active_rumor_carriers = self.agents.iter().filter(|a| a.rumor_strength > 0.10).count() as u32;
        self.sync_focus_packed();
        0
    }

    pub fn focus_clear_recent_events(&mut self) {
        self.focus_recent_events = 0;
        self.sync_focus_packed();
    }

    /// Real-time continuous simulation step (`1x` = 1.0 sim-sec per real-sec; `1 day/min` = 1440 sim-sec/sec).
    /// Links smoothly to the macro morphogenesis clock so time, aging, lighting, and 27s vortices stay unified.
    pub fn step_realtime(&mut self, dt_sim_sec: f64, dt_real_sec: f64) {
        let sim_dt = dt_sim_sec.clamp(0.0, 86_400.0);
        let real_dt = dt_real_sec.clamp(0.0, 2.0);
        if sim_dt <= 0.0 && real_dt <= 0.0 {
            return;
        }

        // 1. Advance continuous real-world calendar clock
        self.day_seconds += sim_dt;
        while self.day_seconds >= 86_400.0 {
            self.day_seconds -= 86_400.0;
            self.day_of_year += 1;
            if self.day_of_year > 365 {
                self.day_of_year = 1;
                self.year += 1;
            }
            self.season = (((self.day_of_year - 1) * 4) / 365 + 1).clamp(1, 4);
        }

        // 2. Age citizens continuously & decay UZU L3 personal bias (half-life ~4 days, tau = 138h)
        let d_years = (sim_dt / SIM_SECONDS_PER_YEAR) as f32;
        let bias_decay = (-sim_dt / (138.0 * 3600.0)).exp() as f32;
        self.focus_bias_scent *= bias_decay;
        self.focus_bias_fear *= bias_decay;

        // 3. Genuine 27.0-second UZU personal memory vortex countdown
        let mut vortex_just_evaporated = false;
        if self.focus_vortex_ttl > 0.0 {
            let prev = self.focus_vortex_ttl;
            self.focus_vortex_ttl = (self.focus_vortex_ttl - real_dt as f32).max(0.0);
            if prev > 0.0 && self.focus_vortex_ttl == 0.0 {
                vortex_just_evaporated = true;
                self.focus_recent_events |= 1 << 8; // vortex_evaporated
            }
        }

        // 4. Smooth human-pace locomotion (slower nocturnal rhythm around hearths unless in catastrophe)
        let night = self.night_factor();
        let in_cat = self.catastrophe.is_some();
        let speed_ratio = if real_dt > 1e-6 { (sim_dt / real_dt).max(1.0) } else { 1.0 };
        let night_pace = if in_cat { 1.0 } else { 1.0 - 0.35 * night };
        let visual_tiles_per_sec = (0.58 * night_pace * (1.0 + speed_ratio.ln() * 0.45)).min(2.8) as f32;
        let phase_inc = visual_tiles_per_sec * (real_dt as f32);
        let n = self.n;
        let dirs: [(isize, isize); 5] = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)];
        let focused_id = self.focused_agent_id;
        let f_scent = self.focus_bias_scent as f64;
        let f_fear = self.focus_bias_fear as f64;
        let mut any_moved = false;

        for a_idx in 0..self.agents.len() {
            let is_focused = self.agents[a_idx].id == focused_id && focused_id != 0;
            self.agents[a_idx].age_years += d_years;

            if is_focused && vortex_just_evaporated {
                self.agents[a_idx].hesitate_ticks = 3;
                self.agents[a_idx].state = 2;
            }

            // Continuous sub-tile glide toward target tile
            let tx = self.agents[a_idx].target_x as f32;
            let ty = self.agents[a_idx].target_y as f32;
            let lerp = (phase_inc * 2.4).clamp(0.02, 0.65);
            self.agents[a_idx].fx += (tx - self.agents[a_idx].fx) * lerp;
            self.agents[a_idx].fy += (ty - self.agents[a_idx].fy) * lerp;
            self.agents[a_idx].walk_phase += phase_inc;

            if self.agents[a_idx].walk_phase < 1.0 {
                continue;
            }
            self.agents[a_idx].walk_phase -= 1.0;
            any_moved = true;

            let ax = self.agents[a_idx].target_x;
            let ay = self.agents[a_idx].target_y;
            self.agents[a_idx].x = ax;
            self.agents[a_idx].y = ay;
            let cur_idx = ay * n + ax;

            if self.agents[a_idx].hesitate_ticks > 0 {
                self.agents[a_idx].hesitate_ticks -= 1;
                self.agents[a_idx].state = 2;
                continue;
            }

            // Bidirectional homeostatic L1 somatic drift in real-time
            if is_focused {
                let occ = self.occ_scratch[cur_idx] as f64;
                let local_crowd = self.occ_scratch[cur_idx].saturating_sub(2) as f64;
                let local_scar = self.shared_scar[cur_idx] as f64;
                let topo = self.struct_topo[cur_idx];
                let alive = self.struct_alive[cur_idx];
                let forest_v = self.forest[cur_idx];
                let fert_v = self.fertility[cur_idx];
                let gn = self.l1_rng.gauss() * 0.032;
                let ag = &mut self.agents[a_idx];
                let crowd_pref = ag.dna.crowd_pref;
                let g_scar = ag.dna.g_scar;
                let s_crowd_wx = (0.25 - crowd_pref).max(0.0) * local_crowd.min(6.0) * 0.028
                    + if crowd_pref > 0.20 && occ <= 1.0 { 0.008 } else { 0.0 }
                    + if self.weather_kind == 3 && alive == 0 && topo != 1 { 0.026 * (self.weather_intensity as f64) } else if self.weather_kind == 2 && alive == 0 && topo != 1 { 0.007 * (self.weather_intensity as f64) } else { 0.0 };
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
                ag.gut_tone = (ag.gut_tone * (-ag.dna.lambda_rec * 0.27).exp()
                    + ag.dna.alpha_sens * gn
                    + (comfort - stress) * 0.15)
                    .clamp(-1.0, 1.0);
            }

            // v2.9.0 Purposeful errand destination & bridge anti-trapping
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
            let on_bridge_now = self.struct_alive[cur_idx] == 2;
            let rev_dir = opposite_dir(last_dir);

            // Pick next adjacent tile using lightweight pymdp gradient + goal steering + nocturnal hearth shelter pull
            let g_scar = self.agents[a_idx].dna.g_scar;
            let gut_tone = self.agents[a_idx].gut_tone;
            let niche = self.agents[a_idx].dna.niche;
            let gamma = (1.85 * (0.42 * gut_tone).exp()).clamp(0.75, 4.2);
            let mut logits = [-1e9f64; 5];
            let mut max_logit = -1e9f64;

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
                    if logits[d] > max_logit { max_logit = logits[d]; }
                    continue;
                }
                let topo = self.struct_topo[ni];
                let rain_like = (self.weather_kind == 2 || self.weather_kind == 3) && self.weather_intensity > 0.25;
                let night_pull = if night > 0.45 && !in_cat {
                    if topo == 1 {
                        1.05 * night
                    } else if alive == 1 {
                        0.85 * night
                    } else if topo == 2 {
                        0.40 * night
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
                            1.50
                        } else if d_new > d_cur {
                            -0.45
                        } else {
                            0.0
                        }
                    }
                } else {
                    0.0
                };
                let place_bonus = if alive == 2 {
                    if on_bridge_now { 0.0 } else { 0.35 }
                } else if topo == 1 {
                    0.35
                } else if topo == 2 {
                    0.38
                } else {
                    0.0
                };
                let mut val = niche[0] * (self.fertility[ni] as f64) * 1.6
                    + niche[1] * (self.strata_matter[ni].min(3.0) * 0.9 + (self.shared_scar[ni] as f64) * 1.1)
                    + niche[2] * (self.trails[ni] as f64) * 1.6
                    - 1.45 * g_scar * (self.shared_scar[ni] as f64)
                    + place_bonus
                    + bridge_flow
                    + inertia
                    + goal_steer
                    + night_pull;
                let mut scent = self.karma_scent[ni] as f64;
                let mut fear = self.karma_fear[ni] as f64;
                if is_focused {
                    scent = (scent + f_scent).clamp(0.0, 1.0);
                    fear = (fear + f_fear).clamp(0.0, 1.0);
                }
                val = gamma * val + 0.85 * (scent - 1.1 * g_scar.max(0.1) * fear);
                logits[d] = val;
                if val > max_logit { max_logit = val; }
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
            let nx = (ax as isize + dirs[chosen].0) as usize;
            let ny = (ay as isize + dirs[chosen].1) as usize;
            let ni = ny * n + nx;
            self.agents[a_idx].target_x = nx;
            self.agents[a_idx].target_y = ny;
            if chosen != 0 {
                self.agents[a_idx].last_dir = chosen as u8;
            }
            let alive_n = self.struct_alive[ni];
            let topo_n = self.struct_topo[ni];
            let staying_hearth = night > 0.45 && !in_cat && nx == ax && ny == ay && (alive_n == 1 || topo_n == 1);
            self.agents[a_idx].state = if in_cat {
                3
            } else if staying_hearth {
                4
            } else {
                0
            };
            if nx != ax || ny != ay {
                self.trails[ni] = (self.trails[ni] + 0.008).min(1.0);
            }

            if is_focused {
                if alive_n == 2 { self.focus_recent_events |= 1 << 1; }
                if topo_n == 1 { self.focus_recent_events |= 1 << 2; }
                if topo_n == 2 { self.focus_recent_events |= 1 << 3; }
                if topo_n == 3 { self.focus_recent_events |= 1 << 4; }
                if self.shared_scar[cur_idx] > 0.42 && g_scar > 0.25 {
                    self.focus_recent_events |= 1 << 5;
                }
                if staying_hearth {
                    self.focus_recent_events |= 1 << 11; // resting_hearth
                }
                if (self.weather_kind == 2 || self.weather_kind == 3) && self.weather_intensity > 0.30 && alive_n == 1 {
                    self.focus_recent_events |= 1 << 13; // sheltered_rain
                }
            }
        }

        if any_moved {
            self.occ_scratch.fill(0);
            for ag in &self.agents {
                self.occ_scratch[ag.y * n + ag.x] = self.occ_scratch[ag.y * n + ag.x].saturating_add(1);
            }
            self.step_rumor_contagion(night, false);
            self.step_social_bonds(night, false);
        }

        // 5. Bridge accumulated real-time seconds seamlessly into macro morphogenesis ticks
        let secs_per_macro_tick = SIM_SECONDS_PER_YEAR / ((self.ticks_per_season * 4) as f64);
        self.realtime_macro_accum += sim_dt;
        let mut macro_steps = 0u32;
        while self.realtime_macro_accum >= secs_per_macro_tick && macro_steps < 4 {
            self.realtime_macro_accum -= secs_per_macro_tick;
            self.step_macro_preserve_clock();
            macro_steps += 1;
        }

        self.sync_render_buffers();
    }

}
