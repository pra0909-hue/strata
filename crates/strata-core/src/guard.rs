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

    pub fn write_state(&self, out: &mut Vec<u8>) {
        out.extend_from_slice(&self.blocked_interventions.to_le_bytes());
        out.extend_from_slice(&self.atomic_violations.to_le_bytes());
        out.extend_from_slice(&self.welford_n.to_le_bytes());
        out.extend_from_slice(&self.welford_mean.to_le_bytes());
        out.extend_from_slice(&self.welford_m2.to_le_bytes());
        out.extend_from_slice(&(self.verdict as u32).to_le_bytes());
    }

    pub fn read_state(&mut self, data: &[u8], pos: &mut usize) -> bool {
        fn ru32(data: &[u8], pos: &mut usize) -> Option<u32> {
            let end = pos.checked_add(4)?;
            let slice = data.get(*pos..end)?;
            *pos = end;
            Some(u32::from_le_bytes(slice.try_into().ok()?))
        }
        fn ru64(data: &[u8], pos: &mut usize) -> Option<u64> {
            let end = pos.checked_add(8)?;
            let slice = data.get(*pos..end)?;
            *pos = end;
            Some(u64::from_le_bytes(slice.try_into().ok()?))
        }
        let Some(blocked) = ru32(data, pos) else { return false; };
        let Some(atomic) = ru32(data, pos) else { return false; };
        let Some(wn) = ru64(data, pos) else { return false; };
        let Some(wmean_bits) = ru64(data, pos) else { return false; };
        let Some(wm2_bits) = ru64(data, pos) else { return false; };
        let Some(vcode) = ru32(data, pos) else { return false; };
        self.blocked_interventions = blocked;
        self.atomic_violations = atomic;
        self.welford_n = wn;
        self.welford_mean = f64::from_bits(wmean_bits);
        self.welford_m2 = f64::from_bits(wm2_bits);
        self.verdict = match vcode {
            1 => EnvelopeVerdict::Flagged,
            2 => EnvelopeVerdict::Restricted,
            _ => EnvelopeVerdict::Normal,
        };
        true
    }
}
