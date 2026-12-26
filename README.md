# STRATA — Autonomous 128×128 Morphogenetic Riverbed City × UZU Resident Dialogue (v0.5)

STRATA is a hands-free, self-evolving urban morphogenesis simulator grounded in **Riverbed Theory (L0–L3, UZU, SRP v6.0)** with **zero mayor, zero zoning, and zero hardcoded building types** — now unified with **1-Citizen Focus, Real-World 1× Time Coupling, Direct Lineage Inheritance, and UZU Post-Hoc Confabulation Dialogue**.

## Architecture

- **Zero-dependency Rust/WASM Core** (`crates/strata-core`, compiled to `web/strata_core.wasm`, ~117 KB):
  - `srp.rs`: **SRP v6.0 Epoch-Canonical Fixed-Point `i64` DeltaNet** (`B=16`, `H=64`, bit-exact shuffle invariance, 0-bit OOV isolation).
  - `guard.rs`: **Markspace `RiverbedBoundaryGuard`** (P40 monotonic sovereign catastrophe lockout, P42 atomicity, Welford anomaly monitor).
  - `world.rs`: `128×128` SoA grid with **Flow-Lenia `f64` exact matter conservation** (`~10⁻¹⁰` error), **Biomaker-CA** structural bonding/bridging/vascular transport, **v0.3 Spatial Topology Emergence** (Enclosed Courtyards, Express Corridors, Vertical Megastructures, Organic Street Preservation), and **v0.5 Unified Real-Time Clock & UZU Focused Resident Micro-Layer** (`step_realtime`, 27.0-second personal memory vortex evaporation, human ~60–78yr lifespan, direct descendant lineage inheritance, 5×5 neighborhood perceptual scan, safety-braked `[-0.18, +0.18]` L3→L2 write-back).
- **True 3D Free-Orbit & Citizen-Follow WebGL2 Renderer** (`web/index.html`):
  - Full 360° yaw / pitch / zoom / pan perspective camera with exact 3D ray-plane tile picking (`screenToGrid3D`), 360° geological cutaway strata skirt, circadian lighting linked directly to the unified clock, and glowing 3D beacon tracking for the focused resident.
  - **Dual-Gear Unified Clock**: `1× 実時間` (literal 1 real second = 1 sim second for natural resident conversation) / `1日/分` (1440× circadian observation) / `1年/10秒` (macro urban morphogenesis) / `＋10年 自己進化` (ages the focused resident +10 years or inherits focus to their direct child with ancestor rumors).
- **Cloudflare Worker Edge APIs** (`worker/index.js`):
  - `POST /api/chronicle`: Ultra-low-frequency L3 Archaeological Excavation Notes (every 10 years, on Sovereign Collapse, or manual).
  - `POST /api/chat`: UZU L3 Focused Resident Post-Hoc Confabulation Dialogue (translates 5×5 physical world & hidden L1 somatic state into zero-jargon 1st-person lived speech; supports Worker `GEMINI_API_KEY`, optional browser BYOK Gemini key, and rich deterministic offline fallback).

## Build & Test

```bash
cargo test --release
cargo build --release --target wasm32-unknown-unknown --lib
cp target/wasm32-unknown-unknown/release/strata_core.wasm web/strata_core.wasm
node --check worker/index.js
```

## Deploy (Cloudflare Workers)

Configured via `wrangler.jsonc` (`strata-city`, static assets `./web` + Worker API `/api/*`):

```bash
npx wrangler deploy
```
