use super::*;

impl StrataWorld {
    /// v2.4 Physical epidemic contagion, nutrition coupling, and weak strain-biased immunity.
    /// Zero per-tick heap allocations; Pass 2 skips entirely when `cur_infected == 0`.
    pub(super) fn step_disease(&mut self) {
        let n = self.n;
        let focused_id = self.focused_agent_id;
        for v in &mut self.tile_miasma_sick {
            *v *= 0.85;
            if *v < 0.01 {
                *v = 0.0;
            }
        }
        self.sick_cell_count.fill(0);

        let mut cur_infected = 0u32;
        let mut hungry_now = 0usize;
        let mut hub_health_changed = false;
        for ag in &mut self.agents {
            if ag.satiety < 0.32 {
                hungry_now += 1;
            }
            let ci = ag.y * n + ag.x;
            match ag.health_state {
                1 => {
                    cur_infected += 1;
                    self.sick_cell_count[ci] = self.sick_cell_count[ci].saturating_add(1);
                    ag.disease_ticks = ag.disease_ticks.saturating_add(1);
                    if ag.disease_ticks >= 5 {
                        ag.health_state = 2;
                        ag.disease_ticks = 0;
                        hub_health_changed = true;
                        if focused_id != 0 && ag.id == focused_id {
                            self.focus_recent_events |= 1 << 17; // fever_onset
                        }
                    }
                }
                2 => {
                    cur_infected += 1;
                    self.sick_cell_count[ci] = self.sick_cell_count[ci].saturating_add(1);
                    self.tile_miasma_sick[ci] = (self.tile_miasma_sick[ci] + 0.36).min(1.0);
                    let e_drain = 0.012 + if ag.satiety < 0.35 { 0.008 } else { 0.0 };
                    ag.energy = (ag.energy - e_drain).max(0.0);
                    ag.disease_ticks = ag.disease_ticks.saturating_add(1);
                    let dur = if ag.satiety > 0.65 { 15u16 } else { 22u16 };
                    if ag.disease_ticks >= dur {
                        ag.health_state = 3;
                        ag.disease_ticks = 0;
                        hub_health_changed = true;
                        ag.acquired_immunity = (ag.acquired_immunity + 0.85).min(0.95);
                        ag.strain_seen = self.active_strain_id;
                        if focused_id != 0 && ag.id == focused_id {
                            self.focus_recent_events |= 1 << 18; // recovered_fever
                        }
                    }
                }
                3 => {
                    ag.disease_ticks = ag.disease_ticks.saturating_add(1);
                    if ag.disease_ticks >= 8 {
                        ag.health_state = 0;
                        ag.disease_ticks = 0;
                    }
                }
                _ => {}
            }
        }

        let pop_len = self.agents.len().max(1);
        if cur_infected == 0 {
            self.epidemic_wave_counted = false;
            self.epidemic_cooldown = self.epidemic_cooldown.saturating_sub(1);
            // Physical outbreak spark: crowded damp riverbank or hungry post-disaster district
            if self.epidemic_cooldown == 0 && self.year >= 8 {
                let hungry_frac = (hungry_now as f64) / (pop_len as f64);
                let damp = self.l1_humidity > 0.58 || self.weather_kind == 2 || self.weather_kind == 3;
                let recent_disaster = self.catastrophe.is_some()
                    || self.collapse_cooldown > (30 * self.ticks_per_season) as u32;
                let p_spark = 0.00055
                    + hungry_frac * 0.0035
                    + if damp { 0.0007 } else { 0.0 }
                    + if recent_disaster { 0.0025 } else { 0.0 };
                if self.l1_rng.next_f64() < p_spark {
                    self.active_strain_id = self.active_strain_id.wrapping_add(1).max(1);
                    let mut best_score = -1i32;
                    let mut epic_x = n / 2;
                    let mut epic_y = n / 2;
                    for ag in &self.agents {
                        let ci = ag.y * n + ag.x;
                        let score = (self.occ_scratch[ci] as i32) * 3
                            + if ag.satiety < 0.65 { 4 } else { 0 }
                            + if self.near_river_land[ci] == 1 { 2 } else { 0 };
                        if score > best_score {
                            best_score = score;
                            epic_x = ag.x;
                            epic_y = ag.y;
                        }
                    }
                    let mut seeded = 0u32;
                    for ag in &mut self.agents {
                        if seeded >= 8 {
                            break;
                        }
                        if ag.health_state == 0 && ag.x.abs_diff(epic_x) + ag.y.abs_diff(epic_y) <= 4 {
                            ag.health_state = 1;
                            ag.disease_ticks = 0;
                            seeded += 1;
                        }
                    }
                    self.tile_miasma_sick[epic_y * n + epic_x] = 0.55;
                    self.epidemic_cooldown = (self.ticks_per_season * 10) as u32;
                    cur_infected = seeded;
                }
            }
        }

        // Pass 2: Spatial contagion across 3x3 neighborhood (skips entirely when no active carriers)
        if cur_infected > 0 {
            let strain_id = self.active_strain_id;
            for a_idx in 0..self.agents.len() {
                if self.agents[a_idx].health_state != 0 {
                    continue;
                }
                let ax = self.agents[a_idx].x;
                let ay = self.agents[a_idx].y;
                let ci = ay * n + ax;
                let mut local_sick = 0u32;
                for dy in -1isize..=1 {
                    let ny = ay as isize + dy;
                    if ny < 0 || ny >= n as isize {
                        continue;
                    }
                    let row = (ny as usize) * n;
                    for dx in -1isize..=1 {
                        let nx = ax as isize + dx;
                        if nx >= 0 && nx < n as isize {
                            local_sick += self.sick_cell_count[row + (nx as usize)] as u32;
                        }
                    }
                }
                let miasma = self.tile_miasma_sick[ci];
                if local_sick == 0 && miasma < 0.05 {
                    continue;
                }
                let is_focused = focused_id != 0 && self.agents[a_idx].id == focused_id;
                if is_focused && local_sick > 0 {
                    self.focus_recent_events |= 1 << 19; // saw_sick_neighbors
                }
                let ag = &self.agents[a_idx];
                if ag.strain_seen == strain_id && ag.acquired_immunity >= 0.25 {
                    continue;
                }
                let eff_imm = if ag.strain_seen == strain_id && ag.acquired_immunity > 0.10 {
                    (ag.dna.immunity_base * 0.20 + ag.acquired_immunity * 0.94).clamp(0.10, 0.98) as f64
                } else {
                    (ag.dna.immunity_base * 0.45 + ag.acquired_immunity * 0.30).clamp(0.05, 0.72) as f64
                };
                let nut_fac = if ag.satiety < 0.35 {
                    1.65
                } else if ag.satiety > 0.72 {
                    0.78
                } else {
                    1.0
                };
                let age_fac = if ag.age_years < 10.0 || ag.age_years > 58.0 { 1.25 } else { 1.0 };
                let p_inf = (((local_sick as f64) * 0.064 + (miasma as f64) * 0.045)
                    * (1.0 - eff_imm)
                    * nut_fac
                    * age_fac)
                    .min(0.38);
                if self.l1_rng.next_f64() < p_inf {
                    self.agents[a_idx].health_state = 1;
                    self.agents[a_idx].disease_ticks = 0;
                    cur_infected = cur_infected.saturating_add(1);
                }
            }
        }
        if !self.epidemic_wave_counted && (cur_infected as usize) * 100 >= pop_len * 3 {
            self.epidemic_wave_counted = true;
            self.epidemic_waves_total = self.epidemic_waves_total.saturating_add(1);
            self.epidemic_cooldown = (self.ticks_per_season * 28) as u32;
        }
        self.infected_count = cur_infected;
        if hub_health_changed {
            self.rebuild_follow_caches();
        }
    }

}
