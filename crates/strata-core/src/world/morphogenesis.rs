use super::*;

impl StrataWorld {
    /// P42 Atomic Check-Before-Mutate Conserved Matter Deposition (exact f64 conservation).
    pub(super) fn deposit_conserved_morphogenesis(
        &mut self,
        ci: usize,
        g: [f64; 6],
        g_scar: f64,
        gen_id: u32,
        gut_tone: f64,
        dialect: f32,
        zeit: [f32; SRP_D],
    ) -> bool {
        let need_mass = 0.24_f64;
        let from_strata = self.strata_matter[ci].min(need_mass * 0.70);
        let rem = need_mass - from_strata;
        let from_soil = (self.soil_matter[ci] - 0.15).max(0.0).min(rem);
        let drawn = from_strata + from_soil;
        if drawn < 0.05 {
            return false; // P42 atomic refusal BEFORE mutating any reservoir!
        }

        self.strata_matter[ci] -= from_strata;
        self.soil_matter[ci] -= from_soil;

        let pb = self.planet_arch_bias;
        let relic = if from_strata > 0.01 { 0.30 } else { 0.0 };
        let mut v = (g[0] * (1.0 - relic) + (self.strata_trait_v[ci] as f64) * relic + (zeit[0] as f64) * 0.14 + pb[0] * 0.35).clamp(0.04, 0.98);
        let mut p = (g[1] + (zeit[1] as f64) * 0.14 + gut_tone * 0.10 + pb[1] * 0.35).clamp(0.04, 0.98);
        let mut m = (g[2] + (zeit[2] as f64) * 0.14 + (self.fertility[ci] as f64) * 0.14 + pb[2] * 0.35).clamp(0.04, 0.98);
        let mut r = (g[3] * (1.0 - relic) + (self.strata_trait_r[ci] as f64) * relic + (zeit[3] as f64) * 0.14 + (self.karma_fear[ci] as f64) * 0.10 + pb[3] * 0.35).clamp(0.04, 0.98);
        let mut c = (g[4] + (zeit[4] as f64) * 0.14 + (self.trails[ci] as f64) * 0.22 + pb[4] * 0.35).clamp(0.04, 0.98);
        let mut b = (g[5] + (zeit[5] as f64) * 0.12 + v * 0.16 - p * 0.12 + pb[5] * 0.30).clamp(0.04, 0.98);

        let sum = v + p + m + r + c + b;
        if sum > 3.15 {
            let s = 3.15 / sum;
            v *= s; p *= s; m *= s; r *= s; c *= s; b *= s;
        }

        if self.struct_alive[ci] == 0 {
            self.forest[ci] = 0.0; // Clear woodland timber when placing foundation
            self.struct_alive[ci] = 1;
            self.struct_mass[ci] = drawn;
            self.struct_energy[ci] = 0.55;
            self.struct_v[ci] = v as f32;
            self.struct_p[ci] = p as f32;
            self.struct_m[ci] = m as f32;
            self.struct_r[ci] = r as f32;
            self.struct_c[ci] = c as f32;
            self.struct_b[ci] = b as f32;
            self.struct_g_scar[ci] = g_scar as f32;
            self.struct_dialect[ci] = dialect.clamp(-1.0, 1.0);
            self.struct_bonds[ci] = 0;
            self.struct_bond_mask[ci] = 0;
            self.struct_gen[ci] = gen_id;
        } else {
            let ex_m = self.struct_mass[ci];
            let w = (drawn / (ex_m + drawn)) as f32;
            let iw = 1.0 - w;
            self.struct_v[ci] = (self.struct_v[ci] * iw + (v as f32) * w).clamp(0.04, 0.98);
            self.struct_p[ci] = (self.struct_p[ci] * iw + (p as f32) * w).clamp(0.04, 0.98);
            self.struct_m[ci] = (self.struct_m[ci] * iw + (m as f32) * w).clamp(0.04, 0.98);
            self.struct_r[ci] = (self.struct_r[ci] * iw + (r as f32) * w).clamp(0.04, 0.98);
            self.struct_c[ci] = (self.struct_c[ci] * iw + (c as f32) * w).clamp(0.04, 0.98);
            self.struct_b[ci] = (self.struct_b[ci] * iw + (b as f32) * w).clamp(0.04, 0.98);
            self.struct_mass[ci] = ex_m + drawn;
            self.struct_energy[ci] = (self.struct_energy[ci] + 0.32).min(1.6);
            self.struct_g_scar[ci] = self.struct_g_scar[ci] * iw + (g_scar as f32) * w;
            self.struct_dialect[ci] = (self.struct_dialect[ci] * iw + dialect * w).clamp(-1.0, 1.0);
            self.struct_gen[ci] = self.struct_gen[ci].max(gen_id);
        }
        true
    }

    pub(super) fn step_morphogenetic_cellular_layer(&mut self) {
        self.sync_bridge_arches();

        let n = self.n;
        let n_dirs: [(isize, isize, u8, u8); 4] = [(1, 0, 1, 2), (-1, 0, 2, 1), (0, 1, 4, 8), (0, -1, 8, 4)];
        let hum_shift = (self.l1_humidity as f32 - 0.5) * 0.16;
        let in_cat = self.catastrophe.is_some();
        let w_kind = self.weather_kind;
        let w_int = self.weather_intensity;
        let rain_wash = if w_kind == 2 || w_kind == 3 { 1.0 - 0.004 * w_int } else { 1.0 };
        let rain_fert = if w_kind == 2 || w_kind == 3 { 0.004 * w_int } else { 0.0 };
        let forest_growth = match w_kind {
            2 | 3 => 0.008,
            1 => 0.004,
            4 => 0.001,
            _ => 0.002,
        };

        let seed_f = (self.seed & 0xFFFF) as f32 * 0.013;
        let max_bridges: u32 = if n >= 96 { 5 } else { 3 };
        let spacing_r: isize = if n >= 96 { 15 } else { 7 };
        let granary_r: isize = if n >= 96 { 10 } else { 6 };
        let harsh_winter = self.season == 4 && (self.l1_humidity > 0.72 || self.l1_humidity < 0.28);
        let harvest_mul: f32 = (if in_cat { 0.42 } else { 1.0 })
            * (if w_kind == 3 { 0.62 } else { 1.0 })
            * (if harsh_winter { 0.55 } else { 1.0 });
        // v2.9.0 ~33-year urban boom/ebb cycle for visible 10-year skyline shifts
        let era_boom = ((self.year as f64) * 0.19 + self.planet_mineral_shift * 3.1).sin();
        let boom01 = (0.5 + 0.5 * era_boom).clamp(0.0, 1.0);
        let boom01_f32 = boom01 as f32;

        // Mark tiles tended by capable caretakers (visionaries or bright minds, cog >= 122)
        self.craft_tended_scratch.fill(0);
        for ag in &self.agents {
            if ag.health_state != 2 && ag.effective_cognition() >= 122.0 {
                let y0 = (ag.y as isize - 2).max(0) as usize;
                let y1 = (ag.y as isize + 2).min(n as isize - 1) as usize;
                let x0 = (ag.x as isize - 2).max(0) as usize;
                let x1 = (ag.x as isize + 2).min(n as isize - 1) as usize;
                for ty in y0..=y1 {
                    for tx in x0..=x1 {
                        self.craft_tended_scratch[ty * n + tx] = 1;
                    }
                }
            }
        }

        let mut total_stress = 0.0f64;
        let mut struct_count = 0usize;
        let mut hottest_cell = 0usize;
        let mut hottest_val = 0.0f64;

        for y in 0..n {
            for x in 0..n {
                let i = y * n + x;
                let alive = self.struct_alive[i];

                // v2.9.0 Soil fatigue rises under dense long-term building (alive==1, bonds>=3) and recovers while fallow
                if alive == 1 && self.struct_bonds[i] >= 3 {
                    let rate = 0.0022 + (1.0 - boom01_f32) * 0.0014;
                    self.soil_fatigue[i] = (self.soil_fatigue[i] + rate).min(1.0);
                } else {
                    let rec = if alive == 0 {
                        if self.forest[i] > 0.25 { 0.0045 } else { 0.0030 }
                    } else {
                        0.0008
                    };
                    self.soil_fatigue[i] = (self.soil_fatigue[i] - rec).max(0.0);
                }

                let trail_pres = if alive != 0 {
                    0.9962 + self.struct_c[i] * 0.0026 + self.struct_r[i] * 0.0007
                } else {
                    0.990
                };
                self.trails[i] *= trail_pres;

                let scar_dec = if alive != 0 {
                    0.9935 + self.struct_r[i] * 0.0028
                } else {
                    0.992
                };
                self.shared_scar[i] *= scar_dec * rain_wash;
                self.tile_rumor[i] *= 0.988;

                let fatigue_pen = if alive == 2 { 0.0 } else { self.soil_fatigue[i] * 0.24 };
                let base_fert = (0.26 + self.water[i] * 0.60 + hum_shift - fatigue_pen).clamp(0.06, 1.0);
                self.fertility[i] = (self.fertility[i] + (base_fert - self.fertility[i]) * 0.014 + rain_fert).min(1.0);

                if alive == 0 {
                    // v0.3 Enclosed Courtyard Topology: empty land cell surrounded by 3-4 structures becomes a Sanctuary Plaza!
                    if self.water[i] <= 0.68 {
                        let mut wall_n = 0u8;
                        let mut forest_nb = false;
                        for &(dx, dy, _, _) in &n_dirs {
                            let nx_i = x as isize + dx;
                            let ny_i = y as isize + dy;
                            if nx_i >= 0 && ny_i >= 0 && nx_i < n as isize && ny_i < n as isize {
                                let ni = (ny_i as usize) * n + (nx_i as usize);
                                if self.struct_alive[ni] != 0 {
                                    wall_n += 1;
                                } else if self.forest[ni] > 0.45 {
                                    forest_nb = true;
                                }
                            }
                        }
                        if wall_n >= 3 {
                            self.struct_topo[i] = 1; // Enclosed Courtyard!
                            // Microclimate sanctuary law: actively cleanses scars & nurtures oasis fertility!
                            self.shared_scar[i] *= 0.94;
                            self.fertility[i] = (self.fertility[i] + 0.008).min(1.0);
                        } else {
                            self.struct_topo[i] = 0;
                        }

                        // Living woodland ecology (biome-gated natural groves, decoupled from mineral f64 mass!)
                        if self.water[i] <= 0.65 {
                            let grove_wave = (x as f32 * 0.21 + seed_f).sin() * (y as f32 * 0.19 - seed_f).cos() + 0.5;
                            if self.trails[i] > 0.28 {
                                self.forest[i] *= 0.965;
                            } else if self.shared_scar[i] >= 0.38 {
                                self.forest[i] *= 0.985;
                            } else if self.struct_topo[i] == 1 && self.fertility[i] > 0.52 {
                                self.forest[i] = (self.forest[i] + forest_growth * 0.45 * self.fertility[i]).min(0.36);
                            } else if (grove_wave > 0.56 && self.fertility[i] > 0.42)
                                || (forest_nb && grove_wave > 0.42 && self.fertility[i] > 0.48)
                            {
                                let seed_boost = if forest_nb { 0.002 } else { 0.0 };
                                let cap = ((grove_wave - 0.36) * 1.45).clamp(0.0, 0.95);
                                self.forest[i] = (self.forest[i] + forest_growth * self.fertility[i] + seed_boost).min(cap);
                            } else {
                                self.forest[i] *= 0.992;
                            }
                        } else {
                            self.forest[i] = 0.0;
                        }

                        // v2.3.1 Calibrated seasonal organic food regrowth (strictly decoupled from mineral f64 mass)
                        let scar_pen = (1.0 - self.shared_scar[i] * 1.15).clamp(0.15, 1.0);
                        let (f_kind, f_cap, f_regen) = if self.struct_topo[i] == 1 {
                            let s_mul = match self.season { 1 => 0.95, 2 => 1.15, 3 => 1.25, _ => 0.30 };
                            (3u8, ((0.52 + self.fertility[i] * 0.78) * s_mul * harvest_mul * scar_pen).clamp(0.0, 1.38), 0.055_f32)
                        } else if self.forest[i] >= 0.24 {
                            let s_mul = match self.season { 1 => 0.85, 2 => 1.05, 3 => 1.28, _ => 0.20 };
                            (2u8, ((0.40 + self.forest[i] * 0.82) * s_mul * harvest_mul * scar_pen).clamp(0.0, 1.28), 0.045_f32)
                        } else if self.near_river_land[i] == 1 {
                            let s_mul = match self.season { 1 => 1.12, 2 => 1.08, 3 => 0.92, _ => 0.25 };
                            (1u8, ((0.44 + self.fertility[i] * 0.72) * s_mul * harvest_mul * scar_pen).clamp(0.0, 1.24), 0.048_f32)
                        } else {
                            let s_mul = if self.season == 4 { 0.22 } else { 1.0 };
                            (0u8, (0.38 * self.fertility[i] * s_mul * harvest_mul * scar_pen).clamp(0.0, 0.44), 0.024_f32)
                        };
                        self.tile_food_kind[i] = f_kind;
                        if self.tile_food[i] < f_cap {
                            self.tile_food[i] = (self.tile_food[i] + f_regen * (f_cap - self.tile_food[i])).min(f_cap);
                        } else {
                            let fall_rate = if self.season == 4 { 0.968 } else { 0.988 };
                            self.tile_food[i] = (self.tile_food[i] * fall_rate).max(f_cap);
                        }
                    } else {
                        self.struct_topo[i] = 0;
                        self.forest[i] = 0.0;
                        self.tile_food[i] = 0.0;
                        self.tile_food_kind[i] = 0;
                        self.granary_food[i] = 0.0;
                        self.struct_craft[i] = 0.0;
                        self.struct_oopart_kind[i] = 0;
                    }
                    continue;
                }
                struct_count += 1;

                let sv = self.struct_v[i];
                let sp = self.struct_p[i];
                let sm = self.struct_m[i];
                let sr = self.struct_r[i];
                let sc = self.struct_c[i];
                let sb = self.struct_b[i];
                let sd = self.struct_dialect[i];

                let mut bonds = 0u8;
                let mut mask = 0u8;

                for &(dx, dy, bit, _) in &n_dirs {
                    let nx_i = x as isize + dx;
                    let ny_i = y as isize + dy;
                    if nx_i < 0 || ny_i < 0 || nx_i >= n as isize || ny_i >= n as isize {
                        continue;
                    }
                    let ni = (ny_i as usize) * n + (nx_i as usize);
                    let nb_alive = self.struct_alive[ni];
                    if nb_alive != 0 {
                        let compat = 1.0 - (sv - self.struct_v[ni]).abs() * 0.35 - (sr - self.struct_r[ni]).abs() * 0.35;
                        let bridge_link = alive == 2 || nb_alive == 2;
                        if bridge_link || (sc + self.struct_c[ni]) * 0.5 + compat * 0.25 > 0.52 {
                            bonds += 1;
                            mask |= bit;

                            // v0.3 Express Corridor accelerates vascular energy piping 2.6x!
                            let pipe_boost = if self.struct_topo[i] == 2 || self.struct_topo[ni] == 2 { 2.6 } else { 1.0 };
                            let e_diff = (self.struct_energy[i] - self.struct_energy[ni])
                                * (0.04 + 0.08 * sc.min(self.struct_c[ni]))
                                * pipe_boost;
                            if e_diff.abs() > 0.001 {
                                self.struct_energy[i] -= e_diff;
                                self.struct_energy[ni] += e_diff;
                            }

                            // Flow-Lenia gentle parameter & cultural dialect diffusion across bonded neighbors/bridges
                            let dw = 0.006 * sc;
                            self.struct_v[ni] += (sv - self.struct_v[ni]) * dw;
                            self.struct_p[ni] += (sp - self.struct_p[ni]) * dw;
                            self.struct_r[ni] += (sr - self.struct_r[ni]) * dw;
                            self.struct_c[ni] += (sc - self.struct_c[ni]) * dw;
                            self.struct_dialect[ni] = (self.struct_dialect[ni] + (sd - self.struct_dialect[ni]) * (0.008 * sc)).clamp(-1.0, 1.0);
                        }
                    }
                }
                self.struct_bonds[i] = bonds;
                self.struct_bond_mask[i] = mask;

                // v0.3 Spatial Topology Phase Transition (purely emergent from local geometry!)
                // - topo 2: Linear Express Corridor (straight E-W mask==3 or N-S mask==12 spine, or bridge)
                // - topo 3: Vertical Megastructure Spire (4-way buttressed core on deep strata/high mass & verticality)
                let prev_topo = self.struct_topo[i];
                let is_linear_spine = (mask == 3 || mask == 12) && sc > 0.46;
                let is_megastructure = alive == 1
                    && bonds == 4
                    && sv > 0.46
                    && (self.struct_mass[i] > 0.62 || self.strata_matter[i] > 0.28);
                let new_topo = if is_megastructure {
                    3
                } else if is_linear_spine || alive == 2 {
                    2
                } else {
                    0
                };
                self.struct_topo[i] = new_topo;

                // Structural Phase Collapse Feedback: if a Megastructure loses a buttress, it sheds stress!
                if prev_topo == 3 && new_topo != 3 {
                    self.shared_scar[i] = (self.shared_scar[i] + 0.14).min(1.0);
                    let shed = self.struct_mass[i] * 0.18;
                    self.struct_mass[i] -= shed;
                    self.strata_matter[i] += shed;
                }

                // Structure autonomous metabolism (Megastructures act as deep condensers!)
                if sm > 0.35 || new_topo == 3 {
                    let harvest_e = (sm + if new_topo == 3 { 0.22 } else { 0.0 }) * self.fertility[i] * 0.032;
                    self.struct_energy[i] = (self.struct_energy[i] + harvest_e).min(1.8);
                    if sm > 0.50 {
                        let emit = (sm - 0.46) * 0.0085;
                        self.shared_scar[i] = (self.shared_scar[i] + emit).min(1.0);
                        self.fertility[i] = (self.fertility[i] - emit * 0.65).max(0.05);
                    }
                }

                // v2.3.1 Occupied riverbank fishery refresh & RARE emergent granary storage
                if alive == 1 {
                    let scar_pen = (1.0 - self.shared_scar[i] * 1.15).clamp(0.15, 1.0);
                    let (f_kind, f_cap, f_regen) = if self.near_river_land[i] == 1 {
                        let s_mul = match self.season { 1 => 1.12, 2 => 1.08, 3 => 0.92, _ => 0.25 };
                        (1u8, ((0.44 + self.fertility[i] * 0.72) * s_mul * harvest_mul * scar_pen).clamp(0.0, 1.24), 0.048_f32)
                    } else {
                        let s_mul = if self.season == 4 { 0.22 } else { 1.0 };
                        (0u8, (0.34 * self.fertility[i] * s_mul * harvest_mul * scar_pen).clamp(0.0, 0.40), 0.020_f32)
                    };
                    self.tile_food_kind[i] = f_kind;
                    if self.tile_food[i] < f_cap {
                        self.tile_food[i] = (self.tile_food[i] + f_regen * (f_cap - self.tile_food[i])).min(f_cap);
                    } else {
                        let fall_rate = if self.season == 4 { 0.968 } else { 0.988 };
                        self.tile_food[i] = (self.tile_food[i] * fall_rate).max(f_cap);
                    }

                    // Rare granary criteria: high metabolism, >=3 bonds, substantial mass, adjacent courtyard, spaced granary_r
                    let mut adj_courtyard = false;
                    for &(dx, dy, _, _) in &n_dirs {
                        let nx_i = x as isize + dx;
                        let ny_i = y as isize + dy;
                        if nx_i >= 0 && ny_i >= 0 && nx_i < n as isize && ny_i < n as isize {
                            let ni = (ny_i as usize) * n + (nx_i as usize);
                            if self.struct_alive[ni] == 0 && self.struct_topo[ni] == 1 {
                                adj_courtyard = true;
                                break;
                            }
                        }
                    }
                    let m_thresh = (0.44 + (self.planet_arch_bias[2] as f32) * 0.25).clamp(0.32, 0.52);
                    let mut eligible_granary = sm > m_thresh && bonds >= 2 && self.struct_mass[i] > 0.46 && adj_courtyard;
                    if eligible_granary && self.granary_food[i] <= 0.12 {
                        let gy0 = (y as isize - granary_r).max(0) as usize;
                        let gy1 = (y as isize + granary_r).min(n as isize - 1) as usize;
                        let gx0 = (x as isize - granary_r).max(0) as usize;
                        let gx1 = (x as isize + granary_r).min(n as isize - 1) as usize;
                        'g_space: for gy in gy0..=gy1 {
                            for gx in gx0..=gx1 {
                                let gi = gy * n + gx;
                                if gi != i && self.struct_alive[gi] == 1 && self.granary_food[gi] > 0.12 {
                                    eligible_granary = false;
                                    break 'g_space;
                                }
                            }
                        }
                    }

                    if eligible_granary {
                        let is_oop_granary = self.struct_craft[i] >= 0.25 && (self.struct_oopart_kind[i] & 0x7F) == 1;
                        let g_cap = if is_oop_granary { 14.0_f32 } else { 8.0_f32 };
                        let keep = if is_oop_granary {
                            0.9995_f32
                        } else if self.season == 4 {
                            0.9985_f32
                        } else {
                            0.9960_f32
                        };
                        self.granary_food[i] *= keep;
                        if self.season != 4 && self.granary_food[i] < g_cap {
                            let cy0 = (y as isize - 2).max(0) as usize;
                            let cy1 = (y as isize + 2).min(n as isize - 1) as usize;
                            let cx0 = (x as isize - 2).max(0) as usize;
                            let cx1 = (x as isize + 2).min(n as isize - 1) as usize;
                            for cy in cy0..=cy1 {
                                for cx in cx0..=cx1 {
                                    let ni = cy * n + cx;
                                    if self.tile_food[ni] > 0.32 && self.granary_food[i] < g_cap {
                                        let draw = 0.025_f32
                                            .min(self.tile_food[ni] - 0.32)
                                            .min(g_cap - self.granary_food[i]);
                                        if draw > 0.0 {
                                            self.tile_food[ni] -= draw;
                                            self.granary_food[i] += draw;
                                        }
                                    }
                                }
                            }
                        }
                    } else {
                        self.granary_food[i] *= 0.84;
                        if self.granary_food[i] < 0.05 {
                            self.granary_food[i] = 0.0;
                        }
                    }
                } else {
                    self.tile_food[i] = 0.0;
                    self.tile_food_kind[i] = 0;
                    self.granary_food[i] = 0.0;
                }

                // v2.5 OOPArt maintenance dilemma & intact sanctuary/spire aura
                if self.is_intact_oopart(i) {
                    if self.craft_tended_scratch[i] == 1 {
                        self.struct_craft[i] = (self.struct_craft[i] + 0.008).min(1.0);
                    } else {
                        let drop = if self.occ_scratch[i] > 0 { 0.0055_f32 } else { 0.0026_f32 };
                        self.struct_craft[i] = (self.struct_craft[i] - drop).max(0.0);
                        if self.struct_craft[i] < 0.25 {
                            self.struct_oopart_kind[i] |= 0x80;
                            self.ooparts_lost_total = self.ooparts_lost_total.saturating_add(1);
                        }
                    }
                    if self.is_intact_oopart(i) && (self.struct_oopart_kind[i] & 0x7F) == 3 {
                        // Intact masterwork sanctuary/spire cleanses local scar & sickness miasma
                        self.shared_scar[i] *= 0.90;
                        self.tile_miasma_sick[i] *= 0.90;
                        for &(dx, dy, _, _) in &n_dirs {
                            let nx_i = x as isize + dx;
                            let ny_i = y as isize + dy;
                            if nx_i >= 0 && ny_i >= 0 && nx_i < n as isize && ny_i < n as isize {
                                let ni = (ny_i as usize) * n + (nx_i as usize);
                                self.shared_scar[ni] *= 0.90;
                                self.tile_miasma_sick[ni] *= 0.90;
                                if self.struct_alive[ni] == 0 && self.struct_topo[ni] == 1 {
                                    self.fertility[ni] = (self.fertility[ni] + 0.012).min(1.0);
                                }
                            }
                        }
                    }
                } else if self.struct_craft[i] > 0.0 {
                    self.struct_craft[i] = (self.struct_craft[i] - 0.004).max(0.0);
                }

                // v2.2 A: Straight Cantilever Extension of Active Arch Bridge Spans
                if alive == 2
                    && !in_cat
                    && self.bridge_closed[i] == 0
                    && self.bridge_was_closed[i] == 0
                    && self.bridge_dist[i] <= 11
                {
                    self.struct_energy[i] = (self.struct_energy[i] + 0.045).min(1.2);
                    let cur_d = self.bridge_dist[i];
                    let mut forward: Option<(isize, isize, u8)> = None;
                    for &(pdx, pdy, pbit, _) in &n_dirs {
                        let px = x as isize + pdx;
                        let py = y as isize + pdy;
                        if px < 0 || py < 0 || px >= n as isize || py >= n as isize {
                            continue;
                        }
                        let pi = (py as usize) * n + (px as usize);
                        let is_pred = if cur_d == 1 {
                            self.water[pi] <= 0.68
                        } else {
                            self.struct_alive[pi] == 2 && self.bridge_dist[pi] < cur_d
                        };
                        if is_pred {
                            forward = Some((-pdx, -pdy, pbit));
                            break;
                        }
                    }
                    if let Some((fdx, fdy, back_bit)) = forward {
                        let tx_i = x as isize + fdx;
                        let ty_i = y as isize + fdy;
                        if tx_i >= 0 && ty_i >= 0 && tx_i < n as isize && ty_i < n as isize {
                            let ti = (ty_i as usize) * n + (tx_i as usize);
                            if self.water[ti] > 0.68 && self.struct_alive[ti] == 0 {
                                // Enforce 1-tile-wide clean stone span (no lateral bridge tiles)
                                let mut lateral_bridge = false;
                                for &(lx_d, ly_d) in &[(-fdy, fdx), (fdy, -fdx)] {
                                    let lx = tx_i + lx_d;
                                    let ly = ty_i + ly_d;
                                    if lx >= 0 && ly >= 0 && lx < n as isize && ly < n as isize {
                                        if self.struct_alive[(ly as usize) * n + (lx as usize)] == 2 {
                                            lateral_bridge = true;
                                            break;
                                        }
                                    }
                                }
                                if !lateral_bridge && self.env_rng.next_f64() < 0.24 {
                                    let bud_mass = 0.28_f64.min((self.soil_matter[ti] - 0.15).max(0.0));
                                    if bud_mass >= 0.08 {
                                        self.soil_matter[ti] -= bud_mass;
                                        self.forest[ti] = 0.0;
                                        self.struct_alive[ti] = 2;
                                        self.struct_topo[ti] = 2;
                                        self.struct_mass[ti] = bud_mass;
                                        self.struct_energy[ti] = 0.55;
                                        self.struct_v[ti] = 0.22;
                                        self.struct_p[ti] = (sp + 0.15).clamp(0.25, 0.92);
                                        self.struct_m[ti] = 0.20;
                                        self.struct_r[ti] = (sr + 0.18).clamp(0.48, 0.96);
                                        self.struct_c[ti] = (sc + 0.20).clamp(0.60, 0.98);
                                        self.struct_b[ti] = sb.clamp(0.18, 0.72);
                                        self.struct_g_scar[ti] = self.struct_g_scar[i];
                                        self.struct_dialect[ti] = sd;
                                        self.struct_bonds[ti] = 1;
                                        self.struct_bond_mask[ti] = back_bit;
                                        self.struct_gen[ti] = self.struct_gen[i];
                                        self.bridge_closed[ti] = 0;
                                        self.bridge_was_closed[ti] = 0;
                                        self.bridge_dist[ti] = cur_d.saturating_add(1);
                                        self.season_build_count = self.season_build_count.saturating_add(1);
                                    }
                                }
                            }
                        }
                    }
                }

                // v2.2 B: Initiate a New Spaced Bank-to-Bank Arch Bridgehead from Land Building
                if alive == 1
                    && !in_cat
                    && self.active_bridge_spans < max_bridges
                    && self.closed_bridges < max_bridges
                    && self.shared_scar[i] < 0.30
                    && sc > 0.36
                    && self.struct_mass[i] > 0.26
                    && self.struct_energy[i] > 0.32
                    && self.env_rng.next_f64() < 0.065 * (0.4 + sc as f64)
                {
                    let my_bank = self.bank_id[i];
                    for &(dx, dy, _, opp_bit) in &n_dirs {
                        let tx_i = x as isize + dx;
                        let ty_i = y as isize + dy;
                        if tx_i < 0 || ty_i < 0 || tx_i >= n as isize || ty_i >= n as isize {
                            continue;
                        }
                        let ti = (ty_i as usize) * n + (tx_i as usize);
                        if self.water[ti] <= 0.68 || self.struct_alive[ti] != 0 {
                            continue;
                        }
                        // Raycast straight across water up to 12 tiles to verify opposite shore reachability
                        let mut valid_crossing = false;
                        for step in 2..=12isize {
                            let rx = x as isize + dx * step;
                            let ry = y as isize + dy * step;
                            if rx < 0 || ry < 0 || rx >= n as isize || ry >= n as isize {
                                break;
                            }
                            let ri = (ry as usize) * n + (rx as usize);
                            if self.water[ri] <= 0.68 {
                                if (3..=11).contains(&step)
                                    && (self.bank_id[ri] != my_bank || step >= 5)
                                    && self.shared_scar[ri] < 0.45
                                {
                                    valid_crossing = true;
                                }
                                break;
                            }
                        }
                        if !valid_crossing {
                            continue;
                        }
                        // Enforce lateral spacing so bridges stay distinct (2-5 spans, never river-blocking dams)
                        let sy0 = (ty_i - spacing_r).max(0) as usize;
                        let sy1 = (ty_i + spacing_r).min(n as isize - 1) as usize;
                        let sx0 = (tx_i - spacing_r).max(0) as usize;
                        let sx1 = (tx_i + spacing_r).min(n as isize - 1) as usize;
                        let mut too_close = false;
                        'space_chk: for sy in sy0..=sy1 {
                            for sx in sx0..=sx1 {
                                if self.struct_alive[sy * n + sx] == 2 {
                                    too_close = true;
                                    break 'space_chk;
                                }
                            }
                        }
                        if too_close {
                            continue;
                        }
                        let bud_mass = 0.28_f64.min((self.soil_matter[ti] - 0.15).max(0.0));
                        if bud_mass >= 0.08 {
                            self.soil_matter[ti] -= bud_mass;
                            self.forest[ti] = 0.0;
                            self.struct_alive[ti] = 2;
                            self.struct_topo[ti] = 2;
                            self.struct_mass[ti] = bud_mass;
                            self.struct_energy[ti] = 0.60;
                            self.struct_v[ti] = 0.22;
                            self.struct_p[ti] = (sp + 0.18).clamp(0.28, 0.94);
                            self.struct_m[ti] = 0.20;
                            self.struct_r[ti] = (sr + 0.18).clamp(0.52, 0.96);
                            self.struct_c[ti] = (sc + 0.22).clamp(0.65, 0.98);
                            self.struct_b[ti] = sb.clamp(0.18, 0.72);
                            self.struct_g_scar[ti] = self.struct_g_scar[i];
                            self.struct_dialect[ti] = sd;
                            self.struct_bonds[ti] = 1;
                            self.struct_bond_mask[ti] = opp_bit;
                            self.struct_gen[ti] = self.struct_gen[i];
                            self.bridge_closed[ti] = 0;
                            self.bridge_was_closed[ti] = 0;
                            self.bridge_dist[ti] = 1;
                            self.active_bridge_spans = self.active_bridge_spans.saturating_add(1);
                            self.season_build_count = self.season_build_count.saturating_add(1);
                            break;
                        }
                    }
                }

                // v2.2 C: Biomaker-CA Land-to-Land Cellular Budding (respects Courtyards & Roads)
                // v2.9.0 Modulated by ~33yr prosperity cycle & local soil fatigue
                if alive == 1
                    && !in_cat
                    && self.struct_energy[i] > 0.48
                    && self.struct_mass[i] > 0.36
                    && (sc > 0.42 || sv > 0.50)
                    && self.env_rng.next_f64()
                        < 0.034
                            * (0.4 + sc as f64)
                            * (0.60 + 0.65 * boom01)
                            * (1.0 - (self.soil_fatigue[i] as f64) * 0.65)
                {
                    let dir_idx = self.env_rng.range_usize(0, 4);
                    let (dx, dy, _, opp_bit) = n_dirs[dir_idx];
                    let tx_i = x as isize + dx;
                    let ty_i = y as isize + dy;
                    if tx_i >= 0 && ty_i >= 0 && tx_i < n as isize && ty_i < n as isize {
                        let ti = (ty_i as usize) * n + (tx_i as usize);
                        let is_water = self.water[ti] > 0.68;
                        // Preserve Courtyards (topo==1) & High-Traffic Streets (trails > 0.54) from being smothered!
                        let blocked_by_open_space = !is_water
                            && (self.struct_topo[ti] == 1 || (self.trails[ti] > 0.54 && sc < 0.72));
                        if self.struct_alive[ti] == 0 && !is_water && !blocked_by_open_space {
                            let bud_mass = (self.struct_mass[i] * 0.42).min(0.22);
                            self.struct_mass[i] -= bud_mass;
                            self.struct_energy[i] *= 0.62;
                            self.forest[ti] = 0.0;
                            self.struct_alive[ti] = 1;
                            self.struct_topo[ti] = 0;
                            self.struct_mass[ti] = bud_mass;
                            self.struct_energy[ti] = 0.42;
                            self.struct_v[ti] = (sv + (self.evo_rng.gauss() * 0.05) as f32).clamp(0.04, 0.98);
                            self.struct_p[ti] = (sp + (self.evo_rng.gauss() * 0.05) as f32).clamp(0.04, 0.98);
                            self.struct_m[ti] = (sm + (self.evo_rng.gauss() * 0.05) as f32).clamp(0.04, 0.98);
                            self.struct_r[ti] = (sr + (self.evo_rng.gauss() * 0.05) as f32).clamp(0.04, 0.98);
                            self.struct_c[ti] = (sc + (self.evo_rng.gauss() * 0.05) as f32).clamp(0.04, 0.98);
                            self.struct_b[ti] = (sb + (self.evo_rng.gauss() * 0.05) as f32).clamp(0.04, 0.98);
                            self.struct_g_scar[ti] = self.struct_g_scar[i];
                            self.struct_dialect[ti] = (sd + (self.evo_rng.gauss() * 0.03) as f32).clamp(-1.0, 1.0);
                            self.struct_bonds[ti] = 1;
                            self.struct_bond_mask[ti] = opp_bit;
                            self.struct_gen[ti] = self.struct_gen[i];
                            self.bridge_closed[ti] = 0;
                            self.bridge_was_closed[ti] = 0;
                            self.bridge_dist[ti] = 255;
                            self.season_build_count = self.season_build_count.saturating_add(1);
                        }
                    }
                }

                // v2.2 D: Weathering & Cascading Arch Collapse (strict f64 mass conservation)
                let buttress = 1.0 - ((bonds as f64) * 0.14).min(0.45);
                let unanchored_pen = if alive == 2 {
                    if self.bridge_was_closed[i] == 2 || self.bridge_dist[i] == 255 {
                        let crumble = self.struct_mass[i].min(0.055);
                        self.struct_mass[i] -= crumble;
                        self.strata_matter[i] += crumble;
                        9.0
                    } else if self.bridge_closed[i] == 1 {
                        if self.struct_mass[i] < 0.36 {
                            let add = 0.004_f64.min((self.soil_matter[i] - 0.15).max(0.0));
                            self.soil_matter[i] -= add;
                            self.struct_mass[i] += add;
                        }
                        0.28
                    } else if self.bridge_dist[i] <= 11 {
                        0.40
                    } else {
                        5.5
                    }
                } else {
                    1.0
                };
                // Keep bridges (alive==2) untouched by elevated unoccupied weathering & soil fatigue!
                let occ_factor = if alive == 1 {
                    if self.occ_scratch[i] > 0 { 0.52 } else { 2.55 + (1.0 - boom01) * 0.75 }
                } else if self.occ_scratch[i] > 0 {
                    0.55
                } else {
                    1.10
                };
                let fatigue_weather = if alive == 1 {
                    1.0 + (self.soil_fatigue[i] as f64) * 1.45
                } else {
                    1.0
                };
                let oop_weather = if alive == 2
                    && self.struct_craft[i] >= 0.25
                    && (self.struct_oopart_kind[i] & 0x7F) == 2
                {
                    0.55
                } else {
                    1.0
                };
                let mass_drain = (0.0011 + (sb as f64) * 0.0010 + (sv as f64) * 0.0008)
                    * buttress
                    * (1.0 - (sr as f64) * 0.42)
                    * unanchored_pen
                    * occ_factor
                    * fatigue_weather
                    * oop_weather;
                let lost = self.struct_mass[i].min(mass_drain);
                self.struct_mass[i] -= lost;
                self.strata_matter[i] += lost * 0.65;
                self.soil_matter[i] += lost * 0.35;
                self.struct_energy[i] = (self.struct_energy[i] - 0.004).max(0.0);

                let local_stress = (sb as f64) * 0.45
                    + (sv as f64) * 0.26 * buttress
                    + if new_topo == 3 { 0.24 } else { 0.0 }
                    + (self.shared_scar[i] as f64) * 0.52
                    + if self.occ_scratch[i] > 3 { 0.26 } else { 0.0 };
                total_stress += local_stress;
                if local_stress > hottest_val {
                    hottest_val = local_stress;
                    hottest_cell = i;
                }

                if self.struct_mass[i] <= 0.06 {
                    self.strata_matter[i] += self.struct_mass[i];
                    self.struct_mass[i] = 0.0;
                    self.strata_trait_r[i] = self.strata_trait_r[i] * 0.5 + sr * 0.5;
                    self.strata_trait_v[i] = self.strata_trait_v[i] * 0.5 + sv * 0.5;
                    self.shared_scar[i] = (self.shared_scar[i] + 0.10).min(1.0);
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

        let min_structs = (self.cells / 24).max(24);
        let mean_stress = if struct_count > 0 {
            total_stress / (struct_count.max(min_structs) as f64)
        } else {
            0.08
        };
        let density_factor = ((struct_count as f64) / ((self.cells as f64) * 0.45)).min(1.0);
        let target_tension = (0.14 + mean_stress * 0.52 + density_factor * 0.36).min(0.98);
        self.l1_tension = ou_step(self.l1_tension, target_tension, 0.018, 0.036, 0.18, &mut self.l1_rng).clamp(0.05, 1.0);
        self.l1_miasma = ou_step(
            self.l1_miasma,
            mean_stress * 0.32 + if self.l1_humidity > 0.72 { 0.16 } else { 0.02 },
            0.035,
            0.024,
            0.18,
            &mut self.l1_rng,
        )
        .clamp(0.02, 1.0);

        if self.year >= 5 && self.catastrophe.is_none() && self.collapse_cooldown == 0 && struct_count >= min_structs {
            if self.l1_tension > 0.76 || (self.l1_miasma > 0.64 && self.l1_rng.next_f64() < 0.02) {
                self.trigger_sovereign_collapse(hottest_cell % n, hottest_cell / n);
            }
        }
    }

}
