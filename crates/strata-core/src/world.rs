//! STRATA v0.2 Headless Pure Rust Core (`StrataWorld`).
//!
//! Structure-of-Arrays (SoA) layout designed for 128x128 (16,384 tiles) x 2,048+ autonomous
//! citizens at 60 FPS with zero per-tick allocations and zero-copy WASM/WebGL2 buffer sharing.

use crate::guard::{InterventionError, RiverbedBoundaryGuard};
use crate::rng::{ou_step, Mulberry32};
use crate::srp::{EpochCanonicalDeltaNetSrp, SRP_D};

pub const TILE_STRIDE: usize = 8;
pub const STRUCT_STRIDE: usize = 16;
pub const COMPACT_STRUCT_STRIDE: usize = 20;
pub const COMPACT_TREE_STRIDE: usize = 8;
pub const DRAMA_STRIDE: usize = 5;
pub const MAX_DRAMA_MARKERS: usize = 24;
pub const AGENT_STRIDE: usize = 8;
pub const TELEMETRY_LEN: usize = 50;
pub const FOCUS_LEN: usize = 76;
pub const EMBED_DIM: usize = 24;
pub const SIM_SECONDS_PER_YEAR: f64 = 365.0 * 86_400.0;

/// Deterministic 50/50 biological sex assignment (`0 = female`, `1 = male`) that
/// does not consume simulation PRNG streams and remains backward-compatible with v1 snapshots.
#[inline]
pub fn derive_agent_sex(seed: u32, id: u32) -> u8 {
    let h = id.wrapping_mul(2_654_435_761) ^ seed.wrapping_mul(2_246_822_519);
    (((h >> 16) ^ (h >> 8)) & 1) as u8
}

/// Computes an emergent social/occupational role tag from lived traits and history.
/// `0=wanderer, 1=mason, 2=bridge_walker, 3=ruin_scavenger, 4=hearth_keeper, 5=visionary_artisan`
#[inline]
pub fn compute_role_tag(ag: &Agent) -> u8 {
    if ag.effective_cognition() >= 150.0 && ag.age_years >= 16.0 {
        5
    } else if ag.dna.g_scar < -0.10 {
        3
    } else if ag.structures_built >= 12 {
        1
    } else if ag.dna.arch[4] > 0.60 {
        2
    } else if ag.rumor_strength > 0.22 || ag.age_years >= 55.0 {
        4
    } else {
        0
    }
}

#[derive(Clone, Debug)]
pub struct Genome {
    pub alpha_sens: f64,
    pub lambda_rec: f64,
    pub rho_stick: f64,
    pub g_scar: f64,
    pub crowd_pref: f64,
    pub niche: [f64; 3], // Continuous simplex: [wFert, wStrata, wTrail], sum = 1.0
    pub arch: [f64; 6],  // [v, p, m, r, c, b]
    pub dialect: f32,    // Regional architectural/cultural dialect (-1.0..=1.0)
    pub gen: u32,
    pub immunity_base: f32, // 0.15..=0.90 heritable baseline disease resistance (regresses toward 0.50)
    pub cog_potential: f32, // Internal latent cognition centered at mu=95.0 (NEVER displayed numerically!)
}

#[derive(Clone, Debug)]
pub struct Agent {
    pub id: u32,
    pub parent_id: u32,
    pub lineage_id: u32,
    pub birth_year: u32,
    pub sex: u8, // 0 = female, 1 = male
    pub x: usize,
    pub y: usize,
    pub target_x: usize,
    pub target_y: usize,
    pub fx: f32,
    pub fy: f32,
    pub walk_phase: f32,
    pub dna: Genome,
    pub gut_tone: f64,
    pub energy: f64,
    pub age: u32,
    pub age_years: f32,
    pub structures_built: u32,
    pub collapses_survived: u16,
    pub state: u8, // 0=wander, 1=build, 2=hesitate, 3=flee, 4=rest_hearth
    pub hesitate_ticks: u8,
    pub rumor_id: u16,
    pub rumor_tone: f32,
    pub rumor_strength: f32,
    pub bond_partner_id: u32,
    pub bond_kind: u8, // 0=none, 1=kin, 2=craft_mate, 3=hearth_neighbor
    pub bond_strength: f32,
    pub role_tag: u8,    // 0=wanderer, 1=mason, 2=bridge_walker, 3=ruin_scavenger, 4=hearth_keeper, 5=visionary_artisan
    pub social_icon: u8, // ephemeral: 0=none, 1=rumor, 2=alert, 3=hearth, 4=co_build, 5=rain_shelter, 6=granary_share
    pub satiety: f32,    // 0.0..=1.0 organic food fullness (strictly decoupled from mineral f64 mass)
    pub last_meal_kind: u8, // 0=none, 1=river_fish, 2=forest_fruit, 3=courtyard_crop, 4=granary_grain
    pub hunger_ticks: u16,
    pub cog_dev: f32,           // -6.0..=6.0 childhood plasticity from nutrition & health
    pub health_state: u8,       // 0=healthy, 1=incubating, 2=symptomatic, 3=recovering
    pub disease_ticks: u16,
    pub acquired_immunity: f32, // 0.0..=0.95 decaying strain-biased immunity
    pub strain_seen: u16,
    pub stress_cause: u8,       // 0=none, 1=hunger, 2=illness, 3=catastrophe/scar, 4=crowd/weather
}

impl Agent {
    /// Effective internal cognition combining latent potential and childhood plasticity.
    /// Strictly internal — never serialized or displayed as a numeric IQ in the UI.
    #[inline]
    pub fn effective_cognition(&self) -> f32 {
        (self.dna.cog_potential + self.cog_dev).clamp(55.0, 190.0)
    }
}

#[derive(Clone, Debug)]
pub struct Vortex {
    pub x: usize,
    pub y: usize,
    pub ttl: u16,
    pub max_ttl: u16,
    pub strength: f64,
}

#[derive(Clone, Debug)]
pub struct Catastrophe {
    pub kind: u32, // 1=cascade, 2=miasma, 3=fire, 4=subsidence, 5=great_flood
    pub cx: usize,
    pub cy: usize,
    pub radius: f64,
    pub ticks_left: u16,
    pub total_ticks: u16,
}

pub struct StrataWorld {
    pub seed: u32,
    pub n: usize,
    pub cells: usize,
    pub max_pop: usize,
    pub min_pop: usize,

    // Independent deterministic PRNG streams
    pub(crate) env_rng: Mulberry32,
    pub(crate) l1_rng: Mulberry32,
    pub(crate) agent_rng: Mulberry32,
    pub(crate) evo_rng: Mulberry32,

    pub srp: EpochCanonicalDeltaNetSrp,
    pub guard: RiverbedBoundaryGuard,

    // Unified Real-Time & Macro Clock
    pub tick: u64,
    pub ticks_per_season: u64,
    pub season: u32,
    pub year: u32,
    pub day_of_year: u32, // 1..=365
    pub day_seconds: f64, // 0.0..86400.0 (real-world 1x = 1.0 sim-sec / real-sec)
    pub(crate) realtime_macro_accum: f64,

    // Terrain + Exact Conserved f64 Matter Reservoir (Flow-Lenia)
    pub elevation: Vec<f32>,
    pub water: Vec<f32>,
    pub fertility: Vec<f32>,
    pub soil_matter: Vec<f64>,
    pub strata_matter: Vec<f64>,
    pub strata_trait_r: Vec<f32>,
    pub strata_trait_v: Vec<f32>,

    // L2 Stigmergy & L3 Karma
    pub trails: Vec<f32>,
    pub shared_scar: Vec<f32>,
    pub karma_scent: Vec<f32>,
    pub karma_fear: Vec<f32>,

    // Structure SoA (Biomaker-CA + Flow-Lenia Parameter Embedding + v0.3 Spatial Topology)
    pub struct_alive: Vec<u8>, // 0 = empty, 1 = normal, 2 = bridge
    pub struct_topo: Vec<u8>,  // v0.3 emergent topology: 0=none, 1=courtyard(empty enclosed), 2=corridor(linear spine), 3=megastructure(4-buttressed deep-strata spire)
    pub struct_mass: Vec<f64>,
    pub struct_energy: Vec<f32>,
    pub struct_v: Vec<f32>,
    pub struct_p: Vec<f32>,
    pub struct_m: Vec<f32>,
    pub struct_r: Vec<f32>,
    pub struct_c: Vec<f32>,
    pub struct_b: Vec<f32>,
    pub struct_g_scar: Vec<f32>,
    pub struct_dialect: Vec<f32>,
    pub struct_bonds: Vec<u8>,
    pub struct_bond_mask: Vec<u8>,
    pub struct_gen: Vec<u32>,

    // v2.2 Zero-alloc bank-to-bank arch bridge topology & cascading failure state
    pub(crate) bank_id: Vec<i32>,
    pub(crate) bridge_closed: Vec<u8>,
    pub(crate) bridge_dist: Vec<u8>,
    pub(crate) bridge_was_closed: Vec<u8>, // 0=never closed, 1=intact closed arch, 2=snapped & collapsing
    pub(crate) bridge_queue: Vec<usize>,
    pub(crate) bridge_comp_mark: Vec<u8>,
    pub(crate) active_bridge_spans: u32,
    pub closed_bridges: u32,
    pub bridges_collapsed_total: u32,

    // Cultural rumor aura per tile (-1.0..=1.0) & zero-alloc contagion scratch
    pub tile_rumor: Vec<f32>,
    rumor_cell_id: Vec<u16>,
    rumor_cell_str: Vec<f32>,
    rumor_cell_tone: Vec<f32>,

    // Living woodland ecology (strictly decoupled from mineral f64 mass reservoir!)
    pub forest: Vec<f32>,

    // v2.3 Organic food circulation & emergent granaries (strictly decoupled from mineral f64 mass!)
    pub tile_food: Vec<f32>,
    pub tile_food_kind: Vec<u8>, // 0=none, 1=river_fish, 2=forest_fruit, 3=courtyard_crop
    pub granary_food: Vec<f32>,
    pub(crate) near_river_land: Vec<u8>,
    pub food_total_supply: f32,
    pub granary_count: u32,
    pub hungry_citizens: u32,
    pub famine_years_total: u32,
    pub(crate) year_hungry_peak_ratio: f32,

    // v2.4 Disease, epidemic contagion & weak immunity (strictly decoupled from mineral f64 mass!)
    pub tile_miasma_sick: Vec<f32>,
    sick_cell_count: Vec<u8>,
    pub active_strain_id: u16,
    pub epidemic_cooldown: u32,
    pub(crate) epidemic_wave_counted: bool,
    pub infected_count: u32,
    pub epidemic_waves_total: u32,
    pub plague_deaths_total: u32,

    // v2.5 Internal cognition (mu=95), rare gifted sparks & OOPArts maintenance dilemma
    pub struct_craft: Vec<f32>,
    pub struct_oopart_kind: Vec<u8>, // low bits: 0=none, 1=granary, 2=bridge, 3=spire_sanctuary; 0x80=lost relic
    craft_tended_scratch: Vec<u8>,
    pub active_ooparts: u32,
    pub gifted_born_total: u32,
    pub ooparts_created_total: u32,
    pub ooparts_lost_total: u32,

    // Autonomous seasonal weather (0=clear, 1=mist, 2=rain, 3=storm, 4=snow)
    pub weather_kind: u8,
    pub weather_intensity: f32,
    pub(crate) weather_timer: u16,

    // Zero-alloc social encounter scratch buffers
    cell_rep_id: Vec<u32>,
    cell_rep_state: Vec<u8>,
    cell_rep_lineage: Vec<u32>,

    // Reusable per-tick scratch occupancy (ZERO allocations per step!)
    pub(crate) occ_scratch: Vec<u16>,

    // Bedrock geological chemistry (drives cross-seed civilizational divergence)
    pub(crate) planet_mineral_shift: f64,
    pub(crate) planet_arch_bias: [f64; 6],

    // Exact matter conservation tracking
    pub initial_total_matter: f64,
    pub matter_error: f64,

    // Ephemeral 27s vortices & L1 hidden macro waves
    pub vortices: Vec<Vortex>,
    pub l1_humidity: f64,
    pub l1_tension: f64,
    pub l1_miasma: f64,

    // Sovereign Catastrophe
    pub catastrophe: Option<Catastrophe>,
    pub collapse_count: u32,
    pub(crate) collapse_cooldown: u32,
    pub(crate) focus_counted_catastrophe_id: u32,

    // Minimal user pebble budget
    pub pebble_budget: u32,
    pub pebble_max: u32,
    pub(crate) pebble_recharge_ticks: u32,

    // Autonomous citizens
    pub agents: Vec<Agent>,
    pub(crate) next_agent_id: u32,
    pub(crate) season_build_count: u32,

    // v0.5 Focused Citizen UZU Micro-Layer & Direct Lineage Inheritance
    pub focused_agent_id: u32,
    pub focused_lineage_id: u32,
    pub focus_generation_hops: u32,
    pub focus_last_ancestor_cause: u8, // 0=none, 1=old_age, 2=starvation, 3=catastrophe
    pub focus_last_ancestor_age: f32,
    pub focus_last_ancestor_builds: u32,
    pub focus_last_ancestor_death_year: u32,
    pub focus_vortex_ttl: f32, // 0.0..=27.0 real-time seconds
    pub focus_bias_scent: f32, // UZU L3->L2 write-back clamped [-0.18, +0.18]
    pub focus_bias_fear: f32,  // UZU L3->L2 write-back clamped [-0.18, +0.18]
    pub focus_recent_events: u32,
    pub focus_pick_nonce: u32,

    // v1.0 Rumor contagion & cultural dialect telemetry
    pub rumor_seq: u16,
    pub active_rumor_id: u16,
    pub active_rumor_tone: f32,
    pub active_rumor_carriers: u32,
    pub active_rumor_peak_carriers: u32,
    pub active_rumor_seed_year: u32,
    pub active_rumor_gen_span: u32,
    pub dialect_divergence: f32,

    // Live ASAL Open-Endedness embeddings
    pub(crate) asal_embeddings: Vec<[f64; EMBED_DIM]>,
    pub live_oe: f64,

    // Persistence snapshot staging buffer
    pub snapshot_buf: Vec<u8>,

    // Zero-copy GPU-ready packed render buffers (directly mapped into WASM linear memory!)
    pub tile_packed: Vec<f32>,
    pub struct_packed: Vec<f32>,
    pub struct_compact: Vec<f32>,
    pub struct_compact_count: usize,
    pub tree_compact: Vec<f32>,
    pub tree_compact_count: usize,
    pub drama_packed: Vec<f32>,
    pub drama_count: usize,
    pub agent_packed: Vec<f32>,
    pub telemetry_packed: [f64; TELEMETRY_LEN],
    pub inspect_packed: [f64; 16],
    pub focus_packed: [f64; FOCUS_LEN],
}

impl StrataWorld {
    pub fn new(seed: u32, grid_size: usize) -> Self {
        let n = grid_size.clamp(16, 256);
        let cells = n * n;
        let max_pop = (cells / 8).clamp(72, 2048);
        let min_pop = (max_pop / 3).clamp(28, 640);

        let mut env_rng = Mulberry32::new(seed ^ 0x1357_9BDF);
        let l1_rng = Mulberry32::new(seed ^ 0x2468_ACE0);
        let agent_rng = Mulberry32::new(seed ^ 0x9E37_79B9);
        let evo_rng = Mulberry32::new(seed ^ 0x7F4A_7C15);

        let planet_mineral_shift = env_rng.range_f64(-0.28, 0.28);
        let planet_arch_bias = [
            env_rng.range_f64(-0.22, 0.22),
            env_rng.range_f64(-0.22, 0.22),
            env_rng.range_f64(-0.22, 0.22),
            env_rng.range_f64(-0.22, 0.22),
            env_rng.range_f64(-0.22, 0.22),
            env_rng.range_f64(-0.18, 0.18),
        ];

        let mut w = Self {
            seed,
            n,
            cells,
            max_pop,
            min_pop,
            env_rng,
            l1_rng,
            agent_rng,
            evo_rng,
            srp: EpochCanonicalDeltaNetSrp::new(),
            guard: RiverbedBoundaryGuard::new(),
            tick: 0,
            ticks_per_season: 60,
            season: 1,
            year: 1,
            day_of_year: 1,
            day_seconds: 9.5 * 3600.0, // Start in clear morning light (09:30:00)
            realtime_macro_accum: 0.0,
            elevation: vec![0.0; cells],
            water: vec![0.0; cells],
            fertility: vec![0.0; cells],
            soil_matter: vec![0.0; cells],
            strata_matter: vec![0.0; cells],
            strata_trait_r: vec![0.0; cells],
            strata_trait_v: vec![0.0; cells],
            trails: vec![0.0; cells],
            shared_scar: vec![0.0; cells],
            karma_scent: vec![0.0; cells],
            karma_fear: vec![0.0; cells],
            struct_alive: vec![0; cells],
            struct_topo: vec![0; cells],
            struct_mass: vec![0.0; cells],
            struct_energy: vec![0.0; cells],
            struct_v: vec![0.0; cells],
            struct_p: vec![0.0; cells],
            struct_m: vec![0.0; cells],
            struct_r: vec![0.0; cells],
            struct_c: vec![0.0; cells],
            struct_b: vec![0.0; cells],
            struct_g_scar: vec![0.0; cells],
            struct_dialect: vec![0.0; cells],
            struct_bonds: vec![0; cells],
            struct_bond_mask: vec![0; cells],
            struct_gen: vec![0; cells],
            bank_id: vec![-1; cells],
            bridge_closed: vec![0; cells],
            bridge_dist: vec![255; cells],
            bridge_was_closed: vec![0; cells],
            bridge_queue: Vec::with_capacity(cells),
            bridge_comp_mark: vec![0; cells],
            active_bridge_spans: 0,
            closed_bridges: 0,
            bridges_collapsed_total: 0,
            tile_rumor: vec![0.0; cells],
            rumor_cell_id: vec![0; cells],
            rumor_cell_str: vec![0.0; cells],
            rumor_cell_tone: vec![0.0; cells],
            forest: vec![0.0; cells],
            tile_food: vec![0.0; cells],
            tile_food_kind: vec![0; cells],
            granary_food: vec![0.0; cells],
            near_river_land: vec![0; cells],
            food_total_supply: 0.0,
            granary_count: 0,
            hungry_citizens: 0,
            famine_years_total: 0,
            year_hungry_peak_ratio: 0.0,
            tile_miasma_sick: vec![0.0; cells],
            sick_cell_count: vec![0; cells],
            active_strain_id: 1,
            epidemic_cooldown: 60 * 14,
            epidemic_wave_counted: false,
            infected_count: 0,
            epidemic_waves_total: 0,
            plague_deaths_total: 0,
            struct_craft: vec![0.0; cells],
            struct_oopart_kind: vec![0; cells],
            craft_tended_scratch: vec![0; cells],
            active_ooparts: 0,
            gifted_born_total: 0,
            ooparts_created_total: 0,
            ooparts_lost_total: 0,
            weather_kind: 0,
            weather_intensity: 0.0,
            weather_timer: 26,
            cell_rep_id: vec![0; cells],
            cell_rep_state: vec![0; cells],
            cell_rep_lineage: vec![0; cells],
            occ_scratch: vec![0; cells],
            planet_mineral_shift,
            planet_arch_bias,
            initial_total_matter: 0.0,
            matter_error: 0.0,
            vortices: Vec::with_capacity(16),
            l1_humidity: 0.50,
            l1_tension: 0.20,
            l1_miasma: 0.08,
            catastrophe: None,
            collapse_count: 0,
            collapse_cooldown: 480,
            focus_counted_catastrophe_id: 0,
            pebble_budget: 3,
            pebble_max: 3,
            pebble_recharge_ticks: 0,
            agents: Vec::with_capacity(max_pop),
            next_agent_id: 1,
            season_build_count: 0,
            focused_agent_id: 0,
            focused_lineage_id: 0,
            focus_generation_hops: 0,
            focus_last_ancestor_cause: 0,
            focus_last_ancestor_age: 0.0,
            focus_last_ancestor_builds: 0,
            focus_last_ancestor_death_year: 0,
            focus_vortex_ttl: 0.0,
            focus_bias_scent: 0.0,
            focus_bias_fear: 0.0,
            focus_recent_events: 0,
            focus_pick_nonce: 0,
            rumor_seq: 0,
            active_rumor_id: 0,
            active_rumor_tone: 0.0,
            active_rumor_carriers: 0,
            active_rumor_peak_carriers: 0,
            active_rumor_seed_year: 0,
            active_rumor_gen_span: 0,
            dialect_divergence: 0.0,
            asal_embeddings: Vec::with_capacity(64),
            live_oe: 0.0,
            snapshot_buf: Vec::new(),
            tile_packed: vec![0.0; cells * TILE_STRIDE],
            struct_packed: vec![0.0; cells * STRUCT_STRIDE],
            struct_compact: vec![0.0; cells * COMPACT_STRUCT_STRIDE],
            struct_compact_count: 0,
            tree_compact: vec![0.0; cells * COMPACT_TREE_STRIDE],
            tree_compact_count: 0,
            drama_packed: vec![0.0; MAX_DRAMA_MARKERS * DRAMA_STRIDE],
            drama_count: 0,
            agent_packed: vec![0.0; max_pop * AGENT_STRIDE],
            telemetry_packed: [0.0; TELEMETRY_LEN],
            inspect_packed: [0.0; 16],
            focus_packed: [0.0; FOCUS_LEN],
        };

        w.generate_basin();
        w.spawn_initial_population();
        w.initial_total_matter = w.compute_total_matter();
        w.update_asal_telemetry();
        w.sync_render_buffers();
        w
    }

    #[inline]
    pub fn idx(&self, x: usize, y: usize) -> usize {
        y * self.n + x
    }

    pub fn compute_total_matter(&self) -> f64 {
        let mut total = 0.0f64;
        for i in 0..self.cells {
            total += self.soil_matter[i] + self.strata_matter[i];
            if self.struct_alive[i] != 0 {
                total += self.struct_mass[i];
            }
        }
        total
    }

    fn generate_basin(&mut self) {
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

    /// Zero-allocation BFS solver detecting bank-to-bank closed arch bridges and snapped-arch cascades.
    pub(crate) fn sync_bridge_arches(&mut self) {
        let n = self.n;
        let cells = self.cells;
        let dirs: [(isize, isize); 4] = [(1, 0), (-1, 0), (0, 1), (0, -1)];

        // Pass 1: shortest step distance along bridge tiles from any adjacent land cell
        self.bridge_dist.fill(255);
        self.bridge_queue.clear();
        for i in 0..cells {
            if self.struct_alive[i] != 2 {
                continue;
            }
            let x = i % n;
            let y = i / n;
            let mut touches_land = false;
            for &(dx, dy) in &dirs {
                let nx = x as isize + dx;
                let ny = y as isize + dy;
                if nx >= 0 && ny >= 0 && nx < n as isize && ny < n as isize {
                    let ni = (ny as usize) * n + (nx as usize);
                    if self.water[ni] <= 0.68 {
                        touches_land = true;
                        break;
                    }
                }
            }
            if touches_land {
                self.bridge_dist[i] = 1;
                self.bridge_queue.push(i);
            }
        }
        let mut head = 0usize;
        while head < self.bridge_queue.len() {
            let u = self.bridge_queue[head];
            head += 1;
            let next_d = self.bridge_dist[u].saturating_add(1);
            let ux = u % n;
            let uy = u / n;
            for &(dx, dy) in &dirs {
                let nx = ux as isize + dx;
                let ny = uy as isize + dy;
                if nx >= 0 && ny >= 0 && nx < n as isize && ny < n as isize {
                    let ni = (ny as usize) * n + (nx as usize);
                    if self.struct_alive[ni] == 2 && self.bridge_dist[ni] == 255 {
                        self.bridge_dist[ni] = next_d;
                        self.bridge_queue.push(ni);
                    }
                }
            }
        }

        // Pass 2: connected bridge components -> bank-to-bank closure & cascading snap detection
        self.bridge_closed.fill(0);
        self.bridge_comp_mark.fill(0);
        let mut closed_count = 0u32;
        let mut active_spans = 0u32;
        let mut collapsed_anchors = [(0usize, 0usize); 8];
        let mut collapsed_anchor_len = 0usize;

        let focused_xy = if self.focused_agent_id != 0 {
            self.agents
                .iter()
                .find(|a| a.id == self.focused_agent_id)
                .map(|a| (a.x, a.y))
        } else {
            None
        };

        for start in 0..cells {
            if self.struct_alive[start] != 2 || self.bridge_comp_mark[start] != 0 {
                continue;
            }
            self.bridge_comp_mark[start] = 1;
            self.bridge_queue.clear();
            self.bridge_queue.push(start);
            let mut qhead = 0usize;

            let mut first_bank = -1i32;
            let mut multi_bank = false;
            let mut any_intact_before = false;
            let mut any_collapsing = false;
            let mut min_lx = n;
            let mut max_lx = 0usize;
            let mut min_ly = n;
            let mut max_ly = 0usize;

            while qhead < self.bridge_queue.len() {
                let u = self.bridge_queue[qhead];
                qhead += 1;
                if self.bridge_was_closed[u] == 1 {
                    any_intact_before = true;
                } else if self.bridge_was_closed[u] == 2 {
                    any_collapsing = true;
                }
                let ux = u % n;
                let uy = u / n;
                for &(dx, dy) in &dirs {
                    let nx = ux as isize + dx;
                    let ny = uy as isize + dy;
                    if nx < 0 || ny < 0 || nx >= n as isize || ny >= n as isize {
                        continue;
                    }
                    let ni = (ny as usize) * n + (nx as usize);
                    if self.water[ni] <= 0.68 {
                        let bid = self.bank_id[ni];
                        if bid >= 0 {
                            if first_bank < 0 {
                                first_bank = bid;
                            } else if bid != first_bank {
                                multi_bank = true;
                            }
                        }
                        let lx = nx as usize;
                        let ly = ny as usize;
                        if lx < min_lx { min_lx = lx; }
                        if lx > max_lx { max_lx = lx; }
                        if ly < min_ly { min_ly = ly; }
                        if ly > max_ly { max_ly = ly; }
                    } else if self.struct_alive[ni] == 2 && self.bridge_comp_mark[ni] == 0 {
                        self.bridge_comp_mark[ni] = 1;
                        self.bridge_queue.push(ni);
                    }
                }
            }

            let is_closed = multi_bank
                || (self.bridge_queue.len() >= 3
                    && min_lx <= max_lx
                    && (max_lx.saturating_sub(min_lx) >= 5 || max_ly.saturating_sub(min_ly) >= 5));

            if is_closed {
                closed_count += 1;
                active_spans += 1;
                for &u in &self.bridge_queue {
                    self.bridge_closed[u] = 1;
                    self.bridge_was_closed[u] = 1;
                }
            } else if any_intact_before {
                // Arch snapped! Trigger cascading failure and imprint scar/fear on adjacent riverbanks.
                for &u in &self.bridge_queue {
                    self.bridge_was_closed[u] = 2;
                    if self.bridge_dist[u] == 1 {
                        let ux = u % n;
                        let uy = u / n;
                        let y0 = (uy as isize - 2).max(0) as usize;
                        let y1 = (uy as isize + 2).min(n as isize - 1) as usize;
                        let x0 = (ux as isize - 2).max(0) as usize;
                        let x1 = (ux as isize + 2).min(n as isize - 1) as usize;
                        for ly in y0..=y1 {
                            for lx in x0..=x1 {
                                if lx.abs_diff(ux) + ly.abs_diff(uy) <= 2 {
                                    let li = ly * n + lx;
                                    if self.water[li] <= 0.68 {
                                        self.shared_scar[li] = (self.shared_scar[li] + 0.34).min(1.0);
                                        self.karma_fear[li] = (self.karma_fear[li] + 0.24).min(1.0);
                                    }
                                }
                            }
                        }
                    }
                }
                let sx = start % n;
                let sy = start / n;
                let mut seen_near = false;
                for &(ax, ay) in &collapsed_anchors[..collapsed_anchor_len] {
                    if ax.abs_diff(sx) + ay.abs_diff(sy) <= 18 {
                        seen_near = true;
                        break;
                    }
                }
                if !seen_near {
                    self.bridges_collapsed_total = self.bridges_collapsed_total.saturating_add(1);
                    if collapsed_anchor_len < collapsed_anchors.len() {
                        collapsed_anchors[collapsed_anchor_len] = (sx, sy);
                        collapsed_anchor_len += 1;
                    }
                }
                if let Some((fx, fy)) = focused_xy {
                    if fx.abs_diff(sx) + fy.abs_diff(sy) <= 32 || self.catastrophe.is_some() {
                        self.focus_recent_events |= 1 << 14;
                    }
                }
            } else if !any_collapsing {
                active_spans += 1;
            }
        }

        self.closed_bridges = closed_count;
        self.active_bridge_spans = active_spans;
    }

    fn create_genome(&mut self, parent: Option<&Genome>) -> Genome {
        if let Some(p) = parent {
            let leap = if self.evo_rng.next_f64() < 0.11 { 2.5 } else { 1.0 };
            // Weak immunity inheritance regresses toward 0.50 so populations never become permanently invincible
            let immunity_base = (0.45 * (p.immunity_base as f64) + 0.55 * 0.50 + self.evo_rng.gauss() * 0.10)
                .clamp(0.15, 0.90) as f32;
            // Internal latent cognition centered at mu=95.0 with ultra-rare gifted sparks (0.0006 ~= 1-3 per 100-200 yrs)
            let cog_potential = if self.evo_rng.next_f64() < 0.0006 {
                self.gifted_born_total = self.gifted_born_total.saturating_add(1);
                (158.0 + self.evo_rng.range_f64(0.0, 26.0)) as f32
            } else {
                (0.42 * (p.cog_potential as f64) + 0.58 * 95.0 + self.evo_rng.gauss() * 11.8)
                    .clamp(58.0, 138.0) as f32
            };
            let mut m = |val: f64, sigma: f64, lo: f64, hi: f64| -> f64 {
                (val + self.evo_rng.gauss() * sigma * leap).clamp(lo, hi)
            };
            let n0 = m(p.niche[0], 0.11, 0.03, 0.96);
            let n1 = m(p.niche[1], 0.11, 0.03, 0.96);
            let n2 = m(p.niche[2], 0.11, 0.03, 0.96);
            let ns = n0 + n1 + n2;
            Genome {
                alpha_sens: m(p.alpha_sens, 0.09, 0.35, 1.85),
                lambda_rec: m(p.lambda_rec, 0.008, 0.01, 0.14),
                rho_stick: m(p.rho_stick, 0.08, 0.10, 0.98),
                g_scar: m(p.g_scar, 0.25, -1.45, 1.65),
                crowd_pref: m(p.crowd_pref, 0.15, -1.0, 1.0),
                niche: [n0 / ns, n1 / ns, n2 / ns],
                arch: [
                    m(p.arch[0], 0.13, 0.04, 0.98),
                    m(p.arch[1], 0.13, 0.04, 0.98),
                    m(p.arch[2], 0.13, 0.04, 0.98),
                    m(p.arch[3], 0.13, 0.04, 0.98),
                    m(p.arch[4], 0.13, 0.04, 0.98),
                    m(p.arch[5], 0.13, 0.04, 0.98),
                ],
                dialect: (p.dialect + (self.evo_rng.gauss() * 0.035) as f32).clamp(-1.0, 1.0),
                gen: p.gen + 1,
                immunity_base,
                cog_potential,
            }
        } else {
            let fb = self.planet_mineral_shift;
            let pb = self.planet_arch_bias;
            let n0 = (0.50 + self.evo_rng.range_f64(-0.22, 0.22)).clamp(0.08, 0.90);
            let n1 = (0.18 + self.evo_rng.range_f64(-0.12, 0.18)).clamp(0.05, 0.90);
            let n2 = (0.32 + self.evo_rng.range_f64(-0.18, 0.22)).clamp(0.08, 0.90);
            let ns = n0 + n1 + n2;
            let immunity_base = self.evo_rng.range_f64(0.34, 0.66) as f32;
            // Base founding population centered at mu=95.0 with no pre-seeded gifted spam
            let cog_potential = (95.0 + self.evo_rng.gauss() * 13.5).clamp(58.0, 134.0) as f32;
            Genome {
                alpha_sens: self.evo_rng.range_f64(0.60, 1.35),
                lambda_rec: self.evo_rng.range_f64(0.02, 0.06),
                rho_stick: self.evo_rng.range_f64(0.40, 0.88),
                g_scar: (self.evo_rng.range_f64(0.10, 1.10) + fb).clamp(-1.4, 1.6),
                crowd_pref: self.evo_rng.range_f64(-0.45, 0.45),
                niche: [n0 / ns, n1 / ns, n2 / ns],
                arch: [
                    (self.evo_rng.range_f64(0.20, 0.58) + pb[0] * 0.6).clamp(0.06, 0.96),
                    (self.evo_rng.range_f64(0.28, 0.70) + pb[1] * 0.6).clamp(0.06, 0.96),
                    (self.evo_rng.range_f64(0.26, 0.68) + pb[2] * 0.6).clamp(0.06, 0.96),
                    (self.evo_rng.range_f64(0.18, 0.55) + pb[3] * 0.6).clamp(0.06, 0.96),
                    (self.evo_rng.range_f64(0.32, 0.76) + pb[4] * 0.6).clamp(0.06, 0.96),
                    (self.evo_rng.range_f64(0.18, 0.54) + pb[5] * 0.6).clamp(0.06, 0.96),
                ],
                dialect: self.evo_rng.range_f64(-0.6, 0.6) as f32,
                gen: 1,
                immunity_base,
                cog_potential,
            }
        }
    }

    fn spawn_initial_population(&mut self) {
        let initial_pop = (self.max_pop / 2).max(44);
        let n = self.n;
        let margin = (n / 10).max(2);
        for _ in 0..initial_pop {
            let mut x = self.agent_rng.range_usize(margin, n - margin);
            let mut y = self.agent_rng.range_usize(margin, n - margin);
            for _ in 0..12 {
                let i = y * n + x;
                if self.water[i] < 0.68 && self.fertility[i] > 0.36 {
                    break;
                }
                x = self.agent_rng.range_usize(2, n - 2);
                y = self.agent_rng.range_usize(2, n - 2);
            }
            let mut dna = self.create_genome(None);
            let bank_bias = ((x as f32 / n as f32) - 0.5) * 1.6;
            dna.dialect = (bank_bias + self.evo_rng.range_f64(-0.18, 0.18) as f32).clamp(-1.0, 1.0);
            let gut = self.l1_rng.range_f64(-0.25, 0.25);
            let energy = self.agent_rng.range_f64(0.62, 0.92);
            let age_years = self.agent_rng.range_f64(9.0, 65.0) as f32;
            let walk_phase = self.agent_rng.next_f64() as f32;
            let id = self.next_agent_id;
            self.next_agent_id += 1;
            let sex = derive_agent_sex(self.seed, id);
            self.agents.push(Agent {
                id,
                parent_id: 0,
                lineage_id: id,
                birth_year: self.year,
                sex,
                x,
                y,
                target_x: x,
                target_y: y,
                fx: x as f32,
                fy: y as f32,
                walk_phase,
                dna,
                gut_tone: gut,
                energy,
                age: 0,
                age_years,
                structures_built: 0,
                collapses_survived: 0,
                state: 0,
                hesitate_ticks: 0,
                rumor_id: 0,
                rumor_tone: 0.0,
                rumor_strength: 0.0,
                bond_partner_id: 0,
                bond_kind: 0,
                bond_strength: 0.0,
                role_tag: 0,
                social_icon: 0,
                satiety: self.agent_rng.range_f64(0.65, 0.90) as f32,
                last_meal_kind: 0,
                hunger_ticks: 0,
                cog_dev: 0.0,
                health_state: 0,
                disease_ticks: 0,
                acquired_immunity: 0.0,
                strain_seen: 0,
                stress_cause: 0,
            });
            if let Some(last) = self.agents.last_mut() {
                last.role_tag = compute_role_tag(last);
            }
        }
    }

    /// Rust-only diagnostic for unit tests verifying latent cognition distribution (NEVER exported to WASM/UI).
    pub fn cognitive_stats_for_test(&self) -> (f64, f64, u32, u32) {
        let len = self.agents.len().max(1) as f64;
        let mut sum = 0.0f64;
        let mut sq = 0.0f64;
        let mut live_gifted = 0u32;
        for ag in &self.agents {
            let c = ag.effective_cognition() as f64;
            sum += c;
            sq += c * c;
            if c >= 150.0 {
                live_gifted += 1;
            }
        }
        let mean = sum / len;
        let std = (sq / len - mean * mean).max(0.0).sqrt();
        (mean, std, live_gifted, self.gifted_born_total)
    }

    /// Rust-only helper for deterministic OOPArts lifecycle verification (NEVER exported to WASM/UI).
    pub fn spawn_gifted_for_test(&mut self, x: usize, y: usize) -> u32 {
        let gx = x.min(self.n - 1);
        let gy = y.min(self.n - 1);
        let mut dna = self.create_genome(None);
        dna.cog_potential = 172.0;
        let id = self.next_agent_id;
        self.next_agent_id += 1;
        self.gifted_born_total = self.gifted_born_total.saturating_add(1);
        let sex = derive_agent_sex(self.seed, id);
        let mut ag = Agent {
            id,
            parent_id: 0,
            lineage_id: id,
            birth_year: self.year,
            sex,
            x: gx,
            y: gy,
            target_x: gx,
            target_y: gy,
            fx: gx as f32,
            fy: gy as f32,
            walk_phase: 0.0,
            dna,
            gut_tone: 0.1,
            energy: 1.0,
            age: 0,
            age_years: 26.0,
            structures_built: 0,
            collapses_survived: 0,
            state: 0,
            hesitate_ticks: 0,
            rumor_id: 0,
            rumor_tone: 0.0,
            rumor_strength: 0.0,
            bond_partner_id: 0,
            bond_kind: 0,
            bond_strength: 0.0,
            role_tag: 5,
            social_icon: 0,
            satiety: 0.90,
            last_meal_kind: 3,
            hunger_ticks: 0,
            cog_dev: 0.0,
            health_state: 0,
            disease_ticks: 0,
            acquired_immunity: 0.4,
            strain_seen: 0,
            stress_cause: 0,
        };
        ag.role_tag = compute_role_tag(&ag);
        self.agents.push(ag);
        id
    }

    /// Minimal User Intervention via Markspace BoundaryGuard (P40/P42 atomic).
    /// tool_id: 1 = 27s curiosity vortex, 2 = micro-spring, 3 = surface breeze.
    pub fn apply_minimal_intervention(&mut self, tool_id: u32, gx: usize, gy: usize) -> InterventionError {
        let in_bounds = gx < self.n && gy < self.n;
        let auth = self.guard.authorize_intervention(
            self.catastrophe.is_some(),
            self.pebble_budget,
            in_bounds,
            tool_id,
        );
        if auth != InterventionError::Ok {
            return auth; // P42 atomic refusal — zero side effects!
        }

        let rad: isize = if self.n >= 64 { 3 } else { 1 };
        match tool_id {
            1 => {
                self.vortices.push(Vortex {
                    x: gx,
                    y: gy,
                    ttl: 42,
                    max_ttl: 42,
                    strength: 0.60,
                });
                self.pebble_budget -= 1;
            }
            2 => {
                for dy in -rad..=rad {
                    for dx in -rad..=rad {
                        let nx = gx as isize + dx;
                        let ny = gy as isize + dy;
                        if nx < 0 || ny < 0 || nx >= self.n as isize || ny >= self.n as isize {
                            continue;
                        }
                        let dist = ((dx * dx + dy * dy) as f32).sqrt();
                        if dist <= rad as f32 + 0.5 {
                            let i = (ny as usize) * self.n + (nx as usize);
                            let boost = 0.28 * (1.0 - dist / (rad as f32 + 1.0));
                            self.fertility[i] = (self.fertility[i] + boost).min(1.0);
                        }
                    }
                }
                self.pebble_budget -= 1;
            }
            3 => {
                for dy in -rad..=rad {
                    for dx in -rad..=rad {
                        let nx = gx as isize + dx;
                        let ny = gy as isize + dy;
                        if nx < 0 || ny < 0 || nx >= self.n as isize || ny >= self.n as isize {
                            continue;
                        }
                        let i = (ny as usize) * self.n + (nx as usize);
                        // Weather surface traces only — CANNOT erase L3 internal karma!
                        self.shared_scar[i] *= 0.72;
                        self.trails[i] *= 0.80;
                    }
                }
                self.pebble_budget -= 1;
            }
            _ => return InterventionError::UnknownTool,
        }
        InterventionError::Ok
    }

    // =========================================================================
    // v0.5 Focused Citizen UZU Micro-Layer & Real-Time Unified Clock APIs
    // =========================================================================

    fn bind_focus_index(&mut self, idx: usize) -> u32 {
        let ag = &self.agents[idx];
        self.focused_agent_id = ag.id;
        self.focused_lineage_id = ag.lineage_id;
        self.focus_generation_hops = 0;
        self.focus_last_ancestor_cause = 0;
        self.focus_last_ancestor_age = 0.0;
        self.focus_last_ancestor_builds = 0;
        self.focus_last_ancestor_death_year = 0;
        self.focus_vortex_ttl = 0.0;
        self.focus_bias_scent = 0.0;
        self.focus_bias_fear = 0.0;
        self.focus_recent_events = 0;
        self.focus_counted_catastrophe_id = self.collapse_count;
        let id = ag.id;
        self.sync_focus_packed();
        id
    }

    pub fn focus_nearest(&mut self, gx: f32, gy: f32) -> u32 {
        if self.agents.is_empty() {
            return 0;
        }
        let mut best_i = 0usize;
        let mut best_d2 = f32::MAX;
        for (i, ag) in self.agents.iter().enumerate() {
            let dx = ag.fx - gx;
            let dy = ag.fy - gy;
            let d2 = dx * dx + dy * dy;
            if d2 < best_d2 {
                best_d2 = d2;
                best_i = i;
            }
        }
        self.bind_focus_index(best_i)
    }

    /// Selects a vivid resident standing near emergent topology (bridges, courtyards, megastructures).
    /// Encourages sampling across distinct age cohorts and genders on repeated clicks.
    pub fn focus_pick_interesting(&mut self) -> u32 {
        if self.agents.is_empty() {
            return 0;
        }
        let cohort = |age: f32| -> u8 {
            if age < 15.0 { 0 } else if age < 30.0 { 1 } else if age < 55.0 { 2 } else { 3 }
        };
        self.focus_pick_nonce = self.focus_pick_nonce.wrapping_add(1);
        let nonce = self.focus_pick_nonce;
        let prev_info = self
            .agents
            .iter()
            .find(|a| a.id == self.focused_agent_id)
            .map(|a| (a.sex, cohort(a.age_years), a.x, a.y));

        let n = self.n;
        let mut best_i = 0usize;
        let mut best_score = -1e9f64;
        for (i, ag) in self.agents.iter().enumerate() {
            if ag.id == self.focused_agent_id && self.agents.len() > 1 {
                continue;
            }
            let ci = ag.y * n + ag.x;
            let topo = self.struct_topo[ci];
            let alive = self.struct_alive[ci];
            let mut score = (ag.structures_built as f64).min(20.0) * 0.30
                + (ag.dna.gen as f64) * 0.25
                + if ag.age_years >= 9.0 && ag.age_years <= 74.0 { 1.4 } else { 0.4 }
                + (self.trails[ci] as f64) * 0.45
                + (self.strata_matter[ci].min(2.0)) * 0.55
                - (self.occ_scratch[ci].saturating_sub(3) as f64) * 0.22;
            if let Some((p_sex, p_coh, px, py)) = prev_info {
                if ag.sex != p_sex { score += 1.3; }
                if cohort(ag.age_years) != p_coh { score += 1.5; }
                if ag.x.abs_diff(px) + ag.y.abs_diff(py) > 12 { score += 0.9; }
            }
            if alive == 2 { score += 1.5; }
            if topo == 3 { score += 1.8; }
            if topo == 1 { score += 1.6; }
            if topo == 2 { score += 1.1; }
            // Deterministic nonce-mixed tie-breaker so repeated clicks cycle across distinct neighborhoods & personas
            let jitter = ((ag.id.wrapping_mul(2654435761)
                ^ (self.tick as u32).wrapping_mul(1597334677)
                ^ self.focused_agent_id.wrapping_mul(2246822519)
                ^ nonce.wrapping_mul(0x9E37_79B9))
                & 0xFFFF) as f64
                / 65535.0;
            score += jitter * 3.1;
            if score > best_score {
                best_score = score;
                best_i = i;
            }
        }
        self.bind_focus_index(best_i)
    }

    pub fn focus_clear(&mut self) {
        self.focused_agent_id = 0;
        self.focused_lineage_id = 0;
        self.focus_generation_hops = 0;
        self.focus_vortex_ttl = 0.0;
        self.focus_bias_scent = 0.0;
        self.focus_bias_fear = 0.0;
        self.focus_recent_events = 0;
        self.focus_packed.fill(0.0);
    }

    /// Matches WebGL2 computeAtmosphere() nightMix exactly (0.0 = midday, 1.0 = deep night).
    #[inline]
    pub fn night_factor(&self) -> f64 {
        let phase = ((self.day_seconds / 86_400.0) - 0.25).rem_euclid(1.0);
        let sun_elev = (phase * core::f64::consts::TAU).sin();
        (0.5 - sun_elev * 0.75).clamp(0.0, 1.0)
    }

    /// UZU L3 -> L2 Safety-Braked Voice Write-Back (clamped [-0.18, +0.18], blocked during Sovereign Catastrophe).
    pub fn focus_receive_voice(
        &mut self,
        valence: f32,
        arousal: f32,
        scent_delta: f32,
        fear_delta: f32,
    ) -> u32 {
        if self.focused_agent_id == 0 {
            return 1;
        }
        // Sovereign Catastrophe Lockout (P40): voice cannot pacify or override catastrophe behavior!
        if self.catastrophe.is_some() {
            self.focus_recent_events |= 1 << 7; // heard_voice (even while fleeing)
            self.sync_focus_packed();
            return 2;
        }

        let ds = scent_delta.clamp(-0.18, 0.18);
        let df = fear_delta.clamp(-0.18, 0.18);
        self.focus_bias_scent = (self.focus_bias_scent + ds).clamp(-0.18, 0.18);
        self.focus_bias_fear = (self.focus_bias_fear + df).clamp(-0.18, 0.18);
        // Trigger genuine UZU 27.0-second personal memory vortex
        self.focus_vortex_ttl = 27.0;
        self.focus_recent_events |= 1 << 7; // heard_voice

        // Seed a physical alley rumor wave from the focused resident (propagates via proximity & generations)
        self.rumor_seq = self.rumor_seq.wrapping_add(1);
        if self.rumor_seq == 0 {
            self.rumor_seq = 1;
        }
        let tone = (valence * 0.55 + (ds - df) * 2.5).clamp(-1.0, 1.0);
        let rid = self.rumor_seq;
        self.active_rumor_id = rid;
        self.active_rumor_tone = tone;
        self.active_rumor_seed_year = self.year;
        self.active_rumor_peak_carriers = 1;
        self.active_rumor_gen_span = 0;

        if let Some(ag) = self.agents.iter_mut().find(|a| a.id == self.focused_agent_id) {
            let v = valence.clamp(-1.0, 1.0) as f64;
            let ar = arousal.clamp(0.0, 1.0) as f64;
            // Subtle somatic ripple gated by L0 sensitivity (anti-Skinner box: cannot directly force mood!)
            ag.gut_tone = (ag.gut_tone + v * 0.06 * ag.dna.alpha_sens).clamp(-1.0, 1.0);
            ag.rumor_id = rid;
            ag.rumor_tone = tone;
            ag.rumor_strength = 0.88;
            if ar > 0.55 || df > 0.08 {
                ag.hesitate_ticks = ag.hesitate_ticks.max(2);
                ag.state = 2;
            }
        }
        self.active_rumor_carriers = self.agents.iter().filter(|a| a.rumor_strength > 0.10).count() as u32;
        self.sync_focus_packed();
        0
    }

    pub fn focus_clear_recent_events(&mut self) {
        self.focus_recent_events = 0;
        self.sync_focus_packed();
    }

    /// Real-time continuous simulation step (`1x` = 1.0 sim-sec per real-sec; `1 day/min` = 1440 sim-sec/sec).
    /// Links smoothly to the macro morphogenesis clock so time, aging, lighting, and 27s vortices stay unified.
    pub fn step_realtime(&mut self, dt_sim_sec: f64, dt_real_sec: f64) {
        let sim_dt = dt_sim_sec.clamp(0.0, 86_400.0);
        let real_dt = dt_real_sec.clamp(0.0, 2.0);
        if sim_dt <= 0.0 && real_dt <= 0.0 {
            return;
        }

        // 1. Advance continuous real-world calendar clock
        self.day_seconds += sim_dt;
        while self.day_seconds >= 86_400.0 {
            self.day_seconds -= 86_400.0;
            self.day_of_year += 1;
            if self.day_of_year > 365 {
                self.day_of_year = 1;
                self.year += 1;
            }
            self.season = (((self.day_of_year - 1) * 4) / 365 + 1).clamp(1, 4);
        }

        // 2. Age citizens continuously & decay UZU L3 personal bias (half-life ~4 days, tau = 138h)
        let d_years = (sim_dt / SIM_SECONDS_PER_YEAR) as f32;
        let bias_decay = (-sim_dt / (138.0 * 3600.0)).exp() as f32;
        self.focus_bias_scent *= bias_decay;
        self.focus_bias_fear *= bias_decay;

        // 3. Genuine 27.0-second UZU personal memory vortex countdown
        let mut vortex_just_evaporated = false;
        if self.focus_vortex_ttl > 0.0 {
            let prev = self.focus_vortex_ttl;
            self.focus_vortex_ttl = (self.focus_vortex_ttl - real_dt as f32).max(0.0);
            if prev > 0.0 && self.focus_vortex_ttl == 0.0 {
                vortex_just_evaporated = true;
                self.focus_recent_events |= 1 << 8; // vortex_evaporated
            }
        }

        // 4. Smooth human-pace locomotion (slower nocturnal rhythm around hearths unless in catastrophe)
        let night = self.night_factor();
        let in_cat = self.catastrophe.is_some();
        let speed_ratio = if real_dt > 1e-6 { (sim_dt / real_dt).max(1.0) } else { 1.0 };
        let night_pace = if in_cat { 1.0 } else { 1.0 - 0.35 * night };
        let visual_tiles_per_sec = (0.42 * night_pace * (1.0 + speed_ratio.ln() * 0.45)).min(2.6) as f32;
        let phase_inc = visual_tiles_per_sec * (real_dt as f32);
        let n = self.n;
        let dirs: [(isize, isize); 5] = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)];
        let focused_id = self.focused_agent_id;
        let f_scent = self.focus_bias_scent as f64;
        let f_fear = self.focus_bias_fear as f64;
        let mut any_moved = false;

        for a_idx in 0..self.agents.len() {
            let is_focused = self.agents[a_idx].id == focused_id && focused_id != 0;
            self.agents[a_idx].age_years += d_years;

            if is_focused && vortex_just_evaporated {
                self.agents[a_idx].hesitate_ticks = 3;
                self.agents[a_idx].state = 2;
            }

            // Continuous sub-tile glide toward target tile
            let tx = self.agents[a_idx].target_x as f32;
            let ty = self.agents[a_idx].target_y as f32;
            let lerp = (phase_inc * 2.4).clamp(0.02, 0.65);
            self.agents[a_idx].fx += (tx - self.agents[a_idx].fx) * lerp;
            self.agents[a_idx].fy += (ty - self.agents[a_idx].fy) * lerp;
            self.agents[a_idx].walk_phase += phase_inc;

            if self.agents[a_idx].walk_phase < 1.0 {
                continue;
            }
            self.agents[a_idx].walk_phase -= 1.0;
            any_moved = true;

            let ax = self.agents[a_idx].target_x;
            let ay = self.agents[a_idx].target_y;
            self.agents[a_idx].x = ax;
            self.agents[a_idx].y = ay;
            let cur_idx = ay * n + ax;

            if self.agents[a_idx].hesitate_ticks > 0 {
                self.agents[a_idx].hesitate_ticks -= 1;
                self.agents[a_idx].state = 2;
                continue;
            }

            // Bidirectional homeostatic L1 somatic drift in real-time
            if is_focused {
                let occ = self.occ_scratch[cur_idx] as f64;
                let local_crowd = self.occ_scratch[cur_idx].saturating_sub(2) as f64;
                let local_scar = self.shared_scar[cur_idx] as f64;
                let topo = self.struct_topo[cur_idx];
                let alive = self.struct_alive[cur_idx];
                let forest_v = self.forest[cur_idx];
                let fert_v = self.fertility[cur_idx];
                let gn = self.l1_rng.gauss() * 0.032;
                let ag = &mut self.agents[a_idx];
                let crowd_pref = ag.dna.crowd_pref;
                let g_scar = ag.dna.g_scar;
                let s_crowd_wx = (0.25 - crowd_pref).max(0.0) * local_crowd.min(6.0) * 0.028
                    + if crowd_pref > 0.20 && occ <= 1.0 { 0.008 } else { 0.0 }
                    + if self.weather_kind == 3 && alive == 0 && topo != 1 { 0.026 * (self.weather_intensity as f64) } else if self.weather_kind == 2 && alive == 0 && topo != 1 { 0.007 * (self.weather_intensity as f64) } else { 0.0 };
                let s_cat_scar = g_scar.max(0.0) * local_scar * 0.052 + if in_cat { 0.055 } else { 0.0 };
                let s_hunger = (0.32 - ag.satiety as f64).max(0.0) * 0.055;
                let s_illness = if ag.health_state == 2 { 0.062 } else { 0.0 };
                let stress = s_crowd_wx + s_cat_scar + (0.48 - ag.energy).max(0.0) * 0.095 + s_hunger + s_illness;
                let max_s = s_illness.max(s_hunger).max(s_cat_scar).max(s_crowd_wx);
                ag.stress_cause = if max_s < 0.015 {
                    0
                } else if s_illness >= max_s {
                    2
                } else if s_hunger >= max_s {
                    1
                } else if s_cat_scar >= max_s {
                    3
                } else {
                    4
                };
                let comfort = (crowd_pref - 0.10).max(0.0) * local_crowd.min(4.0) * 0.011
                    + (-g_scar).max(0.0) * local_scar * 0.014
                    + (ag.energy - 0.85).clamp(0.0, 0.60) * 0.006
                    + (ag.satiety as f64 - 0.78).max(0.0) * 0.008
                    + if topo == 1 { 0.014 } else { 0.0 }
                    + if ag.state == 4 { 0.018 } else { 0.0 }
                    + if forest_v > 0.25 || (fert_v > 0.72 && local_scar < 0.15) { 0.005 } else { 0.0 }
                    + 0.006 * (ag.bond_strength as f64);
                ag.gut_tone = (ag.gut_tone * (-ag.dna.lambda_rec * 0.27).exp()
                    + ag.dna.alpha_sens * gn
                    + (comfort - stress) * 0.15)
                    .clamp(-1.0, 1.0);
            }

            // Pick next adjacent tile using lightweight pymdp gradient + nocturnal hearth shelter pull
            let g_scar = self.agents[a_idx].dna.g_scar;
            let gut_tone = self.agents[a_idx].gut_tone;
            let niche = self.agents[a_idx].dna.niche;
            let gamma = (1.85 * (0.42 * gut_tone).exp()).clamp(0.75, 4.2);
            let mut logits = [-1e9f64; 5];
            let mut max_logit = -1e9f64;

            for (d, &(dx, dy)) in dirs.iter().enumerate() {
                let nx_i = ax as isize + dx;
                let ny_i = ay as isize + dy;
                if nx_i < 0 || ny_i < 0 || nx_i >= n as isize || ny_i >= n as isize {
                    continue;
                }
                let ni = (ny_i as usize) * n + (nx_i as usize);
                let alive = self.struct_alive[ni];
                if self.water[ni] > 0.68 && alive == 0 {
                    logits[d] = -7.0;
                    if logits[d] > max_logit { max_logit = logits[d]; }
                    continue;
                }
                let topo = self.struct_topo[ni];
                let rain_like = (self.weather_kind == 2 || self.weather_kind == 3) && self.weather_intensity > 0.25;
                let night_pull = if night > 0.45 && !in_cat {
                    if topo == 1 {
                        1.05 * night
                    } else if alive == 1 {
                        0.85 * night
                    } else if topo == 2 {
                        0.40 * night
                    } else {
                        0.0
                    }
                } else {
                    0.0
                } + if rain_like && !in_cat && alive == 1 {
                    0.48 * (self.weather_intensity as f64)
                } else {
                    0.0
                };
                let mut val = niche[0] * (self.fertility[ni] as f64) * 1.6
                    + niche[1] * (self.strata_matter[ni].min(3.0) * 0.9 + (self.shared_scar[ni] as f64) * 1.1)
                    + niche[2] * (self.trails[ni] as f64) * 1.6
                    - 1.45 * g_scar * (self.shared_scar[ni] as f64)
                    + if alive == 2 { 0.65 } else if topo == 1 { 0.55 } else if topo == 2 { 0.45 } else { 0.0 }
                    + night_pull;
                let mut scent = self.karma_scent[ni] as f64;
                let mut fear = self.karma_fear[ni] as f64;
                if is_focused {
                    scent = (scent + f_scent).clamp(0.0, 1.0);
                    fear = (fear + f_fear).clamp(0.0, 1.0);
                }
                val = gamma * val + 0.85 * (scent - 1.1 * g_scar.max(0.1) * fear);
                logits[d] = val;
                if val > max_logit { max_logit = val; }
            }

            let mut sum_exp = 0.0;
            for d in 0..5 {
                if logits[d] < -1e8 {
                    logits[d] = 0.0;
                } else {
                    logits[d] = (logits[d] - max_logit).max(-20.0).exp();
                    sum_exp += logits[d];
                }
            }
            let mut r_pick = self.agent_rng.next_f64() * sum_exp;
            let mut chosen = 0usize;
            for d in 0..5 {
                r_pick -= logits[d];
                if r_pick <= 0.0 {
                    chosen = d;
                    break;
                }
            }
            let nx = (ax as isize + dirs[chosen].0) as usize;
            let ny = (ay as isize + dirs[chosen].1) as usize;
            let ni = ny * n + nx;
            self.agents[a_idx].target_x = nx;
            self.agents[a_idx].target_y = ny;
            let alive_n = self.struct_alive[ni];
            let topo_n = self.struct_topo[ni];
            let staying_hearth = night > 0.45 && !in_cat && nx == ax && ny == ay && (alive_n == 1 || topo_n == 1);
            self.agents[a_idx].state = if in_cat {
                3
            } else if staying_hearth {
                4
            } else {
                0
            };
            if nx != ax || ny != ay {
                self.trails[ni] = (self.trails[ni] + 0.008).min(1.0);
            }

            if is_focused {
                if alive_n == 2 { self.focus_recent_events |= 1 << 1; }
                if topo_n == 1 { self.focus_recent_events |= 1 << 2; }
                if topo_n == 2 { self.focus_recent_events |= 1 << 3; }
                if topo_n == 3 { self.focus_recent_events |= 1 << 4; }
                if self.shared_scar[cur_idx] > 0.42 && g_scar > 0.25 {
                    self.focus_recent_events |= 1 << 5;
                }
                if staying_hearth {
                    self.focus_recent_events |= 1 << 11; // resting_hearth
                }
                if (self.weather_kind == 2 || self.weather_kind == 3) && self.weather_intensity > 0.30 && alive_n == 1 {
                    self.focus_recent_events |= 1 << 13; // sheltered_rain
                }
            }
        }

        if any_moved {
            self.occ_scratch.fill(0);
            for ag in &self.agents {
                self.occ_scratch[ag.y * n + ag.x] = self.occ_scratch[ag.y * n + ag.x].saturating_add(1);
            }
            self.step_rumor_contagion(night, false);
            self.step_social_bonds(night, false);
        }

        // 5. Bridge accumulated real-time seconds seamlessly into macro morphogenesis ticks
        let secs_per_macro_tick = SIM_SECONDS_PER_YEAR / ((self.ticks_per_season * 4) as f64);
        self.realtime_macro_accum += sim_dt;
        let mut macro_steps = 0u32;
        while self.realtime_macro_accum >= secs_per_macro_tick && macro_steps < 4 {
            self.realtime_macro_accum -= secs_per_macro_tick;
            self.step_macro_preserve_clock();
            macro_steps += 1;
        }

        self.sync_render_buffers();
    }

    pub fn step_n(&mut self, steps: u32) {
        for _ in 0..steps {
            self.step();
        }
        self.sync_render_buffers();
    }

    pub fn fast_forward_years(&mut self, years: u32) {
        let steps = (years as u64) * 4 * self.ticks_per_season;
        for _ in 0..steps {
            self.step();
        }
        self.sync_render_buffers();
    }

    pub fn step(&mut self) {
        self.step_macro_preserve_clock();
        // Sync continuous calendar clock directly to macro tick progression
        let ticks_per_year = self.ticks_per_season * 4;
        let frac = ((self.tick % ticks_per_year) as f64) / (ticks_per_year as f64);
        let total_days = frac * 365.0;
        self.day_of_year = (total_days.floor() as u32 + 1).clamp(1, 365);
        self.day_seconds = (total_days.fract() * 86_400.0).clamp(0.0, 86_399.9);
    }

    fn step_macro_preserve_clock(&mut self) {
        self.tick += 1;

        // Decay UZU personal bias across macro ticks (~1.52 sim-days per tick, tau = 5.75 days)
        let macro_decay = (-1.52_f32 / 5.75_f32).exp();
        self.focus_bias_scent *= macro_decay;
        self.focus_bias_fear *= macro_decay;

        if self.pebble_budget < self.pebble_max && self.catastrophe.is_none() {
            self.pebble_recharge_ticks += 1;
            if self.pebble_recharge_ticks >= 80 {
                self.pebble_budget += 1;
                self.pebble_recharge_ticks = 0;
            }
        }

        // Update ephemeral 27s vortices
        let mut vi = self.vortices.len();
        while vi > 0 {
            vi -= 1;
            if self.vortices[vi].ttl <= 1 {
                let v = self.vortices.swap_remove(vi);
                let ci = v.y * self.n + v.x;
                self.trails[ci] = (self.trails[ci] + 0.08).min(1.0);
            } else {
                self.vortices[vi].ttl -= 1;
            }
        }

        // Layer 1 Macro Planetary OU Wave
        let year_phase = (self.tick as f64 / ((self.ticks_per_season * 4) as f64)) * core::f64::consts::TAU;
        let era_wave = ((self.year as f64) * 0.075 + self.planet_mineral_shift * 4.0).sin();
        self.l1_humidity = ou_step(
            self.l1_humidity,
            0.50 + 0.16 * year_phase.sin() + 0.12 * era_wave,
            0.07,
            0.045,
            0.25,
            &mut self.l1_rng,
        )
        .clamp(0.06, 0.96);

        self.step_weather();

        if self.catastrophe.is_some() {
            self.step_catastrophe();
        } else if self.collapse_cooldown > 0 {
            self.collapse_cooldown -= 1;
        }

        // Rebuild occupancy scratch without allocating
        self.occ_scratch.fill(0);
        for ag in &self.agents {
            self.occ_scratch[ag.y * self.n + ag.x] = self.occ_scratch[ag.y * self.n + ag.x].saturating_add(1);
        }

        self.step_agents();
        self.step_disease();
        self.step_morphogenetic_cellular_layer();

        if self.tick % self.ticks_per_season == 0 {
            self.step_seasonal_layer3_and_evolution();
        }
    }

    #[inline]
    fn is_intact_oopart(&self, ci: usize) -> bool {
        self.struct_alive[ci] != 0
            && self.struct_craft[ci] >= 0.25
            && (self.struct_oopart_kind[ci] & 0x7F) != 0
            && (self.struct_oopart_kind[ci] & 0x80) == 0
    }

    fn has_nearby_intact_oopart(&self, x: usize, y: usize, r: isize) -> bool {
        let n = self.n;
        let y0 = (y as isize - r).max(0) as usize;
        let y1 = (y as isize + r).min(n as isize - 1) as usize;
        let x0 = (x as isize - r).max(0) as usize;
        let x1 = (x as isize + r).min(n as isize - 1) as usize;
        for gy in y0..=y1 {
            let row = gy * n;
            for gx in x0..=x1 {
                if self.is_intact_oopart(row + gx) {
                    return true;
                }
            }
        }
        false
    }

    /// v2.4 Physical epidemic contagion, nutrition coupling, and weak strain-biased immunity.
    /// Zero per-tick heap allocations; Pass 2 skips entirely when `cur_infected == 0`.
    fn step_disease(&mut self) {
        let n = self.n;
        let focused_id = self.focused_agent_id;
        for v in &mut self.tile_miasma_sick {
            *v *= 0.85;
            if *v < 0.01 {
                *v = 0.0;
            }
        }
        self.sick_cell_count.fill(0);

        let mut cur_infected = 0u32;
        let mut hungry_now = 0usize;
        for ag in &mut self.agents {
            if ag.satiety < 0.32 {
                hungry_now += 1;
            }
            let ci = ag.y * n + ag.x;
            match ag.health_state {
                1 => {
                    cur_infected += 1;
                    self.sick_cell_count[ci] = self.sick_cell_count[ci].saturating_add(1);
                    ag.disease_ticks = ag.disease_ticks.saturating_add(1);
                    if ag.disease_ticks >= 5 {
                        ag.health_state = 2;
                        ag.disease_ticks = 0;
                        if focused_id != 0 && ag.id == focused_id {
                            self.focus_recent_events |= 1 << 17; // fever_onset
                        }
                    }
                }
                2 => {
                    cur_infected += 1;
                    self.sick_cell_count[ci] = self.sick_cell_count[ci].saturating_add(1);
                    self.tile_miasma_sick[ci] = (self.tile_miasma_sick[ci] + 0.36).min(1.0);
                    let e_drain = 0.012 + if ag.satiety < 0.35 { 0.008 } else { 0.0 };
                    ag.energy = (ag.energy - e_drain).max(0.0);
                    ag.disease_ticks = ag.disease_ticks.saturating_add(1);
                    let dur = if ag.satiety > 0.65 { 15u16 } else { 22u16 };
                    if ag.disease_ticks >= dur {
                        ag.health_state = 3;
                        ag.disease_ticks = 0;
                        ag.acquired_immunity = (ag.acquired_immunity + 0.85).min(0.95);
                        ag.strain_seen = self.active_strain_id;
                        if focused_id != 0 && ag.id == focused_id {
                            self.focus_recent_events |= 1 << 18; // recovered_fever
                        }
                    }
                }
                3 => {
                    ag.disease_ticks = ag.disease_ticks.saturating_add(1);
                    if ag.disease_ticks >= 8 {
                        ag.health_state = 0;
                        ag.disease_ticks = 0;
                    }
                }
                _ => {}
            }
        }

        let pop_len = self.agents.len().max(1);
        if cur_infected == 0 {
            self.epidemic_wave_counted = false;
            self.epidemic_cooldown = self.epidemic_cooldown.saturating_sub(1);
            // Physical outbreak spark: crowded damp riverbank or hungry post-disaster district
            if self.epidemic_cooldown == 0 && self.year >= 8 {
                let hungry_frac = (hungry_now as f64) / (pop_len as f64);
                let damp = self.l1_humidity > 0.58 || self.weather_kind == 2 || self.weather_kind == 3;
                let recent_disaster = self.catastrophe.is_some()
                    || self.collapse_cooldown > (30 * self.ticks_per_season) as u32;
                let p_spark = 0.00055
                    + hungry_frac * 0.0035
                    + if damp { 0.0007 } else { 0.0 }
                    + if recent_disaster { 0.0025 } else { 0.0 };
                if self.l1_rng.next_f64() < p_spark {
                    self.active_strain_id = self.active_strain_id.wrapping_add(1).max(1);
                    let mut best_score = -1i32;
                    let mut epic_x = n / 2;
                    let mut epic_y = n / 2;
                    for ag in &self.agents {
                        let ci = ag.y * n + ag.x;
                        let score = (self.occ_scratch[ci] as i32) * 3
                            + if ag.satiety < 0.65 { 4 } else { 0 }
                            + if self.near_river_land[ci] == 1 { 2 } else { 0 };
                        if score > best_score {
                            best_score = score;
                            epic_x = ag.x;
                            epic_y = ag.y;
                        }
                    }
                    let mut seeded = 0u32;
                    for ag in &mut self.agents {
                        if seeded >= 8 {
                            break;
                        }
                        if ag.health_state == 0 && ag.x.abs_diff(epic_x) + ag.y.abs_diff(epic_y) <= 4 {
                            ag.health_state = 1;
                            ag.disease_ticks = 0;
                            seeded += 1;
                        }
                    }
                    self.tile_miasma_sick[epic_y * n + epic_x] = 0.55;
                    self.epidemic_cooldown = (self.ticks_per_season * 10) as u32;
                    cur_infected = seeded;
                }
            }
        }

        // Pass 2: Spatial contagion across 3x3 neighborhood (skips entirely when no active carriers)
        if cur_infected > 0 {
            let strain_id = self.active_strain_id;
            for a_idx in 0..self.agents.len() {
                if self.agents[a_idx].health_state != 0 {
                    continue;
                }
                let ax = self.agents[a_idx].x;
                let ay = self.agents[a_idx].y;
                let ci = ay * n + ax;
                let mut local_sick = 0u32;
                for dy in -1isize..=1 {
                    let ny = ay as isize + dy;
                    if ny < 0 || ny >= n as isize {
                        continue;
                    }
                    let row = (ny as usize) * n;
                    for dx in -1isize..=1 {
                        let nx = ax as isize + dx;
                        if nx >= 0 && nx < n as isize {
                            local_sick += self.sick_cell_count[row + (nx as usize)] as u32;
                        }
                    }
                }
                let miasma = self.tile_miasma_sick[ci];
                if local_sick == 0 && miasma < 0.05 {
                    continue;
                }
                let is_focused = focused_id != 0 && self.agents[a_idx].id == focused_id;
                if is_focused && local_sick > 0 {
                    self.focus_recent_events |= 1 << 19; // saw_sick_neighbors
                }
                let ag = &self.agents[a_idx];
                let eff_imm = if ag.strain_seen == strain_id && ag.acquired_immunity > 0.15 {
                    (ag.dna.immunity_base * 0.20 + ag.acquired_immunity * 0.92).clamp(0.10, 0.98) as f64
                } else {
                    (ag.dna.immunity_base * 0.45 + ag.acquired_immunity * 0.30).clamp(0.05, 0.72) as f64
                };
                let nut_fac = if ag.satiety < 0.35 {
                    1.65
                } else if ag.satiety > 0.72 {
                    0.78
                } else {
                    1.0
                };
                let age_fac = if ag.age_years < 10.0 || ag.age_years > 58.0 { 1.25 } else { 1.0 };
                let p_inf = (((local_sick as f64) * 0.064 + (miasma as f64) * 0.045)
                    * (1.0 - eff_imm)
                    * nut_fac
                    * age_fac)
                    .min(0.38);
                if self.l1_rng.next_f64() < p_inf {
                    self.agents[a_idx].health_state = 1;
                    self.agents[a_idx].disease_ticks = 0;
                    cur_infected = cur_infected.saturating_add(1);
                }
            }
        }
        if !self.epidemic_wave_counted && (cur_infected as usize) * 100 >= pop_len * 3 {
            self.epidemic_wave_counted = true;
            self.epidemic_waves_total = self.epidemic_waves_total.saturating_add(1);
            self.epidemic_cooldown = (self.ticks_per_season * 28) as u32;
        }
        self.infected_count = cur_infected;
    }

    /// Autonomous seasonal weather state machine (`0=clear, 1=mist, 2=rain, 3=storm, 4=snow`).
    fn step_weather(&mut self) {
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

    /// Zero-allocation 2-pass physical social bond formation, emergent roles, and drama icons.
    fn step_social_bonds(&mut self, night: f64, is_macro: bool) {
        let n = self.n;
        let in_cat = self.catastrophe.is_some();
        let focused_id = self.focused_agent_id;
        let rain_active = (self.weather_kind == 2 || self.weather_kind == 3) && self.weather_intensity > 0.35;
        let decay = if is_macro { 0.997_f32 } else { 0.9997_f32 };
        let rate = if is_macro { 1.0_f32 } else { 0.25_f32 };

        self.cell_rep_id.fill(0);
        self.cell_rep_state.fill(0);
        self.cell_rep_lineage.fill(0);

        for ag in &mut self.agents {
            if ag.bond_strength > 0.0 {
                ag.bond_strength *= decay;
                if ag.bond_strength < 0.12 {
                    ag.bond_partner_id = 0;
                    ag.bond_kind = 0;
                    ag.bond_strength = 0.0;
                }
            }
            ag.role_tag = compute_role_tag(ag);
            let ci = ag.y * n + ag.x;
            if self.cell_rep_id[ci] == 0 || ag.state == 1 || ag.state == 4 {
                self.cell_rep_id[ci] = ag.id;
                self.cell_rep_state[ci] = ag.state;
                self.cell_rep_lineage[ci] = ag.lineage_id;
            }
        }

        for ag in &mut self.agents {
            let ci = ag.y * n + ag.x;
            let other_id = self.cell_rep_id[ci];
            let other_state = self.cell_rep_state[ci];
            let other_lineage = self.cell_rep_lineage[ci];
            let topo = self.struct_topo[ci];
            let occ = self.occ_scratch[ci];

            if other_id != 0 && other_id != ag.id {
                let (enc_kind, delta) = if other_lineage == ag.lineage_id && ag.lineage_id != 0 {
                    (1u8, 0.20_f32 * rate)
                } else if ag.state == 1 && other_state == 1 {
                    (2u8, 0.22_f32 * rate)
                } else if ag.state == 4 || topo == 1 || night > 0.5 {
                    (3u8, 0.16_f32 * rate)
                } else {
                    (0u8, 0.0_f32)
                };

                if enc_kind > 0 && (ag.bond_partner_id == other_id || ag.bond_strength < 0.35) {
                    let prev_str = ag.bond_strength;
                    let prev_id = ag.bond_partner_id;
                    ag.bond_partner_id = other_id;
                    ag.bond_kind = enc_kind;
                    ag.bond_strength = (ag.bond_strength + delta).min(1.0);
                    if focused_id != 0 && ag.id == focused_id && (prev_id != other_id || (prev_str <= 0.5 && ag.bond_strength > 0.5)) {
                        self.focus_recent_events |= 1 << 12; // bonded_encounter
                    }
                }
            }

            ag.social_icon = if in_cat || ag.state == 3 || ag.state == 2 {
                2 // alert
            } else if ag.rumor_strength > 0.22 {
                1 // rumor
            } else if ag.state == 1 && occ >= 2 {
                4 // co_build
            } else if ag.state == 4 && occ >= 2 {
                3 // hearth_gather
            } else if rain_active && self.struct_alive[ci] != 0 {
                5 // rain_shelter
            } else if ag.satiety > 0.76 && self.granary_food[ci] > 0.40 {
                6 // granary_share
            } else {
                0
            };
        }
    }

    /// Zero-allocation 2-pass physical rumor contagion across co-located & adjacent citizens.
    fn step_rumor_contagion(&mut self, night: f64, is_macro: bool) {
        let n = self.n;
        let focused_id = self.focused_agent_id;
        let decay = if is_macro { 0.9965_f32 } else { 0.9996_f32 };
        let base_spread = if night > 0.5 { 0.36_f64 } else { 0.14_f64 };
        let rate_scale = if is_macro { 1.0_f64 } else { 0.25_f64 };

        // Pass 1: Decay rumors & deposit strongest carrier per cell + subtle tile_rumor imprint
        self.rumor_cell_str.fill(0.0);
        self.rumor_cell_id.fill(0);
        self.rumor_cell_tone.fill(0.0);

        let mut carriers = 0u32;
        for ag in &mut self.agents {
            if ag.rumor_strength > 0.0 {
                ag.rumor_strength *= decay;
                if ag.rumor_strength < 0.06 {
                    ag.rumor_id = 0;
                    ag.rumor_strength = 0.0;
                    ag.rumor_tone = 0.0;
                }
            }
            if ag.rumor_strength > 0.10 {
                carriers += 1;
            }
            if ag.rumor_strength > 0.12 && ag.rumor_id != 0 {
                let ci = ag.y * n + ag.x;
                if ag.rumor_strength > self.rumor_cell_str[ci] {
                    self.rumor_cell_str[ci] = ag.rumor_strength;
                    self.rumor_cell_id[ci] = ag.rumor_id;
                    self.rumor_cell_tone[ci] = ag.rumor_tone;
                }
                let imp = ag.rumor_tone * ag.rumor_strength * if is_macro { 0.045 } else { 0.015 };
                self.tile_rumor[ci] = (self.tile_rumor[ci] + imp).clamp(-0.85, 0.85);
            }
        }

        // Pass 2: Adjacent proximity contagion (strongest in courtyards & at night hearths!)
        let dirs: [(isize, isize); 5] = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)];
        let mut newly_infected = 0u32;
        for a_idx in 0..self.agents.len() {
            let (ax, ay, cur_str, crowd_pref, is_focused, cur_id) = {
                let ag = &self.agents[a_idx];
                (ag.x, ag.y, ag.rumor_strength, ag.dna.crowd_pref, focused_id != 0 && ag.id == focused_id, ag.rumor_id)
            };
            let ci = ay * n + ax;
            let mut best_str = 0.0_f32;
            let mut best_id = 0u16;
            let mut best_tone = 0.0_f32;
            for &(dx, dy) in &dirs {
                let nx = ax as isize + dx;
                let ny = ay as isize + dy;
                if nx < 0 || ny < 0 || nx >= n as isize || ny >= n as isize {
                    continue;
                }
                let ni = (ny as usize) * n + (nx as usize);
                if self.rumor_cell_str[ni] > best_str && self.rumor_cell_id[ni] != 0 {
                    best_str = self.rumor_cell_str[ni];
                    best_id = self.rumor_cell_id[ni];
                    best_tone = self.rumor_cell_tone[ni];
                }
            }

            if best_id != 0 && best_str * 0.78 > cur_str + 0.05 {
                let topo_boost = if self.struct_topo[ci] == 1 { 0.36_f64 } else { base_spread };
                let p = topo_boost * (best_str as f64) * (0.65 + 0.35 * crowd_pref.max(0.0)) * rate_scale;
                if self.agent_rng.next_f64() < p {
                    let drift = (self.agent_rng.next_f32() - 0.5) * 0.14;
                    let ag = &mut self.agents[a_idx];
                    if ag.rumor_strength <= 0.10 {
                        newly_infected += 1;
                    }
                    ag.rumor_id = best_id;
                    ag.rumor_strength = (best_str * 0.78).clamp(0.0, 0.95);
                    ag.rumor_tone = (best_tone + drift).clamp(-1.0, 1.0);
                    if is_focused {
                        self.focus_recent_events |= 1 << 10; // heard_rumor
                    }
                }
            } else if is_focused && cur_id != 0 && cur_str > 0.20 && self.occ_scratch[ci] > 1 {
                self.focus_recent_events |= 1 << 10;
            }

            // Tiny bounded whisper echo onto L3 karma & cultural dialect
            if is_macro {
                let r_str = self.agents[a_idx].rumor_strength;
                if r_str > 0.12 {
                    let r_tone = self.agents[a_idx].rumor_tone;
                    if r_tone >= 0.0 {
                        self.karma_scent[ci] = (self.karma_scent[ci] + 0.006 * r_str * r_tone).clamp(0.0, 1.0);
                    } else {
                        self.karma_fear[ci] = (self.karma_fear[ci] + 0.006 * r_str * (-r_tone)).clamp(0.0, 1.0);
                    }
                    let ag = &mut self.agents[a_idx];
                    ag.dna.dialect = (ag.dna.dialect + 0.002 * r_tone * r_str).clamp(-1.0, 1.0);
                }
            }
        }

        self.active_rumor_carriers = carriers.saturating_add(newly_infected);
        if self.active_rumor_carriers > self.active_rumor_peak_carriers {
            self.active_rumor_peak_carriers = self.active_rumor_carriers;
        }
    }

    fn step_agents(&mut self) {
        let n = self.n;
        let dirs: [(isize, isize); 5] = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)];
        let zeit = self.srp.axes;
        let cat_info = self.catastrophe.as_ref().map(|c| (c.cx as f64, c.cy as f64, c.radius));
        let in_cat = cat_info.is_some();
        let years_per_tick = 1.0_f32 / ((self.ticks_per_season * 4) as f32);
        let focused_id = self.focused_agent_id;
        let f_scent = self.focus_bias_scent as f64;
        let f_fear = self.focus_bias_fear as f64;
        let night = self.night_factor();

        for a_idx in 0..self.agents.len() {
            let (ax, ay, cur_idx, is_focused);
            {
                let ag = &mut self.agents[a_idx];
                ag.age = ag.age.saturating_add(1);
                ag.age_years += years_per_tick;
                ax = ag.x;
                ay = ag.y;
                cur_idx = ay * n + ax;
                is_focused = focused_id != 0 && ag.id == focused_id;
            }

            if is_focused && in_cat && self.focus_counted_catastrophe_id != self.collapse_count {
                self.agents[a_idx].collapses_survived = self.agents[a_idx].collapses_survived.saturating_add(1);
                self.focus_counted_catastrophe_id = self.collapse_count;
                self.focus_recent_events |= 1 << 6; // fled_collapse
            }

            let occ = self.occ_scratch[cur_idx] as f64;
            let local_crowd = self.occ_scratch[cur_idx].saturating_sub(2) as f64;
            let local_scar = self.shared_scar[cur_idx] as f64;
            let topo = self.struct_topo[cur_idx];
            let alive = self.struct_alive[cur_idx];
            let forest_v = self.forest[cur_idx];
            let fert_v = self.fertility[cur_idx];
            let weather_kind = self.weather_kind;
            let weather_int = self.weather_intensity as f64;

            // L1 hidden somatic state (bidirectional homeostasis: personality-aware comfort vs stress)
            let gut_noise = self.l1_rng.gauss() * 0.11;
            let (gut_tone, g_scar, rho_stick, crowd_pref, niche) = {
                let ag = &mut self.agents[a_idx];
                let g_scar = ag.dna.g_scar;
                let crowd_pref = ag.dna.crowd_pref;
                let s_crowd_wx = (0.25 - crowd_pref).max(0.0) * local_crowd.min(6.0) * 0.028
                    + if crowd_pref > 0.20 && occ <= 1.0 { 0.008 } else { 0.0 }
                    + if weather_kind == 3 && alive == 0 && topo != 1 { 0.026 * weather_int } else if weather_kind == 2 && alive == 0 && topo != 1 { 0.007 * weather_int } else { 0.0 };
                let s_cat_scar = g_scar.max(0.0) * local_scar * 0.052 + if in_cat { 0.055 } else { 0.0 };
                let s_hunger = (0.32 - ag.satiety as f64).max(0.0) * 0.055;
                let s_illness = if ag.health_state == 2 { 0.062 } else { 0.0 };
                let stress = s_crowd_wx + s_cat_scar + (0.48 - ag.energy).max(0.0) * 0.095 + s_hunger + s_illness;
                let max_s = s_illness.max(s_hunger).max(s_cat_scar).max(s_crowd_wx);
                ag.stress_cause = if max_s < 0.015 {
                    0
                } else if s_illness >= max_s {
                    2
                } else if s_hunger >= max_s {
                    1
                } else if s_cat_scar >= max_s {
                    3
                } else {
                    4
                };
                let comfort = (crowd_pref - 0.10).max(0.0) * local_crowd.min(4.0) * 0.011
                    + (-g_scar).max(0.0) * local_scar * 0.014
                    + (ag.energy - 0.85).clamp(0.0, 0.60) * 0.006
                    + (ag.satiety as f64 - 0.78).max(0.0) * 0.008
                    + if topo == 1 { 0.014 } else { 0.0 }
                    + if ag.state == 4 { 0.018 } else { 0.0 }
                    + if forest_v > 0.25 || (fert_v > 0.72 && local_scar < 0.15) { 0.005 } else { 0.0 }
                    + 0.006 * (ag.bond_strength as f64);
                ag.gut_tone = (ag.gut_tone * (-ag.dna.lambda_rec * 1.8).exp()
                    + ag.dna.alpha_sens * gut_noise
                    + comfort
                    - stress)
                    .clamp(-1.0, 1.0);
                if ag.hesitate_ticks > 0 {
                    ag.hesitate_ticks -= 1;
                    ag.state = 2;
                    continue;
                }
                (ag.gut_tone, g_scar, ag.dna.rho_stick, crowd_pref, ag.dna.niche)
            };

            if self.karma_fear[cur_idx] > 0.36
                && g_scar > 0.20
                && self.agent_rng.next_f64() < 0.028 * rho_stick
            {
                let ag = &mut self.agents[a_idx];
                ag.hesitate_ticks = 3;
                ag.state = 2;
                if is_focused {
                    self.focus_recent_events |= 1 << 5; // hesitated_scar
                }
                continue;
            }

            // pymdp Active Inference Policy Precision: P(u) = softmax(gamma(b_gut) * neg_efe + lnE_L3)
            let gamma = (1.85 * (0.42 * gut_tone).exp()).clamp(0.75, 4.2);
            let [w_fert, w_strata, w_trail] = niche;
            let cur_satiety = self.agents[a_idx].satiety as f64;
            let hunger_drive = (0.72 - cur_satiety).clamp(0.0, 0.72) * 2.5;
            let mut logits = [-1e9f64; 5];
            let mut max_logit = -1e9f64;
            let cur_elev = self.elevation[cur_idx] as f64;

            for (d, &(dx, dy)) in dirs.iter().enumerate() {
                let nx_i = ax as isize + dx;
                let ny_i = ay as isize + dy;
                if nx_i < 0 || ny_i < 0 || nx_i >= n as isize || ny_i >= n as isize {
                    continue;
                }
                let nx = nx_i as usize;
                let ny = ny_i as usize;
                let ni = ny * n + nx;
                let alive = self.struct_alive[ni];

                if self.water[ni] > 0.68 && alive == 0 {
                    logits[d] = -7.0;
                    if logits[d] > max_logit {
                        max_logit = logits[d];
                    }
                    continue;
                }

                let topo = self.struct_topo[ni];
                let cap = if alive != 0 {
                    let base = 2.0 + (self.struct_v[ni] * 2.5 + self.struct_p[ni] * 2.5 + (self.struct_bonds[ni] as f32) * 0.6).round() as f64;
                    if topo == 3 { base * 2.2 } else { base }
                } else {
                    if topo == 1 { 5.0 } else { 2.0 } // Enclosed courtyards act as spacious plazas!
                };
                let occ_n = self.occ_scratch[ni] as f64;
                let crowd_pen = (occ_n - cap).max(0.0) * (1.0 - crowd_pref * 0.42);
                let social_pull = if occ_n > 0.0 {
                    crowd_pref * occ_n.min(3.0) * 0.18
                } else {
                    0.0
                };

                let rain_like = (self.weather_kind == 2 || self.weather_kind == 3) && self.weather_intensity > 0.25;
                let night_pull = if night > 0.45 && !in_cat {
                    if topo == 1 {
                        0.75 * night
                    } else if alive == 1 {
                        0.55 * night
                    } else {
                        0.0
                    }
                } else {
                    0.0
                } + if rain_like && !in_cat && alive == 1 {
                    0.48 * (self.weather_intensity as f64)
                } else {
                    0.0
                };

                let st_bonus = if alive != 0 {
                    (self.struct_p[ni] as f64) * 0.28
                        + (self.struct_r[ni] as f64) * rho_stick * 0.45
                        + if alive == 2 { if self.bridge_closed[ni] == 1 { 1.05 } else { 0.22 } } else { 0.0 }
                        + if topo == 2 { 0.48 } else if topo == 3 { 0.55 } else { 0.0 }
                } else if topo == 1 {
                    0.62 // Enclosed courtyard sanctuary attraction
                } else {
                    0.0
                } + night_pull;

                let food_avail = (self.tile_food[ni] + self.granary_food[ni].min(1.0)) as f64;
                let bridge_forage = if alive == 2 && self.bridge_closed[ni] == 1 && cur_satiety < 0.50 {
                    0.45 * hunger_drive
                } else {
                    0.0
                };

                let c_term = if alive != 0 { (self.struct_c[ni] as f64) * 1.1 } else { 0.0 };
                let neg_efe = w_fert * (self.fertility[ni] as f64) * 2.2
                    + w_strata * (self.strata_matter[ni].min(3.0) * 1.15 + (self.shared_scar[ni] as f64) * 1.6)
                    + w_trail * ((self.trails[ni] as f64) * 1.9 + c_term)
                    + hunger_drive * food_avail
                    + bridge_forage
                    + social_pull
                    - crowd_pen
                    - 1.70 * g_scar * (self.shared_scar[ni] as f64)
                    + st_bonus
                    - ((self.elevation[ni] as f64) - cur_elev).abs();

                let fear_couple = g_scar.max(0.1);
                let mut k_scent = self.karma_scent[ni] as f64;
                let mut k_fear = self.karma_fear[ni] as f64;
                if is_focused {
                    k_scent = (k_scent + f_scent).clamp(0.0, 1.0);
                    k_fear = (k_fear + f_fear).clamp(0.0, 1.0);
                }
                let ln_e = 0.95 * (k_scent - 1.15 * fear_couple * k_fear);

                let mut v_pull = 0.0;
                for v in &self.vortices {
                    let dist = (v.x.abs_diff(nx) + v.y.abs_diff(ny)) as f64;
                    if dist <= 6.0 {
                        v_pull += (v.strength / (1.0 + dist)) * (0.65 + 0.35 * gut_tone);
                    }
                }
                let mut cat_pen = 0.0;
                if let Some((ccx, ccy, crad)) = cat_info {
                    let cd = ((nx as f64 - ccx).powi(2) + (ny as f64 - ccy).powi(2)).sqrt();
                    if cd < crad + 3.0 {
                        cat_pen = 4.2 * (1.0 - cd / (crad + 3.0)).max(0.0);
                    }
                }

                let val = gamma * (neg_efe + v_pull - cat_pen) + ln_e;
                logits[d] = val;
                if val > max_logit {
                    max_logit = val;
                }
            }

            let mut sum_exp = 0.0;
            for d in 0..5 {
                if logits[d] < -1e8 {
                    logits[d] = 0.0;
                } else {
                    logits[d] = (logits[d] - max_logit).max(-20.0).exp();
                    sum_exp += logits[d];
                }
            }
            let mut r_pick = self.agent_rng.next_f64() * sum_exp;
            let mut chosen = 0usize;
            for d in 0..5 {
                r_pick -= logits[d];
                if r_pick <= 0.0 {
                    chosen = d;
                    break;
                }
            }

            let mut nx = (ax as isize + dirs[chosen].0) as usize;
            let mut ny = (ay as isize + dirs[chosen].1) as usize;
            let moved = nx != ax || ny != ay;
            // v0.3 Express Corridor Topology: linear spine (topo==2) enables 2-tile rapid transit!
            if moved && self.struct_topo[ny * n + nx] == 2 {
                let nx2 = nx as isize + dirs[chosen].0;
                let ny2 = ny as isize + dirs[chosen].1;
                if nx2 >= 0 && ny2 >= 0 && nx2 < n as isize && ny2 < n as isize {
                    let i2 = (ny2 as usize) * n + (nx2 as usize);
                    if self.water[i2] <= 0.68 || self.struct_alive[i2] != 0 {
                        nx = nx2 as usize;
                        ny = ny2 as usize;
                    }
                }
            }
            let new_idx = ny * n + nx;
            if moved {
                self.occ_scratch[cur_idx] = self.occ_scratch[cur_idx].saturating_sub(1);
                self.occ_scratch[new_idx] = self.occ_scratch[new_idx].saturating_add(1);
                let ag = &mut self.agents[a_idx];
                ag.x = nx;
                ag.y = ny;
                ag.target_x = nx;
                ag.target_y = ny;
                ag.fx += (nx as f32 - ag.fx) * 0.35;
                ag.fy += (ny as f32 - ag.fy) * 0.35;
            }

            self.trails[new_idx] = (self.trails[new_idx] + 0.045).min(1.0);
            if self.karma_fear[new_idx] > 0.42 && g_scar > 0.25 {
                self.shared_scar[new_idx] = (self.shared_scar[new_idx] + 0.014).min(1.0);
            }

            // Smooth continuous simplex ecological metabolism (zero hardcoded species classes!)
            let alive = self.struct_alive[new_idx];
            let topo_here = self.struct_topo[new_idx];
            let resting_hearth = night > 0.45 && !in_cat && !moved && (alive == 1 || topo_here == 1);
            if is_focused {
                if alive == 2 { self.focus_recent_events |= 1 << 1; }
                if topo_here == 1 { self.focus_recent_events |= 1 << 2; }
                if topo_here == 2 { self.focus_recent_events |= 1 << 3; }
                if topo_here == 3 { self.focus_recent_events |= 1 << 4; }
                if resting_hearth { self.focus_recent_events |= 1 << 11; }
                if (self.weather_kind == 2 || self.weather_kind == 3) && self.weather_intensity > 0.30 && alive == 1 {
                    self.focus_recent_events |= 1 << 13; // sheltered_rain
                }
            }
            let cleanliness = (1.0 - (self.shared_scar[new_idx] as f64) * 1.30).max(0.08);
            let fert = self.fertility[new_idx] as f64;
            let st_fert = if alive != 0 {
                (self.struct_m[new_idx] as f64) * 0.056 + (self.struct_p[new_idx] as f64) * 0.028
            } else if topo_here == 1 {
                0.040 // Courtyard oasis bonus
            } else {
                0.0
            };
            let fert_harvest = w_fert * (fert * 0.118 + st_fert) * cleanliness;

            let strata_avail = (self.strata_matter[new_idx] * 0.90 + (self.shared_scar[new_idx] as f64) * 0.75).min(1.8);
            let st_r = if alive != 0 {
                (self.struct_r[new_idx] as f64) * if topo_here == 3 { 0.068 } else { 0.044 }
            } else {
                0.0
            };
            let strata_harvest = w_strata * (strata_avail * 0.095 + fert * 0.032 + st_r);

            let st_c = if alive != 0 {
                (self.struct_c[new_idx] as f64) * 0.055
                    + if alive == 2 { 0.045 } else { 0.0 }
                    + if topo_here == 2 { 0.038 } else { 0.0 }
            } else {
                0.0
            };
            let trail_harvest = w_trail
                * (fert * 0.048
                    + (self.trails[new_idx] as f64) * 0.082
                    + if moved { 0.034 } else { 0.0 }
                    + st_c);

            let st_e_draw = if alive != 0 {
                let avail = self.struct_energy[new_idx] as f64;
                if avail > 0.08 {
                    self.struct_energy[new_idx] = (avail - 0.012).max(0.0) as f32;
                }
                (avail * 0.045).min(0.028)
            } else {
                0.0
            };

            // v2.3.1 Calibrated organic meal foraging & rare granary feeding (strictly decoupled from mineral f64 mass!)
            let sat_drain = 0.012_f32
                + if moved { 0.003 } else { 0.0 }
                + if self.season == 4 { 0.006 } else { 0.0 }
                + if self.agents[a_idx].health_state == 2 { 0.005 } else { 0.0 };
            let mut meal_energy = 0.0_f64;
            let mut ate_event = false;
            let mut hungry_event = false;
            let hunger_cost;
            let is_symptomatic = self.agents[a_idx].health_state == 2;
            let ag_cog = self.agents[a_idx].effective_cognition();
            let ag_age_y = self.agents[a_idx].age_years;
            let ag_health = self.agents[a_idx].health_state;
            let mut granary_src: Option<usize> = None;
            if self.granary_food[new_idx] >= 0.06 {
                granary_src = Some(new_idx);
            } else if self.agents[a_idx].satiety < 0.70 {
                for &(dx, dy) in &[(1isize, 0isize), (-1, 0), (0, 1), (0, -1)] {
                    let gxi = nx as isize + dx;
                    let gyi = ny as isize + dy;
                    if gxi >= 0 && gyi >= 0 && gxi < n as isize && gyi < n as isize {
                        let gi = (gyi as usize) * n + (gxi as usize);
                        if self.granary_food[gi] >= 0.06 {
                            granary_src = Some(gi);
                            break;
                        }
                    }
                }
            }
            {
                let ag = &mut self.agents[a_idx];
                ag.satiety = (ag.satiety - sat_drain).max(0.0);
                let prev_sat = ag.satiety;
                let mut ate_bite = 0.0_f32;
                if ag.satiety < 0.78 && self.tile_food[new_idx] >= 0.04 {
                    let bite = (0.90 - ag.satiety).min(0.32).min(self.tile_food[new_idx]);
                    self.tile_food[new_idx] -= bite;
                    ag.satiety = (ag.satiety + bite * 1.50).min(1.0);
                    if self.tile_food_kind[new_idx] != 0 {
                        ag.last_meal_kind = self.tile_food_kind[new_idx];
                    }
                    ate_bite = bite;
                    meal_energy = (bite as f64) * 0.14;
                } else if ag.satiety < 0.70 {
                    if let Some(gi) = granary_src {
                        let bite = (0.86 - ag.satiety).min(0.30).min(self.granary_food[gi]);
                        self.granary_food[gi] -= bite;
                        ag.satiety = (ag.satiety + bite * 1.55).min(1.0);
                        ag.last_meal_kind = 4;
                        ate_bite = bite;
                        meal_energy = (bite as f64) * 0.15;
                    }
                } else if ag.satiety > 0.82
                    && self.season != 4
                    && alive == 1
                    && self.granary_food[new_idx] > 0.40
                {
                    let g_cap = if self.struct_craft[new_idx] >= 0.25 && (self.struct_oopart_kind[new_idx] & 0x7F) == 1 {
                        14.0_f32
                    } else {
                        8.0_f32
                    };
                    if self.granary_food[new_idx] < g_cap {
                        let deposit = 0.08_f32.min(g_cap - self.granary_food[new_idx]);
                        self.granary_food[new_idx] += deposit;
                    }
                }
                if ate_bite >= 0.08 {
                    ag.hunger_ticks = 0;
                    if prev_sat < 0.58 {
                        ate_event = true;
                    }
                }
                if ag.satiety < 0.28 {
                    ag.hunger_ticks = ag.hunger_ticks.saturating_add(1);
                    if ag.hunger_ticks >= 4 {
                        hungry_event = true;
                    }
                }
                hunger_cost = if ag.satiety < 0.25 { 0.011 } else { 0.0 };
            }
            if is_focused {
                if ate_event { self.focus_recent_events |= 1 << 15; }
                if hungry_event { self.focus_recent_events |= 1 << 16; }
            }

            // Gifted visionary passively refines existing structure/bridge/granary they walk onto
            if alive != 0 && ag_cog >= 150.0 && ag_age_y >= 18.0 && self.agents[a_idx].satiety > 0.48 && ag_health == 0 {
                if self.is_intact_oopart(new_idx) {
                    self.struct_craft[new_idx] = 1.0;
                } else {
                    let oopart_r: isize = if alive == 2 { 2 } else if n >= 96 { 10 } else { 5 };
                    if self.agent_rng.next_f64() < 0.22 && !self.has_nearby_intact_oopart(nx, ny, oopart_r) {
                        let kind = if alive == 2 {
                            2u8
                        } else if self.granary_food[new_idx] > 0.40 {
                            1u8
                        } else {
                            3u8
                        };
                        self.ooparts_created_total = self.ooparts_created_total.saturating_add(1);
                        self.struct_craft[new_idx] = 1.0;
                        self.struct_oopart_kind[new_idx] = kind;
                        self.struct_b[new_idx] = (self.struct_b[new_idx] * 0.80).clamp(0.04, 0.98);
                        self.struct_r[new_idx] = (self.struct_r[new_idx] + 0.14).min(0.96);
                        if is_focused {
                            self.focus_recent_events |= 1 << 20; // crafted_oopart
                        }
                    }
                }
            }

            let friction = local_crowd * 0.12 + g_scar.max(0.0) * local_scar * 0.14;
            let crowd_cost = (self.occ_scratch[new_idx].saturating_sub(2) as f64) * 0.012;
            let cost = 0.031 + friction * 0.014 + crowd_cost + self.l1_miasma * 0.009;

            let new_energy = {
                let ag = &mut self.agents[a_idx];
                ag.energy = (ag.energy
                    + (fert_harvest + strata_harvest + trail_harvest) * 0.90
                    + meal_energy
                    + st_e_draw
                    - cost
                    - hunger_cost)
                    .clamp(0.0, 1.45);
                ag.state = if in_cat {
                    3
                } else if resting_hearth || (is_symptomatic && (alive == 1 || topo_here == 1)) {
                    4
                } else {
                    0
                };
                ag.energy
            };

            // v0.3 Organic Street & Courtyard Preservation:
            // Well-worn thoroughfares (trails > 0.56) and Enclosed Courtyards (topo == 1) resist being paved over!
            let is_preserved_open = alive == 0
                && (topo_here == 1 || (self.trails[new_idx] > 0.56 && self.agents[a_idx].dna.arch[4] < 0.72));

            let build_night_mod = (1.0 - 0.28 * night).max(0.72);
            let build_chance = (0.024 + (new_energy - 0.52).max(0.0) * 0.07)
                * (1.0 + (zeit[0] as f64) * 0.18)
                * build_night_mod;
            if !in_cat
                && !is_symptomatic
                && !is_preserved_open
                && new_energy > 0.52
                && self.water[new_idx] < 0.68
                && self.agent_rng.next_f64() < build_chance
            {
                let (arch, g_sc, gen_id, gt, dialect) = {
                    let ag = &self.agents[a_idx];
                    (ag.dna.arch, ag.dna.g_scar, ag.dna.gen, ag.gut_tone, ag.dna.dialect)
                };
                if self.deposit_conserved_morphogenesis(new_idx, arch, g_sc, gen_id, gt, dialect, zeit) {
                    if ag_cog >= 150.0 && ag_age_y >= 18.0 && self.agents[a_idx].satiety > 0.48 && ag_health == 0 {
                        if self.is_intact_oopart(new_idx) {
                            self.struct_craft[new_idx] = 1.0;
                        } else {
                            let oopart_r: isize = if self.struct_alive[new_idx] == 2 { 2 } else if n >= 96 { 10 } else { 5 };
                            if !self.has_nearby_intact_oopart(nx, ny, oopart_r) {
                                let kind = if self.struct_alive[new_idx] == 2 {
                                    2u8
                                } else if self.granary_food[new_idx] > 0.40 {
                                    1u8
                                } else {
                                    3u8
                                };
                                self.ooparts_created_total = self.ooparts_created_total.saturating_add(1);
                                self.struct_craft[new_idx] = 1.0;
                                self.struct_oopart_kind[new_idx] = kind;
                                self.struct_b[new_idx] = (self.struct_b[new_idx] * 0.80).clamp(0.04, 0.98);
                                self.struct_r[new_idx] = (self.struct_r[new_idx] + 0.14).min(0.96);
                                if is_focused {
                                    self.focus_recent_events |= 1 << 20;
                                }
                            }
                        }
                    } else if ag_cog < 118.0 && self.is_intact_oopart(new_idx) {
                        // Comprehension gap: ordinary tinkering gradually degrades fine OOPArt tolerances
                        self.struct_craft[new_idx] *= 0.78;
                        if self.struct_craft[new_idx] < 0.25 {
                            self.struct_oopart_kind[new_idx] |= 0x80;
                            self.ooparts_lost_total = self.ooparts_lost_total.saturating_add(1);
                        }
                        if is_focused {
                            self.focus_recent_events |= 1 << 21; // failed_oopart_repair
                        }
                    }
                    let ag = &mut self.agents[a_idx];
                    ag.energy -= 0.14;
                    ag.state = 1;
                    ag.structures_built = ag.structures_built.saturating_add(1);
                    if is_focused {
                        self.focus_recent_events |= 1 << 0; // built_structure
                    }
                    self.season_build_count = self.season_build_count.saturating_add(1);
                }
            }
        }

        // Physical proximity rumor contagion & social bond formation across citizens
        self.step_rumor_contagion(night, true);
        self.step_social_bonds(night, true);
    }

    /// P42 Atomic Check-Before-Mutate Conserved Matter Deposition (exact f64 conservation).
    fn deposit_conserved_morphogenesis(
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

    fn step_morphogenetic_cellular_layer(&mut self) {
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

                let base_fert = (0.26 + self.water[i] * 0.60 + hum_shift).min(1.0);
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
                if alive == 1
                    && !in_cat
                    && self.struct_energy[i] > 0.48
                    && self.struct_mass[i] > 0.36
                    && (sc > 0.42 || sv > 0.50)
                    && self.env_rng.next_f64() < 0.034 * (0.4 + sc as f64)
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
                let occ_factor = if self.occ_scratch[i] > 0 { 0.55 } else { 1.10 };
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

        if self.catastrophe.is_none() && self.collapse_cooldown == 0 && struct_count >= min_structs {
            if self.l1_tension > 0.80 || (self.l1_miasma > 0.64 && self.l1_rng.next_f64() < 0.02) {
                self.trigger_sovereign_collapse(hottest_cell % n, hottest_cell / n);
            }
        }
    }

    fn trigger_sovereign_collapse(&mut self, cx: usize, cy: usize) {
        self.collapse_count = self.collapse_count.saturating_add(1);
        let roll = self.l1_rng.next_f64();
        let wet_flood = self.season == 1 || self.weather_kind == 2 || self.weather_kind == 3 || self.l1_humidity > 0.60;
        let kind = if (wet_flood && roll < 0.36) || (self.closed_bridges > 0 && roll < 0.22) {
            5 // great_flood
        } else if self.l1_miasma > 0.50 || roll < 0.33 {
            2 // miasma
        } else if roll < 0.66 {
            3 // fire
        } else if roll < 0.84 {
            1 // cascade
        } else {
            4 // subsidence
        };
        let scale_r = (self.n as f64) * 0.14 + self.l1_rng.range_f64(0.02, 0.08) * (self.n as f64);
        let (final_cx, final_cy, final_r) = if kind == 5 {
            let n = self.n;
            let mut chosen = None;
            let mut seen = 0u32;
            for i in 0..self.cells {
                if self.struct_alive[i] == 2 && self.bridge_closed[i] == 1 {
                    seen += 1;
                    if self.l1_rng.range_usize(0, seen as usize) == 0 {
                        chosen = Some((i % n, i / n));
                    }
                }
            }
            if chosen.is_none() {
                for i in 0..self.cells {
                    if self.water[i] > 0.68 {
                        seen += 1;
                        if self.l1_rng.range_usize(0, seen as usize) == 0 {
                            chosen = Some((i % n, i / n));
                        }
                    }
                }
            }
            let (fx, fy) = chosen.unwrap_or((cx, cy));
            (fx, fy, (scale_r * 1.15).max(5.0))
        } else {
            (cx, cy, scale_r.max(3.8))
        };

        self.catastrophe = Some(Catastrophe {
            kind,
            cx: final_cx,
            cy: final_cy,
            radius: final_r,
            ticks_left: 34,
            total_ticks: 34,
        });
        self.collapse_cooldown = (36 * self.ticks_per_season) as u32;

        // SRP v6.0 Strict OOV Isolation: SKIP_STATE = true (0-bit contamination!)
        let ep = (self.year as u64) * 4 + (self.season as u64);
        self.srp.record_event(ep, usize::MAX, true);
    }

    fn step_catastrophe(&mut self) {
        let (kind, cx, cy, radius, ticks_left, total_ticks) = match self.catastrophe.as_mut() {
            Some(c) => {
                c.ticks_left = c.ticks_left.saturating_sub(1);
                (c.kind, c.cx, c.cy, c.radius, c.ticks_left, c.total_ticks)
            }
            None => return,
        };

        if ticks_left % 6 == 0 {
            let n = self.n;
            let wave_r = radius * (1.0 - (ticks_left as f64) / (total_ticks as f64)) + 1.2;
            let r_ceil = wave_r.ceil() as isize;
            let y0 = (cy as isize - r_ceil).max(0) as usize;
            let y1 = (cy as isize + r_ceil).min(n as isize - 1) as usize;
            let x0 = (cx as isize - r_ceil).max(0) as usize;
            let x1 = (cx as isize + r_ceil).min(n as isize - 1) as usize;

            for y in y0..=y1 {
                for x in x0..=x1 {
                    let d = (((x as f64 - cx as f64).powi(2)) + ((y as f64 - cy as f64).powi(2))).sqrt();
                    if d > wave_r {
                        continue;
                    }
                    let i = y * n + x;
                    let intensity = (1.0 - d / (radius + 1.2)).max(0.0);
                    let extra_scar = if kind == 5 && self.struct_alive[i] == 2 { 0.36 } else { 0.28 };
                    self.shared_scar[i] = (self.shared_scar[i] + (intensity as f32) * extra_scar).min(1.0);
                    self.forest[i] *= 0.65;
                    self.tile_food[i] *= if kind == 5 && self.near_river_land[i] == 1 { 0.20 } else { 0.45 };
                    self.granary_food[i] *= 0.35;
                    if self.struct_alive[i] != 0 {
                        let drop_m = if kind == 5 && self.struct_alive[i] == 2 {
                            let oop_res = if self.struct_craft[i] >= 0.25 && (self.struct_oopart_kind[i] & 0x7F) == 2 { 0.45 } else { 1.0 };
                            let shatter = intensity * (0.48 + (self.struct_b[i] as f64) * 0.45 - (self.struct_r[i] as f64) * 0.10) * oop_res;
                            self.struct_mass[i].min(shatter.max(0.11 * oop_res))
                        } else {
                            let mut shatter = intensity * (0.20 + (self.struct_b[i] as f64) * 0.42 - (self.struct_r[i] as f64) * 0.16);
                            if kind == 5 {
                                shatter *= if self.water[i] > 0.45 { 1.40 } else { 0.50 };
                            }
                            self.struct_mass[i].min(shatter.max(0.04))
                        };
                        self.struct_mass[i] -= drop_m;
                        self.strata_matter[i] += drop_m;
                        self.strata_trait_r[i] = self.strata_trait_r[i] * 0.5 + self.struct_r[i] * 0.5;
                        self.strata_trait_v[i] = self.strata_trait_v[i] * 0.5 + self.struct_v[i] * 0.5;
                        if self.struct_mass[i] <= 0.08 {
                            self.strata_matter[i] += self.struct_mass[i];
                            self.struct_mass[i] = 0.0;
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
            }
            self.sync_bridge_arches();
        }

        if ticks_left == 0 {
            // Structural Relief (Riverbed Theory): halve rigid L3 karma & macro tension!
            for i in 0..self.cells {
                self.karma_fear[i] *= 0.55;
                self.karma_scent[i] *= 0.50;
            }
            self.focus_bias_scent *= 0.50;
            self.focus_bias_fear *= 0.50;
            self.l1_tension = (self.l1_tension * 0.45).max(0.20);
            self.l1_miasma = (self.l1_miasma * 0.50).max(0.06);
            self.catastrophe = None;
        }
    }

    fn step_seasonal_layer3_and_evolution(&mut self) {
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

        for i in 0..self.cells {
            scar_sum += self.shared_scar[i] as f64;
            trail_sum += self.trails[i] as f64;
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

        // Generational Evolution (strict population cap max_pop, human-scale ~60-78yr lifespan)
        let focused_id = self.focused_agent_id;
        let in_cat = self.catastrophe.is_some();
        let hungry_now = self.agents.iter().filter(|a| a.satiety < 0.32).count();
        let hungry_ratio = (hungry_now as f32) / (self.agents.len().max(1) as f32);
        if hungry_ratio > self.year_hungry_peak_ratio {
            self.year_hungry_peak_ratio = hungry_ratio;
        }
        let mut fallen_focus: Option<(u32, usize, usize, f32, u32, u8)> = None;

        self.agents.sort_by(|a, b| b.energy.total_cmp(&a.energy));
        let mut survivors = Vec::with_capacity(self.max_pop);
        let total_before = self.agents.len();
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

            let old_pen = if ag.age_years > 56.0 {
                ((ag.age_years - 56.0) as f64) * 0.016
            } else {
                0.0
            };
            let rem = total_before - i - 1;
            let die_starve = ag.energy <= 0.10 || (ag.satiety <= 0.02 && ag.hunger_ticks >= 28);
            let die_age = self.evo_rng.next_f64() < old_pen;
            let die_plague = ag.health_state == 2
                && self.evo_rng.next_f64()
                    < (0.09
                        * if ag.satiety < 0.35 { 1.55 } else { 1.0 }
                        * if ag.age_years > 58.0 || ag.age_years < 8.0 { 1.4 } else { 1.0 }
                        * (1.0 - (ag.dna.immunity_base as f64) * 0.45));
            if (die_starve || die_age || die_plague) && (survivors.len() + rem >= self.min_pop) {
                if die_plague {
                    self.plague_deaths_total = self.plague_deaths_total.saturating_add(1);
                }
                if focused_id != 0 && ag.id == focused_id {
                    let cause = if in_cat {
                        3
                    } else if die_plague {
                        4
                    } else if die_starve {
                        2
                    } else {
                        1
                    };
                    fallen_focus = Some((ag.id, ag.x, ag.y, ag.age_years, ag.structures_built, cause));
                }
                continue;
            }
            survivors.push(ag);
        }

        let mut slots = self.max_pop.saturating_sub(survivors.len());
        let mut babies = Vec::with_capacity(slots);
        let focus_has_child = focused_id != 0
            && survivors.iter().any(|c| c.parent_id == focused_id);

        for ag in &mut survivors {
            if slots == 0 {
                break;
            }
            let focused_elder_heir = focused_id != 0
                && ag.id == focused_id
                && !focus_has_child
                && ag.age_years > 38.0
                && ag.energy > 0.55;
            let can_reproduce = (ag.health_state == 0 && ag.energy > 0.90 && ag.satiety > 0.42 && self.evo_rng.next_f64() < 0.46)
                || (focused_elder_heir && self.evo_rng.next_f64() < 0.35);

            if can_reproduce {
                ag.energy *= 0.56;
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
                });
                if ag.bond_strength < 0.45 {
                    ag.bond_partner_id = id;
                    ag.bond_kind = 1;
                    ag.bond_strength = 0.72;
                }
                slots -= 1;
            }
        }
        survivors.extend(babies);

        while survivors.len() < self.min_pop {
            let (parent_opt, p_id, l_id, r_id, r_tone, r_str) = if !survivors.is_empty() {
                let pick = self.evo_rng.range_usize(0, survivors.len());
                let p = &survivors[pick];
                let inherited = if p.rumor_strength > 0.18 && p.rumor_id != 0 {
                    (p.rumor_id, p.rumor_tone, p.rumor_strength * 0.58)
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
            };
            new_ag.role_tag = compute_role_tag(&new_ag);
            survivors.push(new_ag);
        }
        self.agents = survivors;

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
        if let Some((old_id, ox, oy, old_age, old_builds, cause)) = fallen_focus {
            self.focus_last_ancestor_cause = cause;
            self.focus_last_ancestor_age = old_age;
            self.focus_last_ancestor_builds = old_builds;
            self.focus_last_ancestor_death_year = self.year;

            // Priority 1: Direct child (parent_id == old_id)
            // Priority 2: Living member of same lineage_id
            // Priority 3: Nearest young neighbor around ancestor's stonework
            let heir_idx = self
                .agents
                .iter()
                .enumerate()
                .filter(|(_, a)| a.parent_id == old_id)
                .max_by(|(_, a), (_, b)| a.energy.total_cmp(&b.energy))
                .map(|(idx, _)| idx)
                .or_else(|| {
                    let lid = self.focused_lineage_id;
                    self.agents
                        .iter()
                        .enumerate()
                        .filter(|(_, a)| a.lineage_id == lid)
                        .min_by_key(|(_, a)| a.x.abs_diff(ox) + a.y.abs_diff(oy))
                        .map(|(idx, _)| idx)
                })
                .or_else(|| {
                    self.agents
                        .iter()
                        .enumerate()
                        .min_by_key(|(_, a)| {
                            (a.x.abs_diff(ox) + a.y.abs_diff(oy)) * 2 + (a.age_years as usize)
                        })
                        .map(|(idx, _)| idx)
                });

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

    fn update_asal_telemetry(&mut self) {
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

    pub fn inspect_tile(&mut self, x: usize, y: usize) {
        if x >= self.n || y >= self.n {
            self.inspect_packed.fill(0.0);
            return;
        }
        let i = y * self.n + x;
        self.inspect_packed = [
            x as f64,
            y as f64,
            self.soil_matter[i],
            self.strata_matter[i],
            self.trails[i] as f64,
            self.shared_scar[i] as f64,
            self.karma_scent[i] as f64,
            self.karma_fear[i] as f64,
            self.struct_alive[i] as f64,
            self.struct_mass[i],
            self.struct_v[i] as f64,
            self.struct_p[i] as f64,
            self.struct_m[i] as f64,
            self.struct_r[i] as f64,
            self.struct_c[i] as f64,
            self.struct_b[i] as f64,
        ];
    }

    /// Packs SoA state into zero-copy GPU-ready linear buffers for WebGL2 / Unity / Unreal.
    pub fn sync_render_buffers(&mut self) {
        let mut struct_count = 0usize;
        let mut bond_sum = 0usize;
        let mut bridge_count = 0usize;
        let mut courtyard_count = 0usize;
        let mut corridor_count = 0usize;
        let mut megastructure_count = 0usize;
        let mut dialect_sum = 0.0f64;
        let mut dialect_sq = 0.0f64;
        let mut s_c_count = 0usize;
        let mut t_c_count = 0usize;
        let mut forest_tiles = 0usize;
        let mut food_sum = 0.0f32;
        let mut granaries = 0u32;
        let mut ooparts_c = 0u32;
        let snow_mix = if self.weather_kind == 4 {
            self.weather_intensity.clamp(0.0, 1.0)
        } else if self.season == 4 {
            0.35
        } else {
            0.0
        };
        let n = self.n;

        self.occ_scratch.fill(0);
        for ag in &self.agents {
            let ci = ag.y * n + ag.x;
            if ci < self.cells {
                self.occ_scratch[ci] = self.occ_scratch[ci].saturating_add(1);
            }
        }

        for i in 0..self.cells {
            let gx = (i % n) as f32;
            let gz = (i / n) as f32;
            let elev = self.elevation[i];
            let water = self.water[i];
            let strata = self.strata_matter[i] as f32;
            food_sum += self.tile_food[i] + self.granary_food[i];
            let is_active_granary = self.struct_alive[i] == 1 && self.granary_food[i] > 0.40;
            if is_active_granary {
                granaries += 1;
            }
            let is_intact_oopart = self.is_intact_oopart(i);
            if is_intact_oopart {
                ooparts_c += 1;
            }

            let t_off = i * TILE_STRIDE;
            self.tile_packed[t_off] = elev;
            self.tile_packed[t_off + 1] = water;
            self.tile_packed[t_off + 2] = self.fertility[i];
            self.tile_packed[t_off + 3] = self.trails[i];
            self.tile_packed[t_off + 4] = self.shared_scar[i];
            self.tile_packed[t_off + 5] = strata;
            self.tile_packed[t_off + 6] = self.karma_scent[i];
            self.tile_packed[t_off + 7] = self.karma_fear[i];

            let s_off = i * STRUCT_STRIDE;
            let alive = self.struct_alive[i];
            let topo = self.struct_topo[i];
            let occ_heat = (self.occ_scratch[i] as f32 / 4.0).min(1.0);
            if alive != 0 {
                struct_count += 1;
                bond_sum += self.struct_bonds[i] as usize;
                let sd = self.struct_dialect[i] as f64;
                dialect_sum += sd;
                dialect_sq += sd * sd;
                if alive == 2 {
                    bridge_count += 1;
                }
                if topo == 2 {
                    corridor_count += 1;
                } else if topo == 3 {
                    megastructure_count += 1;
                }
                let mass_f = self.struct_mass[i] as f32;
                let sv = self.struct_v[i];
                let sp = self.struct_p[i];
                let sm = self.struct_m[i];
                let sr = self.struct_r[i];
                let sc = self.struct_c[i];
                let sb = self.struct_b[i];
                let s_en = self.struct_energy[i];
                let s_gs = self.struct_g_scar[i];
                let s_bd = self.struct_bonds[i] as f32;
                let s_bm = self.struct_bond_mask[i] as f32;
                // Encoded topology code for GPU shader:
                // 0=normal, 0.25=rare granary, 0.38=OOPArt granary, 0.42=OOPArt hall,
                // 1.0=closed bridge, 1.08=OOPArt closed bridge, 1.25=unclosed/collapsing bridge,
                // 2.0=corridor, 3.0=megastructure, 3.25=OOPArt megastructure
                let gpu_code = if alive == 2 {
                    if self.bridge_closed[i] == 1 {
                        if is_intact_oopart { 1.08 } else { 1.0 }
                    } else {
                        1.25
                    }
                } else if topo == 3 {
                    if is_intact_oopart { 3.25 } else { 3.0 }
                } else if topo == 2 {
                    2.0
                } else if is_active_granary {
                    if is_intact_oopart { 0.38 } else { 0.25 }
                } else if is_intact_oopart {
                    0.42
                } else {
                    0.0
                };
                let s_dial = self.struct_dialect[i];
                let t_rum = self.tile_rumor[i];
                let patina = (self.year.saturating_sub(self.struct_gen[i]) as f32 / 25.0).min(1.0);

                self.struct_packed[s_off] = mass_f;
                self.struct_packed[s_off + 1] = sv;
                self.struct_packed[s_off + 2] = sp;
                self.struct_packed[s_off + 3] = sm;
                self.struct_packed[s_off + 4] = sr;
                self.struct_packed[s_off + 5] = sc;
                self.struct_packed[s_off + 6] = sb;
                self.struct_packed[s_off + 7] = s_en;
                self.struct_packed[s_off + 8] = s_gs;
                self.struct_packed[s_off + 9] = s_bd;
                self.struct_packed[s_off + 10] = s_bm;
                self.struct_packed[s_off + 11] = gpu_code;
                self.struct_packed[s_off + 12] = s_dial;
                self.struct_packed[s_off + 13] = t_rum;
                self.struct_packed[s_off + 14] = occ_heat;
                self.struct_packed[s_off + 15] = patina;

                // Compact active-only instance buffer for 3-4x faster WebGL2 instanced rendering
                let c_off = s_c_count * COMPACT_STRUCT_STRIDE;
                self.struct_compact[c_off] = gx;
                self.struct_compact[c_off + 1] = gz;
                self.struct_compact[c_off + 2] = elev;
                self.struct_compact[c_off + 3] = water;
                self.struct_compact[c_off + 4] = strata;
                self.struct_compact[c_off + 5] = mass_f;
                self.struct_compact[c_off + 6] = sv;
                self.struct_compact[c_off + 7] = sp;
                self.struct_compact[c_off + 8] = sm;
                self.struct_compact[c_off + 9] = sr;
                self.struct_compact[c_off + 10] = sc;
                self.struct_compact[c_off + 11] = sb;
                self.struct_compact[c_off + 12] = s_gs;
                self.struct_compact[c_off + 13] = s_bd;
                self.struct_compact[c_off + 14] = s_bm;
                self.struct_compact[c_off + 15] = gpu_code;
                self.struct_compact[c_off + 16] = s_dial;
                self.struct_compact[c_off + 17] = t_rum;
                self.struct_compact[c_off + 18] = occ_heat;
                self.struct_compact[c_off + 19] = patina;
                s_c_count += 1;
            } else {
                self.struct_packed[s_off] = 0.0;
                if topo == 1 {
                    courtyard_count += 1;
                    self.struct_packed[s_off + 11] = -1.0; // Enclosed Courtyard marker
                } else {
                    self.struct_packed[s_off + 11] = 0.0;
                }
                self.struct_packed[s_off + 12] = self.struct_dialect[i];
                self.struct_packed[s_off + 13] = self.tile_rumor[i];
                self.struct_packed[s_off + 14] = occ_heat;
                self.struct_packed[s_off + 15] = 0.0;

                // Compact woodland tree buffer (empty dry fertile tiles with mature forest canopy)
                let f_den = self.forest[i];
                if water <= 0.68 && f_den >= 0.28 {
                    forest_tiles += 1;
                    if topo != 1 || f_den >= 0.38 {
                        let t_c_off = t_c_count * COMPACT_TREE_STRIDE;
                        let strata_lift = (strata * 0.55).min(1.8);
                        let seed_hash = (((i as u32).wrapping_mul(2_654_435_761) ^ self.seed) & 0xFFFF) as f32 / 65535.0;
                        self.tree_compact[t_c_off] = gx;
                        self.tree_compact[t_c_off + 1] = gz;
                        self.tree_compact[t_c_off + 2] = elev * 5.2 + strata_lift;
                        self.tree_compact[t_c_off + 3] = f_den;
                        self.tree_compact[t_c_off + 4] = (gx / (n as f32) - 0.5) * 1.6;
                        self.tree_compact[t_c_off + 5] = seed_hash;
                        self.tree_compact[t_c_off + 6] = (1.0 - self.shared_scar[i] * 1.6).clamp(0.15, 1.0);
                        self.tree_compact[t_c_off + 7] = snow_mix;
                        t_c_count += 1;
                    }
                }
            }
        }
        self.struct_compact_count = s_c_count;
        self.tree_compact_count = t_c_count;

        if struct_count > 1 {
            let dm = dialect_sum / (struct_count as f64);
            self.dialect_divergence = (dialect_sq / (struct_count as f64) - dm * dm).max(0.0).sqrt() as f32;
        } else {
            self.dialect_divergence = 0.0;
        }

        let mut g_sum = 0.0f64;
        let mut g_sq = 0.0f64;
        let mut pos_c = 0u32;
        let mut mid_c = 0u32;
        let mut neg_c = 0u32;
        let mut live_carriers = 0u32;
        let mut bonded_citizens = 0u32;
        let mut hungry_c = 0u32;

        let focused_id = self.focused_agent_id;
        let mut focused_xy: Option<(usize, usize)> = None;
        for (idx, ag) in self.agents.iter().enumerate() {
            if ag.rumor_strength > 0.10 {
                live_carriers += 1;
            }
            if ag.bond_partner_id != 0 && ag.bond_strength > 0.15 {
                bonded_citizens += 1;
            }
            if ag.satiety < 0.32 {
                hungry_c += 1;
            }
            if focused_id != 0 && ag.id == focused_id {
                focused_xy = Some((ag.x, ag.y));
            }
            let a_off = idx * AGENT_STRIDE;
            if a_off + AGENT_STRIDE <= self.agent_packed.len() {
                let ci = ag.y * n + ag.x;
                let water = self.water[ci];
                let strata_lift = if water <= 0.68 { (self.strata_matter[ci] as f32 * 0.55).min(1.8) } else { 0.0 };
                let world_y = self.elevation[ci] * 5.2 + strata_lift + if self.struct_alive[ci] == 2 {
                    if self.bridge_closed[ci] == 1 { 1.04 } else { 0.80 }
                } else {
                    0.10
                };
                let rumor_signed = if ag.rumor_strength > 0.10 {
                    ag.rumor_strength * if ag.rumor_tone >= 0.0 { 1.0 } else { -1.0 }
                } else {
                    0.0
                };
                self.agent_packed[a_off] = ag.fx;
                self.agent_packed[a_off + 1] = ag.fy;
                self.agent_packed[a_off + 2] = ag.dna.g_scar as f32;
                let st_encoded = if focused_id != 0 && ag.id == focused_id {
                    (ag.state as f32) + 10.0
                } else {
                    ag.state as f32
                };
                self.agent_packed[a_off + 3] = st_encoded;
                self.agent_packed[a_off + 4] = world_y;
                self.agent_packed[a_off + 5] = ag.dna.dialect;
                self.agent_packed[a_off + 6] = rumor_signed;
                self.agent_packed[a_off + 7] = ag.walk_phase;
            }
            let g = ag.dna.g_scar;
            g_sum += g;
            g_sq += g * g;
            if g > 0.30 { pos_c += 1; } else if g < -0.10 { neg_c += 1; } else { mid_c += 1; }
        }
        self.active_rumor_carriers = live_carriers;
        if live_carriers > self.active_rumor_peak_carriers {
            self.active_rumor_peak_carriers = live_carriers;
        }

        // Pack up to MAX_DRAMA_MARKERS spatially separated non-verbal social drama indicators
        let mut d_count = 0usize;
        let mut picked_xy = [(0usize, 0usize); MAX_DRAMA_MARKERS];
        let push_drama = |ag: &Agent,
                          drama_packed: &mut [f32],
                          d_count: &mut usize,
                          picked_xy: &mut [(usize, usize); MAX_DRAMA_MARKERS]| {
            if *d_count >= MAX_DRAMA_MARKERS || ag.social_icon == 0 {
                return;
            }
            for &(px, py) in &picked_xy[..*d_count] {
                if px.abs_diff(ag.x) + py.abs_diff(ag.y) < 8 {
                    return;
                }
            }
            let ci = ag.y * n + ag.x;
            let water = self.water[ci];
            let strata_lift = if water <= 0.68 { (self.strata_matter[ci] as f32 * 0.55).min(1.8) } else { 0.0 };
            let world_y = self.elevation[ci] * 5.2 + strata_lift + if self.struct_alive[ci] == 2 { 1.45 } else { 0.72 };
            let o = *d_count * DRAMA_STRIDE;
            drama_packed[o] = ag.fx;
            drama_packed[o + 1] = ag.fy;
            drama_packed[o + 2] = world_y;
            drama_packed[o + 3] = ag.social_icon as f32;
            drama_packed[o + 4] = ag.id as f32;
            picked_xy[*d_count] = (ag.x, ag.y);
            *d_count += 1;
        };
        if let Some((fx, fy)) = focused_xy {
            for ag in &self.agents {
                if ag.social_icon != 0 && ag.x.abs_diff(fx) + ag.y.abs_diff(fy) <= 24 {
                    push_drama(ag, &mut self.drama_packed, &mut d_count, &mut picked_xy);
                }
            }
        }
        // Pass for high-priority icons (alert/rumor) then remaining social drama
        for &prio in &[2u8, 1u8, 4u8, 3u8, 5u8] {
            if d_count >= MAX_DRAMA_MARKERS {
                break;
            }
            for ag in &self.agents {
                if ag.social_icon == prio {
                    push_drama(ag, &mut self.drama_packed, &mut d_count, &mut picked_xy);
                    if d_count >= MAX_DRAMA_MARKERS {
                        break;
                    }
                }
            }
        }
        self.drama_count = d_count;

        let na = (self.agents.len().max(1)) as f64;
        let g_mean = g_sum / na;
        let g_std = (g_sq / na - g_mean * g_mean).max(0.0).sqrt();

        let (cat_active, cat_kind, cat_cx, cat_cy, cat_rad, cat_prog) = match &self.catastrophe {
            Some(c) => (
                1.0,
                c.kind as f64,
                c.cx as f64,
                c.cy as f64,
                c.radius,
                1.0 - (c.ticks_left as f64) / (c.total_ticks as f64),
            ),
            None => (0.0, 0.0, 0.0, 0.0, 0.0, 0.0),
        };

        self.telemetry_packed = [
            self.year as f64,
            self.season as f64,
            self.agents.len() as f64,
            struct_count as f64,
            (bond_sum / 2) as f64,
            bridge_count as f64,
            self.collapse_count as f64,
            self.srp.oov_count as f64,
            self.matter_error,
            self.live_oe,
            g_mean,
            g_std,
            pos_c as f64,
            mid_c as f64,
            neg_c as f64,
            self.pebble_budget as f64,
            cat_active,
            cat_kind,
            cat_cx,
            cat_cy,
            cat_rad,
            cat_prog,
            self.guard.verdict as u32 as f64,
            self.guard.blocked_interventions as f64,
            courtyard_count as f64,
            corridor_count as f64,
            megastructure_count as f64,
            ((courtyard_count + corridor_count + megastructure_count) as f64) / (struct_count.max(1) as f64),
            self.active_rumor_carriers as f64,
            self.active_rumor_peak_carriers as f64,
            self.active_rumor_tone as f64,
            self.active_rumor_gen_span as f64,
            self.dialect_divergence as f64,
            self.night_factor(),
            self.weather_kind as f64,
            self.weather_intensity as f64,
            forest_tiles as f64,
            bonded_citizens as f64,
            self.closed_bridges as f64,
            self.bridges_collapsed_total as f64,
            food_sum as f64,
            granaries as f64,
            hungry_c as f64,
            self.famine_years_total as f64,
            self.infected_count as f64,
            self.epidemic_waves_total as f64,
            self.plague_deaths_total as f64,
            ooparts_c as f64,
            self.ooparts_created_total as f64,
            self.ooparts_lost_total as f64,
        ];
        self.food_total_supply = food_sum;
        self.granary_count = granaries;
        self.hungry_citizens = hungry_c;
        self.active_ooparts = ooparts_c;

        self.sync_focus_packed();
    }

    /// Scans the focused resident's 5x5 physical surroundings & packs UZU micro-state for zero-jargon L3 chat.
    pub fn sync_focus_packed(&mut self) {
        self.focus_packed.fill(0.0);
        self.focus_packed[45] = self.day_of_year as f64;
        self.focus_packed[46] = self.day_seconds;
        self.focus_packed[53] = self.active_rumor_carriers as f64;
        self.focus_packed[54] = self.night_factor();
        self.focus_packed[60] = -1.0;
        self.focus_packed[61] = -1.0;
        self.focus_packed[64] = -1.0;
        self.focus_packed[65] = -1.0;
        self.focus_packed[66] = -1.0;
        if self.focused_agent_id == 0 {
            return;
        }
        let ag = match self.agents.iter().find(|a| a.id == self.focused_agent_id) {
            Some(a) => a,
            None => return,
        };
        let n = self.n;
        let ci = ag.y * n + ag.x;
        let elev = self.elevation[ci] as f64;
        let water = self.water[ci] as f64;
        let strata = self.strata_matter[ci];
        let strata_lift = if water <= 0.68 { (strata * 0.55).min(1.8) } else { 0.0 };
        let world_y = elev * 5.2 + strata_lift + if self.struct_alive[ci] == 2 { 0.92 } else { 0.35 };

        let mut near_water = 0u32;
        let mut near_bridge = 0u32;
        let mut near_courtyard = 0u32;
        let mut near_corridor = 0u32;
        let mut near_mega = 0u32;
        let mut near_struct = 0u32;
        let mut near_people = 0u32;
        let mut near_rumor_carriers = 0u32;
        let mut near_forest = 0u32;
        let mut near_food_sum = 0.0_f64;
        let mut near_sick = 0u32;
        let mut near_ooparts = 0u32;
        let mut near_lost_ooparts = 0u32;

        let r: isize = 2;
        for dy in -r..=r {
            for dx in -r..=r {
                let nx = ag.x as isize + dx;
                let ny = ag.y as isize + dy;
                if nx < 0 || ny < 0 || nx >= n as isize || ny >= n as isize {
                    continue;
                }
                let ni = (ny as usize) * n + (nx as usize);
                near_food_sum += (self.tile_food[ni] + self.granary_food[ni]) as f64;
                if self.water[ni] > 0.68 { near_water += 1; }
                let al = self.struct_alive[ni];
                let tp = self.struct_topo[ni];
                if al != 0 {
                    near_struct += 1;
                    if al == 2 { near_bridge += 1; }
                    if tp == 2 { near_corridor += 1; }
                    if tp == 3 { near_mega += 1; }
                    let okind = self.struct_oopart_kind[ni];
                    if (okind & 0x7F) != 0 {
                        if self.struct_craft[ni] >= 0.25 && (okind & 0x80) == 0 {
                            near_ooparts += 1;
                        } else if (okind & 0x80) != 0 {
                            near_lost_ooparts += 1;
                        }
                    }
                } else {
                    if tp == 1 { near_courtyard += 1; }
                    if self.forest[ni] >= 0.28 { near_forest += 1; }
                }
            }
        }
        let mut partner_age = -1.0_f64;
        let mut partner_sex = -1.0_f64;
        let mut partner_fx = -1.0_f64;
        let mut partner_fy = -1.0_f64;
        let mut partner_wy = -1.0_f64;
        for other in &self.agents {
            if other.id == ag.bond_partner_id && ag.bond_partner_id != 0 {
                partner_age = other.age_years as f64;
                partner_sex = other.sex as f64;
                partner_fx = other.fx as f64;
                partner_fy = other.fy as f64;
                let pi = other.y * n + other.x;
                let pe = self.elevation[pi] as f64;
                let pw = self.water[pi] as f64;
                let ps = self.strata_matter[pi];
                let plift = if pw <= 0.68 { (ps * 0.55).min(1.8) } else { 0.0 };
                partner_wy = pe * 5.2 + plift + if self.struct_alive[pi] == 2 { 0.92 } else { 0.35 };
            }
            if other.id != ag.id && other.x.abs_diff(ag.x) <= 3 && other.y.abs_diff(ag.y) <= 3 {
                near_people += 1;
                if other.rumor_strength > 0.10 {
                    near_rumor_carriers += 1;
                }
                if other.health_state == 2 {
                    near_sick += 1;
                }
            }
        }

        let here_topo = if self.struct_alive[ci] == 2 {
            4.0 // bridge
        } else if self.struct_topo[ci] == 3 {
            3.0 // megastructure
        } else if self.struct_topo[ci] == 2 {
            2.0 // express corridor
        } else if self.struct_topo[ci] == 1 {
            1.0 // enclosed courtyard
        } else if self.struct_alive[ci] == 1 {
            5.0 // regular building
        } else {
            0.0 // open lane / terrain
        };

        let eff_cog = ag.effective_cognition();
        // Strictly coarse qualitative tier (0=ordinary, 1=bright, 2=visionary) — ZERO numeric IQ exposed!
        let focus_mind_tier = if eff_cog >= 150.0 {
            2.0
        } else if eff_cog >= 122.0 {
            1.0
        } else {
            0.0
        };

        self.focus_packed[0] = 1.0;
        self.focus_packed[1] = ag.id as f64;
        self.focus_packed[2] = ag.lineage_id as f64;
        self.focus_packed[3] = ag.dna.gen as f64;
        self.focus_packed[4] = self.focus_generation_hops as f64;
        self.focus_packed[5] = ag.fx as f64;
        self.focus_packed[6] = ag.fy as f64;
        self.focus_packed[7] = world_y;
        self.focus_packed[8] = ag.age_years as f64;
        self.focus_packed[9] = ag.energy;
        self.focus_packed[10] = ag.gut_tone;
        self.focus_packed[11] = ag.state as f64;
        self.focus_packed[12] = ag.dna.g_scar;
        self.focus_packed[13] = ag.dna.crowd_pref;
        self.focus_packed[14] = ag.dna.alpha_sens;
        self.focus_packed[15] = ag.dna.rho_stick;
        self.focus_packed[16] = ag.dna.niche[0];
        self.focus_packed[17] = ag.dna.niche[1];
        self.focus_packed[18] = ag.dna.niche[2];
        self.focus_packed[19] = ag.dna.arch[0];
        self.focus_packed[20] = ag.dna.arch[1];
        self.focus_packed[21] = ag.dna.arch[2];
        self.focus_packed[22] = ag.dna.arch[3];
        self.focus_packed[23] = ag.dna.arch[4];
        self.focus_packed[24] = ag.dna.arch[5];
        self.focus_packed[25] = ag.structures_built as f64;
        self.focus_packed[26] = ag.collapses_survived as f64;
        self.focus_packed[27] = self.focus_vortex_ttl as f64;
        self.focus_packed[28] = self.focus_bias_scent as f64;
        self.focus_packed[29] = self.focus_bias_fear as f64;
        self.focus_packed[30] = near_water as f64;
        self.focus_packed[31] = near_bridge as f64;
        self.focus_packed[32] = near_courtyard as f64;
        self.focus_packed[33] = near_corridor as f64;
        self.focus_packed[34] = near_mega as f64;
        self.focus_packed[35] = near_struct as f64;
        self.focus_packed[36] = near_people as f64;
        self.focus_packed[37] = self.shared_scar[ci] as f64;
        self.focus_packed[38] = strata;
        self.focus_packed[39] = self.trails[ci] as f64;
        self.focus_packed[40] = here_topo;
        self.focus_packed[41] = self.focus_last_ancestor_cause as f64;
        self.focus_packed[42] = self.focus_last_ancestor_age as f64;
        self.focus_packed[43] = self.focus_last_ancestor_builds as f64;
        self.focus_packed[44] = self.focus_last_ancestor_death_year as f64;
        self.focus_packed[45] = self.day_of_year as f64;
        self.focus_packed[46] = self.day_seconds;
        self.focus_packed[47] = self.focus_recent_events as f64;
        self.focus_packed[48] = ag.dna.dialect as f64;
        self.focus_packed[49] = ag.rumor_id as f64;
        self.focus_packed[50] = ag.rumor_strength as f64;
        self.focus_packed[51] = ag.rumor_tone as f64;
        self.focus_packed[52] = self.tile_rumor[ci] as f64;
        self.focus_packed[53] = self.active_rumor_carriers as f64;
        self.focus_packed[54] = self.night_factor();
        self.focus_packed[55] = near_rumor_carriers as f64;
        self.focus_packed[56] = ag.sex as f64;
        self.focus_packed[57] = ag.bond_partner_id as f64;
        self.focus_packed[58] = ag.bond_kind as f64;
        self.focus_packed[59] = ag.bond_strength as f64;
        self.focus_packed[60] = partner_age;
        self.focus_packed[61] = partner_sex;
        self.focus_packed[62] = near_forest as f64;
        self.focus_packed[63] = ag.role_tag as f64;
        self.focus_packed[64] = partner_fx;
        self.focus_packed[65] = partner_fy;
        self.focus_packed[66] = partner_wy;
        self.focus_packed[67] = ag.satiety as f64;
        self.focus_packed[68] = ag.last_meal_kind as f64;
        self.focus_packed[69] = near_food_sum;
        self.focus_packed[70] = ag.stress_cause as f64;
        self.focus_packed[71] = ag.health_state as f64;
        self.focus_packed[72] = near_sick as f64;
        self.focus_packed[73] = focus_mind_tier;
        self.focus_packed[74] = near_ooparts as f64;
        self.focus_packed[75] = near_lost_ooparts as f64;
    }
}
