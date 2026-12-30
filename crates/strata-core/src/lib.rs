//! `strata-core` — Pure Rust Headless Riverbed Theory v2 + SRP v6.0 Simulation Engine.
//! Zero external dependencies; compiles identically to native x86_64/ARM64 and wasm32-unknown-unknown.

pub mod guard;
pub mod rng;
pub mod snapshot;
pub mod srp;
pub mod wasm_ffi;
pub mod world;

#[cfg(test)]
mod tests {
    use crate::guard::InterventionError;
    use crate::srp::{trunc_div, EpochCanonicalDeltaNetSrp, SRP_SIZE};
    use crate::world::StrataWorld;

    #[test]
    fn test_trunc_div_symmetric_toward_zero() {
        assert_eq!(trunc_div(7, 3), 2);
        assert_eq!(trunc_div(-7, 3), -2);
        assert_eq!(trunc_div(-1, 65536), 0);
        assert_eq!(trunc_div(1, 65536), 0);
        assert_eq!(trunc_div(-65537, 65536), -1);
    }

    #[test]
    fn test_srp_v6_shuffle_invariance_and_oov_isolation() {
        let mut s1 = EpochCanonicalDeltaNetSrp::new();
        let mut s2 = EpochCanonicalDeltaNetSrp::new();

        let mut events = Vec::new();
        for ep in 1..=80u64 {
            events.push((ep, ((ep * 7) % 16) as usize));
            events.push((ep, ((ep * 11 + 3) % 16) as usize));
            events.push((ep, ((ep * 5 + 1) % 16) as usize));
        }

        for &(ep, k) in &events {
            s1.record_event(ep, k, false);
        }
        // Reverse arrival order + inject OOV events (must have 0-bit effect!)
        for &(ep, k) in events.iter().rev() {
            s2.record_event(ep, k, false);
        }
        s2.record_event(80, 99, true);
        s2.record_event(80, 4, true);

        s1.evaluate(80);
        s2.evaluate(80);

        for i in 0..SRP_SIZE {
            assert_eq!(
                s1.state_matrix[i], s2.state_matrix[i],
                "SRP v6 shuffle/OOV mismatch at index {i}"
            );
        }
        assert_eq!(s2.oov_count, 2);
    }

    #[test]
    fn test_srp_v6_long_term_1000_epoch_no_overflow() {
        let mut srp = EpochCanonicalDeltaNetSrp::new();
        for ep in 1..=1000u64 {
            srp.record_event(ep, (ep % 16) as usize, false);
            srp.record_event(ep, ((ep * 3 + 5) % 16) as usize, false);
            if ep % 50 == 0 {
                srp.record_event(ep, usize::MAX, true);
            }
            let axes = srp.evaluate(ep);
            for a in axes {
                assert!(a.is_finite() && a >= -1.0 && a <= 1.0);
            }
        }
        assert_eq!(srp.oov_count, 20);
    }

    #[test]
    fn test_world_determinism_and_exact_matter_conservation_64x64() {
        let mut a = StrataWorld::new(4201, 64);
        let mut b = StrataWorld::new(4201, 64);
        a.fast_forward_years(20);
        b.fast_forward_years(20);

        for i in 0..a.cells {
            assert_eq!(a.soil_matter[i].to_bits(), b.soil_matter[i].to_bits());
            assert_eq!(a.strata_matter[i].to_bits(), b.strata_matter[i].to_bits());
            assert_eq!(a.struct_alive[i], b.struct_alive[i]);
        }
        assert_eq!(a.srp.state_matrix, b.srp.state_matrix);
        assert!(
            a.matter_error < 1e-9,
            "Matter conservation violated: {}",
            a.matter_error
        );
    }

    #[test]
    fn test_sovereign_catastrophe_p40_p42_lockout_atomicity() {
        let mut w = StrataWorld::new(4201, 32);
        let mut observed_lock = false;
        for _ in 0..(60 * 4 * 50) {
            w.step();
            if w.catastrophe.is_some() {
                let prev_budget = w.pebble_budget;
                let prev_vortices = w.vortices.len();
                let prev_fert = w.fertility[100];
                let r1 = w.apply_minimal_intervention(1, 5, 5);
                let r2 = w.apply_minimal_intervention(2, 5, 5);
                let r3 = w.apply_minimal_intervention(3, 5, 5);
                assert_eq!(r1, InterventionError::SovereignLock);
                assert_eq!(r2, InterventionError::SovereignLock);
                assert_eq!(r3, InterventionError::SovereignLock);
                // P42 Atomicity: zero side effects on refused interventions
                assert_eq!(w.pebble_budget, prev_budget);
                assert_eq!(w.vortices.len(), prev_vortices);
                assert_eq!(w.fertility[100], prev_fert);
                observed_lock = true;
                break;
            }
        }
        assert!(observed_lock, "Expected at least one Sovereign Collapse within 50 years");
    }

    #[test]
    fn test_128x128_emergence_bonds_and_conservation() {
        let mut w = StrataWorld::new(7777, 128);
        w.fast_forward_years(12);
        let struct_count = w.struct_alive.iter().filter(|&&a| a != 0).count();
        let bond_sum: usize = w.struct_bonds.iter().map(|&b| b as usize).sum();
        let courtyards = w.telemetry_packed[24] as usize;
        let corridors = w.telemetry_packed[25] as usize;
        let megas = w.telemetry_packed[26] as usize;
        assert!(struct_count > 100, "Expected emergent structures on 128x128, got {struct_count}");
        assert!(bond_sum > 100, "Expected multi-tile structural bonds, got {bond_sum}");
        assert!(courtyards > 0, "Expected v0.3 enclosed courtyards to emerge, got {courtyards}");
        assert!(corridors > 0, "Expected v0.3 express corridors to emerge, got {corridors}");
        assert!(megas > 0, "Expected v0.3 vertical megastructures to emerge, got {megas}");
        assert!(
            w.matter_error < 1e-8,
            "Exact matter conservation failed on 128x128: {}",
            w.matter_error
        );
    }

    #[test]
    fn test_realtime_1x_clock_and_27s_uzu_vortex_evaporation() {
        let mut w = StrataWorld::new(4201, 48);
        w.fast_forward_years(2);
        let id = w.focus_pick_interesting();
        assert!(id > 0);

        // Trigger UZU voice write-back -> must clamp strictly to [-0.18, +0.18] and start 27.0s vortex
        let code = w.focus_receive_voice(0.8, 0.3, 0.99, -0.99);
        assert_eq!(code, 0);
        assert!((w.focus_bias_scent - 0.18).abs() < 1e-6);
        assert!((w.focus_bias_fear + 0.18).abs() < 1e-6);
        assert!((w.focus_vortex_ttl - 27.0).abs() < 1e-4);

        let start_sec = w.day_seconds;
        for _ in 0..28 {
            w.step_realtime(1.0, 1.0); // Exact 1x real-world speed (1 sim-sec = 1 real-sec)
        }
        let elapsed = (w.day_seconds - start_sec + 86_400.0) % 86_400.0;
        assert!((elapsed - 28.0).abs() < 1e-5, "Expected 28.0s elapsed, got {elapsed}");
        assert_eq!(w.focus_vortex_ttl, 0.0, "27s vortex should have evaporated after 28s");
        assert_ne!(w.focus_recent_events & (1 << 8), 0, "Expected vortex_evaporated event bit");
        assert!(w.matter_error < 1e-9);
    }

    #[test]
    fn test_focus_human_aging_and_direct_lineage_inheritance() {
        let mut w = StrataWorld::new(4201, 48);
        w.fast_forward_years(2);
        let first_id = w.focus_pick_interesting();
        assert!(first_id > 0);
        let initial_lineage = w.focused_lineage_id;
        let initial_age = w.focus_packed[8];

        // +10 years jump: if same citizen survives, age increases by ~10 years
        w.fast_forward_years(10);
        assert_eq!(w.focus_packed[0], 1.0, "Focus should stay active across +10 years");
        if w.focused_agent_id == first_id {
            let age_diff = w.focus_packed[8] - initial_age;
            assert!(
                (age_diff - 10.0).abs() < 0.25,
                "Expected ~10 years of aging, got {age_diff}"
            );
        }

        // Advance 75 more years -> natural human end-of-life MUST trigger direct lineage inheritance!
        w.fast_forward_years(75);
        assert_eq!(w.focus_packed[0], 1.0, "Lineage inheritance should preserve focus");
        assert_eq!(w.focused_lineage_id, initial_lineage, "Lineage ID should be preserved across generations");
        assert!(w.focus_generation_hops >= 1, "Expected at least 1 generational handoff within 85 years");
        assert!(w.focus_last_ancestor_age > 15.0);
        assert!(w.focus_last_ancestor_cause >= 1);
    }

    #[test]
    fn test_diurnal_rhythm_and_night_hearth_resting() {
        let mut w = StrataWorld::new(4201, 48);
        w.fast_forward_years(3);

        // Midday (12:00) vs Midnight (00:00)
        w.day_seconds = 12.0 * 3600.0;
        let day_n = w.night_factor();
        assert!(day_n < 0.05, "Expected bright midday night_factor < 0.05, got {day_n}");

        w.day_seconds = 0.0;
        let night_n = w.night_factor();
        assert!(night_n > 0.90, "Expected deep midnight night_factor > 0.90, got {night_n}");

        let mut resting_seen = 0usize;
        for _ in 0..8 {
            w.step_realtime(15.0, 1.0);
            resting_seen += w.agents.iter().filter(|a| a.state == 4).count();
        }
        assert!(resting_seen > 0, "Expected citizens to rest at shelters/courtyard hearths at night");
        assert!(w.telemetry_packed[33] > 0.85);
    }

    #[test]
    fn test_uzu_rumor_physical_contagion_and_dialect_divergence() {
        let mut w = StrataWorld::new(4201, 64);
        w.fast_forward_years(4);
        let id = w.focus_pick_interesting();
        assert!(id > 0);
        assert!(w.dialect_divergence > 0.05, "Expected riverbank dialect divergence, got {}", w.dialect_divergence);

        // Seed a strong rumor onto focused resident
        let code = w.focus_receive_voice(0.65, 0.35, 0.12, -0.02);
        assert_eq!(code, 0);
        assert_eq!(w.active_rumor_carriers, 1);

        // Step 2 years so rumor spreads across alley encounters and generations
        w.fast_forward_years(2);
        assert!(
            w.active_rumor_peak_carriers > 1,
            "Expected UZU rumor to spread beyond seed citizen, peak={}",
            w.active_rumor_peak_carriers
        );
        assert!(w.telemetry_packed[29] >= w.active_rumor_peak_carriers as f64);
        assert!(w.matter_error < 1e-9);
    }

    #[test]
    fn test_binary_snapshot_roundtrip_bit_exact_determinism() {
        let mut orig = StrataWorld::new(5150, 48);
        orig.fast_forward_years(6);
        let fid = orig.focus_pick_interesting();
        assert!(fid > 0);
        orig.focus_receive_voice(0.4, 0.3, 0.08, 0.02);
        orig.step_n(12);

        let bytes = orig.save_snapshot();
        assert!(bytes.len() > 1000);
        let mut restored = StrataWorld::load_snapshot(&bytes).expect("snapshot load must succeed");

        // Advance both worlds identically and assert 0-bit drift!
        orig.step_n(120);
        restored.step_n(120);

        assert_eq!(orig.year, restored.year);
        assert_eq!(orig.tick, restored.tick);
        assert_eq!(orig.agents.len(), restored.agents.len());
        assert_eq!(orig.srp.state_matrix, restored.srp.state_matrix);
        assert_eq!(orig.active_rumor_carriers, restored.active_rumor_carriers);
        assert_eq!(orig.active_rumor_peak_carriers, restored.active_rumor_peak_carriers);
        assert_eq!(orig.focused_agent_id, restored.focused_agent_id);
        for i in 0..orig.cells {
            assert_eq!(orig.soil_matter[i].to_bits(), restored.soil_matter[i].to_bits());
            assert_eq!(orig.strata_matter[i].to_bits(), restored.strata_matter[i].to_bits());
            assert_eq!(orig.struct_alive[i], restored.struct_alive[i]);
            assert_eq!(orig.struct_dialect[i].to_bits(), restored.struct_dialect[i].to_bits());
        }
        assert!(restored.matter_error < 1e-9);

        // Corrupt/truncated payloads must return Err cleanly (never panic)
        assert!(StrataWorld::load_snapshot(&bytes[..32]).is_err());
        assert!(StrataWorld::load_snapshot(b"BADMAGIC1234").is_err());
    }

    #[test]
    fn test_agent_sex_and_age_cohorts_and_snapshot_preservation() {
        let mut w = StrataWorld::new(4201, 64);
        let females = w.agents.iter().filter(|a| a.sex == 0).count();
        let males = w.agents.iter().filter(|a| a.sex == 1).count();
        assert_eq!(females + males, w.agents.len());
        assert!(females > w.agents.len() / 3 && males > w.agents.len() / 3, "Expected balanced gender ratio");

        let children = w.agents.iter().filter(|a| a.age_years < 15.0).count();
        let youth = w.agents.iter().filter(|a| a.age_years >= 15.0 && a.age_years < 30.0).count();
        let adult = w.agents.iter().filter(|a| a.age_years >= 30.0 && a.age_years < 55.0).count();
        let elder = w.agents.iter().filter(|a| a.age_years >= 55.0).count();
        assert!(children > 0 && youth > 0 && adult > 0 && elder > 0, "Expected all 4 age cohorts at spawn");

        let fid = w.focus_pick_interesting();
        assert!(fid > 0);
        let sex_val = w.focus_packed[56];
        assert!(sex_val == 0.0 || sex_val == 1.0);

        let snap = w.save_snapshot();
        let restored = StrataWorld::load_snapshot(&snap).expect("v2 snapshot load must succeed");
        assert_eq!(restored.focus_packed[56], sex_val);
        for (a, b) in w.agents.iter().zip(restored.agents.iter()) {
            assert_eq!(a.sex, b.sex);
            assert_eq!(a.age_years.to_bits(), b.age_years.to_bits());
        }
    }

    #[test]
    fn test_compact_buffers_forest_ecology_and_weather() {
        let mut w = StrataWorld::new(4201, 64);
        assert!(w.tree_compact_count > 0, "Expected initial woodland groves at spawn");
        let initial_forest_sum: f32 = w.forest.iter().sum();
        assert!(initial_forest_sum > 10.0);

        w.fast_forward_years(8);
        let alive_structs = w.struct_alive.iter().filter(|&&a| a != 0).count();
        assert_eq!(
            w.struct_compact_count, alive_structs,
            "Compact struct count must match alive structure count"
        );
        // Any built tile must have cleared forest
        for i in 0..w.cells {
            if w.struct_alive[i] != 0 {
                assert_eq!(w.forest[i], 0.0, "Built tile {i} should clear forest");
            }
        }
        assert!(w.telemetry_packed[36] > 0.0, "Expected forest_tiles telemetry > 0");
        assert!(
            w.tree_compact_count <= w.cells / 2,
            "Woodland should stay in natural groves, not carpet whole map: {}",
            w.tree_compact_count
        );
        assert!(w.matter_error < 1e-9, "Forest/weather must not perturb mineral matter conservation");

        // Advance several weather timer cycles and verify weather state changes occur
        let mut seen_kinds = [false; 5];
        for _ in 0..160 {
            w.step();
            seen_kinds[(w.weather_kind as usize).min(4)] = true;
        }
        let distinct = seen_kinds.iter().filter(|&&b| b).count();
        assert!(distinct >= 2, "Expected autonomous weather transitions across seasons, got {distinct}");
    }

    #[test]
    fn test_social_bonds_drama_markers_and_v3_snapshot_roundtrip() {
        let mut orig = StrataWorld::new(7777, 48);
        orig.fast_forward_years(5);
        let fid = orig.focus_pick_interesting();
        assert!(fid > 0);
        orig.focus_receive_voice(0.6, 0.3, 0.1, 0.0);
        orig.step_n(24);

        let bonded = orig.telemetry_packed[37] as usize;
        assert!(bonded > 0, "Expected social bonds to form within 5 years, got {bonded}");
        assert!(orig.drama_count <= crate::world::MAX_DRAMA_MARKERS);
        assert!(orig.focus_packed[63] >= 0.0 && orig.focus_packed[63] < crate::world::ROLE_COUNT as f64);

        let snap = orig.save_snapshot();
        let mut restored = StrataWorld::load_snapshot(&snap).expect("v3 snapshot load must succeed");
        assert_eq!(restored.weather_kind, orig.weather_kind);
        assert_eq!(restored.weather_intensity.to_bits(), orig.weather_intensity.to_bits());
        assert_eq!(restored.weather_timer, orig.weather_timer);
        assert_eq!(restored.struct_compact_count, orig.struct_compact_count);
        assert_eq!(restored.tree_compact_count, orig.tree_compact_count);
        for i in 0..orig.cells {
            assert_eq!(orig.forest[i].to_bits(), restored.forest[i].to_bits());
        }
        for (a, b) in orig.agents.iter().zip(restored.agents.iter()) {
            assert_eq!(a.bond_partner_id, b.bond_partner_id);
            assert_eq!(a.bond_kind, b.bond_kind);
            assert_eq!(a.bond_strength.to_bits(), b.bond_strength.to_bits());
            assert_eq!(a.role_tag, b.role_tag);
        }

        // Bit-exact continuation after v3 restore
        orig.step_n(60);
        restored.step_n(60);
        assert_eq!(orig.weather_kind, restored.weather_kind);
        assert_eq!(orig.struct_compact_count, restored.struct_compact_count);
        assert_eq!(orig.srp.state_matrix, restored.srp.state_matrix);
        assert!(restored.matter_error < 1e-9);
    }

    #[test]
    fn test_somatic_homeostasis_balanced_mood_and_diverse_focus_picks() {
        let mut w = StrataWorld::new(4201, 64);
        w.fast_forward_years(10);

        let mean_gut: f64 = w.agents.iter().map(|a| a.gut_tone).sum::<f64>() / (w.agents.len() as f64);
        let calm_count = w.agents.iter().filter(|a| a.gut_tone > 0.20).count();
        let uneasy_count = w.agents.iter().filter(|a| a.gut_tone < -0.20).count();
        assert!(
            (-0.18..=0.38).contains(&mean_gut),
            "Expected balanced mean gut_tone in [-0.18, 0.38], got {mean_gut:.3}"
        );
        assert!(calm_count > 0, "Expected calm residents (> 0.20), got 0");
        assert!(uneasy_count > 0, "Expected uneasy residents (< -0.20), got 0");

        let mut picked = std::collections::HashSet::new();
        for _ in 0..8 {
            let id = w.focus_pick_interesting();
            assert!(id > 0);
            picked.insert(id);
        }
        assert!(
            picked.len() >= 5,
            "Expected >= 5 distinct IDs across 8 consecutive picks, got {}",
            picked.len()
        );
    }

    #[test]
    fn test_autonomous_bank_to_bank_bridges_and_flood_cascade_conservation() {
        let mut w = StrataWorld::new(4201, 128);
        w.fast_forward_years(15);

        let water_tiles = w.water.iter().filter(|&&v| v > 0.68).count();
        let bridge_tiles = w.struct_alive.iter().filter(|&&a| a == 2).count();
        assert!(
            (2..=5).contains(&w.closed_bridges),
            "Expected 2..=5 closed bank-to-bank bridges on 128x128 SEED 4201 Y15, got {} (bridge_tiles={bridge_tiles}, water_tiles={water_tiles})",
            w.closed_bridges
        );
        assert!(
            bridge_tiles < water_tiles / 3,
            "Bridges should not dam the river: bridge_tiles={bridge_tiles}, water_tiles={water_tiles}"
        );
        assert!(
            w.matter_error < 1e-8,
            "Matter conservation violated before flood: {}",
            w.matter_error
        );
        assert_eq!(w.telemetry_packed[38] as u32, w.closed_bridges);
        assert_eq!(w.telemetry_packed[39] as u32, w.bridges_collapsed_total);

        // Pick a closed bridge tile and trigger a Great Flood (kind = 5) directly on it
        let closed_idx = (0..w.cells)
            .find(|&i| w.struct_alive[i] == 2 && w.bridge_closed[i] == 1)
            .expect("Expected at least one closed bridge tile");
        let bx = closed_idx % w.n;
        let by = closed_idx / w.n;
        w.catastrophe = Some(crate::world::Catastrophe {
            kind: 5,
            cx: bx,
            cy: by,
            radius: 6.5,
            ticks_left: 34,
            total_ticks: 34,
        });

        // P40/P42 lockout must hold during Great Flood
        assert_eq!(
            w.apply_minimal_intervention(1, bx, by),
            InterventionError::SovereignLock
        );

        let before_collapsed = w.bridges_collapsed_total;
        w.step_n(44);
        assert!(
            w.bridges_collapsed_total > before_collapsed,
            "Expected Great Flood to snap at least one closed bridge arch: before={before_collapsed}, after={}",
            w.bridges_collapsed_total
        );
        assert!(
            w.matter_error < 1e-8,
            "Matter conservation violated after flood cascade: {}",
            w.matter_error
        );

        // Snapshot v4 round-trip & bit-exact continuation
        let snap = w.save_snapshot();
        let mut restored = StrataWorld::load_snapshot(&snap).expect("v4 snapshot load must succeed");
        assert_eq!(restored.closed_bridges, w.closed_bridges);
        assert_eq!(restored.bridges_collapsed_total, w.bridges_collapsed_total);
        w.step_n(60);
        restored.step_n(60);
        assert_eq!(restored.closed_bridges, w.closed_bridges);
        assert_eq!(restored.bridges_collapsed_total, w.bridges_collapsed_total);
        assert_eq!(restored.srp.state_matrix, w.srp.state_matrix);
        assert!(restored.matter_error < 1e-8);
    }

    #[test]
    fn test_organic_food_cycle_granaries_and_v5_snapshot() {
        let mut w = StrataWorld::new(4201, 64);
        w.fast_forward_years(8);

        assert!(w.food_total_supply > 50.0, "Expected organic food supply > 50, got {}", w.food_total_supply);
        assert!(
            (1..=40).contains(&w.granary_count),
            "Expected rare emergent granaries in 1..=40 on 64x64, got {}",
            w.granary_count
        );
        assert!(
            w.famine_years_total <= w.year,
            "famine_years_total ({}) must not exceed calendar years ({})",
            w.famine_years_total,
            w.year
        );
        let meal_kinds: std::collections::HashSet<u8> = w
            .agents
            .iter()
            .map(|a| a.last_meal_kind)
            .filter(|&k| (1..=4).contains(&k))
            .collect();
        assert!(
            meal_kinds.len() >= 2,
            "Expected >= 2 distinct meal kinds consumed, got {:?}",
            meal_kinds
        );
        let mean_sat: f64 = w.agents.iter().map(|a| a.satiety as f64).sum::<f64>() / (w.agents.len() as f64);
        assert!(
            (0.45..=0.98).contains(&mean_sat),
            "Expected balanced mean satiety in [0.45, 0.98], got {mean_sat:.3}"
        );
        assert!(w.matter_error < 1e-8, "Organic food must not perturb mineral matter error: {}", w.matter_error);
        assert!((w.telemetry_packed[40] - w.food_total_supply as f64).abs() < 1e-4);
        assert_eq!(w.telemetry_packed[41] as u32, w.granary_count);
        assert_eq!(w.telemetry_packed[42] as u32, w.hungry_citizens);
        assert_eq!(w.telemetry_packed[43] as u32, w.famine_years_total);

        // Seasonal check: Autumn food supply vs Winter food supply
        let mut autumn_food = 0.0f32;
        let mut winter_food = f32::MAX;
        for _ in 0..((w.ticks_per_season * 5) / 10) {
            w.step_n(10);
            if w.season == 3 {
                autumn_food = autumn_food.max(w.food_total_supply);
            }
            if w.season == 4 {
                winter_food = winter_food.min(w.food_total_supply);
            }
        }
        assert!(
            autumn_food > winter_food,
            "Expected seasonal cycle autumn_food ({autumn_food:.1}) > winter_food ({winter_food:.1})"
        );

        // v6 snapshot round-trip & bit-exact continuation
        let snap = w.save_snapshot();
        let mut restored = StrataWorld::load_snapshot(&snap).expect("v6 snapshot load must succeed");
        assert_eq!(restored.granary_count, w.granary_count);
        assert_eq!(restored.famine_years_total, w.famine_years_total);
        assert_eq!(restored.food_total_supply.to_bits(), w.food_total_supply.to_bits());
        for (a, b) in w.agents.iter().zip(restored.agents.iter()) {
            assert_eq!(a.satiety.to_bits(), b.satiety.to_bits());
            assert_eq!(a.last_meal_kind, b.last_meal_kind);
            assert_eq!(a.hunger_ticks, b.hunger_ticks);
            assert_eq!(a.dna.immunity_base.to_bits(), b.dna.immunity_base.to_bits());
            assert_eq!(a.dna.cog_potential.to_bits(), b.dna.cog_potential.to_bits());
        }
        w.step_n(60);
        restored.step_n(60);
        assert_eq!(restored.food_total_supply.to_bits(), w.food_total_supply.to_bits());
        assert_eq!(restored.granary_count, w.granary_count);
        assert_eq!(restored.srp.state_matrix, w.srp.state_matrix);
        assert!(restored.matter_error < 1e-8);
    }

    #[test]
    fn test_epidemic_contagion_nutrition_link_weak_immunity_and_extinction_guard() {
        let mut w = StrataWorld::new(5150, 64);
        assert_eq!(w.infected_count, 0);
        w.fast_forward_years(6);
        assert_eq!(w.infected_count, 0, "Expected calm baseline before epidemic spark");

        // Spark a controlled outbreak in a dense cluster (half well-fed, half hungry)
        let cx = w.n / 2;
        let cy = w.n / 2;
        w.active_strain_id = w.active_strain_id.wrapping_add(1).max(1);
        for (idx, ag) in w.agents.iter_mut().take(48).enumerate() {
            ag.x = cx + (idx % 3);
            ag.y = cy + ((idx / 3) % 3);
            ag.target_x = ag.x;
            ag.target_y = ag.y;
            ag.fx = ag.x as f32;
            ag.fy = ag.y as f32;
            ag.acquired_immunity = 0.0;
            ag.satiety = if idx < 24 { 0.20 } else { 0.88 };
            if idx < 4 {
                ag.health_state = 1;
                ag.disease_ticks = 0;
            } else {
                ag.health_state = 0;
            }
        }

        let mut peak_infected = 0u32;
        for _ in 0..8 {
            w.step_n(5);
            peak_infected = peak_infected.max(w.infected_count);
        }
        let recovered_imm = w.agents.iter().filter(|a| a.acquired_immunity > 0.2).count();
        assert!(
            peak_infected > 4 || recovered_imm > 0,
            "Expected epidemic spread or recovery immunity: peak={peak_infected}, recovered={recovered_imm}"
        );
        assert!(
            w.agents.len() >= w.min_pop,
            "Extinction guard violated: len={} < min_pop={}",
            w.agents.len(),
            w.min_pop
        );
        assert!(w.matter_error < 1e-8);
        assert_eq!(w.telemetry_packed[44] as u32, w.infected_count);
        assert_eq!(w.telemetry_packed[45] as u32, w.epidemic_waves_total);
        assert_eq!(w.telemetry_packed[46] as u32, w.plague_deaths_total);

        // v6 snapshot bit-exact continuation during active epidemic
        let snap = w.save_snapshot();
        let mut restored = StrataWorld::load_snapshot(&snap).expect("v6 epidemic snapshot load failed");
        assert_eq!(restored.active_strain_id, w.active_strain_id);
        assert_eq!(restored.infected_count, w.infected_count);
        w.step_n(40);
        restored.step_n(40);
        assert_eq!(restored.infected_count, w.infected_count);
        assert_eq!(restored.plague_deaths_total, w.plague_deaths_total);
        assert_eq!(restored.epidemic_waves_total, w.epidemic_waves_total);
        assert_eq!(restored.srp.state_matrix, w.srp.state_matrix);
        assert!(restored.matter_error < 1e-8);
    }

    #[test]
    fn test_cognitive_distribution_mu95_gifted_ooparts_and_maintenance_dilemma() {
        let mut w = StrataWorld::new(4201, 128);
        w.fast_forward_years(15);

        let (mean_cog, std_cog, live_gifted, _born_total) = w.cognitive_stats_for_test();
        assert!(
            (90.0..=100.0).contains(&mean_cog),
            "Expected latent cognition mean near 95 (90..=100), got {mean_cog:.2}"
        );
        assert!(
            (8.0..=18.0).contains(&std_cog),
            "Expected realistic cognitive spread (8..=18), got {std_cog:.2}"
        );
        assert!(
            live_gifted <= ((w.agents.len() / 100).max(2) as u32),
            "Expected ultra-rare gifted fraction, got {live_gifted} out of {}",
            w.agents.len()
        );

        // Deterministic OOPArts lifecycle: spawn a visionary on an existing building
        let target_idx = (0..w.cells)
            .find(|&i| w.struct_alive[i] == 1 && w.struct_topo[i] != 1)
            .expect("Expected at least one alive land structure");
        let tx = target_idx % w.n;
        let ty = target_idx / w.n;
        let vis_id = w.spawn_gifted_for_test(tx, ty);
        w.step_n(35);
        let oop_idx = (0..w.cells)
            .find(|&i| w.struct_craft[i] >= 0.25 && (w.struct_oopart_kind[i] & 0x7F) != 0 && (w.struct_oopart_kind[i] & 0x80) == 0)
            .expect("Expected visionary to craft at least one intact OOPArt");
        assert!(
            w.ooparts_created_total >= 1 && w.active_ooparts >= 1,
            "Expected visionary to craft an OOPArt: created={}, active={}, craft={:.2}",
            w.ooparts_created_total,
            w.active_ooparts,
            w.struct_craft[oop_idx]
        );
        assert_eq!(w.active_ooparts + w.ooparts_lost_total, w.ooparts_created_total);
        assert_eq!(w.telemetry_packed[47] as u32, w.active_ooparts);
        assert_eq!(w.telemetry_packed[48] as u32, w.ooparts_created_total);

        // Remove visionary & any high-cog caretakers nearby (post-mortem maintenance dilemma)
        for _ in 0..4 {
            for ag in &mut w.agents {
                if ag.id == vis_id || ag.effective_cognition() >= 120.0 {
                    ag.dna.cog_potential = 95.0;
                    ag.cog_dev = 0.0;
                    ag.role_tag = 0;
                }
            }
            w.step_n(85);
        }
        assert!(
            w.struct_craft[oop_idx] < 0.25 && w.ooparts_lost_total >= 1,
            "Expected untended OOPArt to degrade into lost relic under average population: craft={:.3}, lost={}",
            w.struct_craft[oop_idx],
            w.ooparts_lost_total
        );
        assert_eq!(w.active_ooparts + w.ooparts_lost_total, w.ooparts_created_total);
        assert_eq!(w.telemetry_packed[49] as u32, w.ooparts_lost_total);
        assert!(w.matter_error < 1e-8);

        // v6 snapshot bit-exact continuation
        let snap = w.save_snapshot();
        let mut restored = StrataWorld::load_snapshot(&snap).expect("v6 OOPArt snapshot load failed");
        assert_eq!(restored.ooparts_created_total, w.ooparts_created_total);
        assert_eq!(restored.ooparts_lost_total, w.ooparts_lost_total);
        assert_eq!(restored.struct_craft[oop_idx].to_bits(), w.struct_craft[oop_idx].to_bits());
        w.step_n(30);
        restored.step_n(30);
        assert_eq!(restored.ooparts_lost_total, w.ooparts_lost_total);
        assert_eq!(restored.srp.state_matrix, w.srp.state_matrix);
        assert!(restored.matter_error < 1e-8);
    }

    #[test]
    fn test_emergent_11_roles_roster_query_and_overheard_pairs() {
        use crate::world::{OVERHEARD_LEN, ROLE_COUNT, ROSTER_STRIDE};
        let mut w = StrataWorld::new(4201, 128);
        w.step_n(15 * 4 * 60);

        let total_roles: u32 = w.role_counts.iter().sum();
        assert_eq!(total_roles as usize, w.agents.len());
        let populated = w.role_counts.iter().filter(|&&c| c > 0).count();
        assert!(
            populated >= 6,
            "Expected >= 6 distinct lived roles at Y15, got {} ({:?})",
            populated,
            w.role_counts
        );
        let max_share = *w.role_counts.iter().max().unwrap() as f64 / (w.agents.len().max(1) as f64);
        assert!(
            max_share <= 0.55,
            "No single role should monopolize population: max_share={:.3} ({:?})",
            max_share,
            w.role_counts
        );
        assert!(w.agents.iter().all(|a| (a.role_tag as usize) < ROLE_COUNT));

        // Roster filter & pagination checks
        let all_rows = w.query_roster(-1, -1, -1, 0, 0, 0);
        assert_eq!(all_rows, 80);
        assert_eq!(w.roster_total_matched as usize, w.agents.len());
        let page2 = w.query_roster(-1, -1, -1, 0, 0, 80);
        assert!(page2 > 0);
        assert_ne!(w.roster_packed[0], 0.0);

        // Pick a populated role, filter by it, then verify every packed row matches
        let target_role = w.role_counts.iter().enumerate().find(|(_, &c)| c > 0).unwrap().0 as i32;
        let r_rows = w.query_roster(target_role, -1, -1, 0, 0, 0) as usize;
        assert!(r_rows > 0 && r_rows <= 80);
        for i in 0..r_rows {
            let o = i * ROSTER_STRIDE;
            assert_eq!(w.roster_packed[o + 3] as i32, target_role);
        }

        // Substring ID lookup
        let probe_id = w.agents[0].id;
        let id_rows = w.query_roster(-1, -1, -1, 0, probe_id, 0) as usize;
        assert!(id_rows >= 1);
        assert!((0..id_rows).any(|i| w.roster_packed[i * ROSTER_STRIDE] as u32 == probe_id));

        // Sex & age cohort filter
        let m_elder = w.query_roster(-1, 3, 1, 0, 0, 0) as usize;
        for i in 0..m_elder {
            let o = i * ROSTER_STRIDE;
            assert_eq!(w.roster_packed[o + 2] as i32, 1);
            assert!(w.roster_packed[o + 1] >= 55.0);
        }

        // focus_by_id + lookup_agent_pos + overheard_packed
        let focused = w.focus_by_id(probe_id);
        assert_eq!(focused, probe_id);
        let pos_ptr = w.lookup_agent_pos(probe_id);
        let pos = unsafe { core::slice::from_raw_parts(pos_ptr, 4) };
        assert_eq!(pos[0], 1.0);

        // Ensure overheard pair detection works near a crowded resident
        let crowded = w.agents.iter().max_by_key(|a| {
            let ci = a.y * w.n + a.x;
            w.occ_scratch[ci]
        }).unwrap().id;
        assert_eq!(w.focus_by_id(crowded), crowded);
        assert_eq!(w.overheard_packed.len(), OVERHEARD_LEN);
        if w.overheard_packed[0] > 0.5 {
            let topic = w.overheard_packed[1] as u32;
            let a_id = w.overheard_packed[3] as u32;
            let b_id = w.overheard_packed[12] as u32;
            assert!((1..=12).contains(&topic));
            assert_ne!(a_id, b_id);
        }

        // Direct focus-neighbor pairing prioritizes bonded neighbor and normalizes focused resident to slot A
        let focus_idx = w.agents.iter().position(|a| a.id == crowded).unwrap();
        let (fx, fy) = (w.agents[focus_idx].x, w.agents[focus_idx].y);
        let partner_idx = (0..w.agents.len()).find(|&i| i != focus_idx).unwrap();
        let nx = if fx + 1 < w.n { fx + 1 } else { fx.saturating_sub(1) };
        w.agents[partner_idx].x = nx;
        w.agents[partner_idx].y = fy;
        w.agents[partner_idx].bond_partner_id = crowded;
        w.agents[partner_idx].bond_kind = 1;
        w.agents[partner_idx].bond_strength = 0.85;
        w.agents[focus_idx].bond_partner_id = w.agents[partner_idx].id;
        w.agents[focus_idx].bond_kind = 1;
        w.agents[focus_idx].bond_strength = 0.85;
        w.sync_render_buffers();
        assert_eq!(w.overheard_packed[0], 1.0);
        assert_eq!(w.overheard_packed[3] as u32, crowded);
        assert_ne!(w.overheard_packed[12] as u32, crowded);
        assert!((1..=12).contains(&(w.overheard_packed[1] as u32)));

        assert!(w.matter_error < 1e-8);
    }

    #[test]
    fn test_crisis_followership_enclosure_stability_and_100yr_multiseed_stress() {
        // Part A: 5 seeds x 100 years on 64x64
        let seeds = [4201u32, 5150, 7777, 1337, 9001];
        let mut total_open_eras = 0u32;
        let mut total_closed_eras = 0u32;
        let mut total_calm_low_peaks = 0u32;

        for &seed in &seeds {
            let mut w = StrataWorld::new(seed, 64);
            let max_allowed_peak = ((w.max_pop as f64) * 0.14).ceil() as u32;
            let mut seed_max_peak = 0u32;
            let mut seed_calm_low = 0u32;
            for _s in 0..(100 * 4) {
                w.step_n(60);
                if w.peak_hub_followers > seed_max_peak {
                    seed_max_peak = w.peak_hub_followers;
                }
                let hungry_ratio = (w.hungry_citizens as f32) / (w.agents.len().max(1) as f32);
                if w.season != 4
                    && hungry_ratio < 0.08
                    && w.catastrophe.is_none()
                    && w.peak_hub_followers <= 5
                {
                    seed_calm_low += 1;
                }
                assert!(
                    seed_max_peak <= max_allowed_peak,
                    "Black-hole hub on seed={seed}: peak={seed_max_peak} > max_allowed={max_allowed_peak}"
                );
            }
            println!(
                "v2.8 stress seed={seed} Y{} pop={}/{} peak={} open_eras={} closed_eras={} calm_low={} mass_err={:.3e}",
                w.year, w.agents.len(), w.max_pop, seed_max_peak, w.open_gathering_eras, w.closed_enclosure_eras, seed_calm_low, w.matter_error
            );
            assert!(w.agents.len() >= w.min_pop, "seed={seed} below min_pop");
            assert!(
                w.agents.len() >= (w.max_pop * 2) / 5,
                "seed={seed} collapsed below 40% max_pop: {}/{}",
                w.agents.len(),
                w.max_pop
            );
            assert!(w.matter_error < 1e-8, "seed={seed} matter_error={}", w.matter_error);
            total_open_eras += w.open_gathering_eras;
            total_closed_eras += w.closed_enclosure_eras;
            total_calm_low_peaks += seed_calm_low;
        }
        println!(
            "v2.8 stress totals: open_eras={total_open_eras} closed_eras={total_closed_eras} calm_low={total_calm_low_peaks}"
        );
        assert!(total_open_eras >= 1, "Expected >=1 open gathering era across 500 city-years");
        assert!(total_closed_eras >= 1, "Expected >=1 closed enclosure era across 500 city-years");
        assert!(total_calm_low_peaks >= 1, "Expected peacetime followership dissolution");

        // Part B: Immediate dissolution upon anchor mortality
        {
            let mut w = StrataWorld::new(4201, 64);
            w.step_n(20);
            let anchor_id = w.agents[0].id;
            let follower_ids: Vec<u32> = w.agents.iter().skip(1).take(6).map(|a| a.id).collect();
            for ag in &mut w.agents {
                if follower_ids.contains(&ag.id) {
                    ag.follow_id = anchor_id;
                    ag.follow_strength = 0.80;
                }
            }
            w.agents.retain(|a| a.id != anchor_id);
            w.step_n(1);
            for ag in &w.agents {
                if follower_ids.contains(&ag.id) {
                    assert_eq!(ag.follow_id, 0, "Follower #{} did not dissolve after anchor died", ag.id);
                    assert_eq!(ag.follow_strength, 0.0);
                }
            }
        }

        // Part C: 128x128 25-year verification + v8 snapshot bit-exact continuation
        let mut w = StrataWorld::new(4201, 128);
        w.step_n(25 * 4 * 60);
        println!(
            "v2.8 128x128 Y{} pop={} hubs={} peak={} open={} closed={} mass_err={:.3e}",
            w.year, w.agents.len(), w.active_hub_count, w.peak_hub_followers, w.open_gathering_eras, w.closed_enclosure_eras, w.matter_error
        );
        assert!(w.matter_error < 1e-8);
        assert_eq!(w.telemetry_packed[50] as u32, w.active_hub_count);
        assert_eq!(w.telemetry_packed[51] as u32, w.peak_hub_followers);
        assert_eq!(w.telemetry_packed[52] as u32, w.open_gathering_eras);
        assert_eq!(w.telemetry_packed[53] as u32, w.closed_enclosure_eras);

        let snap = w.save_snapshot();
        let mut restored = StrataWorld::load_snapshot(&snap).expect("v8 snapshot load failed");
        assert_eq!(restored.open_gathering_eras, w.open_gathering_eras);
        assert_eq!(restored.closed_enclosure_eras, w.closed_enclosure_eras);
        assert_eq!(restored.era_open_counted_year, w.era_open_counted_year);
        assert_eq!(restored.era_closed_counted_year, w.era_closed_counted_year);
        assert_eq!(restored.agents.len(), w.agents.len());
        w.step_n(30);
        restored.step_n(30);
        assert_eq!(restored.srp.state_matrix, w.srp.state_matrix);
        assert_eq!(restored.open_gathering_eras, w.open_gathering_eras);
        assert_eq!(restored.closed_enclosure_eras, w.closed_enclosure_eras);
        assert_eq!(restored.peak_hub_followers, w.peak_hub_followers);
        assert!(restored.matter_error < 1e-8);
    }

    #[test]
    fn test_purposeful_travel_living_cycles_and_focus_memorial_ring() {
        // 1. Purposeful travel & bridge anti-trapping
        let mut w = StrataWorld::new(4201, 128);
        w.step_n(12 * 4 * 60);
        let sample: Vec<(u32, usize, usize)> = w.agents.iter().take(24).map(|a| (a.id, a.x, a.y)).collect();
        let mut max_disp = 0usize;
        let mut sum_disp = 0usize;
        let mut tracked = 0usize;
        w.step_n(40);
        for (id, sx, sy) in sample {
            if let Some(ag) = w.agents.iter().find(|a| a.id == id) {
                let d = ag.x.abs_diff(sx) + ag.y.abs_diff(sy);
                sum_disp += d;
                if d > max_disp {
                    max_disp = d;
                }
                tracked += 1;
            }
        }
        let mean_disp = (sum_disp as f64) / (tracked.max(1) as f64);
        println!("v2.9 travel: tracked={tracked} mean_disp={mean_disp:.2} max_disp={max_disp}");
        assert!(max_disp >= 8, "Expected purposeful citizen travel >= 8 tiles, got max_disp={max_disp}");
        assert!(mean_disp >= 3.0, "Expected meaningful mean displacement >= 3.0 tiles, got {mean_disp:.2}");

        // Place focused resident on a closed bridge if present and step real-time to verify bridge exit
        if let Some((bi, _)) = w.struct_alive.iter().enumerate().find(|(i, &a)| a == 2 && w.bridge_closed[*i] == 1) {
            let bx = bi % w.n;
            let by = bi / w.n;
            let fid = w.agents[0].id;
            w.agents[0].x = bx;
            w.agents[0].y = by;
            w.agents[0].target_x = bx;
            w.agents[0].target_y = by;
            w.agents[0].fx = bx as f32;
            w.agents[0].fy = by as f32;
            w.agents[0].goal_kind = 0;
            w.agents[0].goal_ttl = 0;
            w.agents[0].last_dir = 0;
            w.focus_by_id(fid);
            for _ in 0..80 {
                w.step_realtime(1.0, 0.5);
            }
            let ag = w.agents.iter().find(|a| a.id == fid).unwrap();
            let bridge_dist = ag.x.abs_diff(bx) + ag.y.abs_diff(by);
            println!("v2.9 bridge exit: start=({bx},{by}) end=({},{}) disp={bridge_dist}", ag.x, ag.y);
            assert!(bridge_dist >= 3, "Resident stayed trapped near bridge ({bx},{by}) -> ({},{})", ag.x, ag.y);
        }

        // 2. Living 10-year urban cycles & dynamic demography (Y12..Y45)
        let mut min_structs = usize::MAX;
        let mut max_structs = 0usize;
        let mut min_pop_seen = usize::MAX;
        let mut max_pop_seen = 0usize;
        let mut pegged_years = 0usize;
        for _y in 12..45 {
            w.step_n(4 * 60);
            let sc = w.struct_alive.iter().filter(|&&a| a != 0).count();
            min_structs = min_structs.min(sc);
            max_structs = max_structs.max(sc);
            let pop = w.agents.len();
            min_pop_seen = min_pop_seen.min(pop);
            max_pop_seen = max_pop_seen.max(pop);
            if pop >= w.max_pop {
                pegged_years += 1;
            }
        }
        let pop_end = w.agents.len().max(1);
        let c_child = w.agents.iter().filter(|a| a.age_years < 15.0).count();
        let c_youth = w.agents.iter().filter(|a| a.age_years >= 15.0 && a.age_years < 30.0).count();
        let c_adult = w.agents.iter().filter(|a| a.age_years >= 30.0 && a.age_years < 55.0).count();
        let c_elder = w.agents.iter().filter(|a| a.age_years >= 55.0).count();
        let swing = max_structs.saturating_sub(min_structs);
        let pop_swing = max_pop_seen.saturating_sub(min_pop_seen);
        println!("v2.9 urban cycle Y12..Y45: min={min_structs} max={max_structs} swing={swing} mass_err={:.3e}", w.matter_error);
        println!(
            "v2.9.1 pop cycle Y12..Y45: min={min_pop_seen} max={max_pop_seen} swing={pop_swing} pegged={pegged_years} cohorts=[{c_child},{c_youth},{c_adult},{c_elder}] waves={} plague_d={} fam_y={} inf_end={}",
            w.epidemic_waves_total, w.plague_deaths_total, w.famine_years_total, w.infected_count
        );
        assert!(swing >= 40, "Expected dynamic urban swing >= 40 structs across Y12..Y45, got {swing}");
        assert!(pop_swing >= 80, "Expected dynamic population swing >= 80 across Y12..Y45, got {pop_swing}");
        assert!(min_pop_seen < w.max_pop - 120, "Population stayed stuck near cap: min={min_pop_seen} max_pop={}", w.max_pop);
        assert!(pegged_years <= 5, "Population pegged at max_pop for {pegged_years} years");
        assert!(c_child > 0 && c_youth > 0 && c_adult > 0 && c_elder > 0, "Expected all 4 age cohorts populated");
        assert!(c_child * 100 / pop_end < 55, "Children share too high: {c_child}/{pop_end}");
        assert!(c_adult * 100 / pop_end >= 15, "Adult share too low: {c_adult}/{pop_end}");
        assert!(w.matter_error < 1e-8);

        // 3. Focus lineage memorial ring across multi-generation fast-forward + v8 snapshot round-trip
        let mut wm = StrataWorld::new(4201, 64);
        wm.step_n(4 * 60);
        // Focus an older resident and accelerate aging so multiple lineage generations pass
        let eldest_id = wm.agents.iter().max_by(|a, b| a.age_years.total_cmp(&b.age_years)).unwrap().id;
        wm.focus_by_id(eldest_id);
        for _ in 0..3 {
            if let Some(ag) = wm.agents.iter_mut().find(|a| a.id == wm.focused_agent_id) {
                ag.age_years = 140.0;
                ag.energy = 0.05;
                ag.satiety = 0.01;
                ag.hunger_ticks = 40;
            }
            wm.step_n(60);
        }
        wm.sync_render_buffers();
        println!("v2.9 memorials: seq={} len={} hops={}", wm.focus_memorial_seq, wm.focus_memorial_len, wm.focus_generation_hops);
        assert!(wm.focus_memorial_len >= 1, "Expected >=1 memorial entry recorded across forced generation hops");
        assert_eq!(wm.focus_memorial_packed[0] as u32, wm.focus_memorials[0].seq);
        assert_eq!(wm.focus_memorial_packed[1] as u32, wm.focus_memorials[0].citizen_id);
        assert_eq!(wm.focus_packed.len(), crate::world::FOCUS_LEN);

        let snap = wm.save_snapshot();
        let mut restored = StrataWorld::load_snapshot(&snap).expect("v8 memorial snapshot load failed");
        assert_eq!(restored.focus_memorial_seq, wm.focus_memorial_seq);
        assert_eq!(restored.focus_memorial_len, wm.focus_memorial_len);
        assert_eq!(restored.focus_memorials[0].citizen_id, wm.focus_memorials[0].citizen_id);
        assert_eq!(restored.focus_memorials[0].place_code, wm.focus_memorials[0].place_code);
        assert_eq!(restored.soil_fatigue[0].to_bits(), wm.soil_fatigue[0].to_bits());
        assert_eq!(restored.agents[0].goal_x, wm.agents[0].goal_x);
        assert_eq!(restored.agents[0].goal_y, wm.agents[0].goal_y);
        assert_eq!(restored.agents[0].goal_kind, wm.agents[0].goal_kind);
        assert_eq!(restored.agents[0].last_dir, wm.agents[0].last_dir);
        wm.step_n(20);
        restored.step_n(20);
        assert_eq!(restored.srp.state_matrix, wm.srp.state_matrix);
        assert_eq!(restored.focus_memorial_seq, wm.focus_memorial_seq);
        assert!(restored.matter_error < 1e-8);
    }
}
