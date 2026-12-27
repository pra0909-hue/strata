use super::*;

impl StrataWorld {
    pub(super) fn generate_basin(&mut self) {
        let n = self.n;
        let nf = n as f64;
        let p1 = self.env_rng.range_f64(0.0, core::f64::consts::TAU);
        let p2 = self.env_rng.range_f64(0.0, core::f64::consts::TAU);
        let p3 = self.env_rng.range_f64(0.0, core::f64::consts::TAU);
        let river_angle = self.env_rng.range_f64(-0.55, 0.55);
        let river_offset = self.env_rng.range_f64(-0.18, 0.18);
        let river_bend = self.env_rng.range_f64(0.10, 0.24);
        let twin_channel = self.env_rng.next_f64() > 0.42;

        let cos_a = river_angle.cos();
        let sin_a = river_angle.sin();
        // Scale river channel width cleanly with map size (looks great at 24x24, 64x64, and 128x128)
        let river_width_sq = 0.0055_f64;

        for y in 0..n {
            let ny = (y as f64 / (nf - 1.0)) * 2.0 - 1.0;
            for x in 0..n {
                let nx = (x as f64 / (nf - 1.0)) * 2.0 - 1.0;
                let i = y * n + x;
                let radial = (nx * nx + ny * ny).sqrt();

                let mut h = 0.45
                    + 0.20 * (nx * 2.6 + p1).sin() * (ny * 2.3 + p2).cos()
                    + 0.11 * ((nx + ny) * 4.4 + p2).sin()
                    + 0.06 * ((nx * 7.5 - ny * 6.2) + p3).cos()
                    + 0.16 * (radial - 0.58).max(0.0);

                // Primary winding river valley in normalized coordinates
                let r_along = ny * cos_a - nx * sin_a;
                let r_across = nx * cos_a + ny * sin_a;
                let dist_r1 = r_across - ((r_along * 3.1 + p1).sin() * river_bend + river_offset);
                let mut river = (-(dist_r1 * dist_r1) / river_width_sq).exp();

                if twin_channel {
                    let dist_r2 = r_along - ((r_across * 2.8 + p2).cos() * 0.18 - river_offset * 0.6);
                    let trib = 0.88 * (-(dist_r2 * dist_r2) / (river_width_sq * 0.85)).exp();
                    river = river.max(trib);
                }

                h = (h - river * 0.36).clamp(0.05, 1.0);
                let water = (river * 1.18 - (h - 0.28) * 0.42).clamp(0.0, 1.0);
                let fert = (0.36 + water * 0.50 + 0.16 * (nx * 3.1 - p1).cos()
                    + self.planet_mineral_shift * 0.30)
                    .clamp(0.18, 1.0);

                self.elevation[i] = h as f32;
                self.water[i] = water as f32;
                self.fertility[i] = fert as f32;
                self.soil_matter[i] = 2.0 + h * 1.4 + self.env_rng.range_f64(0.0, 0.35);
                self.strata_matter[i] = 0.0;
                // Deterministic natural woodland groves (zero env_rng consumption, separate from mineral matter)
                let seed_f = (self.seed & 0xFFFF) as f32 * 0.013;
                let grove_wave = (x as f32 * 0.21 + seed_f).sin() * (y as f32 * 0.19 - seed_f).cos() + 0.5;
                self.forest[i] = if water <= 0.64 && fert > 0.44 && grove_wave > 0.55 {
                    ((grove_wave - 0.50) * (fert as f32) * 1.35).clamp(0.0, 0.92)
                } else {
                    0.0
                };
            }
        }
        self.recompute_land_banks();
        for i in 0..self.cells {
            if self.water[i] <= 0.68 {
                if self.forest[i] >= 0.24 {
                    self.tile_food_kind[i] = 2;
                    self.tile_food[i] = (0.25 + self.forest[i] * 0.55).min(0.90);
                } else if self.near_river_land[i] == 1 {
                    self.tile_food_kind[i] = 1;
                    self.tile_food[i] = (0.28 + self.fertility[i] * 0.45).min(0.85);
                } else {
                    self.tile_food_kind[i] = 0;
                    self.tile_food[i] = (0.14 * self.fertility[i]).min(0.20);
                }
            }
        }
    }

    /// Labels static connected components of land (`water <= 0.68`) once per basin init/load.
    pub(crate) fn recompute_land_banks(&mut self) {
        let n = self.n;
        let cells = self.cells;
        self.bank_id.fill(-1);
        let mut cur_bank = 0i32;
        let dirs: [(isize, isize); 4] = [(1, 0), (-1, 0), (0, 1), (0, -1)];
        for start in 0..cells {
            if self.water[start] > 0.68 || self.bank_id[start] != -1 {
                continue;
            }
            self.bank_id[start] = cur_bank;
            self.bridge_queue.clear();
            self.bridge_queue.push(start);
            let mut head = 0usize;
            while head < self.bridge_queue.len() {
                let u = self.bridge_queue[head];
                head += 1;
                let ux = u % n;
                let uy = u / n;
                for &(dx, dy) in &dirs {
                    let nx = ux as isize + dx;
                    let ny = uy as isize + dy;
                    if nx >= 0 && ny >= 0 && nx < n as isize && ny < n as isize {
                        let ni = (ny as usize) * n + (nx as usize);
                        if self.water[ni] <= 0.68 && self.bank_id[ni] == -1 {
                            self.bank_id[ni] = cur_bank;
                            self.bridge_queue.push(ni);
                        }
                    }
                }
            }
            cur_bank += 1;
        }
        // Precompute dry land tiles within Manhattan distance <= 2 of river water for fishery food
        self.near_river_land.fill(0);
        for y in 0..n {
            for x in 0..n {
                let i = y * n + x;
                if self.water[i] > 0.68 {
                    continue;
                }
                let y0 = (y as isize - 2).max(0) as usize;
                let y1 = (y as isize + 2).min(n as isize - 1) as usize;
                let x0 = (x as isize - 2).max(0) as usize;
                let x1 = (x as isize + 2).min(n as isize - 1) as usize;
                'water_scan: for ly in y0..=y1 {
                    for lx in x0..=x1 {
                        if lx.abs_diff(x) + ly.abs_diff(y) <= 2 && self.water[ly * n + lx] > 0.68 {
                            self.near_river_land[i] = 1;
                            break 'water_scan;
                        }
                    }
                }
            }
        }
    }

    /// Autonomous seasonal weather state machine (`0=clear, 1=mist, 2=rain, 3=storm, 4=snow`).
    pub(super) fn step_weather(&mut self) {
        if self.weather_timer == 0 {
            let roll = self.l1_rng.next_f64();
            let hum = self.l1_humidity;
            let next = if self.catastrophe.is_some() {
                if roll < 0.65 { 3 } else { 1 }
            } else {
                match self.season {
                    4 => {
                        if roll < 0.45 { 4 } else if roll < 0.65 { 1 } else { 0 }
                    }
                    1 => {
                        if roll < (0.36 + hum * 0.10) { 2 }
                        else if roll < 0.62 { 3 }
                        else if roll < 0.78 { 1 }
                        else { 0 }
                    }
                    2 => {
                        if roll < 0.35 { 1 }
                        else if roll < 0.60 { 2 }
                        else if roll < 0.72 { 3 }
                        else { 0 }
                    }
                    _ => {
                        if roll < 0.55 { 0 }
                        else if roll < 0.75 { 1 }
                        else if roll < 0.95 { 2 }
                        else { 3 }
                    }
                }
            };
            self.weather_kind = next;
            self.weather_timer = self.l1_rng.range_usize(18, 46) as u16;
        } else {
            self.weather_timer -= 1;
        }
        let target = match self.weather_kind {
            0 => 0.0_f32,
            1 => (0.55 + self.l1_humidity as f32 * 0.30).clamp(0.45, 0.88),
            2 => (0.60 + self.l1_humidity as f32 * 0.32).clamp(0.50, 0.94),
            3 => 0.92_f32,
            4 => 0.76_f32,
            _ => 0.0_f32,
        };
        self.weather_intensity += (target - self.weather_intensity) * 0.15;
    }

}
