//! `strata-core` — Pure Rust Headless Riverbed Theory v2 + SRP v6.0 Simulation Engine.
//! Zero external dependencies; compiles identically to native x86_64/ARM64 and wasm32-unknown-unknown.

pub mod guard;
pub mod rng;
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
}
