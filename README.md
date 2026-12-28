# STRATA — Autonomous 128×128 Morphogenetic Riverbed City (v2.8.0)

STRATA is a zero-dependency, self-evolving urban morphogenesis simulator grounded in **Riverbed Theory (L0–L3, UZU, SRP v6.0)** with **zero mayor, zero zoning, and zero hardcoded building types**. It combines a deterministic pure Rust/WASM simulation core, a 10-pass WebGL2 3D diorama renderer, a 1-citizen real-time focus dialogue system with ephemeral overheard nearby conversations, an 11-role resident roster, emergent crisis-driven followership & soft scarcity enclosure, and Cloudflare Workers/KV cloud sharing.

## Architecture

- **Zero-dependency Rust/WASM Core** (`crates/strata-core`, compiled to `web/strata_core.wasm`):
  - `srp.rs`: **SRP v6.0 Epoch-Canonical Fixed-Point `i64` DeltaNet** (`B=16`, `H=64`, bit-exact shuffle invariance, 0-bit OOV isolation).
  - `guard.rs`: **Markspace `RiverbedBoundaryGuard`** (P40 monotonic sovereign catastrophe lockout, P42 atomicity, Welford anomaly monitor).
  - `snapshot.rs`: Versioned binary snapshots (`SNAPSHOT_VERSION = 7`, backward-compatible loading for v1–v7 including deterministic cache rebuild `rebuild_follow_caches()` and 11-role clamp).
  - `wasm_ffi.rs`: Zero-copy pointer FFI exports for WebGL2 linear buffers (`telemetry[54]`, `focus[84]`, `role_counts[11]`, paginated `roster[80×12]`, ephemeral `overheard[24]`, compact structs/trees/agents/drama).
  - `world/`: Domain-modular simulation engine split into 10 files:
    - `mod.rs`: Data shapes (`Genome`, `Agent`, `ActiveHub`, `Vortex`, `Catastrophe`, `StrataWorld`), rebalanced 11-role lived scoring (`compute_role_tag` / `compute_agent_role`), open-addressed followership hash table helpers & `rebuild_follow_caches()`, constructors, macro stepping, OOPArt predicates.
    - `terrain.rs`: Basin generation, land bank labeling, seasonal weather state machine.
    - `bridges.rs`: Autonomous straight bank-to-bank arch bridge solver (2–5 spans) and snapped-arch cascades.
    - `focus.rs`: User minimal interventions, focus selection & direct ID jump (`focus_by_id`, `lookup_agent_pos`), real-time `1×` clock (`step_realtime`), 27s memory vortex, voice write-back.
    - `disease.rs`: Episodic epidemic contagion (3×3 neighborhood, nutrition coupling, strong same-strain & weak cross-strain immunity).
    - `agents.rs`: Crisis-driven directed followership & 1-hop peer referral, soft scarcity enclosure steering/granary multipliers, social bond formation, rumor contagion, citizen foraging/movement/building, emergent 11-role refresh, visionary crafting & ordinary tinkering dilution.
    - `morphogenesis.rs`: Conserved `f64` matter deposition, enclosed courtyards, corridors, megastructures, rare landmark granaries, OOPArt decay/sanctuary aura.
    - `catastrophe.rs`: Sovereign collapses and Great Flood (`kind=5`) cascading bridge destruction.
    - `evolution.rs`: Annual famine rollover, plague mortality (`min_pop` guard), reproduction & regression toward latent cognition baseline (`μ=95`), ASAL OE embedding.
    - `pack.rs`: GPU buffer packing (`sync_render_buffers`), `sync_focus_packed`, filtered/paginated `query_roster`, zero-allocation `sync_overheard_pair` (Topics `1..=11`), `inspect_tile`.
- **Modular Zero-Dependency WebGL2 Frontend** (`web/`):
  - `js/protocol.js`: Single source of truth for WASM buffer indices (`T`, `F`, `EV`, `CAUSE_LABELS`, `R`, `OH`).
  - `js/shaders.js` / `js/renderer.js`: 10-pass WebGL2 renderer with smooth continuous heightmap terrain, geological cutaway strata skirt, translucent curved river water surface, European old-town terraced compounds & cobblestone alleys, arched bridges, granary/OOPArt silhouettes, synchronized 1024×1024 3×3 PCF depth shadows, bond arcs, subtle dotted followership guide filament, drama icons, and floating overheard speech bubbles.
  - `js/voice.js` / `js/describe.js` / `js/dialogue.js` / `js/chronicle.js` / `js/archive.js`: Unified 11-role × 8 age/sex voice lexicon (separated concessive bridges preventing broken Japanese endings, self-rationalizing hub/follower replies), real-time `OverhearScheduler` (max 1 pair, Topics `1..=11`, zero history saved), and zero-jargon L3 confabulation (strictly zero numeric IQ / gifted / visionary-role / hero-villain labels anywhere in UI/prompts).
  - `js/audio.js` / `js/vault.js` / `js/main.js`: Procedural WebAudio soundscape, 4-tab drawer (Dialogue, hover-paused Resident Roster Tab A, Archaeology, Archive/Vault), IndexedDB autosave/slots, `.strata` import/export, and KV cloud gallery integration.
- **Cloudflare Worker Edge APIs** (`worker/index.js`, `wrangler.jsonc`):
  - `GET /api/health`: Service version (`2.8.0`) and feature manifest.
  - `POST /api/chronicle`: Ultra-low-frequency L3 archaeological excavation notes (10-year cycle, collapse, or manual).
  - `POST /api/chat`: UZU L3 focused resident dialogue (server Gemini, optional BYOK Gemini, or deterministic offline fallback with 11-role lexicon, `community_atmosphere`, and `FORBIDDEN_TERMS` sanitization).
  - `GET/POST /api/worlds`, `GET/DELETE /api/worlds/:id`, `POST /api/worlds/:id/report`: KV-backed cloud shared worlds (90-day TTL, owner delete token, deduplicated moderation).
  - Static asset serving with ETag / `If-None-Match` (`304`) caching (including `/js/voice.js`).

## Key Systems (v2.8.0)
- **Crisis-Driven Directed Followership & Soft Scarcity Enclosure (v2.8.0)**: Emergent unnamed guides and territorial hoarders arise purely from L0/L1 riverbed asymmetry during scarcity, winter, epidemic, or disaster shocks — with zero hero/villain flags, zero numerical charisma/dominance UI, hard hub caps (`pop/12` clamped `12..=160`), immediate mortality dissolution, peacetime decay, soft `0.62×`/`1.12×` granary modifiers, L3 self-rationalizing dialogue & overheard Topics `10–11`, unnamed gathering/enclosure chronicle sentences, and a subtle dotted focus guide filament.
- **11 Emergent Lived Roles & Blurred Visionaries (v2.7.0)**: Balanced lived-role scoring (`路地歩み`, `石工`, `渡河人`, `廃墟守`, `炉端守`, `川漁師`, `森番`, `倉番`, `橋守`, `看病役`, `語り部`) computed deterministically with zero RNG. Visionaries blend naturally into their everyday lived roles with no special tag.
- **Resident Roster Tab A (`📋 名簿`)**: Filtered, paginated WASM roster query (`80` rows/page) with clickable 11-role histogram bars, role/age/sex/condition/`#ID` filters, hover-pause stabilization, 1-click focus jump, and clickable bonded partner jump in the dialogue card.
- **Ephemeral Overheard Nearby Conversations**: Real-time decoupled cadence around the focused resident (max 1 pair `(A, B)`, zero history saved): `0.0s` A speaks → `1.5s` B replies → `6.8s` fade out, `18–28s` calm / `8–12s` urgent cooldown, `75s` speaker cooldown, auto-suppressed during jumps or `year10s`.
- **Smooth Terrain, Curved River & Old-Town Visuals (v2.6.0)**: 10-pass continuous `128×128` heightmap mesh, geological cutaway skirt, translucent curved river plane, European terraced compounds, arched stone bridges, distinctive granary/OOPArt silhouettes, and 1024×1024 PCF shadows.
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
