import { T, F, M, ROLE_COUNT, ROSTER_STRIDE, OVERHEARD_LEN, MEMORIAL_STRIDE, R, OH } from "./protocol.js?v=292";
import {
  escHtml,
  formatDayClock,
  describeWeather,
  weatherEmoji,
  describeRole,
  describeBondKind,
  describeDialect,
  getFocusSex,
  describeAgeCohort,
  describeGoalKind,
  describePlace,
  describeMoodTag,
  describeMealKind
} from "./describe.js?v=292";
import { ROLE_META, OverhearScheduler } from "./voice.js?v=292";
import { StrataVault, base64ToBytes } from "./vault.js?v=292";
import { StrataArchiveTracker } from "./archive.js?v=292";
import { ArchaeologicalChronicleL3 } from "./chronicle.js?v=292";
import { ResidentDialogueUZU } from "./dialogue.js?v=292";
import { StrataSoundscape } from "./audio.js?v=292";
import { StrataRenderer } from "./renderer.js?v=292";

async function loadStrataWasm() {
  const inline = typeof window !== 'undefined' ? String(window.__STRATA_WASM_BASE64__ || '') : '';
  let bytes;
  if (inline && !inline.startsWith('__STRATA')) {
    bytes = base64ToBytes(inline);
  } else {
    const resp = await fetch('./strata_core.wasm?v=292');
    if (!resp.ok) throw new Error(`strata_core.wasm HTTP ${resp.status}`);
    bytes = new Uint8Array(await resp.arrayBuffer());
  }
  const { instance } = await WebAssembly.instantiate(bytes, {});
  return instance.exports;
}

function isHostedWorkerEnv() {
  const b64 = typeof window !== 'undefined' ? String(window.__STRATA_WASM_BASE64__ || '__STRATA') : '__STRATA';
  return (location.protocol === 'http:' || location.protocol === 'https:') && b64.startsWith('__STRATA');
}

async function boot() {
  const bootStatus = document.getElementById('bootStatus');
  const wasm = await loadStrataWasm();
  const sound = new StrataSoundscape();
  const vault = new StrataVault();
  const archive = new StrataArchiveTracker();
  const chronicle = new ArchaeologicalChronicleL3();
  const residentChat = new ResidentDialogueUZU(archive);

  const GRID_N = 128;
  const STRUCT_STRIDE = wasm.world_struct_stride ? wasm.world_struct_stride() : 16;
  const AGENT_STRIDE = wasm.world_agent_stride ? wasm.world_agent_stride() : 8;
  const STRUCT_COMPACT_STRIDE = wasm.world_struct_compact_stride ? wasm.world_struct_compact_stride() : 20;
  const TREE_COMPACT_STRIDE = wasm.world_tree_compact_stride ? wasm.world_tree_compact_stride() : 8;
  const DRAMA_STRIDE = wasm.world_drama_stride ? wasm.world_drama_stride() : 5;
  const FOCUS_LEN = wasm.world_focus_len();

  let toastTimer = null;
  function showToast(msg, ms = 3200) {
    const el = document.getElementById('toastBanner');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('visible'), ms);
  }

  let currentSeed = 4201;
  let worldPtr = wasm.world_create(currentSeed, GRID_N);
  let focusActive = false;

  async function runChunkedTicks(totalTicks, label) {
    const chunk = 48;
    let done = 0;
    while (done < totalTicks) {
      const n = Math.min(chunk, totalTicks - done);
      wasm.world_step_n(worldPtr, n);
      done += n;
      if (label) bootStatus.textContent = `${label} (${Math.round(done / totalTicks * 100)}%)`;
      await new Promise(r => setTimeout(r, 0));
    }
  }

  function readSnapshotBytes() {
    const len = wasm.world_snapshot_save(worldPtr);
    if (!len) return null;
    const ptr = wasm.world_snapshot_ptr(worldPtr);
    return new Uint8Array(wasm.memory.buffer, ptr, len).slice();
  }

  function loadSnapshotBytes(u8) {
    if (!u8 || !u8.length) return 1;
    const dstPtr = wasm.world_snapshot_alloc(worldPtr, u8.length);
    if (!dstPtr) return 2;
    new Uint8Array(wasm.memory.buffer, dstPtr, u8.length).set(u8);
    return wasm.world_snapshot_load(worldPtr, u8.length);
  }

  const overhear = new OverhearScheduler();
  let autoSpeechEnabled = true;
  let overhearEnabled = true;
  let lastTickerKey = '';
  const ROSTER_PAGE_SIZE = 80;
  let rosterOffset = 0;
  let rosterLastRefreshMs = 0;
  let rosterHovered = false;

  function getTelemetry() {
    return new Float64Array(wasm.memory.buffer, wasm.world_telemetry_ptr(worldPtr), wasm.world_telemetry_len());
  }
  function getFocus() {
    return new Float64Array(wasm.memory.buffer, wasm.world_focus_ptr(worldPtr), FOCUS_LEN);
  }
  function getRoleCounts() {
    if (!wasm.world_role_counts_ptr) return new Uint32Array(ROLE_COUNT);
    const len = wasm.world_role_count ? wasm.world_role_count() : ROLE_COUNT;
    return new Uint32Array(wasm.memory.buffer, wasm.world_role_counts_ptr(worldPtr), len);
  }
  function getOverheard() {
    if (!wasm.world_overheard_ptr) return null;
    const len = wasm.world_overheard_len ? wasm.world_overheard_len() : OVERHEARD_LEN;
    return new Float64Array(wasm.memory.buffer, wasm.world_overheard_ptr(worldPtr), len);
  }
  function getFocusMemorials() {
    if (!wasm.world_focus_memorials_ptr || !wasm.world_focus_memorials_count) return [];
    const cnt = wasm.world_focus_memorials_count(worldPtr);
    if (!cnt) return [];
    const stride = wasm.world_focus_memorial_stride ? wasm.world_focus_memorial_stride() : MEMORIAL_STRIDE;
    const view = new Float64Array(wasm.memory.buffer, wasm.world_focus_memorials_ptr(worldPtr), cnt * stride);
    const out = [];
    for (let i = 0; i < cnt; i++) {
      const o = i * stride;
      const seq = Math.floor(view[o + M.SEQ] || 0);
      if (seq <= 0) continue;
      out.push({
        seq,
        id: Math.floor(view[o + M.ID] || 0),
        sex: Math.floor(view[o + M.SEX] || 0),
        role: Math.floor(view[o + M.ROLE] || 0),
        gen: Math.floor(view[o + M.GEN] || 1),
        birthYear: Math.floor(view[o + M.BIRTH_YEAR] || 1),
        deathYear: Math.floor(view[o + M.DEATH_YEAR] || 1),
        age: Number(view[o + M.AGE] || 0),
        cause: Math.floor(view[o + M.CAUSE] || 1),
        builds: Math.floor(view[o + M.BUILDS] || 0),
        collapses: Math.floor(view[o + M.COLLAPSES] || 0),
        place: Math.floor(view[o + M.PLACE] || 0),
        heirId: Math.floor(view[o + M.HEIR_ID] || 0),
        heirRel: Math.floor(view[o + M.HEIR_REL] || 0)
      });
    }
    return out;
  }

  function buildMetaSnapshot() {
    const t = getTelemetry();
    const f = getFocus();
    return {
      seed: currentSeed,
      year: Math.floor(t[T.YEAR]),
      pop: Math.floor(t[T.POP]),
      structs: Math.floor(t[T.STRUCTS]),
      megas: Math.floor(t[T.MEGASTRUCTURES] || 0),
      weather_label: describeWeather(Math.floor(t[T.WEATHER_KIND] || 0)),
      focusActive: focusActive && f[F.ACTIVE] > 0.5,
      chronicle: chronicle.exportState(),
      archive: archive.exportState(),
      chat: residentChat.exportState()
    };
  }

  function applyLoadedMeta(meta) {
    if (!meta) return;
    currentSeed = meta.seed || currentSeed;
    chronicle.importState(meta.chronicle);
    archive.importState(meta.archive, getTelemetry()[32] || 0);
    residentChat.importState(meta.chat);
    focusActive = Boolean(meta.focusActive && getFocus()[0] > 0.5);
  }

  // Boot Priority: 1) ?world=<id>, 2) ?seed=&y=, 3) IndexedDB autosave (+ catch-up), 4) Fresh seed 4201
  let restoredMsg = '';
  let booted = false;
  const urlParams = new URLSearchParams(location.search);
  const qWorld = (urlParams.get('world') || '').trim();
  const qSeed = Number(urlParams.get('seed'));
  const qYear = Number(urlParams.get('y'));

  if (qWorld && /^[a-z0-9]{6,16}$/.test(qWorld) && isHostedWorkerEnv()) {
    bootStatus.textContent = `クラウド世界 #${qWorld} を読み込み中...`;
    try {
      const cw = await vault.fetchCloudWorld(qWorld);
      if (loadSnapshotBytes(cw.snapshot) === 0) {
        applyLoadedMeta(cw.meta);
        restoredMsg = `クラウド世界復元: ${cw.title || qWorld} (SEED ${currentSeed})`;
        booted = true;
      } else {
        restoredMsg = `クラウド世界 #${qWorld} の復元形式が無効なため通常起動します`;
      }
    } catch (_) {
      restoredMsg = `クラウド世界 #${qWorld} が見つからないため通常起動します`;
    }
  }

  if (!booted && Number.isFinite(qSeed) && qSeed >= 1 && qSeed <= 9999999 && urlParams.has('seed')) {
    currentSeed = Math.floor(qSeed);
    wasm.world_destroy(worldPtr);
    worldPtr = wasm.world_create(currentSeed, GRID_N);
    const targetY = Math.max(4, Math.min(80, Number.isFinite(qYear) && qYear > 0 ? Math.floor(qYear) : 5));
    await runChunkedTicks(targetY * 4 * 60, `共有URLシード ${currentSeed} を第${targetY}年まで復元中`);
    restoredMsg = `共有世界 SEED ${currentSeed}（Y${String(targetY).padStart(3,'0')}）を読み込みました`;
    booted = true;
  }

  if (!booted) {
    bootStatus.textContent = 'Checking local vault snapshot...';
    const saved = await vault.load('autosave');
    if (saved && saved.snapshot && loadSnapshotBytes(saved.snapshot) === 0) {
      currentSeed = saved.rec.seed || currentSeed;
      applyLoadedMeta(saved.rec.meta);
      const elapsedSec = Math.max(0, Math.floor((Date.now() - (saved.rec.savedAtMs || Date.now())) / 1000));
      if (elapsedSec >= 15) {
        const catchupSec = Math.min(86400, elapsedSec);
        const slices = Math.min(20, Math.max(1, Math.ceil(catchupSec / 3600)));
        const dt = catchupSec / slices;
        bootStatus.textContent = `離席中の歴史（+${catchupSec}秒）を進行中...`;
        for (let i = 0; i < slices; i++) wasm.world_step_realtime(worldPtr, dt, 0.25);
        const mins = Math.floor(catchupSec / 60);
        restoredMsg = restoredMsg || `自動復元: SEED ${currentSeed} · 離席中の ${mins >= 1 ? `${mins}分` : `${catchupSec}秒`} が経過`;
      } else {
        restoredMsg = restoredMsg || `前回の世界を復元: SEED ${currentSeed} (Y${String(Math.floor(getTelemetry()[0])).padStart(3,'0')})`;
      }
      booted = true;
    }
  }

  if (!booted) {
    await runChunkedTicks(4 * 4 * 60, 'Warming up 128×128 Living World Core');
  }
  document.getElementById('seedTag').textContent = `SEED ${currentSeed}`;

  const glCanvas = document.getElementById('glCanvas');
  const hudCanvas = document.getElementById('hudCanvas');
  const renderer = new StrataRenderer(glCanvas, hudCanvas, GRID_N, {
    structStride: STRUCT_STRIDE,
    agentStride: AGENT_STRIDE,
    structCompactStride: STRUCT_COMPACT_STRIDE,
    treeCompactStride: TREE_COMPACT_STRIDE,
    dramaStride: DRAMA_STRIDE
  });
  window.addEventListener('resize', () => renderer.resize());

  const cam = {
    yaw: 0.785, targetYaw: 0.785,
    pitch: 0.56, targetPitch: 0.56,
    dist: 120, targetDist: 120,
    tx: 0, tz: 0, targetTx: 0, targetTz: 0,
    autoOrbit: false,
    leftDragOrbit: true,
    viewProj: new Float32Array(16),
    invViewProj: null,
    eye: [80, 70, 80]
  };

  let lens = 0, lightMode = 0, activeTool = 0, paused = false, jumping = false, showDrama = true;
  let timeGear = 'year10s';
  let sliceMax = GRID_N;
  let selectedTile = null;

  function uploadBuffers() {
    renderer.uploadFromWasm(wasm, worldPtr);
  }

  function setTimeGear(gear) {
    timeGear = gear;
    document.querySelectorAll('.gear-btn').forEach(b => b.classList.toggle('active', b.dataset.gear === gear));
  }

  const drawer = document.getElementById('drawer');
  const dToggle = document.getElementById('drawerToggle');

  function setDrawerTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
    document.getElementById('panelResident').classList.toggle('active', tabName === 'resident');
    const rosterPanel = document.getElementById('panelRoster');
    if (rosterPanel) rosterPanel.classList.toggle('active', tabName === 'roster');
    document.getElementById('panelArch').classList.toggle('active', tabName === 'arch');
    document.getElementById('panelArchive').classList.toggle('active', tabName === 'archive');
    drawer.classList.remove('collapsed');
    dToggle.textContent = '観測・対話・保存 ▾';
    if (tabName === 'roster') {
      refreshRoster(true);
    } else if (tabName === 'archive') {
      archive.renderAll(getTelemetry()[T.DIALECT_DIV] || 0);
      refreshSlotList();
      refreshCloudGallery();
    }
  }

  function updateOverhearTicker(ohb, canListen) {
    const el = document.getElementById('overhearTicker');
    if (!el) return;
    let key = '';
    let text = '';
    let modeClass = '';
    if (!autoSpeechEnabled && !overhearEnabled) {
      key = 'off';
      text = '💭 自発発話・👂 立ち聞き: OFF';
    } else if (jumping || timeGear === 'year10s') {
      key = 'paused_fast';
      text = '💭 自発発話・立ち聞き: 高速進化中は一時休止（1× / 1日/分で再開）';
    } else if (canListen && ohb) {
      const m = ohb.mode || 'overhear';
      key = `${m}:${ohb.aId}:${ohb.bId}:${ohb.startMs}:${ohb.showB ? 1 : 0}`;
      if (m === 'solo') {
        text = `💭 [${ohb.topicLabel}] ${ohb.aLabel}「${ohb.aLine}」`;
        modeClass = 'solo';
      } else if (m === 'direct') {
        text = ohb.showB
          ? `💬 [${ohb.topicLabel}/${ohb.relationLabel}] ${ohb.aLabel}「${ohb.aLine}」 ⇄ ${ohb.bLabel}「${ohb.bLine}」`
          : `💬 [${ohb.topicLabel}/${ohb.relationLabel}] ${ohb.aLabel}「${ohb.aLine}」`;
        modeClass = 'direct';
      } else {
        text = ohb.showB
          ? `👂 [${ohb.topicLabel}] ${ohb.aLabel}「${ohb.aLine}」 ⇄ ${ohb.bLabel}「${ohb.bLine}」`
          : `👂 [${ohb.topicLabel}] ${ohb.aLabel}「${ohb.aLine}」`;
        modeClass = 'active';
      }
    } else {
      key = 'quiet';
      text = autoSpeechEnabled ? '💭 静かに歩いている…（出来事・すれ違い待ち）' : '👂 周囲の路地は静か…';
    }
    if (key !== lastTickerKey) {
      lastTickerKey = key;
      el.textContent = text;
      el.classList.toggle('active', modeClass === 'active');
      el.classList.toggle('solo', modeClass === 'solo');
      el.classList.toggle('direct', modeClass === 'direct');
    }
  }

  function refreshRoster(force = false) {
    const listEl = document.getElementById('rosterList');
    const barsEl = document.getElementById('rosterRoleBars');
    if (!listEl || !barsEl) return;
    const now = performance.now();
    if (!force && (rosterHovered || now - rosterLastRefreshMs < 1500)) return;
    rosterLastRefreshMs = now;

    const roleSel = document.getElementById('rosterRoleSelect');
    const ageSel = document.getElementById('rosterAgeSelect');
    const sexSel = document.getElementById('rosterSexSelect');
    const condSel = document.getElementById('rosterCondSelect');
    const searchEl = document.getElementById('rosterSearchInput');

    const roleFilter = roleSel ? Number(roleSel.value) : -1;
    const ageFilter = ageSel ? Number(ageSel.value) : -1;
    const sexFilter = sexSel ? Number(sexSel.value) : -1;
    const condFilter = condSel ? Number(condSel.value) : 0;
    const digits = searchEl ? searchEl.value.replace(/\D/g, '').slice(0, 9) : '';
    const idQuery = digits ? Number(digits) : 0;

    const counts = getRoleCounts();
    let maxRoleCount = 1;
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] > maxRoleCount) maxRoleCount = counts[i];
    }
    barsEl.innerHTML = ROLE_META.map(meta => {
      const cnt = counts[meta.id] || 0;
      const pct = Math.max(cnt > 0 ? 4 : 0, Math.round((cnt / maxRoleCount) * 100));
      const act = roleFilter === meta.id ? ' active' : '';
      return `<button type="button" class="roster-bar-btn${act}" data-role="${meta.id}">
        <span class="roster-bar-dot" style="background:${meta.color};"></span>
        <span class="roster-bar-label">${escHtml(meta.label)}</span>
        <span class="roster-bar-track"><span class="roster-bar-fill" style="width:${pct}%;background:${meta.color};"></span></span>
        <span class="roster-bar-num">${cnt}</span>
      </button>`;
    }).join('');
    barsEl.querySelectorAll('.roster-bar-btn').forEach(btn => btn.addEventListener('click', () => {
      if (!roleSel) return;
      const rid = Number(btn.dataset.role);
      roleSel.value = Number(roleSel.value) === rid ? '-1' : String(rid);
      rosterOffset = 0;
      refreshRoster(true);
    }));

    if (!wasm.world_query_roster || !wasm.world_roster_ptr || !wasm.world_roster_total) {
      listEl.innerHTML = '<div class="hint">名簿モジュールが利用できません。</div>';
      return;
    }

    let rowCount = wasm.world_query_roster(worldPtr, roleFilter, ageFilter, sexFilter, condFilter, idQuery, rosterOffset);
    const total = wasm.world_roster_total(worldPtr);
    if (rosterOffset >= total && total > 0) {
      rosterOffset = Math.floor((total - 1) / ROSTER_PAGE_SIZE) * ROSTER_PAGE_SIZE;
      rowCount = wasm.world_query_roster(worldPtr, roleFilter, ageFilter, sexFilter, condFilter, idQuery, rosterOffset);
    }

    const popTotal = Math.floor(getTelemetry()[T.POP]);
    const badgeEl = document.getElementById('rosterCountBadge');
    if (badgeEl) badgeEl.textContent = `${total} / ${popTotal}人`;
    const curPage = Math.floor(rosterOffset / ROSTER_PAGE_SIZE) + 1;
    const totalPages = Math.max(1, Math.ceil(total / ROSTER_PAGE_SIZE));
    const pageEl = document.getElementById('rosterPageLabel');
    if (pageEl) pageEl.textContent = `${curPage} / ${totalPages}`;
    const prevBtn = document.getElementById('btnRosterPrev');
    const nextBtn = document.getElementById('btnRosterNext');
    if (prevBtn) prevBtn.disabled = rosterOffset <= 0;
    if (nextBtn) nextBtn.disabled = rosterOffset + ROSTER_PAGE_SIZE >= total;

    if (rowCount === 0) {
      listEl.innerHTML = '<div class="hint">条件に一致する住民はいません。</div>';
      return;
    }

    const f = getFocus();
    const focusedId = focusActive && f[F.ACTIVE] > 0.5 ? Math.floor(f[F.ID]) : 0;
    const view = new Float32Array(wasm.memory.buffer, wasm.world_roster_ptr(worldPtr), rowCount * ROSTER_STRIDE);
    const rowsHtml = [];
    for (let i = 0; i < rowCount; i++) {
      const o = i * ROSTER_STRIDE;
      const id = Math.floor(view[o + R.ID]);
      const age = Math.floor(view[o + R.AGE]);
      const sexLabel = view[o + R.SEX] >= 0.5 ? '♂' : '♀';
      const roleIdx = Math.floor(view[o + R.ROLE]);
      const meta = ROLE_META[roleIdx] || ROLE_META[0];
      const health = Math.floor(view[o + R.HEALTH]);
      const satiety = view[o + R.SATIETY];
      const builds = Math.floor(view[o + R.BUILDS]);
      const partnerId = Math.floor(view[o + R.PARTNER_ID]);
      const bondLabel = describeBondKind(Math.floor(view[o + R.BOND_KIND]));
      const badges = [];
      if (health === 1 || health === 2) badges.push(`<span class="r-badge sick">${health === 2 ? '高熱' : '悪寒'}</span>`);
      if (satiety < 0.35) badges.push('<span class="r-badge hungry">空腹</span>');
      if (partnerId > 0) badges.push(`<span class="r-badge bond">${escHtml(bondLabel || '縁')}</span>`);
      const cls = focusedId === id ? 'roster-row focused' : 'roster-row';
      rowsHtml.push(`<button type="button" class="${cls}" data-agent-id="${id}">
        <span class="roster-row-main">
          <span class="roster-row-top">
            <span>#${id}</span>
            <span>${age}歳${sexLabel}</span>
            <span class="roster-role-pill" style="border-color:${meta.color};color:${meta.color};">${escHtml(meta.label)}</span>
          </span>
          <span class="roster-row-sub">
            <span>石積み ${builds}</span>
            ${partnerId > 0 ? `<span>縁 #${partnerId}</span>` : ''}
          </span>
        </span>
        <span class="roster-badges">${badges.join('')}</span>
      </button>`);
    }
    listEl.innerHTML = rowsHtml.join('');
    listEl.querySelectorAll('.roster-row').forEach(btn => btn.addEventListener('click', () => {
      const aid = Number(btn.dataset.agentId);
      if (aid > 0) focusResidentById(aid);
    }));
  }

  function focusResidentById(id) {
    if (!id || !wasm.world_focus_by_id) return;
    const focusedId = wasm.world_focus_by_id(worldPtr, Math.floor(id));
    if (focusedId > 0) {
      enterFocusMode(focusedId);
    } else {
      showToast('指定された住民は見つかりませんでした');
    }
  }

  function enterFocusMode(id) {
    if (!id) return;
    focusActive = true;
    overhear.reset(performance.now());
    lastTickerKey = '';
    uploadBuffers();
    const f = getFocus();
    const t = getTelemetry();
    residentChat.bindNewResident(f, t);

    setTimeGear('rt1x');
    cam.autoOrbit = false;
    document.getElementById('btnAutoOrbit').classList.remove('active');
    cam.targetTx = f[F.FX] - GRID_N * 0.5;
    cam.targetTz = f[F.FY] - GRID_N * 0.5;
    cam.targetDist = 26;
    cam.targetPitch = 0.42;

    document.getElementById('btnFocusPick').classList.add('active');
    document.getElementById('btnFocusNext').style.display = 'inline-block';
    document.getElementById('btnFocusClear').style.display = 'inline-block';
    document.getElementById('focusEmptyBox').style.display = 'none';
    document.getElementById('focusActiveWrap').style.display = 'flex';
    setDrawerTab('resident');
    updateUI();
  }

  function exitFocusMode() {
    focusActive = false;
    overhear.reset(performance.now());
    lastTickerKey = '';
    updateOverhearTicker(null, false);
    wasm.world_focus_clear(worldPtr);
    residentChat.onClear();
    const bondEl = document.getElementById('focusBondMeta');
    if (bondEl) {
      bondEl.textContent = '縁: なし';
      bondEl.dataset.partnerId = '';
      bondEl.disabled = true;
    }
    uploadBuffers();
    document.getElementById('btnFocusPick').classList.remove('active');
    document.getElementById('btnFocusNext').style.display = 'none';
    document.getElementById('btnFocusClear').style.display = 'none';
    document.getElementById('focusEmptyBox').style.display = 'flex';
    document.getElementById('focusActiveWrap').style.display = 'none';
    cam.targetDist = 115;
    cam.targetPitch = 0.56;
    updateUI();
  }

  function restoreFocusChromeIfActive() {
    const f = getFocus();
    const on = focusActive && f[F.ACTIVE] > 0.5;
    document.getElementById('btnFocusPick').classList.toggle('active', on);
    document.getElementById('btnFocusNext').style.display = on ? 'inline-block' : 'none';
    document.getElementById('btnFocusClear').style.display = on ? 'inline-block' : 'none';
    document.getElementById('focusEmptyBox').style.display = on ? 'none' : 'flex';
    document.getElementById('focusActiveWrap').style.display = on ? 'flex' : 'none';
    if (on) {
      cam.targetTx = f[F.FX] - GRID_N * 0.5;
      cam.targetTz = f[F.FY] - GRID_N * 0.5;
    }
  }

  async function doAutosave() {
    const bytes = readSnapshotBytes();
    if (!bytes) return;
    await vault.save('autosave', '自動保存', buildMetaSnapshot(), bytes);
  }

  async function refreshSlotList() {
    const el = document.getElementById('slotList');
    if (!el) return;
    const rows = await vault.listManualSlots();
    if (!rows.length) {
      el.innerHTML = '<div class="hint">保存スロットはまだありません。</div>';
      return;
    }
    el.innerHTML = rows.slice(0, 5).map(r => {
      const dt = new Date(r.savedAtMs || 0);
      const stamp = `${dt.getMonth()+1}/${dt.getDate()} ${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}`;
      return `<div class="slot-row">
        <span class="slot-meta">S${r.seed} · Y${String(r.year).padStart(3,'0')} · ${r.structs}棟 (${stamp})</span>
        <span style="display:flex;gap:3px;flex-shrink:0;">
          <button class="slot-load-btn" data-id="${escHtml(r.id)}" style="padding:2px 6px;font-size:9.5px;">復元</button>
          <button class="slot-del-btn" data-id="${escHtml(r.id)}" style="padding:2px 6px;font-size:9.5px;">削除</button>
        </span>
      </div>`;
    }).join('');
    el.querySelectorAll('.slot-load-btn').forEach(b => b.addEventListener('click', async () => {
      const loaded = await vault.load(b.dataset.id);
      if (!loaded || loadSnapshotBytes(loaded.snapshot) !== 0) { showToast('スロット復元に失敗しました'); return; }
      applyLoadedMeta(loaded.rec.meta || { seed: loaded.rec.seed });
      document.getElementById('seedTag').textContent = `SEED ${currentSeed}`;
      restoreFocusChromeIfActive();
      uploadBuffers(); updateUI();
      showToast(`スロット復元: SEED ${currentSeed} · Y${String(Math.floor(getTelemetry()[0])).padStart(3,'0')}`);
    }));
    el.querySelectorAll('.slot-del-btn').forEach(b => b.addEventListener('click', async () => {
      await vault.remove(b.dataset.id);
      refreshSlotList();
    }));
  }

  async function refreshCloudGallery() {
    const el = document.getElementById('cloudGalleryList');
    if (!el) return;
    if (!isHostedWorkerEnv()) {
      el.innerHTML = '<div class="hint">単体プレビュー版ではクラウド共有は無効です。</div>';
      return;
    }
    const qInput = document.getElementById('cloudSearchInput');
    const wSelect = document.getElementById('cloudWeatherFilter');
    const q = qInput ? qInput.value.trim() : '';
    const weather = wSelect ? wSelect.value : 'all';
    try {
      const res = await vault.listCloudWorlds(q, weather);
      if (!res.configured) {
        el.innerHTML = '<div class="hint">クラウド保管庫が未接続です。</div>';
        return;
      }
      if (!res.worlds.length) {
        el.innerHTML = q || (weather && weather !== 'all')
          ? '<div class="hint">条件に一致する世界はありません。</div>'
          : '<div class="hint">まだ公開された世界はありません。「☁ クラウド公開」で共有できます。</div>';
        return;
      }
      el.innerHTML = res.worlds.slice(0, 12).map(w => {
        const isOwner = vault.hasDeleteToken(w.id);
        return `
        <div class="cloud-row">
          <div class="cloud-meta">
            <span class="cloud-title">${escHtml(w.title || w.id)}</span>
            <span class="cloud-sub">#${escHtml(w.id)} · S${w.seed} · Y${String(w.year).padStart(3,'0')} · ${w.structs}棟 · ${escHtml(w.weather_label || '快晴')}</span>
          </div>
          <span style="display:flex;gap:3px;flex-shrink:0;">
            <button class="cloud-load-btn" data-id="${escHtml(w.id)}" style="padding:2px 6px;font-size:9.5px;">開く</button>
            <button class="cloud-copy-btn" data-id="${escHtml(w.id)}" style="padding:2px 6px;font-size:9.5px;">URL</button>
            ${isOwner
              ? `<button class="cloud-del-btn danger-btn" data-id="${escHtml(w.id)}" style="padding:2px 6px;font-size:9.5px;">削除</button>`
              : `<button class="cloud-report-btn report-btn" data-id="${escHtml(w.id)}" style="padding:2px 6px;font-size:9.5px;">通報</button>`}
          </span>
        </div>`;
      }).join('');
      el.querySelectorAll('.cloud-load-btn').forEach(b => b.addEventListener('click', async () => {
        const wid = b.dataset.id;
        try {
          const cw = await vault.fetchCloudWorld(wid);
          if (loadSnapshotBytes(cw.snapshot) !== 0) throw new Error('bad snap');
          applyLoadedMeta(cw.meta);
          document.getElementById('seedTag').textContent = `SEED ${currentSeed}`;
          restoreFocusChromeIfActive();
          uploadBuffers(); updateUI(); doAutosave();
          showToast(`クラウド世界 #${wid} を読み込みました`);
        } catch (_) {
          showToast(`クラウド世界 #${wid} の読み込みに失敗しました`);
        }
      }));
      el.querySelectorAll('.cloud-copy-btn').forEach(b => b.addEventListener('click', async () => {
        const share = `${location.origin}/?world=${b.dataset.id}`;
        const copied = await safeCopyClipboard(share);
        showToast(copied ? `公開URLコピー: ${share}` : share, 4500);
      }));
      el.querySelectorAll('.cloud-del-btn').forEach(b => b.addEventListener('click', async () => {
        const wid = b.dataset.id;
        b.disabled = true;
        try {
          await vault.deleteCloudWorld(wid);
          showToast(`クラウド世界 #${wid} を削除しました`);
          await refreshCloudGallery();
        } catch (err) {
          showToast(`削除失敗: ${err && err.message ? err.message : '通信エラー'}`);
          b.disabled = false;
        }
      }));
      el.querySelectorAll('.cloud-report-btn').forEach(b => b.addEventListener('click', async () => {
        const wid = b.dataset.id;
        b.disabled = true;
        try {
          const r = await vault.reportCloudWorld(wid);
          showToast(r.hidden ? `通報を受け付け、#${wid} を非表示にしました` : (r.duplicate ? `既に通報済みです (#${wid})` : `通報を受け付けました (${r.reports}/3)`));
          if (r.hidden) await refreshCloudGallery();
        } catch (err) {
          showToast(`通報失敗: ${err && err.message ? err.message : '通信エラー'}`);
          b.disabled = false;
        }
      }));
    } catch (_) {
      el.innerHTML = '<div class="hint">ギャラリー取得に失敗しました。</div>';
    }
  }

  async function safeCopyClipboard(text) {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') return false;
    try {
      return await Promise.race([
        navigator.clipboard.writeText(text).then(() => true).catch(() => false),
        new Promise(resolve => setTimeout(() => resolve(false), 350))
      ]);
    } catch (_) {
      return false;
    }
  }

  // Onboarding card (first-time guidance)
  const onboardCard = document.getElementById('onboardingCard');
  const onboardBtn = document.getElementById('btnDismissOnboard');
  let onboarded = false;
  try { onboarded = localStorage.getItem('strata_onboarded_v2') === '1'; } catch (_) {}
  if (onboardCard && !onboarded) onboardCard.classList.add('visible');
  if (onboardBtn && onboardCard) {
    onboardBtn.addEventListener('click', () => {
      onboardCard.classList.remove('visible');
      try { localStorage.setItem('strata_onboarded_v2', '1'); } catch (_) {}
    });
  }

  // Pointer & Multi-Touch Controls (1-finger orbit/pan, 2-finger pinch zoom & pan, double-tap focus)
  let dragMode = null, dragMoved = false, lastX = 0, lastY = 0;
  let lastTapTime = 0, lastTapX = 0, lastTapY = 0;
  let pinchDist = 0, pinchMidX = 0, pinchMidY = 0;

  glCanvas.addEventListener('contextmenu', e => e.preventDefault());
  glCanvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    dragMoved = false; lastX = e.clientX; lastY = e.clientY;
    const wantOrbit = (e.button === 2) || e.shiftKey || (e.button === 0 && cam.leftDragOrbit && activeTool === 0);
    dragMode = wantOrbit ? 'orbit' : 'pan';
    glCanvas.classList.add('dragging');
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragMode || e.pointerType === 'touch') return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    if (Math.hypot(dx, dy) > 3) dragMoved = true;
    if (dragMode === 'orbit') {
      cam.autoOrbit = false;
      document.getElementById('btnAutoOrbit').classList.remove('active');
      cam.targetYaw -= dx * 0.0065;
      cam.targetPitch = Math.max(0.14, Math.min(1.42, cam.targetPitch + dy * 0.0055));
    } else if (!focusActive) {
      const panScale = cam.dist * 0.0013;
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      cam.targetTx = Math.max(-55, Math.min(55, cam.targetTx - (dx * cy + dy * sy) * panScale));
      cam.targetTz = Math.max(-55, Math.min(55, cam.targetTz + (dx * sy - dy * cy) * panScale));
    }
    lastX = e.clientX; lastY = e.clientY;
  });
  window.addEventListener('pointerup', (e) => {
    if (!dragMode || e.pointerType === 'touch') return;
    dragMode = null; glCanvas.classList.remove('dragging');
    if (!dragMoved) handleTap(e.clientX, e.clientY);
  });

  function handleTap(sx, sy) {
    const tile = renderer.screenToGrid3D(cam, sx, sy, sliceMax);
    if (!tile) return;
    selectedTile = tile;
    if (activeTool > 0) {
      const code = wasm.world_intervene(worldPtr, activeTool, tile.x, tile.y);
      if (code === 0) sound.playPebbleChime(activeTool);
    }
    updateInspector();
  }

  glCanvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      dragMoved = false;
      lastX = e.touches[0].clientX;
      lastY = e.touches[0].clientY;
      dragMode = (cam.leftDragOrbit && activeTool === 0) ? 'orbit' : 'pan';
    } else if (e.touches.length >= 2) {
      dragMode = 'pinch';
      dragMoved = true;
      const a = e.touches[0], b = e.touches[1];
      pinchDist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
      pinchMidX = (a.clientX + b.clientX) * 0.5;
      pinchMidY = (a.clientY + b.clientY) * 0.5;
    }
  }, { passive: true });

  glCanvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1 && (dragMode === 'orbit' || dragMode === 'pan')) {
      e.preventDefault();
      const tx = e.touches[0].clientX, ty = e.touches[0].clientY;
      const dx = tx - lastX, dy = ty - lastY;
      if (Math.hypot(dx, dy) > 5) dragMoved = true;
      if (dragMode === 'orbit') {
        cam.autoOrbit = false;
        document.getElementById('btnAutoOrbit').classList.remove('active');
        cam.targetYaw -= dx * 0.0072;
        cam.targetPitch = Math.max(0.14, Math.min(1.42, cam.targetPitch + dy * 0.006));
      } else if (!focusActive) {
        const panScale = cam.dist * 0.0014;
        const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
        cam.targetTx = Math.max(-55, Math.min(55, cam.targetTx - (dx * cy + dy * sy) * panScale));
        cam.targetTz = Math.max(-55, Math.min(55, cam.targetTz + (dx * sy - dy * cy) * panScale));
      }
      lastX = tx; lastY = ty;
    } else if (e.touches.length >= 2) {
      e.preventDefault();
      const a = e.touches[0], b = e.touches[1];
      const nd = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
      const mx = (a.clientX + b.clientX) * 0.5;
      const my = (a.clientY + b.clientY) * 0.5;
      if (pinchDist > 8) {
        cam.targetDist = Math.max(12, Math.min(240, cam.targetDist * (pinchDist / Math.max(8, nd))));
      }
      if (!focusActive) {
        const dx = mx - pinchMidX, dy = my - pinchMidY;
        const panScale = cam.dist * 0.0013;
        const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
        cam.targetTx = Math.max(-55, Math.min(55, cam.targetTx - (dx * cy + dy * sy) * panScale));
        cam.targetTz = Math.max(-55, Math.min(55, cam.targetTz + (dx * sy - dy * cy) * panScale));
      }
      pinchDist = nd; pinchMidX = mx; pinchMidY = my;
    }
  }, { passive: false });

  glCanvas.addEventListener('touchend', (e) => {
    if (e.touches.length === 0) {
      if (!dragMoved && dragMode !== 'pinch') {
        const now = Date.now();
        if (now - lastTapTime < 320 && Math.hypot(lastX - lastTapX, lastY - lastTapY) < 28) {
          const tile = renderer.screenToGrid3D(cam, lastX, lastY, sliceMax);
          if (tile) enterFocusMode(wasm.world_focus_nearest(worldPtr, tile.x, tile.y));
          lastTapTime = 0;
        } else {
          handleTap(lastX, lastY);
          lastTapTime = now; lastTapX = lastX; lastTapY = lastY;
        }
      }
      dragMode = null;
    }
  });

  glCanvas.addEventListener('dblclick', (e) => {
    const tile = renderer.screenToGrid3D(cam, e.clientX, e.clientY, sliceMax);
    if (tile) enterFocusMode(wasm.world_focus_nearest(worldPtr, tile.x, tile.y));
  });
  glCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.targetDist = Math.max(12, Math.min(240, cam.targetDist * (e.deltaY < 0 ? 0.89 : 1.12)));
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'q' || e.key === 'Q') cam.targetYaw -= 0.16;
    if (e.key === 'e' || e.key === 'E') cam.targetYaw += 0.16;
    if (e.key === 'r' || e.key === 'R') {
      if (focusActive) { cam.targetYaw = 0.785; cam.targetPitch = 0.42; cam.targetDist = 26; }
      else { cam.targetYaw = 0.785; cam.targetPitch = 0.56; cam.targetDist = 120; cam.targetTx = 0; cam.targetTz = 0; }
    }
  });

  // UI bindings
  dToggle.addEventListener('click', () => {
    const c = drawer.classList.toggle('collapsed');
    dToggle.textContent = c ? '観測・対話・保存 ▴' : '観測・対話・保存 ▾';
  });
  document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => setDrawerTab(b.dataset.tab)));

  const btnDrama = document.getElementById('btnDramaToggle');
  if (btnDrama) {
    btnDrama.addEventListener('click', () => {
      showDrama = !showDrama;
      btnDrama.classList.toggle('active', showDrama);
    });
  }

  document.getElementById('btnFocusPick').addEventListener('click', () => {
    if (focusActive) { setDrawerTab('resident'); return; }
    enterFocusMode(wasm.world_focus_pick_interesting(worldPtr));
  });
  document.getElementById('btnFocusFromPanel').addEventListener('click', () => enterFocusMode(wasm.world_focus_pick_interesting(worldPtr)));
  document.getElementById('btnFocusNext').addEventListener('click', () => enterFocusMode(wasm.world_focus_pick_interesting(worldPtr)));
  document.getElementById('btnFocusClear').addEventListener('click', exitFocusMode);

  const btnAutoSpeech = document.getElementById('btnAutoSpeechToggle');
  if (btnAutoSpeech) {
    btnAutoSpeech.addEventListener('click', () => {
      autoSpeechEnabled = !autoSpeechEnabled;
      btnAutoSpeech.classList.toggle('active', autoSpeechEnabled);
      overhear.reset(performance.now());
      lastTickerKey = '';
      updateOverhearTicker(null, focusActive && !jumping && timeGear !== 'year10s');
    });
  }
  const btnOverhear = document.getElementById('btnOverhearToggle');
  if (btnOverhear) {
    btnOverhear.addEventListener('click', () => {
      overhearEnabled = !overhearEnabled;
      btnOverhear.classList.toggle('active', overhearEnabled);
      overhear.reset(performance.now());
      lastTickerKey = '';
      updateOverhearTicker(null, focusActive && !jumping && timeGear !== 'year10s');
    });
  }
  const chatLogEl = document.getElementById('chatLog');
  if (chatLogEl) {
    chatLogEl.addEventListener('click', (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('.neighbor-jump-link') : null;
      if (!btn) return;
      const nid = Number(btn.dataset.neighborId || 0);
      if (nid > 0) focusResidentById(nid);
    });
  }
  const bondJumpBtn = document.getElementById('focusBondMeta');
  if (bondJumpBtn) {
    bondJumpBtn.addEventListener('click', () => {
      const pid = Number(bondJumpBtn.dataset.partnerId || 0);
      if (pid > 0) focusResidentById(pid);
    });
  }
  const rosterListEl = document.getElementById('rosterList');
  if (rosterListEl) {
    rosterListEl.addEventListener('mouseenter', () => { rosterHovered = true; });
    rosterListEl.addEventListener('mouseleave', () => { rosterHovered = false; });
  }
  ['rosterRoleSelect', 'rosterAgeSelect', 'rosterSexSelect', 'rosterCondSelect'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => { rosterOffset = 0; refreshRoster(true); });
  });
  const rosterSearchEl = document.getElementById('rosterSearchInput');
  let rosterSearchTimer = null;
  if (rosterSearchEl) {
    rosterSearchEl.addEventListener('input', () => {
      if (rosterSearchTimer) clearTimeout(rosterSearchTimer);
      rosterSearchTimer = setTimeout(() => { rosterOffset = 0; refreshRoster(true); }, 120);
    });
  }
  const btnRosterReset = document.getElementById('btnRosterReset');
  if (btnRosterReset) {
    btnRosterReset.addEventListener('click', () => {
      const rSel = document.getElementById('rosterRoleSelect');
      const aSel = document.getElementById('rosterAgeSelect');
      const sSel = document.getElementById('rosterSexSelect');
      const cSel = document.getElementById('rosterCondSelect');
      if (rSel) rSel.value = '-1';
      if (aSel) aSel.value = '-1';
      if (sSel) sSel.value = '-1';
      if (cSel) cSel.value = '0';
      if (rosterSearchEl) rosterSearchEl.value = '';
      rosterOffset = 0;
      refreshRoster(true);
    });
  }
  const btnRosterPrev = document.getElementById('btnRosterPrev');
  if (btnRosterPrev) {
    btnRosterPrev.addEventListener('click', () => {
      rosterOffset = Math.max(0, rosterOffset - ROSTER_PAGE_SIZE);
      refreshRoster(true);
    });
  }
  const btnRosterNext = document.getElementById('btnRosterNext');
  if (btnRosterNext) {
    btnRosterNext.addEventListener('click', () => {
      rosterOffset += ROSTER_PAGE_SIZE;
      refreshRoster(true);
    });
  }

  // BYOK Gemini key UI
  const keyBox = document.getElementById('keyBox');
  const keyInput = document.getElementById('geminiKeyInput');
  const modelSelect = document.getElementById('geminiModelSelect');
  if (residentChat.apiKey) keyInput.value = residentChat.apiKey;
  if (modelSelect) modelSelect.value = residentChat.model;
  residentChat.updateEngineLabel();
  document.getElementById('btnToggleKey').addEventListener('click', () => keyBox.classList.toggle('open'));
  document.getElementById('btnSaveKey').addEventListener('click', () => {
    residentChat.setApiKey(keyInput.value, modelSelect ? modelSelect.value : 'gemini-4-hydrogen');
    keyBox.classList.remove('open');
  });
  document.getElementById('btnClearKey').addEventListener('click', () => {
    keyInput.value = '';
    residentChat.setApiKey('', modelSelect ? modelSelect.value : 'gemini-4-hydrogen');
    keyBox.classList.remove('open');
  });

  // Vault & Cloud Shared Worlds buttons
  document.getElementById('btnSaveSlot').addEventListener('click', async () => {
    const bytes = readSnapshotBytes();
    if (!bytes) return;
    const meta = buildMetaSnapshot();
    const id = `slot_${Date.now()}`;
    await vault.save(id, `S${meta.seed}-Y${meta.year}`, meta, bytes);
    await doAutosave();
    refreshSlotList();
    showToast(`スロット保存完了 (Y${String(meta.year).padStart(3,'0')})`);
  });
  document.getElementById('btnShareUrl').addEventListener('click', async () => {
    const y = Math.floor(getTelemetry()[T.YEAR]);
    const url = `${location.origin}${location.pathname}?seed=${currentSeed}&y=${y}`;
    const copied = await safeCopyClipboard(url);
    showToast(copied ? `共有URLをコピー: ${url}` : `共有URL: ?seed=${currentSeed}&y=${y}`, 4500);
  });
  const btnPublishCloud = document.getElementById('btnPublishCloud');
  if (btnPublishCloud) {
    btnPublishCloud.addEventListener('click', async () => {
      if (!isHostedWorkerEnv()) { showToast('単体プレビュー版ではクラウド公開できません'); return; }
      const bytes = readSnapshotBytes();
      if (!bytes) return;
      btnPublishCloud.disabled = true;
      btnPublishCloud.textContent = '☁ 公開中...';
      try {
        const meta = buildMetaSnapshot();
        const titleInput = document.getElementById('cloudTitleInput');
        const customTitle = titleInput ? titleInput.value.trim() : '';
        const title = customTitle || `S${meta.seed} · 第${meta.year}年の都市`;
        const res = await vault.publishCloudWorld(title, meta, bytes);
        if (titleInput && customTitle) titleInput.value = '';
        const share = res.url || `${location.origin}/?world=${res.id}`;
        showToast(`クラウド公開完了: ${share}`, 5200);
        void safeCopyClipboard(share);
        await refreshCloudGallery();
      } catch (err) {
        showToast(`公開失敗: ${err && err.message ? err.message : '通信エラー'}`, 4200);
      } finally {
        btnPublishCloud.disabled = false;
        btnPublishCloud.textContent = '☁ クラウド公開';
      }
    });
  }
  const btnRefreshCloud = document.getElementById('btnRefreshCloud');
  if (btnRefreshCloud) btnRefreshCloud.addEventListener('click', refreshCloudGallery);
  const cloudSearchInput = document.getElementById('cloudSearchInput');
  let cloudSearchTimer = null;
  if (cloudSearchInput) {
    cloudSearchInput.addEventListener('input', () => {
      if (cloudSearchTimer) clearTimeout(cloudSearchTimer);
      cloudSearchTimer = setTimeout(refreshCloudGallery, 220);
    });
  }
  const cloudWeatherFilter = document.getElementById('cloudWeatherFilter');
  if (cloudWeatherFilter) cloudWeatherFilter.addEventListener('change', refreshCloudGallery);

  const btnShadowToggle = document.getElementById('btnShadowToggle');
  if (btnShadowToggle) {
    btnShadowToggle.addEventListener('click', () => {
      renderer.shadowsEnabled = !renderer.shadowsEnabled;
      renderer.shadowAutoDisabled = false;
      btnShadowToggle.textContent = renderer.shadowsEnabled ? '影 ON' : '影 OFF';
      btnShadowToggle.classList.toggle('active', renderer.shadowsEnabled);
    });
  }

  document.getElementById('btnExportFile').addEventListener('click', async () => {
    const bytes = readSnapshotBytes();
    if (!bytes) return;
    await vault.exportToFile(buildMetaSnapshot(), bytes);
    showToast('.strata スナップショットを書き出しました');
  });
  const importInput = document.getElementById('importFileInput');
  document.getElementById('btnImportFile').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const f = importInput.files && importInput.files[0];
    if (!f) return;
    try {
      const imp = await vault.importFromFile(f);
      if (loadSnapshotBytes(imp.snapshot) !== 0) throw new Error('load failed');
      applyLoadedMeta(imp.meta);
      document.getElementById('seedTag').textContent = `SEED ${currentSeed}`;
      restoreFocusChromeIfActive();
      uploadBuffers(); updateUI(); doAutosave();
      showToast(`.strata を読み込みました: SEED ${currentSeed}`);
    } catch (_) { showToast('ファイルの読み込みに失敗しました'); }
    importInput.value = '';
  });

  // Chat submit & chips
  const chatInput = document.getElementById('chatInput');
  document.getElementById('chatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = chatInput.value.trim();
    if (!msg) return;
    chatInput.value = '';
    const ok = await residentChat.send(msg, getFocus(), getTelemetry(), wasm, worldPtr, sound);
    uploadBuffers(); updateUI();
    if (ok) doAutosave();
  });
  document.querySelectorAll('.chip-btn').forEach(b => b.addEventListener('click', async () => {
    const prompt = b.dataset.prompt;
    if (!prompt || !focusActive) return;
    const ok = await residentChat.send(prompt, getFocus(), getTelemetry(), wasm, worldPtr, sound);
    uploadBuffers(); updateUI();
    if (ok) doAutosave();
  }));

  const btnDragMode = document.getElementById('btnDragMode');
  btnDragMode.addEventListener('click', () => {
    cam.leftDragOrbit = !cam.leftDragOrbit;
    btnDragMode.textContent = cam.leftDragOrbit ? '左: 3D回転' : '左: 移動';
    btnDragMode.classList.toggle('active', cam.leftDragOrbit);
  });
  const btnAutoOrbit = document.getElementById('btnAutoOrbit');
  btnAutoOrbit.addEventListener('click', () => {
    cam.autoOrbit = !cam.autoOrbit;
    btnAutoOrbit.classList.toggle('active', cam.autoOrbit);
  });
  document.querySelectorAll('.cam-preset').forEach(b => b.addEventListener('click', () => {
    const p = b.dataset.preset;
    cam.autoOrbit = false; btnAutoOrbit.classList.remove('active');
    if (p === 'iso') { cam.targetYaw = 0.785; cam.targetPitch = 0.56; cam.targetDist = focusActive ? 34 : 120; if (!focusActive) { cam.targetTx = 0; cam.targetTz = 0; } }
    else if (p === 'skyline') { cam.targetYaw = 1.15; cam.targetPitch = 0.22; cam.targetDist = focusActive ? 20 : 62; if (!focusActive) { cam.targetTx = 0; cam.targetTz = 0; } }
    else if (p === 'strata') {
      sliceMax = 92; document.getElementById('sliceSlider').value = '92'; document.getElementById('sliceVal').textContent = '92';
      cam.targetYaw = 0.55; cam.targetPitch = 0.34; cam.targetDist = 84;
      if (!focusActive) { cam.targetTx = 14; cam.targetTz = 14; }
    }
  }));

  const btnAudio = document.getElementById('btnAudio');
  btnAudio.addEventListener('click', () => {
    const on = sound.toggle();
    btnAudio.textContent = on ? '🔊 環境音 ON' : '🔇 環境音';
    btnAudio.classList.toggle('audio-on', on);
  });
  const btnPause = document.getElementById('btnPause');
  btnPause.addEventListener('click', () => { paused = !paused; btnPause.textContent = paused ? '再開' : '一時停止'; btnPause.classList.toggle('active', paused); });
  document.querySelectorAll('.gear-btn').forEach(b => b.addEventListener('click', () => setTimeGear(b.dataset.gear)));

  const btnJump10 = document.getElementById('btnJump10');
  btnJump10.addEventListener('click', async () => {
    if (jumping) return;
    jumping = true; btnJump10.disabled = true; btnJump10.textContent = '進化演算中...';
    overhear.reset(performance.now());
    lastTickerKey = '';
    updateOverhearTicker(null, false);
    const tBefore = getTelemetry();
    const y0 = Math.floor(tBefore[T.YEAR]);
    const p0 = Math.floor(tBefore[T.POP]);
    const s0 = Math.floor(tBefore[T.STRUCTS]);
    const m0 = Math.floor(tBefore[T.MEGASTRUCTURES] || 0);
    const b0 = Math.floor(tBefore[T.CLOSED_BRIDGES] || 0);
    const f0 = Math.floor(tBefore[T.FOREST_TILES] || 0);
    const prevMems = getFocusMemorials();
    const memBefore = prevMems.length ? prevMems[prevMems.length - 1].seq : 0;
    const prevId = focusActive ? Math.floor(getFocus()[F.ID]) : 0;
    await runChunkedTicks(10 * 4 * 60, null);
    uploadBuffers();
    const f = getFocus();
    const t = getTelemetry();
    const mems = getFocusMemorials();
    archive.sampleYear(t);
    archive.syncRumorMetrics(t, f);
    if (focusActive && f[F.ACTIVE] > 0.5) {
      residentChat.syncWithCore(f, t, mems);
      if (Math.floor(f[F.ID]) === prevId) {
        residentChat.pushSystem(`10年が経過しました（YEAR ${String(Math.floor(t[T.YEAR])).padStart(3,'0')} · 住民 #${prevId} は ${Math.floor(f[F.AGE_YEARS])}歳に成長）`);
      }
    }
    const fmtDelta = (v) => (v > 0 ? `+${v}` : v < 0 ? `${v}` : '±0');
    const y1 = Math.floor(t[T.YEAR]);
    const dP = Math.floor(t[T.POP]) - p0;
    const dS = Math.floor(t[T.STRUCTS]) - s0;
    const dM = Math.floor(t[T.MEGASTRUCTURES] || 0) - m0;
    const dB = Math.floor(t[T.CLOSED_BRIDGES] || 0) - b0;
    const dF = Math.floor(t[T.FOREST_TILES] || 0) - f0;
    const newMemCount = mems.filter(m => m.seq > memBefore).length;
    const memNote = newMemCount > 0 ? ` · 家系の別れ${newMemCount}人` : '';
    showToast(`10年経過 (Y${String(y0).padStart(3,'0')}→Y${String(y1).padStart(3,'0')}): 人口${fmtDelta(dP)} / 構造${fmtDelta(dS)} / 尖塔${fmtDelta(dM)} / 橋${fmtDelta(dB)} / 森${fmtDelta(dF)}${memNote}`, 5600);
    overhear.reset(performance.now());
    lastTickerKey = '';
    updateUI();
    await doAutosave();
    btnJump10.textContent = '＋10年 自己進化'; btnJump10.disabled = false; jumping = false;
  });

  document.getElementById('btnReseed').addEventListener('click', async () => {
    if (jumping) return;
    jumping = true;
    overhear.reset(performance.now());
    lastTickerKey = '';
    if (focusActive) exitFocusMode();
    wasm.world_destroy(worldPtr);
    currentSeed = Math.floor(Math.random() * 90000) + 1000;
    worldPtr = wasm.world_create(currentSeed, GRID_N);
    chronicle.reset();
    archive.reset();
    rosterOffset = 0;
    await runChunkedTicks(4 * 4 * 60, null);
    selectedTile = null;
    document.getElementById('seedTag').textContent = `SEED ${currentSeed}`;
    uploadBuffers(); updateUI(); await doAutosave();
    jumping = false;
  });
  document.getElementById('btnExcavate').addEventListener('click', async () => {
    const t = getTelemetry();
    const srp = new Float32Array(wasm.memory.buffer, wasm.world_srp_axes_ptr(worldPtr), 6);
    await chronicle.excavate(currentSeed, t, srp, 'manual', archive.latestRumorHint());
    doAutosave();
  });
  document.querySelectorAll('.lens-btn').forEach(b => b.addEventListener('click', () => {
    lens = Number(b.dataset.lens);
    document.querySelectorAll('.lens-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
  }));
  document.querySelectorAll('.light-btn').forEach(b => b.addEventListener('click', () => {
    lightMode = Number(b.dataset.light);
    document.querySelectorAll('.light-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
  }));
  document.querySelectorAll('.tool-btn').forEach(b => b.addEventListener('click', () => {
    activeTool = Number(b.dataset.tool);
    document.querySelectorAll('.tool-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    glCanvas.classList.toggle('tool-active', activeTool > 0);
  }));
  const sliceSlider = document.getElementById('sliceSlider'), sliceVal = document.getElementById('sliceVal');
  sliceSlider.addEventListener('input', () => { sliceMax = Number(sliceSlider.value); sliceVal.textContent = String(sliceMax); });

  function updateInspector() {
    const box = document.getElementById('tileInspector');
    if (!selectedTile) return;
    const ptr = wasm.world_inspect_tile(worldPtr, selectedTile.x, selectedTile.y);
    const d = new Float64Array(wasm.memory.buffer, ptr, 16);
    const sIdx = (selectedTile.y * GRID_N + selectedTile.x) * STRUCT_STRIDE;
    const dial = renderer.lastStructsView ? renderer.lastStructsView[sIdx + 12] : 0;
    const rAura = renderer.lastStructsView ? renderer.lastStructsView[sIdx + 13] : 0;
    let html = `<div style="display:flex;justify-content:space-between;margin-bottom:4px;font-weight:600;color:#e6ebf2;">
      <span>区画 (${d[0].toFixed(0)}, ${d[1].toFixed(0)})</span>
      <span style="font-family:monospace;color:#b392ff;">土壌:${d[2].toFixed(2)} / 地層:${d[3].toFixed(2)}</span>
    </div>`;
    html += `<div style="font-family:monospace;font-size:10px;color:#9ea8b8;margin-bottom:4px;">
      獣道:${d[4].toFixed(2)} / 警戒痕:${d[5].toFixed(2)} / 噂気配:${rAura.toFixed(2)}
    </div>`;
    html += `<div style="font-size:10px;color:#c4b5fd;margin-bottom:4px;">様式: ${describeDialect(dial)}</div>`;
    if (d[8] > 0.5) {
      html += `<div style="font-size:10px;color:#cbd3df;margin-bottom:4px;">${d[8] > 1.5 ? '【アーチ架橋】' : '【連結構造】'} 保存質量:${d[9].toFixed(2)}</div>`;
      const genes = [['垂直性 v',d[10],'#7cc4b5'],['透過性 p',d[11],'#8ab4f8'],['代謝力 m',d[12],'#e09160'],['共鳴性 r',d[13],'#b392ff'],['連結性 c',d[14],'#6dd5ed'],['剛性 b',d[15],'#e0635a']];
      for (const [k, v, col] of genes) {
        html += `<div class="bar-row"><span class="bar-name">${k}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round(v*100)}%;background:${col};"></div></div><span class="bar-num">${v.toFixed(2)}</span></div>`;
      }
    } else html += `<div class="hint" style="margin-bottom:5px;">構造なし（街路・閉鎖中庭・森林・未開地）</div>`;
    html += `<button id="btnFocusNearTile" class="focus-btn" style="width:100%;margin-top:5px;padding:4px 8px;">👤 この付近の住民にフォーカス</button>`;
    box.innerHTML = html;
    const nearBtn = document.getElementById('btnFocusNearTile');
    if (nearBtn) nearBtn.addEventListener('click', () => enterFocusMode(wasm.world_focus_nearest(worldPtr, selectedTile.x, selectedTile.y)));
  }

  const srpNames = ['垂直傾性','透過傾性','代謝傾性','共鳴傾性','連結傾性','剛性傾性'];
  const catNames = ['', '臨界構造決壊', '瘴気氾濫', '臨界大火', '地盤陥没', '大洪水（増水決壊）'];
  const verdicts = ['NORMAL', 'FLAGGED', 'RESTRICTED'];
  const focusStateNames = ['歩行中', '石積み中', 'ためらい', '逃走中', '休息中'];

  function updateUI() {
    const t = getTelemetry();
    const f = getFocus();
    const srp = new Float32Array(wasm.memory.buffer, wasm.world_srp_axes_ptr(worldPtr), 6);

    sound.update(t, srp, cam.dist, t[T.NIGHT_FACTOR] || 0);
    archive.sampleYear(t);
    archive.syncRumorMetrics(t, f);
    chronicle.maybeAutoTrigger(currentSeed, t, srp, archive.latestRumorHint());

    const dayNum = String(Math.floor(f[F.DAY_OF_YEAR] || 1)).padStart(3, '0');
    const clockStr = formatDayClock(f[F.DAY_SECONDS] || 0);
    const wKind = Math.floor(t[T.WEATHER_KIND] || 0);
    document.getElementById('clockLabel').textContent = `YEAR ${String(Math.floor(t[T.YEAR])).padStart(3,'0')} · D${dayNum} · ${clockStr}`;
    document.getElementById('weatherTopLabel').textContent = `${weatherEmoji(wKind)} ${describeWeather(wKind)}`;
    document.getElementById('forestTopLabel').textContent = `🌲 ${Math.floor(t[T.FOREST_TILES] || 0)}`;
    document.getElementById('popLabel').textContent = `住民 ${Math.floor(t[T.POP])}`;
    document.getElementById('structLabel').textContent = `構造 ${Math.floor(t[T.STRUCTS])}`;
    document.getElementById('bridgeLabel').textContent = `架橋 ${Math.floor(t[T.CLOSED_BRIDGES] || 0)}本 (${Math.floor(t[T.BRIDGES])}マス)`;
    const foodTopEl = document.getElementById('foodTopLabel');
    if (foodTopEl) foodTopEl.textContent = `🌾 倉 ${Math.floor(t[T.GRANARY_COUNT] || 0)}`;
    const plagueTopEl = document.getElementById('plagueTopLabel');
    if (plagueTopEl) {
      const inf = Math.floor(t[T.INFECTED_COUNT] || 0);
      if (inf >= 12) {
        plagueTopEl.style.display = 'inline';
        plagueTopEl.textContent = `熱病 ${inf}人`;
      } else {
        plagueTopEl.style.display = 'none';
      }
    }
    document.getElementById('rumorTopLabel').textContent = `噂 ${Math.floor(t[T.RUMOR_CARRIERS] || 0)}`;
    document.getElementById('budgetLabel').textContent = `余力 ${Math.floor(t[T.PEBBLE_BUDGET])}/3`;

    const yawDeg = Math.round(((cam.yaw * 180 / Math.PI) % 360 + 360) % 360);
    const pitchDeg = Math.round(cam.pitch * 180 / Math.PI);
    document.getElementById('camLabel').textContent = `YAW ${yawDeg}° · PITCH ${pitchDeg}°`;

    const locked = t[T.CAT_ACTIVE] > 0.5;
    document.getElementById('sovereignBanner').classList.toggle('visible', locked);
    document.getElementById('lockTag').classList.toggle('visible', locked);
    glCanvas.classList.toggle('locked', locked && activeTool > 0);
    if (locked) document.getElementById('sovereignText').textContent = `${catNames[Math.floor(t[T.CAT_KIND])] || '臨界決壊'} 進行中 — 介入不可`;
    document.querySelectorAll('.tool-btn').forEach(b => { if (Number(b.dataset.tool) > 0) b.disabled = locked || t[T.PEBBLE_BUDGET] < 1; });

    if (focusActive && f[F.ACTIVE] > 0.5) {
      residentChat.syncWithCore(f, t, getFocusMemorials());
      const stIdx = Math.floor(f[F.STATE]);
      const fSex = getFocusSex(f);
      document.getElementById('focusTitle').textContent = `住民 #${Math.floor(f[F.ID])} · ${describeAgeCohort(f[F.AGE_YEARS], fSex)} · ${Math.floor(f[F.AGE_YEARS])}歳 · 第${Math.floor(f[F.GEN])}世代`;
      const pill = document.getElementById('focusStatePill');
      pill.textContent = focusStateNames[stIdx] || '歩行中';
      pill.classList.toggle('flee', stIdx === 3 || locked);
      const moodEl = document.getElementById('focusMoodMeta');
      if (moodEl) {
        const mood = describeMoodTag(f[F.GUT_TONE], f[F.ENERGY], f.length > F.HEALTH_STATE ? f[F.HEALTH_STATE] : 0, f.length > F.SATIETY ? f[F.SATIETY] : 0.7);
        moodEl.textContent = mood.label;
        moodEl.className = `mood-pill ${mood.cls}`;
      }
      const goalHint = (f.length > F.GOAL_DIST && f[F.GOAL_KIND] > 0.5 && f[F.GOAL_DIST] > 2.5)
        ? ` · 向かう先: ${describeGoalKind(f[F.GOAL_KIND])} (${Math.round(f[F.GOAL_DIST])}歩)`
        : '';
      document.getElementById('focusEnvText').textContent =
        `現在地: ${describePlace(f)}（周囲: 尖塔${Math.floor(f[F.NEAR_MEGA])} · 中庭${Math.floor(f[F.NEAR_COURTYARD])} · 橋${Math.floor(f[F.NEAR_BRIDGE])} · 木立${Math.floor(f[F.NEAR_FOREST] || 0)} · 近隣${Math.floor(f[F.NEAR_PEOPLE])}人）${goalHint}`;
      const hopTxt = f[F.GEN_HOPS] > 0.5 ? ` · 継承${Math.floor(f[F.GEN_HOPS])}代` : '';
      document.getElementById('focusLineageMeta').textContent = `家系 #${Math.floor(f[F.LINEAGE_ID])}${hopTxt} · 石積み ${Math.floor(f[F.BUILDS])}回`;
      const vTtl = f[F.VORTEX_TTL];
      document.getElementById('focusVortexMeta').textContent = vTtl > 0.1 ? `記憶渦 ${Math.ceil(vTtl)}s` : '記憶渦 静穏';
      document.getElementById('focusDialectMeta').textContent = `様式: ${describeDialect(f[F.DIALECT] || 0)}`;
      document.getElementById('focusRumorMeta').textContent = (f[F.RUMOR_STRENGTH] || 0) > 0.10
        ? `噂保持: 強${Math.round((f[F.RUMOR_STRENGTH]||0)*100)}% (近隣${Math.floor(f[F.NEAR_RUMOR_CARRIERS]||0)}人)`
        : `噂保持: なし (街内${Math.floor(f[F.CITY_RUMOR_CARRIERS]||0)}人)`;
      const roleEl = document.getElementById('focusRoleMeta');
      const bondEl = document.getElementById('focusBondMeta');
      if (roleEl) {
        const mealBit = f.length > F.LAST_MEAL_KIND && f[F.LAST_MEAL_KIND] > 0.5 ? ` · 食事: ${describeMealKind(f[F.LAST_MEAL_KIND])}` : '';
        roleEl.textContent = `役割: ${describeRole(f[F.ROLE_TAG] || 0)}${mealBit}`;
      }
      if (bondEl) {
        const pid = Math.floor(f[F.BOND_PARTNER_ID] || 0);
        const bKind = describeBondKind(f[F.BOND_KIND] || 0);
        if (pid > 0 && bKind) {
          const pAge = Math.floor(f[F.PARTNER_AGE] ?? -1);
          const pSex = f[F.PARTNER_SEX] === 1 ? '♂' : f[F.PARTNER_SEX] === 0 ? '♀' : '';
          if (pAge >= 0) {
            bondEl.textContent = `縁: ${bKind} #${pid} (${pAge}歳${pSex}) ↗`;
            bondEl.dataset.partnerId = String(pid);
            bondEl.disabled = false;
          } else {
            bondEl.textContent = `縁: 旧${bKind} #${pid}`;
            bondEl.dataset.partnerId = '';
            bondEl.disabled = true;
          }
        } else {
          bondEl.textContent = '縁: なし';
          bondEl.dataset.partnerId = '';
          bondEl.disabled = true;
        }
      }
    }

    const shBtn = document.getElementById('btnShadowToggle');
    if (shBtn && renderer.shadowAutoDisabled) {
      shBtn.textContent = renderer.shadowsEnabled ? '影 ON' : '影 OFF';
      shBtn.classList.toggle('active', renderer.shadowsEnabled);
    }

    document.getElementById('statCourtyards').textContent = `${Math.floor(t[T.COURTYARDS] || 0)}`;
    document.getElementById('statCorridors').textContent = `${Math.floor(t[T.CORRIDORS] || 0)}`;
    document.getElementById('statMegas').textContent = `${Math.floor(t[T.MEGASTRUCTURES] || 0)}`;
    document.getElementById('statBonds').textContent = `${Math.floor(t[T.BONDS])} / ${Math.floor(t[T.CLOSED_BRIDGES] || 0)}本(落${Math.floor(t[T.BRIDGES_COLLAPSED] || 0)})`;
    document.getElementById('statMassErr').textContent = t[T.MATTER_ERROR].toExponential(1);
    document.getElementById('statCulture').textContent = `${(t[T.DIALECT_DIV] || 0).toFixed(2)} / ${Math.floor(t[T.RUMOR_CARRIERS] || 0)}`;
    document.getElementById('statCollapses').textContent = `${Math.floor(t[T.COLLAPSES])} / ${Math.floor(t[T.OOV_COUNT])}`;
    const statSocial = document.getElementById('statBonded');
    if (statSocial) statSocial.textContent = `${Math.floor(t[T.BONDED_CITIZENS] || 0)}人`;
    document.getElementById('statOE').textContent = t[T.LIVE_OE].toFixed(4);
    document.getElementById('lineageSpread').textContent = `μ ${t[T.G_MEAN]>=0?'+':''}${t[T.G_MEAN].toFixed(2)} / σ ${t[T.G_STD].toFixed(2)}`;

    const tot = Math.max(1, t[T.POS_COUNT] + t[T.MID_COUNT] + t[T.NEG_COUNT]);
    document.getElementById('lineageBars').innerHTML = [
      ['警戒系 (g>0.3)', t[T.POS_COUNT], '#7bd4b5'],
      ['越境系', t[T.MID_COUNT], '#aeb8c6'],
      ['廃墟共生 (g<-0.1)', t[T.NEG_COUNT], '#b392ff']
    ].map(([k, v, c]) => `<div class="bar-row"><span class="bar-name">${k}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round(v/tot*100)}%;background:${c};"></div></div><span class="bar-num">${Math.floor(v)}</span></div>`).join('');

    let sHtml = '';
    for (let i = 0; i < 6; i++) {
      const pct = Math.round(((srp[i] + 1) * 0.5) * 100);
      sHtml += `<div class="bar-row"><span class="bar-name">${srpNames[i]}</span><div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${srp[i]>=0?'#7cc4b5':'#e09160'};"></div></div><span class="bar-num">${srp[i]>=0?'+':''}${srp[i].toFixed(2)}</span></div>`;
    }
    document.getElementById('srpBars').innerHTML = sHtml;
    document.getElementById('guardStats').textContent = `Markspace Guard: ${verdicts[Math.floor(t[T.GUARD_VERDICT])] || 'NORMAL'} · 遮断介入: ${Math.floor(t[T.GUARD_BLOCKED])} · STRATA v2.9.2`;
    if (selectedTile) updateInspector();
    const rosterPanel = document.getElementById('panelRoster');
    if (rosterPanel && rosterPanel.classList.contains('active')) {
      refreshRoster(false);
    }
  }

  setInterval(() => { if (!jumping) doAutosave(); }, 25000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') doAutosave(); });
  window.addEventListener('pagehide', () => { doAutosave(); });

  restoreFocusChromeIfActive();
  uploadBuffers();
  renderer.updateCameraMatrices(cam, focusActive, getFocus());
  updateUI();
  refreshSlotList();
  refreshCloudGallery();
  document.getElementById('bootOverlay').style.display = 'none';
  if (restoredMsg) showToast(restoredMsg, 4400);

  let frames = 0, fpsLast = performance.now(), uiTick = 0, lastFrameMs = performance.now(), macroAccumMs = 0;

  function renderFrame(nowMs) {
    const rawDtMs = Math.max(0, nowMs - lastFrameMs);
    lastFrameMs = nowMs;
    const dtMs = Math.min(timeGear === 'rt1x' ? 1000 : 120, rawDtMs);
    const dtSec = dtMs * 0.001;

    if (!paused && !jumping) {
      if (timeGear === 'rt1x') {
        wasm.world_step_realtime(worldPtr, dtSec, dtSec);
        uploadBuffers();
      } else if (timeGear === 'daymin') {
        wasm.world_step_realtime(worldPtr, dtSec * 1440.0, dtSec);
        uploadBuffers();
      } else {
        macroAccumMs += dtMs;
        const stepInterval = 1000 / 24;
        if (macroAccumMs >= stepInterval) {
          const steps = Math.min(2, Math.floor(macroAccumMs / stepInterval));
          macroAccumMs -= steps * stepInterval;
          wasm.world_step_n(worldPtr, steps);
          uploadBuffers();
        }
      }
    }

    const t = getTelemetry();
    const f = getFocus();
    const canListen = focusActive && !jumping && timeGear !== 'year10s';
    const allowTrigger = canListen && !residentChat.inFlight;
    const overheardBubble = overhear.updateUnified(nowMs, {
      ohView: getOverheard(),
      fView: f,
      tView: t,
      autoSpeechEnabled,
      overhearEnabled,
      allowTrigger,
      suppressUntilMs: (residentChat.lastUserInteractionMs || 0) + 8000,
      wasm,
      worldPtr,
      onEmit: (b) => residentChat.pushSpontaneous(b, f, t)
    });
    updateOverhearTicker(overheardBubble, canListen);
    renderer.updateCameraMatrices(cam, focusActive, f);
    renderer.render({ cam, lens, lightMode, sliceMax, focusActive, selectedTile, showDrama, overheardBubble }, t, f, nowMs, dtSec);
    renderer.recordFrameCost(rawDtMs);

    frames++; uiTick++;
    if (nowMs - fpsLast >= 500) {
      document.getElementById('perfLabel').textContent = `${Math.round((frames * 1000) / (nowMs - fpsLast))} fps`;
      frames = 0; fpsLast = nowMs;
    }
    if (uiTick % 8 === 0) updateUI();
    requestAnimationFrame(renderFrame);
  }
  requestAnimationFrame(renderFrame);
}

boot().catch(err => {
  const el = document.getElementById('bootStatus');
  if (el) el.textContent = 'Boot error: ' + (err && err.message ? err.message : String(err));
  console.error(err);
});
