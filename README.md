# STRATA — Autonomous 128×128 Morphogenetic Riverbed City (v2.6.0)

STRATA is a zero-dependency, self-evolving urban morphogenesis simulator grounded in **Riverbed Theory (L0–L3, UZU, SRP v6.0)** with **zero mayor, zero zoning, and zero hardcoded building types**. It combines a deterministic pure Rust/WASM simulation core, a 10-pass WebGL2 3D diorama renderer, a 1-citizen real-time focus dialogue system, and Cloudflare Workers/KV cloud sharing.

## Architecture

- **Zero-dependency Rust/WASM Core** (`crates/strata-core`, compiled to `web/strata_core.wasm`):
  - `srp.rs`: **SRP v6.0 Epoch-Canonical Fixed-Point `i64` DeltaNet** (`B=16`, `H=64`, bit-exact shuffle invariance, 0-bit OOV isolation).
  - `guard.rs`: **Markspace `RiverbedBoundaryGuard`** (P40 monotonic sovereign catastrophe lockout, P42 atomicity, Welford anomaly monitor).
  - `snapshot.rs`: Versioned binary snapshots (`SNAPSHOT_VERSION = 6`, backward-compatible loading for v1–v5).
  - `wasm_ffi.rs`: Zero-copy pointer FFI exports for WebGL2 linear buffers (`telemetry[50]`, `focus[76]`, compact structs/trees/agents/drama).
  - `world/`: Domain-modular simulation engine split into 10 files:
    - `mod.rs`: Data shapes (`Genome`, `Agent`, `Vortex`, `Catastrophe`, `StrataWorld`), constructors, macro stepping, OOPArt predicates.
    - `terrain.rs`: Basin generation, land bank labeling, seasonal weather state machine.
    - `bridges.rs`: Autonomous straight bank-to-bank arch bridge solver (2–5 spans) and snapped-arch cascades.
    - `focus.rs`: User minimal interventions, focus selection, real-time `1×` clock (`step_realtime`), 27s memory vortex, voice write-back.
    - `disease.rs`: Episodic epidemic contagion (3×3 neighborhood, nutrition coupling, strong same-strain & weak cross-strain immunity).
    - `agents.rs`: Social bond formation, rumor contagion, citizen foraging/movement/building, visionary crafting & ordinary tinkering dilution.
    - `morphogenesis.rs`: Conserved `f64` matter deposition, enclosed courtyards, corridors, megastructures, rare landmark granaries, OOPArt decay/sanctuary aura.
    - `catastrophe.rs`: Sovereign collapses and Great Flood (`kind=5`) cascading bridge destruction.
    - `evolution.rs`: Annual famine rollover, plague mortality (`min_pop` guard), reproduction & regression toward latent cognition baseline (`μ=95`), ASAL OE embedding.
    - `pack.rs`: GPU buffer packing (`sync_render_buffers`), `sync_focus_packed`, `inspect_tile`.
- **Modular Zero-Dependency WebGL2 Frontend** (`web/`):
  - `js/protocol.js`: Single source of truth for WASM buffer indices (`T`, `F`, `EV`, `CAUSE_LABELS`).
  - `js/shaders.js` / `js/renderer.js`: 10-pass WebGL2 renderer with smooth continuous heightmap terrain, geological cutaway strata skirt with cross-section water wedge, translucent curved river water surface (depth gradient, Fresnel sky reflection, animated shoreline foam, bridge shadow reception), European old-town terraced compounds & cobblestone alleys (`bondMask`-symmetric stretching + deep ashlar retaining plinths), arched bridges, hipped harvest-ochre granaries, luminous ivory-gold OOPArt crown spires, synchronized 1024×1024 3×3 PCF depth shadows, bond arcs, and non-verbal drama icons.
  - `js/describe.js` / `js/dialogue.js` / `js/chronicle.js` / `js/archive.js`: Zero-jargon L3 post-hoc confabulation across 4 age cohorts × 2 genders, covering weather, food/granaries, bridges/floods, illness/immunity, and visionary vs. ordinary masterwork gaps (strictly zero numeric IQ labels anywhere in UI/prompts).
  - `js/audio.js` / `js/vault.js` / `js/main.js`: Procedural WebAudio soundscape, IndexedDB autosave/slots, `.strata` import/export, and KV cloud gallery integration.
- **Cloudflare Worker Edge APIs** (`worker/index.js`, `wrangler.jsonc`):
  - `GET /api/health`: Service version and feature manifest.
  - `POST /api/chronicle`: Ultra-low-frequency L3 archaeological excavation notes (10-year cycle, collapse, or manual).
  - `POST /api/chat`: UZU L3 focused resident dialogue (server Gemini, optional BYOK Gemini, or deterministic offline fallback with `FORBIDDEN_TERMS` sanitization).
  - `GET/POST /api/worlds`, `GET/DELETE /api/worlds/:id`, `POST /api/worlds/:id/report`: KV-backed cloud shared worlds (90-day TTL, owner delete token, deduplicated moderation).
  - Static asset serving with ETag / `If-None-Match` (`304`) caching.

## Key Systems (v2.6.0)
- **Smooth Terrain, Curved River & Old-Town Visuals (v2.6.0)**: Rendering-only overhaul (zero Rust core behavior changes) upgrading the 8-pass voxel renderer to a 10-pass continuous `128×128` heightmap mesh, geological cutaway skirt, translucent curved river plane with animated foam & Fresnel reflections, alternating European terraced compounds with cobblestone alleys, deep ashlar slope plinths, arched stone bridges, distinctive granary/OOPArt silhouettes, and shared-transform 1024×1024 PCF shadows.
- **Autonomous Arch Bridges & Great Flood**: 2–5 straight bank-to-bank arch bridges on `128×128`, cascading collapse during floods, and reconstruction on new crossings.
- **Organic Food & Rare Granaries**: Seasonal foraging (fish, berries, courtyard crops) and spaced landmark granaries (`granary_r = 10` on `128×128`) with true annual famine counting.
- **Episodic Epidemics & Immunity**: Physical outbreaks sparked by crowding/hunger/dampness/disasters, burning out via strong same-strain immunity while leaving weak cross-strain susceptibility for future mutated waves.
- **Latent Cognition & OOPArts Dilemma**: Internal population distribution centered at `μ = 95`, ultra-rare visionary artisans (`p = 0.0006`) crafting masterwork granaries/bridges/sanctuaries, and post-mortem maintenance decay when ordinary citizens cannot reproduce or repair them.

## Build & Verify

```bash
cargo test --release -p strata-core -- --nocapture
cargo build --release --target wasm32-unknown-unknown -p strata-core
cp target/wasm32-unknown-unknown/release/strata_core.wasm web/strata_core.wasm
cargo run --release --bin strata-bench
node --check worker/index.js web/js/*.js
node scripts/test_worker.mjs
python3 scripts/bundle_preview.py --check
```
