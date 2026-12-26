//! Zero-copy C-ABI / WebAssembly FFI boundary.
//! Identical FFI contract works for Browser WASM, Node.js WASM, Unity (C# P/Invoke), and Unreal (C++).

use crate::world::{StrataWorld, AGENT_STRIDE, STRUCT_STRIDE, TELEMETRY_LEN, TILE_STRIDE};

#[no_mangle]
pub extern "C" fn world_create(seed: u32, grid_size: u32) -> *mut StrataWorld {
    let boxed = Box::new(StrataWorld::new(seed, grid_size as usize));
    Box::into_raw(boxed)
}

#[no_mangle]
pub unsafe extern "C" fn world_destroy(ptr: *mut StrataWorld) {
    if !ptr.is_null() {
        drop(Box::from_raw(ptr));
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_step_n(ptr: *mut StrataWorld, steps: u32) {
    if let Some(w) = ptr.as_mut() {
        w.step_n(steps);
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_fast_forward_years(ptr: *mut StrataWorld, years: u32) {
    if let Some(w) = ptr.as_mut() {
        w.fast_forward_years(years);
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_intervene(ptr: *mut StrataWorld, tool_id: u32, gx: u32, gy: u32) -> u32 {
    if let Some(w) = ptr.as_mut() {
        let res = w.apply_minimal_intervention(tool_id, gx as usize, gy as usize);
        w.sync_render_buffers();
        res as u32
    } else {
        3
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_grid_size(ptr: *const StrataWorld) -> u32 {
    ptr.as_ref().map(|w| w.n as u32).unwrap_or(0)
}

#[no_mangle]
pub unsafe extern "C" fn world_agent_count(ptr: *const StrataWorld) -> u32 {
    ptr.as_ref().map(|w| w.agents.len() as u32).unwrap_or(0)
}

#[no_mangle]
pub unsafe extern "C" fn world_tile_packed_ptr(ptr: *const StrataWorld) -> *const f32 {
    ptr.as_ref().map(|w| w.tile_packed.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_tile_packed_len(ptr: *const StrataWorld) -> u32 {
    ptr.as_ref().map(|w| (w.cells * TILE_STRIDE) as u32).unwrap_or(0)
}

#[no_mangle]
pub unsafe extern "C" fn world_struct_packed_ptr(ptr: *const StrataWorld) -> *const f32 {
    ptr.as_ref().map(|w| w.struct_packed.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_struct_packed_len(ptr: *const StrataWorld) -> u32 {
    ptr.as_ref().map(|w| (w.cells * STRUCT_STRIDE) as u32).unwrap_or(0)
}

#[no_mangle]
pub unsafe extern "C" fn world_agent_packed_ptr(ptr: *const StrataWorld) -> *const f32 {
    ptr.as_ref().map(|w| w.agent_packed.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_agent_stride() -> u32 {
    AGENT_STRIDE as u32
}

#[no_mangle]
pub unsafe extern "C" fn world_telemetry_ptr(ptr: *const StrataWorld) -> *const f64 {
    ptr.as_ref().map(|w| w.telemetry_packed.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_telemetry_len() -> u32 {
    TELEMETRY_LEN as u32
}

#[no_mangle]
pub unsafe extern "C" fn world_srp_axes_ptr(ptr: *const StrataWorld) -> *const f32 {
    ptr.as_ref().map(|w| w.srp.axes.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_inspect_tile(ptr: *mut StrataWorld, gx: u32, gy: u32) -> *const f64 {
    if let Some(w) = ptr.as_mut() {
        w.inspect_tile(gx as usize, gy as usize);
        w.inspect_packed.as_ptr()
    } else {
        core::ptr::null()
    }
}
