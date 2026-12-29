//! Zero-copy C-ABI / WebAssembly FFI boundary.
//! Identical FFI contract works for Browser WASM, Node.js WASM, Unity (C# P/Invoke), and Unreal (C++).

use crate::world::{
    StrataWorld, AGENT_STRIDE, COMPACT_STRUCT_STRIDE, COMPACT_TREE_STRIDE, DRAMA_STRIDE,
    FOCUS_LEN, STRUCT_STRIDE, TELEMETRY_LEN, TILE_STRIDE,
};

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
pub unsafe extern "C" fn world_step_realtime(ptr: *mut StrataWorld, dt_sim_sec: f64, dt_real_sec: f64) {
    if let Some(w) = ptr.as_mut() {
        w.step_realtime(dt_sim_sec, dt_real_sec);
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

#[no_mangle]
pub unsafe extern "C" fn world_focus_nearest(ptr: *mut StrataWorld, gx: f32, gy: f32) -> u32 {
    if let Some(w) = ptr.as_mut() {
        let id = w.focus_nearest(gx, gy);
        w.sync_render_buffers();
        id
    } else {
        0
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_focus_pick_interesting(ptr: *mut StrataWorld) -> u32 {
    if let Some(w) = ptr.as_mut() {
        let id = w.focus_pick_interesting();
        w.sync_render_buffers();
        id
    } else {
        0
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_focus_clear(ptr: *mut StrataWorld) {
    if let Some(w) = ptr.as_mut() {
        w.focus_clear();
        w.sync_render_buffers();
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_focus_ptr(ptr: *const StrataWorld) -> *const f64 {
    ptr.as_ref().map(|w| w.focus_packed.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_focus_len() -> u32 {
    FOCUS_LEN as u32
}

#[no_mangle]
pub unsafe extern "C" fn world_focus_receive_voice(
    ptr: *mut StrataWorld,
    valence: f32,
    arousal: f32,
    scent_delta: f32,
    fear_delta: f32,
) -> u32 {
    if let Some(w) = ptr.as_mut() {
        w.focus_receive_voice(valence, arousal, scent_delta, fear_delta)
    } else {
        1
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_focus_clear_events(ptr: *mut StrataWorld) {
    if let Some(w) = ptr.as_mut() {
        w.focus_clear_recent_events();
    }
}

#[no_mangle]
pub extern "C" fn world_struct_stride() -> u32 {
    STRUCT_STRIDE as u32
}

#[no_mangle]
pub unsafe extern "C" fn world_snapshot_save(ptr: *mut StrataWorld) -> u32 {
    if let Some(w) = ptr.as_mut() {
        w.snapshot_buf = w.save_snapshot();
        w.snapshot_buf.len() as u32
    } else {
        0
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_snapshot_ptr(ptr: *const StrataWorld) -> *const u8 {
    ptr.as_ref().map(|w| w.snapshot_buf.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_snapshot_alloc(ptr: *mut StrataWorld, len: u32) -> *mut u8 {
    if let Some(w) = ptr.as_mut() {
        let sz = (len as usize).min(16 * 1024 * 1024);
        w.snapshot_buf.resize(sz, 0);
        w.snapshot_buf.as_mut_ptr()
    } else {
        core::ptr::null_mut()
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_snapshot_load(ptr: *mut StrataWorld, len: u32) -> u32 {
    if let Some(w) = ptr.as_mut() {
        let sz = len as usize;
        if sz > w.snapshot_buf.len() {
            return 3;
        }
        match StrataWorld::load_snapshot(&w.snapshot_buf[..sz]) {
            Ok(mut loaded) => {
                loaded.snapshot_buf.clear();
                *w = loaded;
                0
            }
            Err(code) => code,
        }
    } else {
        1
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_struct_compact_ptr(ptr: *const StrataWorld) -> *const f32 {
    ptr.as_ref().map(|w| w.struct_compact.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_struct_compact_count(ptr: *const StrataWorld) -> u32 {
    ptr.as_ref().map(|w| w.struct_compact_count as u32).unwrap_or(0)
}

#[no_mangle]
pub extern "C" fn world_struct_compact_stride() -> u32 {
    COMPACT_STRUCT_STRIDE as u32
}

#[no_mangle]
pub unsafe extern "C" fn world_tree_compact_ptr(ptr: *const StrataWorld) -> *const f32 {
    ptr.as_ref().map(|w| w.tree_compact.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_tree_compact_count(ptr: *const StrataWorld) -> u32 {
    ptr.as_ref().map(|w| w.tree_compact_count as u32).unwrap_or(0)
}

#[no_mangle]
pub extern "C" fn world_tree_compact_stride() -> u32 {
    COMPACT_TREE_STRIDE as u32
}

#[no_mangle]
pub unsafe extern "C" fn world_drama_ptr(ptr: *const StrataWorld) -> *const f32 {
    ptr.as_ref().map(|w| w.drama_packed.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_drama_count(ptr: *const StrataWorld) -> u32 {
    ptr.as_ref().map(|w| w.drama_count as u32).unwrap_or(0)
}

#[no_mangle]
pub extern "C" fn world_drama_stride() -> u32 {
    DRAMA_STRIDE as u32
}

#[no_mangle]
pub unsafe extern "C" fn world_focus_by_id(ptr: *mut StrataWorld, agent_id: u32) -> u32 {
    if let Some(w) = ptr.as_mut() {
        let id = w.focus_by_id(agent_id);
        w.sync_render_buffers();
        id
    } else {
        0
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_agent_pos_by_id(ptr: *mut StrataWorld, agent_id: u32) -> *const f32 {
    if let Some(w) = ptr.as_mut() {
        w.lookup_agent_pos(agent_id)
    } else {
        core::ptr::null()
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_role_counts_ptr(ptr: *const StrataWorld) -> *const u32 {
    ptr.as_ref().map(|w| w.role_counts.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub extern "C" fn world_role_count() -> u32 {
    crate::world::ROLE_COUNT as u32
}

#[no_mangle]
pub unsafe extern "C" fn world_query_roster(
    ptr: *mut StrataWorld,
    role_filter: i32,
    age_filter: i32,
    sex_filter: i32,
    cond_filter: i32,
    id_query: u32,
    offset: u32,
) -> u32 {
    if let Some(w) = ptr.as_mut() {
        w.query_roster(role_filter, age_filter, sex_filter, cond_filter, id_query, offset)
    } else {
        0
    }
}

#[no_mangle]
pub unsafe extern "C" fn world_roster_ptr(ptr: *const StrataWorld) -> *const f32 {
    ptr.as_ref().map(|w| w.roster_packed.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub extern "C" fn world_roster_stride() -> u32 {
    crate::world::ROSTER_STRIDE as u32
}

#[no_mangle]
pub unsafe extern "C" fn world_roster_total(ptr: *const StrataWorld) -> u32 {
    ptr.as_ref().map(|w| w.roster_total_matched).unwrap_or(0)
}

#[no_mangle]
pub unsafe extern "C" fn world_overheard_ptr(ptr: *const StrataWorld) -> *const f64 {
    ptr.as_ref().map(|w| w.overheard_packed.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub extern "C" fn world_overheard_len() -> u32 {
    crate::world::OVERHEARD_LEN as u32
}

#[no_mangle]
pub unsafe extern "C" fn world_focus_memorials_ptr(ptr: *const StrataWorld) -> *const f64 {
    ptr.as_ref().map(|w| w.focus_memorial_packed.as_ptr()).unwrap_or(core::ptr::null())
}

#[no_mangle]
pub unsafe extern "C" fn world_focus_memorials_count(ptr: *const StrataWorld) -> u32 {
    ptr.as_ref().map(|w| w.focus_memorial_len as u32).unwrap_or(0)
}

#[no_mangle]
pub extern "C" fn world_focus_memorial_stride() -> u32 {
    crate::world::MEMORIAL_STRIDE as u32
}
