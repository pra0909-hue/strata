use std::time::Instant;
use strata_core::world::StrataWorld;

fn main() {
    println!("=== STRATA Core Native Benchmark (128x128 = 16,384 tiles, up to 2,048 citizens) ===");
    let t_init = Instant::now();
    let mut w = StrataWorld::new(4201, 128);
    println!(
        "Init 128x128 world ({} citizens) in {:.2} ms",
        w.agents.len(),
        t_init.elapsed().as_secs_f64() * 1000.0
    );

    let years = 25u32;
    let total_ticks = (years as u64) * 4 * w.ticks_per_season;
    let t_sim = Instant::now();
    w.fast_forward_years(years);
    let dt = t_sim.elapsed().as_secs_f64();

    let ms_per_tick = (dt * 1000.0) / (total_ticks as f64);
    let years_per_sec = (years as f64) / dt;
    let t = &w.telemetry_packed;

    println!("Simulated {} years ({} ticks) in {:.3} s", years, total_ticks, dt);
    println!("Speed: {:.3} ms/tick ({:.1} ticks/sec, {:.2} years/sec)", ms_per_tick, 1000.0 / ms_per_tick, years_per_sec);
    println!(
        "Year {:.0} | Pop {:.0} | Structs {:.0} | Bonds {:.0} | Bridges {:.0} | Collapses {:.0} | OOV {:.0}",
        t[0], t[2], t[3], t[4], t[5], t[6], t[7]
    );
    println!(
        "v0.3 Spatial Topology -> Courtyards: {:.0} | Express Corridors: {:.0} | Megastructures: {:.0}",
        t[24], t[25], t[26]
    );
    println!(
        "Exact Matter Conservation Error: {:.3e} | g_scar mean={:+.2} std={:.2} | Live ASAL OE={:.4}",
        t[8], t[10], t[11], t[9]
    );
}
