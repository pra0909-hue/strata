use super::*;

impl StrataWorld {
    pub(super) fn step_seasonal_layer3_and_evolution(&mut self) {
        self.season += 1;
        if self.season > 4 {
            self.season = 1;
            self.year += 1;
            if self.year >= 3 && self.year_hungry_peak_ratio >= 0.22 {
                self.famine_years_total = self.famine_years_total.saturating_add(1);
            }
            self.year_hungry_peak_ratio = 0.0;
        }

        // Layer 3 Low-Frequency Karma Update (3-layer safety brakes)
        let decay_k = 0.5_f32.powf(1.0 / 8.0);
        let l1_mod = (1.0 - 0.35 * (self.l1_tension - 0.5)) as f32;
        let miasma_mod = (1.0 + 0.30 * self.l1_miasma) as f32;

        let mut scar_sum = 0.0f64;
        let mut trail_sum = 0.0f64;
        let mut struct_count = 0usize;
        let mut granary_cells = 0usize;

        for i in 0..self.cells {
            scar_sum += self.shared_scar[i] as f64;
            trail_sum += self.trails[i] as f64;
            if self.struct_alive[i] != 0 {
                struct_count += 1;
            }
            if self.granary_food[i] > 0.35 {
                granary_cells += 1;
            }
            let st_scent = if self.struct_alive[i] != 0 {
                self.struct_p[i] * 0.08 + self.struct_r[i] * 0.10 + (self.struct_bonds[i] as f32) * 0.025
            } else {
                0.0
            };
            let mut d_scent = (self.trails[i] * 0.16 + st_scent - self.shared_scar[i] * 0.12) * l1_mod;
            let mut d_fear = (self.shared_scar[i] * 0.24
                + if self.occ_scratch[i] > 3 { 0.09 } else { 0.0 }
                - self.fertility[i] * 0.04)
                * miasma_mod;
            d_scent = d_scent.clamp(-0.18, 0.18);
            d_fear = d_fear.clamp(-0.18, 0.18);
            self.karma_scent[i] = (self.karma_scent[i] * decay_k + d_scent).clamp(0.0, 1.0);
            self.karma_fear[i] = (self.karma_fear[i] * decay_k + d_fear).clamp(0.0, 1.0);
        }

        self.guard.record_seasonal_activity(self.season_build_count, self.catastrophe.is_some());
        self.season_build_count = 0;

        // SRP v6.0 Epoch-Canonical Fixed-Point DeltaNet Evaluation
        let ep = (self.year as u64) * 4 + (self.season as u64);
        let q = (if self.l1_humidity > 0.60 { 1 } else { 0 })
            + (if scar_sum / (self.cells as f64) > 0.10 { 2 } else { 0 })
            + (if trail_sum / (self.cells as f64) > 0.11 { 4 } else { 0 })
            + (if self.l1_tension > 0.52 { 8 } else { 0 });
        self.srp.record_event(ep, q & 15, false);
        self.srp.evaluate(ep);

        // Generational Evolution (v2.9.1 dynamic carrying-capacity demography beneath max_pop)
        let focused_id = self.focused_agent_id;
        let in_cat = self.catastrophe.is_some();
        let hungry_now = self.agents.iter().filter(|a| a.satiety < 0.32).count();
        let hungry_ratio = (hungry_now as f32) / (self.agents.len().max(1) as f32);
        if hungry_ratio > self.year_hungry_peak_ratio {
            self.year_hungry_peak_ratio = hungry_ratio;
        }
        let mut fallen_focus: Option<(u32, u8, u8, u32, u32, usize, usize, f32, u32, u16, f32, u8)> = None;

        self.agents.sort_by(|a, b| b.energy.total_cmp(&a.energy));
        let mut survivors = Vec::with_capacity(self.max_pop);
        let total_before = self.agents.len();
        let era_boom = ((self.year as f64) * 0.19 + self.planet_mineral_shift * 3.1).sin();
        let boom01 = (0.5 + 0.5 * era_boom).clamp(0.0, 1.0);
        let shelter_ratio = ((struct_count as f64) / ((self.cells as f64) * 0.20)).clamp(0.40, 1.05);
        let food_health = (1.0 - (hungry_ratio as f64) * 1.25).clamp(0.52, 1.05);
        let granary_bonus = ((granary_cells as f64) / ((self.cells as f64) * 0.0022)).clamp(0.0, 0.12);
        let crisis_drag = if in_cat { 0.84 } else { 1.0 }
            * (1.0 - ((self.infected_count as f64) / (total_before.max(1) as f64)) * 0.65).clamp(0.72, 1.0);
        let cap_frac = (0.48 + 0.30 * shelter_ratio * food_health + 0.16 * boom01 + granary_bonus)
            * crisis_drag;
        let carrying_cap = ((self.max_pop as f64) * cap_frac.clamp(0.48, 0.93))
            .round()
            .clamp((self.min_pop + 16) as f64, (self.max_pop.saturating_sub(1)) as f64) as usize;
        let over_cap_ratio = ((total_before as f64) / (carrying_cap.max(1) as f64) - 1.0).clamp(0.0, 0.85);

        for (i, mut ag) in self.agents.drain(..).enumerate() {
            // Weak immunity slowly wanes each season (~4.5yr half-life)
            ag.acquired_immunity *= 0.96;
            // Childhood developmental plasticity driven by abundance vs deprivation (centered around baseline 0)
            if ag.age_years < 16.0 {
                if ag.satiety > 0.86 && ag.health_state == 0 && ag.energy > 0.85 {
                    ag.cog_dev = (ag.cog_dev + 0.08).min(3.0);
                } else if ag.satiety < 0.35 || ag.health_state == 2 {
                    ag.cog_dev = (ag.cog_dev - 0.24).max(-5.0);
                } else {
                    ag.cog_dev *= 0.96;
                }
            }
            ag.role_tag = compute_role_tag(&ag);

            let old_pen = if ag.age_years > 60.0 {
                ((ag.age_years - 60.0) as f64) * 0.013
            } else {
                0.0
            };
            let rem = total_before - i - 1;
            let die_starve = (ag.energy <= 0.05 && ag.satiety < 0.25)
                || (ag.satiety <= 0.02 && ag.hunger_ticks >= 24);
            let die_age = self.evo_rng.next_f64() < old_pen;
            let die_plague = ag.health_state == 2
                && self.evo_rng.next_f64()
                    < (0.09
                        * if ag.satiety < 0.35 { 1.55 } else { 1.0 }
                        * if ag.age_years > 58.0 || ag.age_years < 8.0 { 1.4 } else { 1.0 }
                        * (1.0 - (ag.dna.immunity_base as f64) * 0.45));
            let die_cat = in_cat && ag.energy < 0.42 && self.evo_rng.next_f64() < 0.08;
            let die_strain = over_cap_ratio > 0.03
                && (ag.satiety < 0.55 || ag.energy < 0.65 || ag.age_years > 50.0)
                && self.evo_rng.next_f64() < (over_cap_ratio * 0.032);
            if (die_starve || die_age || die_plague || die_cat || die_strain) && (survivors.len() + rem >= self.min_pop) {
                if die_plague {
                    self.plague_deaths_total = self.plague_deaths_total.saturating_add(1);
                }
                if focused_id != 0 && ag.id == focused_id {
                    let cause = if in_cat || die_cat {
                        3
                    } else if die_plague {
                        4
                    } else if die_starve || (die_strain && ag.satiety < 0.48) {
                        2
                    } else {
                        1
                    };
                    fallen_focus = Some((
                        ag.id,
                        ag.sex,
                        ag.role_tag,
                        ag.dna.gen,
                        ag.birth_year,
                        ag.x,
                        ag.y,
                        ag.age_years,
                        ag.structures_built,
                        ag.collapses_survived,
                        ag.dna.dialect,
                        cause,
                    ));
                }
                continue;
            }
            survivors.push(ag);
        }

        let pop_ratio = (survivors.len() as f64) / (carrying_cap.max(1) as f64);
        let headroom = (1.06 - pop_ratio).clamp(0.0, 1.0);
        let mut birth_prob = 0.005 + 0.14 * headroom;
        if in_cat {
            birth_prob *= 0.25;
        } else if hungry_ratio > 0.16 {
            birth_prob *= 0.45;
        } else if self.season == 4 {
            birth_prob *= 0.72;
        }
        let max_season_births = ((survivors.len() as f64) * 0.026).ceil().max(4.0) as usize;
        let mut slots = self.max_pop.saturating_sub(survivors.len()).min(max_season_births);
        let mut babies = Vec::with_capacity(slots + 1);
        let focus_has_child = focused_id != 0
            && survivors.iter().any(|c| c.parent_id == focused_id);

        let survivors_len = survivors.len();
        for ag in &mut survivors {
            if slots == 0 && (focused_id == 0 || focus_has_child) {
                break;
            }
            let focused_elder_heir = focused_id != 0
                && ag.id == focused_id
                && !focus_has_child
                && ag.age_years >= 30.0
                && ag.age_years <= 55.0
                && ag.energy > 0.52;
            if slots == 0 && !(focused_elder_heir && survivors_len + babies.len() < self.max_pop) {
                continue;
            }
            let fertile_adult = ag.age_years >= 18.0
                && ag.age_years <= 44.0
                && ag.health_state == 0
                && ag.energy > 0.62
                && ag.satiety > 0.48;
            let can_reproduce = (slots > 0 && fertile_adult && self.evo_rng.next_f64() < birth_prob)
                || (focused_elder_heir && self.evo_rng.next_f64() < 0.35);

            if can_reproduce {
                ag.energy = (ag.energy - 0.18).max(0.45);
                let parent_dna = ag.dna.clone();
                let child_dna = self.create_genome(Some(&parent_dna));
                let gut = self.l1_rng.range_f64(-0.2, 0.2);
                let id = self.next_agent_id;
                self.next_agent_id += 1;
                let sex = derive_agent_sex(self.seed, id);
                let (child_rumor_id, child_rumor_tone, child_rumor_str) = if ag.rumor_strength > 0.18 && ag.rumor_id != 0 {
                    (ag.rumor_id, ag.rumor_tone, ag.rumor_strength * 0.58)
                } else {
                    (0, 0.0, 0.0)
                };
                babies.push(Agent {
                    id,
                    parent_id: ag.id,
                    lineage_id: ag.lineage_id,
                    birth_year: self.year,
                    sex,
                    x: ag.x,
                    y: ag.y,
                    target_x: ag.x,
                    target_y: ag.y,
                    fx: ag.x as f32,
                    fy: ag.y as f32,
                    walk_phase: 0.0,
                    dna: child_dna,
                    gut_tone: gut,
                    energy: 0.58,
                    age: 0,
                    age_years: 0.0,
                    structures_built: 0,
                    collapses_survived: 0,
                    state: 0,
                    hesitate_ticks: 0,
                    rumor_id: child_rumor_id,
                    rumor_tone: child_rumor_tone,
                    rumor_strength: child_rumor_str,
                    bond_partner_id: ag.id,
                    bond_kind: 1,
                    bond_strength: 0.78,
                    role_tag: 0,
                    social_icon: 0,
                    satiety: 0.72,
                    last_meal_kind: 0,
                    hunger_ticks: 0,
                    cog_dev: 0.0,
                    health_state: 0,
                    disease_ticks: 0,
                    acquired_immunity: 0.0,
                    strain_seen: 0,
                    stress_cause: 0,
                    follow_id: 0,
                    follow_strength: 0.0,
                    followers_ema: 0.0,
                    goal_x: 0,
                    goal_y: 0,
                    goal_ttl: 0,
                    goal_kind: 0,
                    last_dir: 0,
                });
                if ag.bond_strength < 0.45 {
                    ag.bond_partner_id = id;
                    ag.bond_kind = 1;
                    ag.bond_strength = 0.72;
                }
                if slots > 0 {
                    slots -= 1;
                }
            }
        }
        survivors.extend(babies);

        while survivors.len() < self.min_pop {
            let (parent_opt, p_id, l_id, r_id, r_tone, r_str) = if !survivors.is_empty() {
                let pick = self.evo_rng.range_usize(0, survivors.len());
                let p = &survivors[pick];
                let inherited = if p.rumor_strength > 0.16 && p.rumor_id != 0 {
                    (p.rumor_id, p.rumor_tone, p.rumor_strength * 0.50)
                } else {
                    (0, 0.0, 0.0)
                };
                (Some(p.dna.clone()), p.id, p.lineage_id, inherited.0, inherited.1, inherited.2)
            } else {
                (None, 0, self.next_agent_id, 0, 0.0, 0.0)
            };
            let dna = self.create_genome(parent_opt.as_ref());
            let rx = self.evo_rng.range_usize(2, self.n - 2);
            let ry = self.evo_rng.range_usize(2, self.n - 2);
            let id = self.next_agent_id;
            self.next_agent_id += 1;
            let sex = derive_agent_sex(self.seed, id);
            let mut new_ag = Agent {
                id,
                parent_id: p_id,
                lineage_id: l_id,
                birth_year: self.year,
                sex,
                x: rx,
                y: ry,
                target_x: rx,
                target_y: ry,
                fx: rx as f32,
                fy: ry as f32,
                walk_phase: 0.0,
                dna,
                gut_tone: 0.0,
                energy: 0.62,
                age: 0,
                age_years: 16.0,
                structures_built: 0,
                collapses_survived: 0,
                state: 0,
                hesitate_ticks: 0,
                rumor_id: r_id,
                rumor_tone: r_tone,
                rumor_strength: r_str,
                bond_partner_id: p_id,
                bond_kind: if p_id != 0 { 1 } else { 0 },
                bond_strength: if p_id != 0 { 0.42 } else { 0.0 },
                role_tag: 0,
                social_icon: 0,
                satiety: 0.72,
                last_meal_kind: 0,
                hunger_ticks: 0,
                cog_dev: 0.0,
                health_state: 0,
                disease_ticks: 0,
                acquired_immunity: 0.0,
                strain_seen: 0,
                stress_cause: 0,
                follow_id: 0,
                follow_strength: 0.0,
                followers_ema: 0.0,
                goal_x: 0,
                goal_y: 0,
                goal_ttl: 0,
                goal_kind: 0,
                last_dir: 0,
            };
            new_ag.role_tag = compute_role_tag(&new_ag);
            survivors.push(new_ag);
        }
        self.agents = survivors;
        self.rebuild_follow_caches();

        let rumor_carriers = self.agents.iter().filter(|a| a.rumor_strength > 0.10).count() as u32;
        self.active_rumor_carriers = rumor_carriers;
        if rumor_carriers > self.active_rumor_peak_carriers {
            self.active_rumor_peak_carriers = rumor_carriers;
        }
        if rumor_carriers > 0 && self.active_rumor_id != 0 {
            let span = self.year.saturating_sub(self.active_rumor_seed_year) / 22;
            self.active_rumor_gen_span = self.active_rumor_gen_span.max(span);
        }

        // Direct Lineage Inheritance when focused citizen reaches end of life
        if let Some((old_id, old_sex, old_role, old_gen, old_birth_year, ox, oy, old_age, old_builds, old_collapses, old_dialect, cause)) = fallen_focus {
            self.focus_last_ancestor_cause = cause;
            self.focus_last_ancestor_age = old_age;
            self.focus_last_ancestor_builds = old_builds;
            self.focus_last_ancestor_death_year = self.year;

            // Priority 1: Direct child (parent_id == old_id)
            // Priority 2: Living member of same lineage_id
            // Priority 3: Nearest young neighbor around ancestor's stonework
            let mut heir_relation = 0u8;
            let heir_idx = if let Some((idx, _)) = self
                .agents
                .iter()
                .enumerate()
                .filter(|(_, a)| a.parent_id == old_id)
                .max_by(|(_, a), (_, b)| a.energy.total_cmp(&b.energy))
            {
                heir_relation = 1;
                Some(idx)
            } else if let Some((idx, _)) = {
                let lid = self.focused_lineage_id;
                self.agents
                    .iter()
                    .enumerate()
                    .filter(|(_, a)| a.lineage_id == lid)
                    .min_by_key(|(_, a)| a.x.abs_diff(ox) + a.y.abs_diff(oy))
            } {
                heir_relation = 2;
                Some(idx)
            } else if let Some((idx, _)) = self
                .agents
                .iter()
                .enumerate()
                .min_by_key(|(_, a)| {
                    (a.x.abs_diff(ox) + a.y.abs_diff(oy)) * 2 + (a.age_years as usize)
                })
            {
                heir_relation = 3;
                Some(idx)
            } else {
                None
            };

            let heir_id = heir_idx.map(|hi| self.agents[hi].id).unwrap_or(0);
            let place_code = self.classify_place_code(ox, oy);
            self.focus_memorial_seq = self.focus_memorial_seq.saturating_add(1);
            let mem = FocusMemorial {
                seq: self.focus_memorial_seq,
                citizen_id: old_id,
                sex: old_sex,
                role_tag: old_role,
                generation: old_gen,
                birth_year: old_birth_year,
                death_year: self.year,
                age_years: old_age,
                cause,
                structures_built: old_builds,
                collapses_survived: old_collapses,
                place_code,
                heir_id,
                heir_relation,
                dialect: old_dialect,
            };
            if self.focus_memorial_len < MAX_FOCUS_MEMORIALS {
                self.focus_memorials[self.focus_memorial_len] = mem;
                self.focus_memorial_len += 1;
            } else {
                self.focus_memorials.copy_within(1..MAX_FOCUS_MEMORIALS, 0);
                self.focus_memorials[MAX_FOCUS_MEMORIALS - 1] = mem;
            }

            if let Some(hi) = heir_idx {
                self.agents[hi].lineage_id = self.focused_lineage_id;
                self.focused_agent_id = self.agents[hi].id;
                self.focus_generation_hops = self.focus_generation_hops.saturating_add(1);
                // Ancestor's rumors survive faintly (25% inherited folk memory)
                self.focus_bias_scent *= 0.25;
                self.focus_bias_fear *= 0.25;
                self.focus_vortex_ttl = 0.0;
                self.focus_recent_events |= 1 << 9; // inherited_lineage
            } else {
                self.focus_clear();
            }
        }

        self.matter_error = (self.compute_total_matter() - self.initial_total_matter).abs();
        if self.season == 1 {
            self.update_asal_telemetry();
        }
    }

    pub fn compute_embedding(&self) -> [f64; EMBED_DIM] {
        let mut v = [0.0f64; EMBED_DIM];
        let mut sc = 0usize;
        let mut bonds = 0usize;
        let mut bridges = 0usize;
        let (mut vs, mut ps, mut ms, mut rs, mut cs, mut bs) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        let (mut vsq, mut rsq, mut csq) = (0.0, 0.0, 0.0);
        let (mut scar_s, mut strata_s, mut kf_s, mut ks_s) = (0.0, 0.0, 0.0, 0.0);
        let mut q = [0.0f64; 4];

        for y in 0..self.n {
            for x in 0..self.n {
                let i = y * self.n + x;
                scar_s += self.shared_scar[i] as f64;
                strata_s += self.strata_matter[i];
                kf_s += self.karma_fear[i] as f64;
                ks_s += self.karma_scent[i] as f64;
                let a = self.struct_alive[i];
                if a != 0 {
                    sc += 1;
                    bonds += self.struct_bonds[i] as usize;
                    if a == 2 { bridges += 1; }
                    let sv = self.struct_v[i] as f64;
                    let sr = self.struct_r[i] as f64;
                    let scv = self.struct_c[i] as f64;
                    vs += sv; ps += self.struct_p[i] as f64; ms += self.struct_m[i] as f64;
                    rs += sr; cs += scv; bs += self.struct_b[i] as f64;
                    vsq += sv * sv; rsq += sr * sr; csq += scv * scv;
                    let qi = (if y < self.n / 2 { 0 } else { 2 }) + (if x < self.n / 2 { 0 } else { 1 });
                    q[qi] += 1.0;
                }
            }
        }
        let d = (sc.max(1)) as f64;
        let (mut gs, mut gsq, mut n0, mut n1, mut n2) = (0.0, 0.0, 0.0, 0.0, 0.0);
        for ag in &self.agents {
            gs += ag.dna.g_scar;
            gsq += ag.dna.g_scar * ag.dna.g_scar;
            n0 += ag.dna.niche[0];
            n1 += ag.dna.niche[1];
            n2 += ag.dna.niche[2];
        }
        let na = (self.agents.len().max(1)) as f64;
        let gm = gs / na;
        let cf = self.cells as f64;

        v[0] = vs / d; v[1] = ps / d; v[2] = ms / d; v[3] = rs / d; v[4] = cs / d; v[5] = bs / d;
        v[6] = (vsq / d - v[0] * v[0]).max(0.0).sqrt() * 2.0;
        v[7] = (rsq / d - v[3] * v[3]).max(0.0).sqrt() * 2.0;
        v[8] = (csq / d - v[4] * v[4]).max(0.0).sqrt() * 2.0;
        v[9] = (sc as f64) / cf;
        v[10] = ((bonds as f64) * 0.5) / (d * 2.0);
        v[11] = ((bridges as f64) / ((self.n as f64) * 0.5)).min(1.0);
        v[12] = (scar_s / cf) * 3.0;
        v[13] = (strata_s / (cf * 1.2)).min(1.0);
        v[14] = (kf_s / cf) * 2.0;
        v[15] = (ks_s / cf) * 2.0;
        v[16] = n0 / na; v[17] = n1 / na; v[18] = n2 / na;
        v[19] = (gsq / na - gm * gm).max(0.0).sqrt();
        v[20] = q[0] / d; v[21] = q[1] / d; v[22] = q[2] / d; v[23] = q[3] / d;

        let mut norm = 0.0;
        for x in &v { norm += x * x; }
        let norm = norm.sqrt().max(1e-12);
        for x in &mut v { *x /= norm; }
        v
    }

    pub(super) fn update_asal_telemetry(&mut self) {
        if self.year % 4 == 0 || self.asal_embeddings.is_empty() {
            let emb = self.compute_embedding();
            if !self.asal_embeddings.is_empty() {
                let mut max_sim = -1.0f64;
                for prev in &self.asal_embeddings {
                    let mut s = 0.0;
                    for i in 0..EMBED_DIM { s += emb[i] * prev[i]; }
                    if s > max_sim { max_sim = s; }
                }
                let nov = (1.0 - max_sim).max(0.0);
                self.live_oe = if self.asal_embeddings.len() == 1 {
                    nov
                } else {
                    self.live_oe * 0.82 + nov * 0.18
                };
            }
            if self.asal_embeddings.len() >= 60 {
                self.asal_embeddings.remove(0);
            }
            self.asal_embeddings.push(emb);
        }
    }

}
