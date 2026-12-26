//! Deterministic PRNG (Mulberry32) and exact discrete Ornstein-Uhlenbeck helpers.
//! Zero external dependencies; bit-identical across x86_64 and wasm32 targets.

#[derive(Clone, Debug)]
pub struct Mulberry32 {
    state: u32,
}

impl Mulberry32 {
    #[inline]
    pub fn new(seed: u32) -> Self {
        Self {
            state: if seed == 0 { 1 } else { seed },
        }
    }

    #[inline]
    pub fn state_u32(&self) -> u32 {
        self.state
    }

    #[inline]
    pub fn from_state(state: u32) -> Self {
        Self {
            state: if state == 0 { 1 } else { state },
        }
    }

    #[inline]
    pub fn next_u32(&mut self) -> u32 {
        self.state = self.state.wrapping_add(0x6D2B_79F5);
        let mut t = self.state;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        t ^ (t >> 14)
    }

    #[inline]
    pub fn next_f64(&mut self) -> f64 {
        (self.next_u32() as f64) / 4294967296.0
    }

    #[inline]
    pub fn next_f32(&mut self) -> f32 {
        self.next_f64() as f32
    }

    #[inline]
    pub fn range_f64(&mut self, min: f64, max: f64) -> f64 {
        min + (max - min) * self.next_f64()
    }

    #[inline]
    pub fn range_usize(&mut self, min: usize, max_excl: usize) -> usize {
        if max_excl <= min {
            return min;
        }
        let span = (max_excl - min) as f64;
        let idx = (self.next_f64() * span) as usize;
        min + idx.min(max_excl - min - 1)
    }

    #[inline]
    pub fn gauss(&mut self) -> f64 {
        let mut u = self.next_f64();
        while u <= 1e-15 {
            u = self.next_f64();
        }
        let mut v = self.next_f64();
        while v <= 1e-15 {
            v = self.next_f64();
        }
        (-2.0 * u.ln()).sqrt() * (core::f64::consts::TAU * v).cos()
    }
}

/// Exact discrete-time Ornstein-Uhlenbeck transition preserving stationary variance.
#[inline]
pub fn ou_step(x: f64, mu: f64, theta: f64, sigma: f64, dt: f64, rng: &mut Mulberry32) -> f64 {
    let e = (-theta * dt).exp();
    let var_factor = ((1.0 - e * e) / (2.0 * theta)).max(0.0);
    mu + (x - mu) * e + sigma * var_factor.sqrt() * rng.gauss()
}
