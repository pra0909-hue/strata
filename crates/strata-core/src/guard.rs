//! Markspace-inspired Boundary Guard + Welford Online Statistical Envelope.
//! Enforces:
//! - P40: Monotonic Sovereign Lockout during fatal catastrophes (zero bypasses).
//! - P42: Atomic refusal (zero partial side-effects on rejected interventions).
//! - Welford online variance monitor for activity spikes / collapse bursts.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum EnvelopeVerdict {
    Normal = 0,
    Flagged = 1,
    Restricted = 2,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum InterventionError {
    Ok = 0,
    SovereignLock = 1,
    BudgetOrBounds = 2,
    UnknownTool = 3,
}

#[derive(Clone, Debug)]
pub struct RiverbedBoundaryGuard {
    pub blocked_interventions: u32,
    pub atomic_violations: u32,
    welford_n: u64,
    welford_mean: f64,
    welford_m2: f64,
    pub verdict: EnvelopeVerdict,
}

impl RiverbedBoundaryGuard {
    pub fn new() -> Self {
        Self {
            blocked_interventions: 0,
            atomic_violations: 0,
            welford_n: 0,
            welford_mean: 0.0,
            welford_m2: 0.0,
            verdict: EnvelopeVerdict::Normal,
        }
    }

    pub fn authorize_intervention(
        &mut self,
        in_catastrophe: bool,
        pebble_budget: u32,
        in_bounds: bool,
        tool_id: u32,
    ) -> InterventionError {
        // P40: Strict Sovereign Lockout during fatal events
        if in_catastrophe {
            self.blocked_interventions = self.blocked_interventions.saturating_add(1);
            return InterventionError::SovereignLock;
        }
        if pebble_budget < 1 || !in_bounds {
            return InterventionError::BudgetOrBounds;
        }
        if tool_id < 1 || tool_id > 3 {
            return InterventionError::UnknownTool;
        }
        InterventionError::Ok
    }

    pub fn record_seasonal_activity(&mut self, build_count: u32, collapse_active: bool) {
        let x = build_count as f64;
        self.welford_n += 1;
        let delta = x - self.welford_mean;
        self.welford_mean += delta / (self.welford_n as f64);
        let delta2 = x - self.welford_mean;
        self.welford_m2 += delta * delta2;

        if self.welford_n > 8 {
            let var = self.welford_m2 / ((self.welford_n - 1) as f64);
            let std = var.max(0.0).sqrt().max(self.welford_mean.max(1e-6).sqrt());
            if collapse_active {
                self.verdict = EnvelopeVerdict::Restricted;
            } else if (x - self.welford_mean).abs() > 3.5 * std {
                self.verdict = EnvelopeVerdict::Flagged;
            } else {
                self.verdict = EnvelopeVerdict::Normal;
            }
        }
    }
}
