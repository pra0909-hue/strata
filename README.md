# STRATA — Autonomous 128×128 Morphogenetic Riverbed City (v0.4)

STRATA is a hands-free, self-evolving urban morphogenesis simulator grounded in **Riverbed Theory (L0–L3, UZU, SRP v6.0)** with **zero mayor, zero zoning, and zero hardcoded building types**.

## Architecture

- **Zero-dependency Rust/WASM Core** (`crates/strata-core`, compiled to `web/strata_core.wasm`, ~105 KB):
  - `srp.rs`: **SRP v6.0 Epoch-Canonical Fixed-Point `i64` DeltaNet** (`B=16`, `H=64`, bit-exact shuffle invariance, 0-bit OOV isolation).
  - `guard.rs`: **Markspace `RiverbedBoundaryGuard`** (P40 monotonic sovereign catastrophe lockout, P42 atomicity, Welford anomaly monitor).
  - `world.rs`: `128×128` SoA grid with **Flow-Lenia `f64` exact matter conservation** (`~10⁻¹⁰` error), **Biomaker-CA** structural bonding/bridging/vascular transport, **v0.3 Spatial Topology Emergence** (Enclosed Courtyards, Express Corridors, Vertical Megastructures, Organic Street Preservation), and zero-copy packed GPU buffers.
- **True 3D Free-Orbit WebGL2 Renderer** (`web/index.html`):
  - Full 360° yaw / pitch / zoom / pan perspective camera with exact 3D ray-plane tile picking (`screenToGrid3D`), presets (`クォーター` / `低空スカイライン` / `地層断面` / `自動周回`), 360° geological cutaway strata skirt, circadian lighting, and procedural Web Audio soundscape.
- **Ultra-Low-Frequency L3 Archaeological Chronicle** (`worker/index.js` + `POST /api/chronicle`):
  - Triggers once every 10 simulation years, on Sovereign Collapse, or manually via `年代記を発掘`.
  - Compresses world telemetry into a compact `EraDigest` JSON and generates zero-jargon post-hoc archaeological field notes and folkloric rumors (Gemini-backed when `GEMINI_API_KEY` is configured on Cloudflare Workers, with a deterministic state-driven fallback).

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
