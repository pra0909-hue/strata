//! STRATA v0.2 Headless Pure Rust Core (`StrataWorld`).
//!
//! Structure-of-Arrays (SoA) layout designed for 128x128 (16,384 tiles) x 2,048+ autonomous
//! citizens at 60 FPS with zero per-tick allocations and zero-copy WASM/WebGL2 buffer sharing.

use crate::guard::{InterventionError, RiverbedBoundaryGuard};
use crate::rng::{ou_step, Mulberry32};
use crate::srp::{EpochCanonicalDeltaNetSrp, SRP_D};

mod agents;
mod bridges;
mod catastrophe;
mod disease;
mod evolution;
mod focus;
mod morphogenesis;
mod pack;
mod terrain;

pub const TILE_STRIDE: usize = 8;
pub const STRUCT_STRIDE: usize = 16;
pub const COMPACT_STRUCT_STRIDE: usize = 20;
pub const COMPACT_TREE_STRIDE: usize = 8;
pub const DRAMA_STRIDE: usize = 5;
pub const MAX_DRAMA_MARKERS: usize = 24;
pub const AGENT_STRIDE: usize = 8;
pub const TELEMETRY_LEN: usize = 54;
pub const FOCUS_LEN: usize = 86;
pub const ROLE_COUNT: usize = 11;
pub const ROSTER_STRIDE: usize = 12;
pub const MAX_ROSTER_ROWS: usize = 80;
pub const OVERHEARD_LEN: usize = 24;
pub const FOLLOW_HT_LEN: usize = 8192;
pub const FOLLOW_HT_MASK: usize = FOLLOW_HT_LEN - 1;
pub const MAX_ACTIVE_HUBS: usize = 8;
pub const MAX_FOCUS_MEMORIALS: usize = 8;
pub const MEMORIAL_STRIDE: usize = 14;
pub const MAX_BRIDGE_CROSSINGS: usize = 8;
pub const EMBED_DIM: usize = 24;
pub const SIM_SECONDS_PER_YEAR: f64 = 365.0 * 86_400.0;

#[derive(Clone, Copy, Debug, Default)]
pub struct ActiveHub {
    pub id: u32,
    pub x: usize,
    pub y: usize,
    pub dialect: f32,
    pub enclose_bias: f32,
    pub followers_ema: f32,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct FocusMemorial {
    pub seq: u32,
    pub citizen_id: u32,
    pub sex: u8,
    pub role_tag: u8,
    pub generation: u32,
    pub birth_year: u32,
    pub death_year: u32,
    pub age_years: f32,
    pub cause: u8,
    pub structures_built: u32,
    pub collapses_survived: u16,
    pub place_code: u8,
    pub heir_id: u32,
    pub heir_relation: u8,
    pub dialect: f32,
}

/// Deterministic 50/50 biological sex assignment (`0 = female`, `1 = male`) that
/// does not consume simulation PRNG streams and remains backward-compatible with v1 snapshots.
#[inline]
pub fn derive_agent_sex(seed: u32, id: u32) -> u8 {
    let h = id.wrapping_mul(2_654_435_761) ^ seed.wrapping_mul(2_246_822_519);
    (((h >> 16) ^ (h >> 8)) & 1) as u8
}

#[inline]
pub(super) fn opposite_dir(d: u8) -> u8 {
    match d {
        1 => 2,
        2 => 1,
        3 => 4,
        4 => 3,
        _ => 0,
    }
}

/// Computes an emergent lived role tag (`0..=10`) purely from agent traits/history
/// (used at spawn / snapshot fallback when local tile context is not yet queried).
/// `0=wanderer, 1=mason, 2=wayfarer, 3=ruin_keeper, 4=hearth_keeper, 5=river_fisher,`
/// `6=forester, 7=granary_keeper, 8=bridge_warden, 9=healer, 10=storyteller`.
/// Visionaries blend seamlessly into their lived role — no dedicated visionary tag is exposed.
#[inline]
pub fn compute_role_tag(ag: &Agent) -> u8 {
    let mut scores = [0.0_f32; ROLE_COUNT];
    scores[0] = 0.38 + if ag.age_years < 12.0 && ag.structures_built == 0 { 0.25 } else { 0.0 };
    scores[1] = if ag.state == 1 { 0.48 } else { 0.0 }
        + ((ag.structures_built as f32).min(40.0) / 40.0) * 0.62
        + (ag.dna.arch[0] as f32) * 0.25;
    scores[2] = (ag.dna.arch[4] as f32) * 0.62 + (ag.dna.niche[2] as f32) * 0.55;
    scores[3] = if ag.dna.g_scar < -0.10 {
        0.65 + (-ag.dna.g_scar as f32).min(0.5) * 0.50
    } else {
        0.0
    } + (ag.dna.niche[1] as f32) * 0.68;
    scores[4] = if ag.age_years >= 52.0 {
        0.62
    } else if ag.age_years >= 38.0 {
        0.25
    } else {
        0.0
    } + if ag.state == 4 { 0.48 } else { 0.0 }
        + if ag.last_meal_kind == 3 { 0.30 } else { 0.0 };
    scores[5] = if ag.last_meal_kind == 1 { 0.90 } else { 0.0 } + (ag.dna.niche[0] as f32) * 0.42;
    scores[6] = if ag.last_meal_kind == 2 { 0.95 } else { 0.0 } + (ag.dna.niche[0] as f32) * 0.32;
    scores[7] = if ag.last_meal_kind == 4 { 0.98 } else { 0.0 } + (ag.dna.arch[2] as f32) * 0.45;
    scores[8] = (ag.dna.arch[4] as f32) * 0.30 + if ag.structures_built >= 6 { 0.18 } else { 0.0 };
    scores[9] = if ag.health_state == 3 {
        0.72 + ag.acquired_immunity * 0.30
    } else if ag.health_state != 2 && ag.acquired_immunity >= 0.65 && ag.dna.crowd_pref >= 0.0 {
        0.34 + (ag.acquired_immunity - 0.50) * 0.60 + (ag.dna.crowd_pref as f32) * 0.35
    } else {
        0.0
    };
    scores[10] = if ag.rumor_strength > 0.10 {
        0.82 + ag.rumor_strength * 0.65
    } else {
        0.0
    } + if ag.dna.crowd_pref > 0.08 { 0.48 } else { 0.0 }
        + if ag.bond_strength > 0.35 { 0.32 } else { 0.0 };

    let mut best_r = 0u8;
    let mut best_s = -1.0_f32;
    for (r, &base) in scores.iter().enumerate() {
        let tie = ((ag.id.wrapping_mul(2_654_435_761) ^ ((r as u32).wrapping_mul(2_246_822_519)))
            & 0xFF) as f32
            / 2550.0;
        let s = base + tie;
        if s > best_s {
            best_s = s;
            best_r = r as u8;
        }
    }
    best_r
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
    pub role_tag: u8,    // 0..=10 emergent lived roles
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
    // v2.8.0 internal crisis followership asymmetry (zero villain/hero flags, never shown as numeric charisma)
    pub follow_id: u32,
    pub follow_strength: f32,
    pub followers_ema: f32,
    // v2.9.0 Purposeful errand travel & bridge anti-trapping inertia
    pub goal_x: u16,
    pub goal_y: u16,
    pub goal_ttl: u16,
    pub goal_kind: u8, // 0=none, 1=granary/food, 2=bridge/cross-bank, 3=river/forest, 4=courtyard/hearth, 5=roam
    pub last_dir: u8,  // 0=none, 1=+x, 2=-x, 3=+y, 4=-y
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
    pub(crate) cell_sick_scratch: Vec<u8>,
    pub role_counts: [u32; ROLE_COUNT],
    pub roster_packed: Vec<f32>,
    pub roster_total_matched: u32,
    pub overheard_packed: [f64; OVERHEARD_LEN],
    pub agent_pos_scratch: [f32; 4],

    // v2.8.0 Zero-alloc crisis followership & soft scarcity enclosure
    pub(crate) agent_ht_id: Vec<u32>,
    pub(crate) agent_ht_followers: Vec<u16>,
    pub(crate) agent_ht_meta: Vec<u32>,
    pub(crate) cell_anchor_id: Vec<u32>,
    pub(crate) cell_anchor_score: Vec<f32>,
    pub(crate) cell_anchor_follow: Vec<u32>,
    pub active_hubs: [ActiveHub; MAX_ACTIVE_HUBS],
    pub active_hub_count: u32,
    pub peak_hub_followers: u32,
    pub open_gathering_eras: u32,
    pub closed_enclosure_eras: u32,
    pub(crate) era_open_counted_year: u32,
    pub(crate) era_closed_counted_year: u32,

    // v2.9.0 Living urban cycles, bridge crossings & 8-slot lineage memorial ring
    pub soil_fatigue: Vec<f32>,
    pub(crate) bridge_crossings: [(u16, u16); MAX_BRIDGE_CROSSINGS],
    pub(crate) bridge_crossing_count: usize,
    pub focus_memorials: [FocusMemorial; MAX_FOCUS_MEMORIALS],
    pub focus_memorial_len: usize,
    pub focus_memorial_seq: u32,
    pub focus_memorial_packed: [f64; MAX_FOCUS_MEMORIALS * MEMORIAL_STRIDE],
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
            cell_sick_scratch: vec![0; cells],
            role_counts: [0; ROLE_COUNT],
            roster_packed: vec![0.0; MAX_ROSTER_ROWS * ROSTER_STRIDE],
            roster_total_matched: 0,
            overheard_packed: [0.0; OVERHEARD_LEN],
            agent_pos_scratch: [0.0; 4],
            agent_ht_id: vec![0; FOLLOW_HT_LEN],
            agent_ht_followers: vec![0; FOLLOW_HT_LEN],
            agent_ht_meta: vec![0; FOLLOW_HT_LEN],
            cell_anchor_id: vec![0; cells],
            cell_anchor_score: vec![0.0; cells],
            cell_anchor_follow: vec![0; cells],
            active_hubs: [ActiveHub::default(); MAX_ACTIVE_HUBS],
            active_hub_count: 0,
            peak_hub_followers: 0,
            open_gathering_eras: 0,
            closed_enclosure_eras: 0,
            era_open_counted_year: 0,
            era_closed_counted_year: 0,
            soil_fatigue: vec![0.0; cells],
            bridge_crossings: [(0u16, 0u16); MAX_BRIDGE_CROSSINGS],
            bridge_crossing_count: 0,
            focus_memorials: [FocusMemorial::default(); MAX_FOCUS_MEMORIALS],
            focus_memorial_len: 0,
            focus_memorial_seq: 0,
            focus_memorial_packed: [0.0; MAX_FOCUS_MEMORIALS * MEMORIAL_STRIDE],
        };

        w.generate_basin();
        w.spawn_initial_population();
        w.initial_total_matter = w.compute_total_matter();
        w.update_asal_telemetry();
        w.sync_render_buffers();
        w
    }

    #[inline]
    pub(super) fn compute_enclose_bias(ag: &Agent) -> f32 {
        ((ag.dna.g_scar as f32 - 0.35) * 1.15
            - ag.rumor_tone * ag.rumor_strength * 0.90
            - (ag.dna.crowd_pref as f32) * 0.50
            - if ag.effective_cognition() >= 150.0 { 0.25 } else { 0.0 })
            .clamp(-1.0, 1.0)
    }

    #[inline]
    pub(super) fn ht_slot(&self, id: u32) -> Option<usize> {
        if id == 0 {
            return None;
        }
        let base = ((id.wrapping_mul(2_654_435_761) >> 19) as usize) & FOLLOW_HT_MASK;
        for probe in 0..32 {
            let s = (base + probe) & FOLLOW_HT_MASK;
            let k = self.agent_ht_id[s];
            if k == id {
                return Some(s);
            }
            if k == 0 {
                return None;
            }
        }
        None
    }

    #[inline]
    pub(super) fn ht_insert_agent(
        &mut self,
        id: u32,
        x: usize,
        y: usize,
        dialect: f32,
        enclose_bias: f32,
    ) {
        if id == 0 {
            return;
        }
        let dq = (((dialect.clamp(-1.0, 1.0) + 1.0) * 127.5).round() as u32).min(255);
        let eq = (((enclose_bias.clamp(-1.0, 1.0) + 1.0) * 127.5).round() as u32).min(255);
        let meta = (x.min(255) as u32) | ((y.min(255) as u32) << 8) | (dq << 16) | (eq << 24);
        let base = ((id.wrapping_mul(2_654_435_761) >> 19) as usize) & FOLLOW_HT_MASK;
        for probe in 0..32 {
            let s = (base + probe) & FOLLOW_HT_MASK;
            let k = self.agent_ht_id[s];
            if k == 0 || k == id {
                self.agent_ht_id[s] = id;
                self.agent_ht_meta[s] = meta;
                return;
            }
        }
    }

    #[inline]
    pub(super) fn ht_decode_meta(meta: u32) -> (usize, usize, f32, f32) {
        let x = (meta & 0xFF) as usize;
        let y = ((meta >> 8) & 0xFF) as usize;
        let dialect = (((meta >> 16) & 0xFF) as f32) / 127.5 - 1.0;
        let enclose_bias = (((meta >> 24) & 0xFF) as f32) / 127.5 - 1.0;
        (x, y, dialect, enclose_bias)
    }

    #[inline]
    pub(super) fn crisis_level(&self) -> f32 {
        let pop = self.agents.len().max(1) as f32;
        let hungry_ratio = (self.hungry_citizens as f32) / pop;
        let sick_ratio = (self.infected_count as f32) / pop;
        let cat_boost = if self.catastrophe.is_some() { 0.75_f32 } else { 0.0 };
        let winter_scarcity = if self.season == 4 && hungry_ratio >= 0.10 { 0.22 } else { 0.0 };
        let bridge_shock = if self.bridges_collapsed_total > 0 && self.closed_bridges <= 1 {
            0.25
        } else {
            0.0
        };
        (cat_boost
            + (hungry_ratio - 0.12).max(0.0) * 3.0
            + (sick_ratio - 0.012).max(0.0) * 10.0
            + winter_scarcity
            + bridge_shock)
            .clamp(0.0, 1.0)
    }

    /// Deterministically rebuilds the live agent hash table and sorted top `active_hubs`
    /// from restored `agents` so snapshot continuation stays bit-exact before the next macro tick.
    pub(super) fn rebuild_follow_caches(&mut self) {
        self.agent_ht_id.fill(0);
        self.agent_ht_followers.fill(0);
        self.agent_ht_meta.fill(0);
        self.cell_anchor_id.fill(0);
        self.cell_anchor_score.fill(0.0);
        self.cell_anchor_follow.fill(0);
        for i in 0..self.agents.len() {
            let (id, x, y, dialect, eb) = {
                let ag = &self.agents[i];
                (ag.id, ag.x, ag.y, ag.dna.dialect, Self::compute_enclose_bias(ag))
            };
            self.ht_insert_agent(id, x, y, dialect, eb);
        }
        for i in 0..self.agents.len() {
            let fid = self.agents[i].follow_id;
            if fid != 0 && fid != self.agents[i].id {
                if let Some(slot) = self.ht_slot(fid) {
                    self.agent_ht_followers[slot] = self.agent_ht_followers[slot].saturating_add(1);
                }
            }
        }
        self.active_hubs = [ActiveHub::default(); MAX_ACTIVE_HUBS];
        let mut h_len = 0usize;
        let mut peak = 0u32;
        for ag in &self.agents {
            let p_round = ag.followers_ema.round() as u32;
            if p_round > peak {
                peak = p_round;
            }
            if ag.followers_ema >= 5.0 && ag.health_state != 2 {
                let hub = ActiveHub {
                    id: ag.id,
                    x: ag.x,
                    y: ag.y,
                    dialect: ag.dna.dialect,
                    enclose_bias: Self::compute_enclose_bias(ag),
                    followers_ema: ag.followers_ema,
                };
                if h_len < MAX_ACTIVE_HUBS {
                    self.active_hubs[h_len] = hub;
                    h_len += 1;
                } else if hub.followers_ema > self.active_hubs[MAX_ACTIVE_HUBS - 1].followers_ema {
                    self.active_hubs[MAX_ACTIVE_HUBS - 1] = hub;
                }
                let mut k = h_len - 1;
                while k > 0 && self.active_hubs[k].followers_ema > self.active_hubs[k - 1].followers_ema {
                    self.active_hubs.swap(k, k - 1);
                    k -= 1;
                }
            }
        }
        self.active_hub_count = h_len as u32;
        self.peak_hub_followers = peak;
    }

    #[inline]
    pub fn idx(&self, x: usize, y: usize) -> usize {
        y * self.n + x
    }

    /// Context-aware 11-role emergent lived score (`0..=10`). Zero RNG consumption.
    /// Visionaries blend seamlessly into their lived role — no dedicated visionary tag.
    pub fn compute_agent_role(&self, ag: &Agent) -> u8 {
        let n = self.n;
        let ci = ag.y * n + ag.x;
        let mut near_bridge_2 = self.struct_alive[ci] == 2;
        let mut near_sick_4 = self.cell_sick_scratch[ci] != 0;
        let mut near_forest_1 = self.forest[ci] >= 0.15;
        let mut near_granary_1 = self.granary_food[ci] > 0.20;
        let y0 = (ag.y as isize - 3).max(0) as usize;
        let y1 = (ag.y as isize + 3).min(n as isize - 1) as usize;
        let x0 = (ag.x as isize - 3).max(0) as usize;
        let x1 = (ag.x as isize + 3).min(n as isize - 1) as usize;
        for ty in y0..=y1 {
            for tx in x0..=x1 {
                let d = tx.abs_diff(ag.x) + ty.abs_diff(ag.y);
                let ni = ty * n + tx;
                if d <= 3 && self.struct_alive[ni] == 2 {
                    near_bridge_2 = true;
                }
                if d <= 1 {
                    if self.cell_sick_scratch[ni] != 0 {
                        near_sick_4 = true;
                    }
                    if self.forest[ni] >= 0.15 {
                        near_forest_1 = true;
                    }
                    if self.granary_food[ni] > 0.20 {
                        near_granary_1 = true;
                    }
                }
            }
        }

        let mut scores = [0.0_f32; ROLE_COUNT];
        scores[0] = 0.38 + if ag.age_years < 12.0 && ag.structures_built == 0 { 0.25 } else { 0.0 };
        scores[1] = if ag.state == 1 { 0.48 } else { 0.0 }
            + ((ag.structures_built as f32).min(40.0) / 40.0) * 0.62
            + (ag.dna.arch[0] as f32) * 0.25;
        scores[2] = (ag.dna.arch[4] as f32) * 0.62
            + (ag.dna.niche[2] as f32) * 0.55
            + if self.struct_topo[ci] == 2 { 0.40 } else { 0.0 };
        scores[3] = if ag.dna.g_scar < -0.10 {
            0.65 + (-ag.dna.g_scar as f32).min(0.5) * 0.50
        } else {
            0.0
        } + (ag.dna.niche[1] as f32) * 0.68
            + if self.strata_matter[ci] > 0.40 { 0.35 } else { 0.0 };
        scores[4] = if ag.age_years >= 52.0 {
            0.62
        } else if ag.age_years >= 38.0 {
            0.25
        } else {
            0.0
        } + if ag.state == 4 { 0.48 } else { 0.0 }
            + if self.struct_topo[ci] == 1 { 0.40 } else { 0.0 }
            + if ag.last_meal_kind == 3 { 0.30 } else { 0.0 };
        scores[5] = if ag.last_meal_kind == 1 { 0.90 } else { 0.0 }
            + if self.near_river_land[ci] == 1 { 0.52 } else { 0.0 }
            + (ag.dna.niche[0] as f32) * 0.42;
        scores[6] = if ag.last_meal_kind == 2 { 0.95 } else { 0.0 }
            + if near_forest_1 { 0.60 } else { 0.0 }
            + (ag.dna.niche[0] as f32) * 0.32;
        scores[7] = if ag.last_meal_kind == 4 { 0.98 } else { 0.0 }
            + if near_granary_1 { 0.72 } else { 0.0 }
            + (ag.dna.arch[2] as f32) * 0.45;
        scores[8] = if self.struct_alive[ci] == 2 {
            1.15
        } else if near_bridge_2 {
            0.90
        } else {
            0.0
        } + if ag.goal_kind == 2 { 0.30 } else { 0.0 }
            + (ag.dna.arch[4] as f32) * 0.30
            + if ag.structures_built >= 6 { 0.18 } else { 0.0 };
        scores[9] = if ag.health_state == 3 {
            0.72 + ag.acquired_immunity * 0.30
        } else if ag.health_state != 2 && near_sick_4 {
            0.78 + ag.acquired_immunity * 0.42
        } else if ag.health_state != 2 && ag.acquired_immunity >= 0.68 && ag.dna.crowd_pref >= 0.05 {
            0.34 + (ag.acquired_immunity - 0.55) * 0.65 + (ag.dna.crowd_pref as f32) * 0.38
        } else {
            0.0
        };
        scores[10] = if ag.rumor_strength > 0.10 {
            0.82 + ag.rumor_strength * 0.65
        } else {
            0.0
        } + if ag.dna.crowd_pref > 0.08 { 0.48 } else { 0.0 }
            + if ag.bond_strength > 0.35 { 0.32 } else { 0.0 };

        let mut best_r = 0u8;
        let mut best_s = -1.0_f32;
        for (r, &base) in scores.iter().enumerate() {
            let tie = ((ag.id.wrapping_mul(2_654_435_761)
                ^ ((r as u32).wrapping_mul(2_246_822_519)))
                & 0xFF) as f32
                / 2550.0;
            let s = base + tie;
            if s > best_s {
                best_s = s;
                best_r = r as u8;
            }
        }
        best_r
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

    pub(super) fn create_genome(&mut self, parent: Option<&Genome>) -> Genome {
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
                follow_id: 0,
                follow_strength: 0.0,
                followers_ema: 0.0,
                goal_x: 0,
                goal_y: 0,
                goal_ttl: 0,
                goal_kind: 0,
                last_dir: 0,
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
            role_tag: 0,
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
            follow_id: 0,
            follow_strength: 0.0,
            followers_ema: 0.0,
            goal_x: 0,
            goal_y: 0,
            goal_ttl: 0,
            goal_kind: 0,
            last_dir: 0,
        };
        ag.role_tag = compute_role_tag(&ag);
        self.agents.push(ag);
        id
    }

    /// Coarse location classification code for lineage memorial plaques (`0..=7`).
    pub fn classify_place_code(&self, x: usize, y: usize) -> u8 {
        let cx = x.min(self.n - 1);
        let cy = y.min(self.n - 1);
        let ci = cy * self.n + cx;
        if self.struct_alive[ci] == 2 {
            1 // bridge
        } else if self.struct_topo[ci] == 3 {
            2 // megastructure spire
        } else if self.struct_topo[ci] == 1 {
            3 // courtyard
        } else if self.struct_topo[ci] == 2 {
            4 // express corridor
        } else if self.struct_alive[ci] == 1 {
            5 // regular building
        } else if self.forest[ci] >= 0.25 {
            6 // forest edge
        } else if self.near_river_land[ci] == 1 || self.water[ci] > 0.68 {
            7 // riverbank
        } else {
            0 // basin lane / open plain
        }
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

    pub(super) fn step_macro_preserve_clock(&mut self) {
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
    pub(super) fn is_intact_oopart(&self, ci: usize) -> bool {
        self.struct_alive[ci] != 0
            && self.struct_craft[ci] >= 0.25
            && (self.struct_oopart_kind[ci] & 0x7F) != 0
            && (self.struct_oopart_kind[ci] & 0x80) == 0
    }

    pub(super) fn has_nearby_intact_oopart(&self, x: usize, y: usize, r: isize) -> bool {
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

}
