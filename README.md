# STRATA — Autonomous Morphogenetic Riverbed City Engine (Rust / WASM)

**STRATA** is a zero-dependency, deterministic Rust/WASM simulation core and WebGL2 hardware-instanced quarter-view viewer built on **Riverbed Theory v2** and **SRP v6.0 (Epoch-Canonical Fixed-Point DeltaNet)**.

There is **no mayor, no zoning tool, no happiness bar, and no hardcoded building types**. Urban morphology, multi-tile structural bonding, river bridges, buried geological strata, ecological speciation (`g_scar` sign-flip), and unstoppable Sovereign Catastrophes emerge strictly from non-verbal physical dynamics.

---

## Architecture

```text
crates/strata-core/   (Zero-dependency Pure Rust: rlib + cdylib)
  ├── rng.rs          Mulberry32 split deterministic streams + exact discrete OU
  ├── srp.rs          SRP v6.0 Epoch-Canonical Fixed-Point Integer DeltaNet (i64, B=16, H=64, OOV 0-bit)
  ├── guard.rs        Markspace BoundaryGuard (P40 monotonic lockout, P42 atomicity, Welford monitor)
  ├── world.rs        128x128 (16,384 tiles) x 2,048 citizens SoA core + Flow-Lenia + Biomaker CA
  └── wasm_ffi.rs     Zero-copy C-ABI / WASM linear-memory FFI (Browser / Unity / Unreal portable)

web/
  ├── strata_core.wasm  Compiled release WebAssembly binary (~40-60 KB)
  └── index.html        Zero-copy WebGL2 Hardware-Instanced Isometric Quarter-View Viewer (60 FPS)
```

## Quick Commands

```bash
# 1. Run full Rust deterministic & invariant verification suite
cargo test --release

# 2. Run 128x128 (16,384 tiles) x 2,048 citizens native benchmark
cargo run --release --bin strata-bench

# 3. Build release WebAssembly binary
cargo build --release --target wasm32-unknown-unknown --lib
cp target/wasm32-unknown-unknown/release/strata_core.wasm web/strata_core.wasm
```

## Commercial Scaling Boundary (Unity / Unreal / WebGPU)

`crates/strata-core/src/wasm_ffi.rs` exposes a flat C-ABI (`#[no_mangle] pub extern "C"`) over contiguous `f32`/`f64` Structure-of-Arrays buffers (`tile_packed`, `struct_packed`, `agent_packed`, `telemetry_packed`). Swapping the browser WebGL2 viewer for Unity HDRP/URP, Unreal Engine 5, or WebGPU requires **zero changes to `strata-core`**.
