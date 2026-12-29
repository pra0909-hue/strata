//! Pure little-endian deterministic binary snapshot codec for `StrataWorld`.
//! Guarantees bit-exact round-trip resume (exact `f64` matter reservoirs, RNG states,
//! SRP v6.0 buckets, sparse alive structures, cultural dialect, rumor carriers, and focus lineage).

use crate::rng::Mulberry32;
use crate::world::{
    compute_role_tag, derive_agent_sex, Agent, Catastrophe, Genome, StrataWorld, Vortex, EMBED_DIM,
};

const SNAPSHOT_MAGIC: &[u8; 8] = b"STRATA01";
const SNAPSHOT_VERSION: u32 = 8;

#[inline]
fn put_u8(out: &mut Vec<u8>, v: u8) {
    out.push(v);
}
#[inline]
fn put_u16(out: &mut Vec<u8>, v: u16) {
    out.extend_from_slice(&v.to_le_bytes());
}
#[inline]
fn put_u32(out: &mut Vec<u8>, v: u32) {
    out.extend_from_slice(&v.to_le_bytes());
}
#[inline]
fn put_u64(out: &mut Vec<u8>, v: u64) {
    out.extend_from_slice(&v.to_le_bytes());
}
#[inline]
fn put_f32(out: &mut Vec<u8>, v: f32) {
    out.extend_from_slice(&v.to_le_bytes());
}
#[inline]
fn put_f64(out: &mut Vec<u8>, v: f64) {
    out.extend_from_slice(&v.to_le_bytes());
}

#[inline]
fn get_u8(data: &[u8], pos: &mut usize) -> Option<u8> {
    let b = *data.get(*pos)?;
    *pos += 1;
    Some(b)
}
#[inline]
fn get_u16(data: &[u8], pos: &mut usize) -> Option<u16> {
    let end = pos.checked_add(2)?;
    let s = data.get(*pos..end)?;
    *pos = end;
    Some(u16::from_le_bytes(s.try_into().ok()?))
}
#[inline]
fn get_u32(data: &[u8], pos: &mut usize) -> Option<u32> {
    let end = pos.checked_add(4)?;
    let s = data.get(*pos..end)?;
    *pos = end;
    Some(u32::from_le_bytes(s.try_into().ok()?))
}
#[inline]
fn get_u64(data: &[u8], pos: &mut usize) -> Option<u64> {
    let end = pos.checked_add(8)?;
    let s = data.get(*pos..end)?;
    *pos = end;
    Some(u64::from_le_bytes(s.try_into().ok()?))
}
#[inline]
fn get_f32(data: &[u8], pos: &mut usize) -> Option<f32> {
    Some(f32::from_bits(get_u32(data, pos)?))
}
#[inline]
fn get_f64(data: &[u8], pos: &mut usize) -> Option<f64> {
    Some(f64::from_bits(get_u64(data, pos)?))
}

impl StrataWorld {
    /// Serializes the full simulation state into `self.snapshot_buf` and returns its byte length.
    pub fn save_snapshot(&mut self) -> Vec<u8> {
        let mut out = Vec::with_capacity(self.cells * 44 + self.agents.len() * 140 + 4096);
        out.extend_from_slice(SNAPSHOT_MAGIC);
        put_u32(&mut out, SNAPSHOT_VERSION);

        put_u32(&mut out, self.seed);
        put_u32(&mut out, self.n as u32);
        put_u32(&mut out, self.max_pop as u32);
        put_u32(&mut out, self.min_pop as u32);

        // 4 deterministic PRNG streams
        put_u32(&mut out, self.env_rng.state_u32());
        put_u32(&mut out, self.l1_rng.state_u32());
        put_u32(&mut out, self.agent_rng.state_u32());
        put_u32(&mut out, self.evo_rng.state_u32());

        // SRP v6.0 & Markspace Guard
        self.srp.write_state(&mut out);
        self.guard.write_state(&mut out);

        // Unified Clock
        put_u64(&mut out, self.tick);
        put_u64(&mut out, self.ticks_per_season);
        put_u32(&mut out, self.season);
        put_u32(&mut out, self.year);
        put_u32(&mut out, self.day_of_year);
        put_f64(&mut out, self.day_seconds);
        put_f64(&mut out, self.realtime_macro_accum);

        // Planet chemistry & matter conservation
        put_f64(&mut out, self.planet_mineral_shift);
        for &b in &self.planet_arch_bias {
            put_f64(&mut out, b);
        }
        put_f64(&mut out, self.initial_total_matter);
        put_f64(&mut out, self.matter_error);

        // L1 waves
        put_f64(&mut out, self.l1_humidity);
        put_f64(&mut out, self.l1_tension);
        put_f64(&mut out, self.l1_miasma);

        // Catastrophe
        match &self.catastrophe {
            Some(c) => {
                put_u8(&mut out, 1);
                put_u32(&mut out, c.kind);
                put_u32(&mut out, c.cx as u32);
                put_u32(&mut out, c.cy as u32);
                put_f64(&mut out, c.radius);
                put_u16(&mut out, c.ticks_left);
                put_u16(&mut out, c.total_ticks);
            }
            None => put_u8(&mut out, 0),
        }
        put_u32(&mut out, self.collapse_count);
        put_u32(&mut out, self.collapse_cooldown);
        put_u32(&mut out, self.focus_counted_catastrophe_id);

        // Minimal intervention budget & counters
        put_u32(&mut out, self.pebble_budget);
        put_u32(&mut out, self.pebble_max);
        put_u32(&mut out, self.pebble_recharge_ticks);
        put_u32(&mut out, self.next_agent_id);
        put_u32(&mut out, self.season_build_count);

        // Focus UZU state & lineage
        put_u32(&mut out, self.focused_agent_id);
        put_u32(&mut out, self.focused_lineage_id);
        put_u32(&mut out, self.focus_generation_hops);
        put_u8(&mut out, self.focus_last_ancestor_cause);
        put_f32(&mut out, self.focus_last_ancestor_age);
        put_u32(&mut out, self.focus_last_ancestor_builds);
        put_u32(&mut out, self.focus_last_ancestor_death_year);
        put_f32(&mut out, self.focus_vortex_ttl);
        put_f32(&mut out, self.focus_bias_scent);
        put_f32(&mut out, self.focus_bias_fear);
        put_u32(&mut out, self.focus_recent_events);

        // Rumor & culture telemetry
        put_u16(&mut out, self.rumor_seq);
        put_u16(&mut out, self.active_rumor_id);
        put_f32(&mut out, self.active_rumor_tone);
        put_u32(&mut out, self.active_rumor_carriers);
        put_u32(&mut out, self.active_rumor_peak_carriers);
        put_u32(&mut out, self.active_rumor_seed_year);
        put_u32(&mut out, self.active_rumor_gen_span);
        put_f32(&mut out, self.dialect_divergence);
        put_u8(&mut out, self.weather_kind);
        put_f32(&mut out, self.weather_intensity);
        put_u16(&mut out, self.weather_timer);
        put_u32(&mut out, self.bridges_collapsed_total);
        put_u32(&mut out, self.famine_years_total);
        put_f32(&mut out, self.year_hungry_peak_ratio);
        put_u16(&mut out, self.active_strain_id);
        put_u32(&mut out, self.epidemic_cooldown);
        put_u8(&mut out, if self.epidemic_wave_counted { 1 } else { 0 });
        put_u32(&mut out, self.infected_count);
        put_u32(&mut out, self.epidemic_waves_total);
        put_u32(&mut out, self.plague_deaths_total);
        put_u32(&mut out, self.active_ooparts);
        put_u32(&mut out, self.gifted_born_total);
        put_u32(&mut out, self.ooparts_created_total);
        put_u32(&mut out, self.ooparts_lost_total);
        put_u32(&mut out, self.open_gathering_eras);
        put_u32(&mut out, self.closed_enclosure_eras);
        put_u32(&mut out, self.era_open_counted_year);
        put_u32(&mut out, self.era_closed_counted_year);
        // v8 Focus lineage memorial ring
        put_u32(&mut out, self.focus_memorial_seq);
        let mem_len = self.focus_memorial_len.min(crate::world::MAX_FOCUS_MEMORIALS);
        put_u8(&mut out, mem_len as u8);
        for m in &self.focus_memorials[..mem_len] {
            put_u32(&mut out, m.seq);
            put_u32(&mut out, m.citizen_id);
            put_u8(&mut out, m.sex);
            put_u8(&mut out, m.role_tag);
            put_u32(&mut out, m.generation);
            put_u32(&mut out, m.birth_year);
            put_u32(&mut out, m.death_year);
            put_f32(&mut out, m.age_years);
            put_u8(&mut out, m.cause);
            put_u32(&mut out, m.structures_built);
            put_u16(&mut out, m.collapses_survived);
            put_u8(&mut out, m.place_code);
            put_u32(&mut out, m.heir_id);
            put_u8(&mut out, m.heir_relation);
            put_f32(&mut out, m.dialect);
        }

        // Ephemeral vortices
        put_u32(&mut out, self.vortices.len() as u32);
        for v in &self.vortices {
            put_u32(&mut out, v.x as u32);
            put_u32(&mut out, v.y as u32);
            put_u16(&mut out, v.ttl);
            put_u16(&mut out, v.max_ttl);
            put_f64(&mut out, v.strength);
        }

        // ASAL embeddings
        put_f64(&mut out, self.live_oe);
        put_u32(&mut out, self.asal_embeddings.len() as u32);
        for emb in &self.asal_embeddings {
            for &x in emb {
                put_f64(&mut out, x);
            }
        }

        // Dense per-cell terrain, exact f64 reservoirs & environmental memory
        for i in 0..self.cells {
            put_f32(&mut out, self.elevation[i]);
            put_f32(&mut out, self.water[i]);
            put_f32(&mut out, self.fertility[i]);
            put_f64(&mut out, self.soil_matter[i]);
            put_f64(&mut out, self.strata_matter[i]);
            put_f32(&mut out, self.strata_trait_r[i]);
            put_f32(&mut out, self.strata_trait_v[i]);
            put_f32(&mut out, self.trails[i]);
            put_f32(&mut out, self.shared_scar[i]);
            put_f32(&mut out, self.karma_scent[i]);
            put_f32(&mut out, self.karma_fear[i]);
            put_u8(&mut out, self.struct_topo[i]);
            put_f32(&mut out, self.struct_dialect[i]);
            put_f32(&mut out, self.tile_rumor[i]);
            put_f32(&mut out, self.forest[i]);
            put_f32(&mut out, self.tile_food[i]);
            put_u8(&mut out, self.tile_food_kind[i]);
            put_f32(&mut out, self.granary_food[i]);
            put_f32(&mut out, self.tile_miasma_sick[i]);
            put_f32(&mut out, self.soil_fatigue[i]);
        }

        // Sparse alive structures (exact f64 struct_mass!)
        let mut alive_count = 0u32;
        for &a in &self.struct_alive {
            if a != 0 {
                alive_count += 1;
            }
        }
        put_u32(&mut out, alive_count);
        for i in 0..self.cells {
            let a = self.struct_alive[i];
            if a != 0 {
                put_u32(&mut out, i as u32);
                put_u8(&mut out, a);
                put_f64(&mut out, self.struct_mass[i]);
                put_f32(&mut out, self.struct_energy[i]);
                put_f32(&mut out, self.struct_v[i]);
                put_f32(&mut out, self.struct_p[i]);
                put_f32(&mut out, self.struct_m[i]);
                put_f32(&mut out, self.struct_r[i]);
                put_f32(&mut out, self.struct_c[i]);
                put_f32(&mut out, self.struct_b[i]);
                put_f32(&mut out, self.struct_g_scar[i]);
                put_u8(&mut out, self.struct_bonds[i]);
                put_u8(&mut out, self.struct_bond_mask[i]);
                put_u32(&mut out, self.struct_gen[i]);
                put_u8(&mut out, self.bridge_was_closed[i]);
                put_f32(&mut out, self.struct_craft[i]);
                put_u8(&mut out, self.struct_oopart_kind[i]);
            }
        }

        // Autonomous citizens
        put_u32(&mut out, self.agents.len() as u32);
        for ag in &self.agents {
            put_u32(&mut out, ag.id);
            put_u32(&mut out, ag.parent_id);
            put_u32(&mut out, ag.lineage_id);
            put_u32(&mut out, ag.birth_year);
            put_u16(&mut out, ag.x as u16);
            put_u16(&mut out, ag.y as u16);
            put_u16(&mut out, ag.target_x as u16);
            put_u16(&mut out, ag.target_y as u16);
            put_f32(&mut out, ag.fx);
            put_f32(&mut out, ag.fy);
            put_f32(&mut out, ag.walk_phase);

            put_f64(&mut out, ag.dna.alpha_sens);
            put_f64(&mut out, ag.dna.lambda_rec);
            put_f64(&mut out, ag.dna.rho_stick);
            put_f64(&mut out, ag.dna.g_scar);
            put_f64(&mut out, ag.dna.crowd_pref);
            for &nv in &ag.dna.niche {
                put_f64(&mut out, nv);
            }
            for &av in &ag.dna.arch {
                put_f64(&mut out, av);
            }
            put_f32(&mut out, ag.dna.dialect);
            put_u32(&mut out, ag.dna.gen);

            put_f64(&mut out, ag.gut_tone);
            put_f64(&mut out, ag.energy);
            put_u32(&mut out, ag.age);
            put_f32(&mut out, ag.age_years);
            put_u32(&mut out, ag.structures_built);
            put_u16(&mut out, ag.collapses_survived);
            put_u8(&mut out, ag.state);
            put_u8(&mut out, ag.hesitate_ticks);
            put_u16(&mut out, ag.rumor_id);
            put_f32(&mut out, ag.rumor_tone);
            put_f32(&mut out, ag.rumor_strength);
            put_u8(&mut out, ag.sex);
            put_u32(&mut out, ag.bond_partner_id);
            put_u8(&mut out, ag.bond_kind);
            put_f32(&mut out, ag.bond_strength);
            put_u8(&mut out, ag.role_tag);
            put_f32(&mut out, ag.satiety);
            put_u8(&mut out, ag.last_meal_kind);
            put_u16(&mut out, ag.hunger_ticks);
            put_f32(&mut out, ag.dna.immunity_base);
            put_f32(&mut out, ag.dna.cog_potential);
            put_f32(&mut out, ag.cog_dev);
            put_u8(&mut out, ag.health_state);
            put_u16(&mut out, ag.disease_ticks);
            put_f32(&mut out, ag.acquired_immunity);
            put_u16(&mut out, ag.strain_seen);
            put_u8(&mut out, ag.stress_cause);
            put_u32(&mut out, ag.follow_id);
            put_f32(&mut out, ag.follow_strength);
            put_f32(&mut out, ag.followers_ema);
            put_u16(&mut out, ag.goal_x);
            put_u16(&mut out, ag.goal_y);
            put_u16(&mut out, ag.goal_ttl);
            put_u8(&mut out, ag.goal_kind);
            put_u8(&mut out, ag.last_dir);
        }

        out
    }

    /// Reconstructs a `StrataWorld` from binary snapshot bytes with strict bounds checks.
    /// Error codes: 1=header/magic, 2=dims, 3=truncated/corrupt payload, 4=srp/guard.
    pub fn load_snapshot(data: &[u8]) -> Result<Self, u32> {
        let mut pos = 0usize;
        if data.get(0..8) != Some(SNAPSHOT_MAGIC.as_slice()) {
            return Err(1);
        }
        pos += 8;
        let version = get_u32(data, &mut pos).ok_or(1u32)?;
        if !(1..=SNAPSHOT_VERSION).contains(&version) {
            return Err(1);
        }

        let seed = get_u32(data, &mut pos).ok_or(2u32)?;
        let n = get_u32(data, &mut pos).ok_or(2u32)? as usize;
        if !(16..=256).contains(&n) {
            return Err(2);
        }
        let max_pop = get_u32(data, &mut pos).ok_or(2u32)? as usize;
        let min_pop = get_u32(data, &mut pos).ok_or(2u32)? as usize;
        if max_pop == 0 || max_pop > 8192 || min_pop > max_pop {
            return Err(2);
        }

        let mut w = StrataWorld::new(seed, n);
        w.max_pop = max_pop;
        w.min_pop = min_pop;
        w.agent_packed.resize(max_pop * crate::world::AGENT_STRIDE, 0.0);

        w.env_rng = Mulberry32::from_state(get_u32(data, &mut pos).ok_or(3u32)?);
        w.l1_rng = Mulberry32::from_state(get_u32(data, &mut pos).ok_or(3u32)?);
        w.agent_rng = Mulberry32::from_state(get_u32(data, &mut pos).ok_or(3u32)?);
        w.evo_rng = Mulberry32::from_state(get_u32(data, &mut pos).ok_or(3u32)?);

        if !w.srp.read_state(data, &mut pos) {
            return Err(4);
        }
        if !w.guard.read_state(data, &mut pos) {
            return Err(4);
        }

        w.tick = get_u64(data, &mut pos).ok_or(3u32)?;
        w.ticks_per_season = get_u64(data, &mut pos).ok_or(3u32)?.max(1);
        w.season = get_u32(data, &mut pos).ok_or(3u32)?;
        w.year = get_u32(data, &mut pos).ok_or(3u32)?;
        w.day_of_year = get_u32(data, &mut pos).ok_or(3u32)?.clamp(1, 365);
        w.day_seconds = get_f64(data, &mut pos).ok_or(3u32)?;
        w.realtime_macro_accum = get_f64(data, &mut pos).ok_or(3u32)?;

        w.planet_mineral_shift = get_f64(data, &mut pos).ok_or(3u32)?;
        for slot in &mut w.planet_arch_bias {
            *slot = get_f64(data, &mut pos).ok_or(3u32)?;
        }
        w.initial_total_matter = get_f64(data, &mut pos).ok_or(3u32)?;
        w.matter_error = get_f64(data, &mut pos).ok_or(3u32)?;

        w.l1_humidity = get_f64(data, &mut pos).ok_or(3u32)?;
        w.l1_tension = get_f64(data, &mut pos).ok_or(3u32)?;
        w.l1_miasma = get_f64(data, &mut pos).ok_or(3u32)?;

        let has_cat = get_u8(data, &mut pos).ok_or(3u32)?;
        w.catastrophe = if has_cat != 0 {
            Some(Catastrophe {
                kind: get_u32(data, &mut pos).ok_or(3u32)?,
                cx: (get_u32(data, &mut pos).ok_or(3u32)? as usize).min(n - 1),
                cy: (get_u32(data, &mut pos).ok_or(3u32)? as usize).min(n - 1),
                radius: get_f64(data, &mut pos).ok_or(3u32)?,
                ticks_left: get_u16(data, &mut pos).ok_or(3u32)?,
                total_ticks: get_u16(data, &mut pos).ok_or(3u32)?.max(1),
            })
        } else {
            None
        };
        w.collapse_count = get_u32(data, &mut pos).ok_or(3u32)?;
        w.collapse_cooldown = get_u32(data, &mut pos).ok_or(3u32)?;
        w.focus_counted_catastrophe_id = get_u32(data, &mut pos).ok_or(3u32)?;

        w.pebble_budget = get_u32(data, &mut pos).ok_or(3u32)?;
        w.pebble_max = get_u32(data, &mut pos).ok_or(3u32)?;
        w.pebble_recharge_ticks = get_u32(data, &mut pos).ok_or(3u32)?;
        w.next_agent_id = get_u32(data, &mut pos).ok_or(3u32)?;
        w.season_build_count = get_u32(data, &mut pos).ok_or(3u32)?;

        w.focused_agent_id = get_u32(data, &mut pos).ok_or(3u32)?;
        w.focused_lineage_id = get_u32(data, &mut pos).ok_or(3u32)?;
        w.focus_generation_hops = get_u32(data, &mut pos).ok_or(3u32)?;
        w.focus_last_ancestor_cause = get_u8(data, &mut pos).ok_or(3u32)?;
        w.focus_last_ancestor_age = get_f32(data, &mut pos).ok_or(3u32)?;
        w.focus_last_ancestor_builds = get_u32(data, &mut pos).ok_or(3u32)?;
        w.focus_last_ancestor_death_year = get_u32(data, &mut pos).ok_or(3u32)?;
        w.focus_vortex_ttl = get_f32(data, &mut pos).ok_or(3u32)?;
        w.focus_bias_scent = get_f32(data, &mut pos).ok_or(3u32)?;
        w.focus_bias_fear = get_f32(data, &mut pos).ok_or(3u32)?;
        w.focus_recent_events = get_u32(data, &mut pos).ok_or(3u32)?;

        w.rumor_seq = get_u16(data, &mut pos).ok_or(3u32)?;
        w.active_rumor_id = get_u16(data, &mut pos).ok_or(3u32)?;
        w.active_rumor_tone = get_f32(data, &mut pos).ok_or(3u32)?;
        w.active_rumor_carriers = get_u32(data, &mut pos).ok_or(3u32)?;
        w.active_rumor_peak_carriers = get_u32(data, &mut pos).ok_or(3u32)?;
        w.active_rumor_seed_year = get_u32(data, &mut pos).ok_or(3u32)?;
        w.active_rumor_gen_span = get_u32(data, &mut pos).ok_or(3u32)?;
        w.dialect_divergence = get_f32(data, &mut pos).ok_or(3u32)?;
        if version >= 3 {
            w.weather_kind = get_u8(data, &mut pos).ok_or(3u32)?.min(4);
            w.weather_intensity = get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 1.0);
            w.weather_timer = get_u16(data, &mut pos).ok_or(3u32)?;
        } else {
            w.weather_kind = 0;
            w.weather_intensity = 0.0;
            w.weather_timer = 24;
        }
        w.bridges_collapsed_total = if version >= 4 {
            get_u32(data, &mut pos).ok_or(3u32)?
        } else {
            0
        };
        w.famine_years_total = if version >= 5 {
            get_u32(data, &mut pos).ok_or(3u32)?
        } else {
            0
        };
        if version >= 6 {
            w.year_hungry_peak_ratio = get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 1.0);
            w.active_strain_id = get_u16(data, &mut pos).ok_or(3u32)?;
            w.epidemic_cooldown = get_u32(data, &mut pos).ok_or(3u32)?;
            w.epidemic_wave_counted = get_u8(data, &mut pos).ok_or(3u32)? != 0;
            w.infected_count = get_u32(data, &mut pos).ok_or(3u32)?;
            w.epidemic_waves_total = get_u32(data, &mut pos).ok_or(3u32)?;
            w.plague_deaths_total = get_u32(data, &mut pos).ok_or(3u32)?;
            w.active_ooparts = get_u32(data, &mut pos).ok_or(3u32)?;
            w.gifted_born_total = get_u32(data, &mut pos).ok_or(3u32)?;
            w.ooparts_created_total = get_u32(data, &mut pos).ok_or(3u32)?;
            w.ooparts_lost_total = get_u32(data, &mut pos).ok_or(3u32)?;
        } else {
            w.year_hungry_peak_ratio = 0.0;
            w.active_strain_id = 1;
            w.epidemic_cooldown = (w.ticks_per_season * 14) as u32;
            w.epidemic_wave_counted = false;
            w.infected_count = 0;
            w.epidemic_waves_total = 0;
            w.plague_deaths_total = 0;
            w.active_ooparts = 0;
            w.gifted_born_total = 0;
            w.ooparts_created_total = 0;
            w.ooparts_lost_total = 0;
        }
        if version >= 7 {
            w.open_gathering_eras = get_u32(data, &mut pos).ok_or(3u32)?;
            w.closed_enclosure_eras = get_u32(data, &mut pos).ok_or(3u32)?;
            w.era_open_counted_year = get_u32(data, &mut pos).ok_or(3u32)?;
            w.era_closed_counted_year = get_u32(data, &mut pos).ok_or(3u32)?;
        } else {
            w.open_gathering_eras = 0;
            w.closed_enclosure_eras = 0;
            w.era_open_counted_year = 0;
            w.era_closed_counted_year = 0;
        }
        w.focus_memorials = [crate::world::FocusMemorial::default(); crate::world::MAX_FOCUS_MEMORIALS];
        w.focus_memorial_len = 0;
        w.focus_memorial_seq = 0;
        w.focus_memorial_packed.fill(0.0);
        if version >= 8 {
            w.focus_memorial_seq = get_u32(data, &mut pos).ok_or(3u32)?;
            let mem_len = get_u8(data, &mut pos).ok_or(3u32)? as usize;
            if mem_len > crate::world::MAX_FOCUS_MEMORIALS {
                return Err(3);
            }
            w.focus_memorial_len = mem_len;
            for m in &mut w.focus_memorials[..mem_len] {
                m.seq = get_u32(data, &mut pos).ok_or(3u32)?;
                m.citizen_id = get_u32(data, &mut pos).ok_or(3u32)?;
                m.sex = get_u8(data, &mut pos).ok_or(3u32)? & 1;
                m.role_tag = get_u8(data, &mut pos).ok_or(3u32)?.min((crate::world::ROLE_COUNT - 1) as u8);
                m.generation = get_u32(data, &mut pos).ok_or(3u32)?;
                m.birth_year = get_u32(data, &mut pos).ok_or(3u32)?;
                m.death_year = get_u32(data, &mut pos).ok_or(3u32)?;
                m.age_years = get_f32(data, &mut pos).ok_or(3u32)?;
                m.cause = get_u8(data, &mut pos).ok_or(3u32)?;
                m.structures_built = get_u32(data, &mut pos).ok_or(3u32)?;
                m.collapses_survived = get_u16(data, &mut pos).ok_or(3u32)?;
                m.place_code = get_u8(data, &mut pos).ok_or(3u32)?.min(7);
                m.heir_id = get_u32(data, &mut pos).ok_or(3u32)?;
                m.heir_relation = get_u8(data, &mut pos).ok_or(3u32)?.min(3);
                m.dialect = get_f32(data, &mut pos).ok_or(3u32)?.clamp(-1.0, 1.0);
            }
        }

        let v_len = get_u32(data, &mut pos).ok_or(3u32)?;
        if v_len > 1024 {
            return Err(3);
        }
        w.vortices.clear();
        for _ in 0..v_len {
            w.vortices.push(Vortex {
                x: (get_u32(data, &mut pos).ok_or(3u32)? as usize).min(n - 1),
                y: (get_u32(data, &mut pos).ok_or(3u32)? as usize).min(n - 1),
                ttl: get_u16(data, &mut pos).ok_or(3u32)?,
                max_ttl: get_u16(data, &mut pos).ok_or(3u32)?.max(1),
                strength: get_f64(data, &mut pos).ok_or(3u32)?,
            });
        }

        w.live_oe = get_f64(data, &mut pos).ok_or(3u32)?;
        let e_len = get_u32(data, &mut pos).ok_or(3u32)?;
        if e_len > 256 {
            return Err(3);
        }
        w.asal_embeddings.clear();
        for _ in 0..e_len {
            let mut emb = [0.0f64; EMBED_DIM];
            for slot in &mut emb {
                *slot = get_f64(data, &mut pos).ok_or(3u32)?;
            }
            w.asal_embeddings.push(emb);
        }

        // Clear structure arrays before reading sparse entries
        w.struct_alive.fill(0);
        w.struct_mass.fill(0.0);
        w.struct_energy.fill(0.0);
        w.struct_v.fill(0.0);
        w.struct_p.fill(0.0);
        w.struct_m.fill(0.0);
        w.struct_r.fill(0.0);
        w.struct_c.fill(0.0);
        w.struct_b.fill(0.0);
        w.struct_g_scar.fill(0.0);
        w.struct_bonds.fill(0);
        w.struct_bond_mask.fill(0);
        w.struct_gen.fill(0);
        w.struct_craft.fill(0.0);
        w.struct_oopart_kind.fill(0);
        w.bridge_closed.fill(0);
        w.bridge_dist.fill(255);
        w.bridge_was_closed.fill(0);
        w.closed_bridges = 0;
        w.active_bridge_spans = 0;

        for i in 0..w.cells {
            w.elevation[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.water[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.fertility[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.soil_matter[i] = get_f64(data, &mut pos).ok_or(3u32)?;
            w.strata_matter[i] = get_f64(data, &mut pos).ok_or(3u32)?;
            w.strata_trait_r[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.strata_trait_v[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.trails[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.shared_scar[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.karma_scent[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.karma_fear[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.struct_topo[i] = get_u8(data, &mut pos).ok_or(3u32)?;
            w.struct_dialect[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.tile_rumor[i] = get_f32(data, &mut pos).ok_or(3u32)?;
            if version >= 3 {
                w.forest[i] = get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 1.0);
            } else {
                let x = i % n;
                let y = i / n;
                let seed_f = (seed & 0xFFFF) as f32 * 0.013;
                let wave = (x as f32 * 0.21 + seed_f).sin() * (y as f32 * 0.19 - seed_f).cos() + 0.5;
                w.forest[i] = if w.water[i] <= 0.64 && w.fertility[i] > 0.45 && wave > 0.55 {
                    ((wave - 0.50) * w.fertility[i] * 1.25).clamp(0.0, 0.85)
                } else {
                    0.0
                };
            }
            if version >= 5 {
                w.tile_food[i] = get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 1.5);
                w.tile_food_kind[i] = get_u8(data, &mut pos).ok_or(3u32)?.min(3);
                w.granary_food[i] = get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 15.0);
            } else if w.water[i] <= 0.68 {
                if w.struct_topo[i] == 1 {
                    w.tile_food_kind[i] = 3;
                    w.tile_food[i] = (0.30 + w.fertility[i] * 0.55).min(0.95);
                } else if w.forest[i] >= 0.24 {
                    w.tile_food_kind[i] = 2;
                    w.tile_food[i] = (0.24 + w.forest[i] * 0.55).min(0.90);
                } else {
                    w.tile_food_kind[i] = 0;
                    w.tile_food[i] = (0.14 * w.fertility[i]).min(0.20);
                }
                w.granary_food[i] = 0.0;
            }
            w.tile_miasma_sick[i] = if version >= 6 {
                get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 1.0)
            } else {
                0.0
            };
            w.soil_fatigue[i] = if version >= 8 {
                get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 1.0)
            } else {
                0.0
            };
        }

        let alive_count = get_u32(data, &mut pos).ok_or(3u32)? as usize;
        if alive_count > w.cells {
            return Err(3);
        }
        for _ in 0..alive_count {
            let idx = get_u32(data, &mut pos).ok_or(3u32)? as usize;
            if idx >= w.cells {
                return Err(3);
            }
            w.struct_alive[idx] = get_u8(data, &mut pos).ok_or(3u32)?;
            w.struct_mass[idx] = get_f64(data, &mut pos).ok_or(3u32)?;
            w.struct_energy[idx] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.struct_v[idx] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.struct_p[idx] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.struct_m[idx] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.struct_r[idx] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.struct_c[idx] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.struct_b[idx] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.struct_g_scar[idx] = get_f32(data, &mut pos).ok_or(3u32)?;
            w.struct_bonds[idx] = get_u8(data, &mut pos).ok_or(3u32)?;
            w.struct_bond_mask[idx] = get_u8(data, &mut pos).ok_or(3u32)?;
            w.struct_gen[idx] = get_u32(data, &mut pos).ok_or(3u32)?;
            w.bridge_was_closed[idx] = if version >= 4 {
                get_u8(data, &mut pos).ok_or(3u32)?.min(2)
            } else {
                0
            };
            if version >= 6 {
                w.struct_craft[idx] = get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 1.0);
                w.struct_oopart_kind[idx] = get_u8(data, &mut pos).ok_or(3u32)?;
            } else {
                w.struct_craft[idx] = 0.0;
                w.struct_oopart_kind[idx] = 0;
            }
        }

        let ag_len = get_u32(data, &mut pos).ok_or(3u32)? as usize;
        if ag_len > max_pop {
            return Err(3);
        }
        w.agents.clear();
        w.agents.reserve(ag_len);
        for _ in 0..ag_len {
            let id = get_u32(data, &mut pos).ok_or(3u32)?;
            let parent_id = get_u32(data, &mut pos).ok_or(3u32)?;
            let lineage_id = get_u32(data, &mut pos).ok_or(3u32)?;
            let birth_year = get_u32(data, &mut pos).ok_or(3u32)?;
            let x = (get_u16(data, &mut pos).ok_or(3u32)? as usize).min(n - 1);
            let y = (get_u16(data, &mut pos).ok_or(3u32)? as usize).min(n - 1);
            let target_x = (get_u16(data, &mut pos).ok_or(3u32)? as usize).min(n - 1);
            let target_y = (get_u16(data, &mut pos).ok_or(3u32)? as usize).min(n - 1);
            let fx = get_f32(data, &mut pos).ok_or(3u32)?;
            let fy = get_f32(data, &mut pos).ok_or(3u32)?;
            let walk_phase = get_f32(data, &mut pos).ok_or(3u32)?;

            let alpha_sens = get_f64(data, &mut pos).ok_or(3u32)?;
            let lambda_rec = get_f64(data, &mut pos).ok_or(3u32)?;
            let rho_stick = get_f64(data, &mut pos).ok_or(3u32)?;
            let g_scar = get_f64(data, &mut pos).ok_or(3u32)?;
            let crowd_pref = get_f64(data, &mut pos).ok_or(3u32)?;
            let niche = [
                get_f64(data, &mut pos).ok_or(3u32)?,
                get_f64(data, &mut pos).ok_or(3u32)?,
                get_f64(data, &mut pos).ok_or(3u32)?,
            ];
            let arch = [
                get_f64(data, &mut pos).ok_or(3u32)?,
                get_f64(data, &mut pos).ok_or(3u32)?,
                get_f64(data, &mut pos).ok_or(3u32)?,
                get_f64(data, &mut pos).ok_or(3u32)?,
                get_f64(data, &mut pos).ok_or(3u32)?,
                get_f64(data, &mut pos).ok_or(3u32)?,
            ];
            let dialect = get_f32(data, &mut pos).ok_or(3u32)?;
            let gen = get_u32(data, &mut pos).ok_or(3u32)?;

            let gut_tone = get_f64(data, &mut pos).ok_or(3u32)?;
            let energy = get_f64(data, &mut pos).ok_or(3u32)?;
            let age = get_u32(data, &mut pos).ok_or(3u32)?;
            let age_years = get_f32(data, &mut pos).ok_or(3u32)?;
            let structures_built = get_u32(data, &mut pos).ok_or(3u32)?;
            let collapses_survived = get_u16(data, &mut pos).ok_or(3u32)?;
            let state = get_u8(data, &mut pos).ok_or(3u32)?;
            let hesitate_ticks = get_u8(data, &mut pos).ok_or(3u32)?;
            let rumor_id = get_u16(data, &mut pos).ok_or(3u32)?;
            let rumor_tone = get_f32(data, &mut pos).ok_or(3u32)?;
            let rumor_strength = get_f32(data, &mut pos).ok_or(3u32)?;
            let sex = if version >= 2 {
                get_u8(data, &mut pos).ok_or(3u32)? & 1
            } else {
                derive_agent_sex(seed, id)
            };
            let (bond_partner_id, bond_kind, bond_strength, saved_role) = if version >= 3 {
                (
                    get_u32(data, &mut pos).ok_or(3u32)?,
                    get_u8(data, &mut pos).ok_or(3u32)?.min(3),
                    get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 1.0),
                    Some(get_u8(data, &mut pos).ok_or(3u32)?.min(if version >= 6 { (crate::world::ROLE_COUNT - 1) as u8 } else { 4 })),
                )
            } else {
                (0u32, 0u8, 0.0f32, None)
            };
            let (satiety, last_meal_kind, hunger_ticks) = if version >= 5 {
                (
                    get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 1.0),
                    get_u8(data, &mut pos).ok_or(3u32)?.min(4),
                    get_u16(data, &mut pos).ok_or(3u32)?,
                )
            } else {
                (0.72f32, 0u8, 0u16)
            };
            let (immunity_base, cog_potential, cog_dev, health_state, disease_ticks, acquired_immunity, strain_seen, stress_cause) =
                if version >= 6 {
                    (
                        get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.15, 0.90),
                        get_f32(data, &mut pos).ok_or(3u32)?.clamp(55.0, 190.0),
                        get_f32(data, &mut pos).ok_or(3u32)?.clamp(-6.0, 6.0),
                        get_u8(data, &mut pos).ok_or(3u32)?.min(3),
                        get_u16(data, &mut pos).ok_or(3u32)?,
                        get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 0.95),
                        get_u16(data, &mut pos).ok_or(3u32)?,
                        get_u8(data, &mut pos).ok_or(3u32)?.min(4),
                    )
                } else {
                    (0.50f32, 95.0f32, 0.0f32, 0u8, 0u16, 0.0f32, 0u16, 0u8)
                };
            let (follow_id, follow_strength, followers_ema) = if version >= 7 {
                (
                    get_u32(data, &mut pos).ok_or(3u32)?,
                    get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 1.0),
                    get_f32(data, &mut pos).ok_or(3u32)?.clamp(0.0, 256.0),
                )
            } else {
                (0u32, 0.0f32, 0.0f32)
            };
            let (goal_x, goal_y, goal_ttl, goal_kind, last_dir) = if version >= 8 {
                (
                    get_u16(data, &mut pos).ok_or(3u32)?.min((n - 1) as u16),
                    get_u16(data, &mut pos).ok_or(3u32)?.min((n - 1) as u16),
                    get_u16(data, &mut pos).ok_or(3u32)?,
                    get_u8(data, &mut pos).ok_or(3u32)?.min(5),
                    get_u8(data, &mut pos).ok_or(3u32)?.min(4),
                )
            } else {
                (0u16, 0u16, 0u16, 0u8, 0u8)
            };

            let mut ag = Agent {
                id,
                parent_id,
                lineage_id,
                birth_year,
                sex,
                x,
                y,
                target_x,
                target_y,
                fx,
                fy,
                walk_phase,
                dna: Genome {
                    alpha_sens,
                    lambda_rec,
                    rho_stick,
                    g_scar,
                    crowd_pref,
                    niche,
                    arch,
                    dialect,
                    gen,
                    immunity_base,
                    cog_potential,
                },
                gut_tone,
                energy,
                age,
                age_years,
                structures_built,
                collapses_survived,
                state,
                hesitate_ticks,
                rumor_id,
                rumor_tone,
                rumor_strength,
                bond_partner_id,
                bond_kind,
                bond_strength,
                role_tag: 0,
                social_icon: 0,
                satiety,
                last_meal_kind,
                hunger_ticks,
                cog_dev,
                health_state,
                disease_ticks,
                acquired_immunity,
                strain_seen,
                stress_cause,
                follow_id,
                follow_strength,
                followers_ema,
                goal_x,
                goal_y,
                goal_ttl,
                goal_kind,
                last_dir,
            };
            ag.role_tag = saved_role.unwrap_or_else(|| compute_role_tag(&ag));
            w.agents.push(ag);
        }

        w.rebuild_follow_caches();
        w.recompute_land_banks();
        w.sync_bridge_arches();
        w.sync_render_buffers();
        Ok(w)
    }
}
