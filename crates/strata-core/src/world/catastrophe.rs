use super::*;

impl StrataWorld {
    pub(super) fn trigger_sovereign_collapse(&mut self, cx: usize, cy: usize) {
        self.collapse_count = self.collapse_count.saturating_add(1);
        let roll = self.l1_rng.next_f64();
        let wet_flood = self.season == 1 || self.weather_kind == 2 || self.weather_kind == 3 || self.l1_humidity > 0.60;
        let kind = if (wet_flood && roll < 0.36) || (self.closed_bridges > 0 && roll < 0.22) {
            5 // great_flood
        } else if self.l1_miasma > 0.50 || roll < 0.33 {
            2 // miasma
        } else if roll < 0.66 {
            3 // fire
        } else if roll < 0.84 {
            1 // cascade
        } else {
            4 // subsidence
        };
        let scale_r = (self.n as f64) * 0.14 + self.l1_rng.range_f64(0.02, 0.08) * (self.n as f64);
        let (final_cx, final_cy, final_r) = if kind == 5 {
            let n = self.n;
            let mut chosen = None;
            let mut seen = 0u32;
            for i in 0..self.cells {
                if self.struct_alive[i] == 2 && self.bridge_closed[i] == 1 {
                    seen += 1;
                    if self.l1_rng.range_usize(0, seen as usize) == 0 {
                        chosen = Some((i % n, i / n));
                    }
                }
            }
            if chosen.is_none() {
                for i in 0..self.cells {
                    if self.water[i] > 0.68 {
                        seen += 1;
                        if self.l1_rng.range_usize(0, seen as usize) == 0 {
                            chosen = Some((i % n, i / n));
                        }
                    }
                }
            }
            let (fx, fy) = chosen.unwrap_or((cx, cy));
            (fx, fy, (scale_r * 1.15).max(5.0))
        } else {
            (cx, cy, scale_r.max(3.8))
        };

        self.catastrophe = Some(Catastrophe {
            kind,
            cx: final_cx,
            cy: final_cy,
            radius: final_r,
            ticks_left: 34,
            total_ticks: 34,
        });
        self.collapse_cooldown = (24 * self.ticks_per_season) as u32;

        // SRP v6.0 Strict OOV Isolation: SKIP_STATE = true (0-bit contamination!)
        let ep = (self.year as u64) * 4 + (self.season as u64);
        self.srp.record_event(ep, usize::MAX, true);
    }

    pub(super) fn step_catastrophe(&mut self) {
        let (kind, cx, cy, radius, ticks_left, total_ticks) = match self.catastrophe.as_mut() {
            Some(c) => {
                c.ticks_left = c.ticks_left.saturating_sub(1);
                (c.kind, c.cx, c.cy, c.radius, c.ticks_left, c.total_ticks)
            }
            None => return,
        };

        if ticks_left % 6 == 0 {
            let n = self.n;
            let wave_r = radius * (1.0 - (ticks_left as f64) / (total_ticks as f64)) + 1.2;
            let r_ceil = wave_r.ceil() as isize;
            let y0 = (cy as isize - r_ceil).max(0) as usize;
            let y1 = (cy as isize + r_ceil).min(n as isize - 1) as usize;
            let x0 = (cx as isize - r_ceil).max(0) as usize;
            let x1 = (cx as isize + r_ceil).min(n as isize - 1) as usize;

            for y in y0..=y1 {
                for x in x0..=x1 {
                    let d = (((x as f64 - cx as f64).powi(2)) + ((y as f64 - cy as f64).powi(2))).sqrt();
                    if d > wave_r {
                        continue;
                    }
                    let i = y * n + x;
                    let intensity = (1.0 - d / (radius + 1.2)).max(0.0);
                    let extra_scar = if kind == 5 && self.struct_alive[i] == 2 { 0.36 } else { 0.28 };
                    self.shared_scar[i] = (self.shared_scar[i] + (intensity as f32) * extra_scar).min(1.0);
                    self.forest[i] *= 0.65;
                    self.tile_food[i] *= if kind == 5 && self.near_river_land[i] == 1 { 0.20 } else { 0.45 };
                    self.granary_food[i] *= 0.35;
                    if self.struct_alive[i] != 0 {
                        let drop_m = if kind == 5 && self.struct_alive[i] == 2 {
                            let oop_res = if self.struct_craft[i] >= 0.25 && (self.struct_oopart_kind[i] & 0x7F) == 2 { 0.45 } else { 1.0 };
                            let shatter = intensity * (0.48 + (self.struct_b[i] as f64) * 0.45 - (self.struct_r[i] as f64) * 0.10) * oop_res;
                            self.struct_mass[i].min(shatter.max(0.11 * oop_res))
                        } else {
                            let mut shatter = intensity * (0.20 + (self.struct_b[i] as f64) * 0.42 - (self.struct_r[i] as f64) * 0.16);
                            if kind == 5 {
                                shatter *= if self.water[i] > 0.45 { 1.40 } else { 0.50 };
                            }
                            self.struct_mass[i].min(shatter.max(0.04))
                        };
                        self.struct_mass[i] -= drop_m;
                        self.strata_matter[i] += drop_m;
                        self.strata_trait_r[i] = self.strata_trait_r[i] * 0.5 + self.struct_r[i] * 0.5;
                        self.strata_trait_v[i] = self.strata_trait_v[i] * 0.5 + self.struct_v[i] * 0.5;
                        if self.struct_mass[i] <= 0.08 {
                            self.strata_matter[i] += self.struct_mass[i];
                            self.struct_mass[i] = 0.0;
                            if self.struct_craft[i] >= 0.25
                                && (self.struct_oopart_kind[i] & 0x7F) != 0
                                && (self.struct_oopart_kind[i] & 0x80) == 0
                            {
                                self.ooparts_lost_total = self.ooparts_lost_total.saturating_add(1);
                            }
                            self.struct_alive[i] = 0;
                            self.struct_bonds[i] = 0;
                            self.struct_bond_mask[i] = 0;
                            self.bridge_closed[i] = 0;
                            self.bridge_was_closed[i] = 0;
                            self.bridge_dist[i] = 255;
                            self.granary_food[i] = 0.0;
                            self.struct_craft[i] = 0.0;
                            self.struct_oopart_kind[i] = 0;
                        }
                    }
                }
            }
            self.sync_bridge_arches();
        }

        if ticks_left == 0 {
            // Structural Relief (Riverbed Theory): halve rigid L3 karma & macro tension!
            for i in 0..self.cells {
                self.karma_fear[i] *= 0.55;
                self.karma_scent[i] *= 0.50;
            }
            self.focus_bias_scent *= 0.50;
            self.focus_bias_fear *= 0.50;
            self.l1_tension = (self.l1_tension * 0.45).max(0.20);
            self.l1_miasma = (self.l1_miasma * 0.50).max(0.06);
            self.catastrophe = None;
        }
    }

}
