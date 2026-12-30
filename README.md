# STRATA — Autonomous 128×128 Morphogenetic City

**Zero-dependency Pure Rust/WASM (~270 KB) · Raw 10-Pass WebGL2 3D Diorama · Up to 2,048 Autonomous Citizens · MIT License · v2.9.2**

> **▶ Live Demo:** [https://strata-city.kas33.workers.dev](https://strata-city.kas33.workers.dev)
> *(Jump straight into a 15-year evolved city: [?seed=4201&y=15](https://strata-city.kas33.workers.dev/?seed=4201&y=15))*

---

### What Happens Inside This World (in 3 Lines)

1. **Zero mayor, zero zoning, zero building blueprints.** Roads, enclosed courtyards, vertical spires, arched stone bridges, and winter granaries self-organize solely from irreversible footsteps, stonework, river hydrology, soil fatigue, and structural collapses across up to 2,048 autonomous citizens.
2. **Rare visionaries & the "forgetting dilemma."** Ultra-rare artisans occasionally craft intricate stone masterworks far beyond ordinary skill—yet after they pass away, later generations cannot reproduce or repair them, watching lost craft quietly weather back into the strata.
3. **Gathering and enclosure with zero hero/villain flags.** During famine, winter, or plague, unnamed guides and territorial granary hoarders emerge purely from local asymmetry and dialect distance; talk to them in real time, and they rationalize it in their own voice (*"I'm not shutting anyone out—we're just protecting our own alley first"*).

---

### Screenshots

![STRATA v2.8 — 3D River Basin Diorama & L3 Archaeological Chronicle](docs/images/strata_v28_diorama.png)
*Smooth continuous 128×128 heightmap basin, geological cutaway strata, curved river with autonomous arched stone bridges, terraced old-town spires, exact `f64` matter conservation (`0.0e+0`), and ultra-low-frequency L3 archaeological excavation notes.*

![STRATA v2.8 — 1-Citizen Real-Time Focus Dialogue & Social Bond Arc](docs/images/strata_v28_dialogue.png)
*Focusing on a single citizen (`#1730`, 14-year-old storyteller standing on an arched stone bridge, linked to blood relative `#875`), asking about the city's social atmosphere (`街の空気`) and observing post-hoc confabulation and inner delusion.*

---

## Design Philosophy: Closed Human Essence Today, Open-Ended Evolution Tomorrow

STRATA is built on **Riverbed Theory (川底理論: L0–L3, UZU, SRP v6.0)**—an architecture where **non-verbal physics and bodily noise happen first, and human language emerges afterward as post-hoc confabulation**:

- **Non-verbal society at scale (L0–L1):** Citizens (up to 2,048, fluctuating beneath a dynamic carrying capacity tied to shelter, food, granaries, prosperity cycles, epidemics, and collapses) live, travel across banks on errands, forage, build, catch fevers, form bonds, gather, or enclose granaries inside a deterministic pure-Rust simulation core—with zero personality flags, zero scripted story beats, and zero per-citizen LLM overhead.
- **Language as observation (L3):** Only when you focus on one citizen (coupled via a 27-second transient memory vortex) or excavate a 10-year stratum does the L3 layer translate physical scars, hunger, fever, dialect, age horizon, errand destination, and local crowding into first-person speech or archaeological field notes.

### Why This Release Is Intentionally Closed — and Where It Could Go Next

This v2.9.2 release adds spontaneous focus-resident monologues (36 sensory/event triggers) and direct 2-turn neighbor conversations on top of v2.9.1's dynamic carrying-capacity demography and natural 4-cohort age pyramid, as well as v2.9.0's purposeful cross-bank journeys, living ~33-year urban boom/ebb cycles, 8-slot lineage memorial ring across `+10年` jumps, diverse overheard alley conversations, age-true child-safe voices, and updated free-tier Gemini models. **By design, the world here remains closed:** space (`128×128`), population ceiling (`2,048`), matter, action vocabulary, and generational craft retention are bounded, and lost masterworks fade rather than accumulating into a linear tech tree.

That constraint is a deliberate choice to express **a timeless aspect of human nature**—beings pulled by bodily fluctuations and irreversible past strata, who gather in crisis, enclose what they fear losing, forget rare breakthroughs, rebuild over ruins, and narrate self-consistent reasons afterward.

**At the same time, closing the loop is a choice, not a limit.** Because the non-verbal physics core (`crates/strata-core`) and the narrative layer (L3) are cleanly decoupled, this foundation holds real potential for **Open-Ended Evolution**: if you add a *cultural ratchet*—allowing L3 language, records, or surviving masterworks to feed back and permanently rewrite L1 skills, tools, or shared institutions across generations—this same engine could become a laboratory for open-ended civilizational evolution. That next horizon is wide open for anyone who wants to explore it.

> **日本語メモ:** 本プロジェクトは v2.9.2 でフォーカス住民の自発的な独り言（36トリガー）と隣人との直接会話、さらに v2.9.1 の環境収容力に連動した人口変動・自然な年齢構成・目的ある移動・約33年周期の都市興亡・家系の看取り記録・年齢相応の会話・無料枠 Gemini モデル更新まで整えています。意図的に「閉じた箱庭」にしているのは、川底理論が捉える「身体ノイズと不可逆な履歴に引きずられながら、集い・囲い込み・忘却・再建を繰り返す人間の本質」を純粋に表現するためです。一方で、この基盤に「世代を超えてルールや技法を累積させる回路（文化ラチェット）」を接続すれば、本当の意味での**開放系進化（Open-Ended Evolution）**を探る実験場へ広げることもできるはずです。ぜひその先の可能性にも自由に使ってみてください。

---

## Language & Open Fork Policy

- **Japanese-First UI & Dialogue:** Because STRATA was created by a Japanese author, the in-app interface, 8 age×gender speech voices (with elementary kanji/hiragana simplification for children `<=14`), overheard alley whispers, and archaeological chronicles are written in **Japanese** to preserve natural colloquial nuance and subtle self-rationalization.
- **Fork, Localize, and Remix Freely (MIT):** If you find value in the simulation core, the WebGL2 renderer, or the L0–L3 architecture—even across the language barrier—you are completely welcome to **fork, translate/localize into English or any other language, adapt for research, or build new worlds on top of it** under the [MIT License](LICENSE).
- **Offline L3 & Optional BYOK Gemini:** The live demo works out of the box with zero API keys using a deterministic offline L3 confabulation engine (`uzu-offline-L3` / `uzu-local-L3`) driven directly by live L0–L1 body/world states. You can optionally enter your own Gemini API key (**BYOK**) in the dialogue drawer (`gemini-4-hydrogen` default recommended, `gemini-3.8-flash`, `gemini-3.5-flash-lite`).

---

## Architecture & Technical Highlights

- **Zero-Dependency Pure Rust/WASM Core** (`crates/strata-core` → `web/strata_core.wasm`, ~270 KB):
  - `srp.rs`: **SRP v6.0 Epoch-Canonical Fixed-Point `i64` DeltaNet** (`B = 16`, `H = 64`, exact order/shuffle invariance, 0-bit OOV shock isolation).
  - `guard.rs`: **Markspace `RiverbedBoundaryGuard`** (P40 monotonic sovereign catastrophe lockout, P42 atomicity, Welford anomaly monitor).
  - `snapshot.rs`: Versioned binary snapshots (`SNAPSHOT_VERSION = 8`, backward-compatible v1–v8 loading with `soil_fatigue`, agent errand state, 8-slot lineage memorial ring, and deterministic `rebuild_follow_caches()` for bit-exact continuation).
  - `wasm_ffi.rs`: Zero-copy linear buffer FFI (`telemetry[54]`, `focus[86]`, `focus_memorials[8×14]`, `role_counts[11]`, paginated `roster[80×12]`, ephemeral `overheard[24]`, compact structs/trees/agents/drama).
  - `world/`: Modular 10-file simulation engine (`mod.rs`, `terrain.rs`, `bridges.rs`, `focus.rs`, `disease.rs`, `agents.rs`, `morphogenesis.rs`, `catastrophe.rs`, `evolution.rs`, `pack.rs`) with exact `f64` matter conservation (`matter_error < 1e-8`) and zero per-tick heap allocations.
- **Modular Zero-Dependency WebGL2 Frontend** (`web/`):
  - `js/shaders.js` / `js/renderer.js`: Raw 10-pass WebGL2 renderer (no Three.js) with smooth continuous heightmap terrain, geological cutaway strata skirt, translucent curved river water, terraced old-town compounds & cobblestone alleys, arched stone bridges, granary/masterwork silhouettes, 1024×1024 3×3 PCF shadows, bond arcs, subtle dotted followership guide filaments, and floating overheard whispers.
  - `js/protocol.js` / `js/voice.js` / `js/describe.js` / `js/dialogue.js` / `js/chronicle.js` / `js/archive.js`: Single-source-of-truth WASM indices, 11 emergent lived roles × 8 age/gender voices (child-grade vocabulary simplification for `<=14`), time-aware chat history (30 sim-day window so 1-year-later repeats stay natural), real-time `OverhearScheduler` (Topics `1..=12`, RAM-only deduplication), era chart with population/structures/spires/culture-σ curves, and zero-jargon L3 translation.
  - `js/audio.js` / `js/vault.js` / `js/main.js`: Procedural WebAudio ambient soundscape, 4-tab drawer (Dialogue with `.chat-memorial` lineage plaques, hover-paused Resident Roster, Archaeology, Archive/Vault), IndexedDB compressed autosave, `.strata` binary export/import, and cloud gallery sharing.
- **Cloudflare Worker Edge APIs** (`worker/index.js`, `wrangler.jsonc`):
  - `GET /api/health`: Service manifest (`v2.9.2`, `default_model: "gemini-4-hydrogen"`).
  - `POST /api/chronicle`: Ultra-low-frequency L3 archaeological excavation notes.
  - `POST /api/chat`: UZU L3 focused resident dialogue (server Gemini, optional BYOK Gemini with `gemini-4-hydrogen` / `gemini-3.8-flash` / `gemini-3.5-flash-lite` and legacy `gemini-helium` migration, or deterministic offline fallback with jargon sanitization, child-safe simplification, and `recent_self_speech` continuity).
  - `GET/POST /api/worlds`, `GET/DELETE /api/worlds/:id`, `POST /api/worlds/:id/report`: KV-backed cloud shared worlds (90-day TTL, owner delete token, deduplicated moderation).

### Key Emergent Systems

- **Spontaneous Focus Monologues & Direct Neighbor Dialogue (v2.9.2):** Focused residents autonomously murmur from **36 physical/sensory triggers** (body/food, work/craft, journey/terrain, time/season/weather, society/crisis, city/lineage) and hold **2-turn direct conversations** with passing family, partners, or neighbors (prioritized and normalized to slot A in Rust), displayed as 3D overhead bubbles and logged softly into the dialogue panel with a `#btnAutoSpeechToggle` switch, 1-tap `今の話は？` follow-up chip, and `recent_self_speech` context shared with both offline UZU and BYOK Gemini.
- **Dynamic Carrying-Capacity Demography (v2.9.1):** Population fluctuates naturally beneath the `2,048` ceiling (`min_pop = max_pop/5`, capped at `380`) driven by shelter count, food health, granaries, ~33-year boom/ebb cycles, disasters, and epidemics; age-gated (`18–44`) logistic fertility and per-season birth caps restore a balanced 4-cohort age pyramid and multi-year recovery waves.
- **Purposeful Travel, Living Urban Cycles & Lineage Memorials (v2.9.0):** Citizens pick 12–44 tile errands and cross-bank waypoints without oscillating on bridges; ~33-year boom/ebb cycles and per-cell `soil_fatigue` drive real decade-scale expansion and weathering; an 8-slot lineage memorial ring records every departed focused ancestor even across `+10年` jumps; overheard whispers cover Topics `1..=12` with deduplication; children (`<=14`) speak from a child's worldview with elementary kanji/hiragana; chat history ages out after 30 sim-days.
- **Crisis-Driven Followership & Soft Scarcity Enclosure (v2.8.0):** Unnamed guides and territorial hoarders emerge during scarcity/winter/plague/disaster with hard hub caps (`pop/12`), immediate mortality dissolution, peacetime decay, soft `0.62×` / `1.12×` granary modifiers, overheard Topics `10–11`, and self-rationalizing L3 dialogue.
- **11 Emergent Lived Roles & Resident Roster (v2.7.0):** Deterministic lived-role classification (`路地歩み`, `石工`, `渡河人`, `廃墟守`, `炉端守`, `川漁師`, `森番`, `倉番`, `橋守`, `看病役`, `語り部`) with rare visionaries naturally blended in, paginated WASM roster filtering, and ephemeral real-time overheard conversations.
- **Autonomous Arch Bridges & Great Flood Cascades:** 2–5 bank-to-bank stone arch spans on `128×128`, cascading flood collapse, and autonomous rerouting onto new crossings.
- **Organic Food, Landmark Granaries & Episodic Epidemics:** Seasonal foraging (fish, forest berries, courtyard crops), spaced landmark granaries, nutrition-linked contagion, and strong same-strain / weak cross-strain immunity.
- **Latent Cognition & Lost Masterworks:** Population cognition centered near `μ = 95` with ultra-rare visionary artisans (`p = 0.0006`) whose intricate works degrade when ordinary successors attempt repairs without understanding them.

---

## Build & Verify Locally

Requires Rust (`wasm32-unknown-unknown` target), Node.js 20+, and Python 3.

```bash
# 1. Run all 22 deterministic Rust core tests (incl. 5-seed × 100-year stress test & v2.9 checks)
cargo test --release -p strata-core -- --nocapture

# 2. Build the zero-dependency WASM core
cargo build --release --target wasm32-unknown-unknown -p strata-core
cp target/wasm32-unknown-unknown/release/strata_core.wasm web/strata_core.wasm

# 3. Run native 128×128 25-year performance & conservation benchmark
cargo run --release --bin strata-bench

# 4. Verify Worker & frontend JS syntax and 15/15 Worker contract tests
node --check worker/index.js web/js/*.js
node scripts/test_worker.mjs

# 5. Serve locally (e.g., static preview with offline L3 dialogue)
python3 -m http.server 8080 --directory web
```

## License

Released under the [MIT License](LICENSE). Use, study, localize, fork, and evolve it freely.
