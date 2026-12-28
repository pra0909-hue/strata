import { T, F, EV, CAUSE_LABELS } from "./protocol.js?v=280";
import {
  escHtml,
  formatDayClock,
  describeTimeOfDay,
  describeWeather,
  describeRole,
  describeBondKind,
  describeDialect,
  describeRumorTone,
  getFocusSex,
  describeAgeCohort,
  describePlace,
  describeSomatic,
  describeHealth,
  describeTemperament,
  describeMealKind,
  describeSatiety,
  decodeRecentSensations
} from "./describe.js?v=280";
import { generateOfflineResidentReply } from "./voice.js?v=280";

function isHostedWorkerEnv() {
  const b64 = typeof window !== 'undefined' ? String(window.__STRATA_WASM_BASE64__ || '__STRATA') : '__STRATA';
  return (location.protocol === 'http:' || location.protocol === 'https:') && b64.startsWith('__STRATA');
}

export class ResidentDialogueUZU {
  constructor(archive) {
    this.archive = archive || null;
    this.messages = [];
    this.prevDelusion = '';
    this.inFlight = false;
    this.currentCitizenId = 0;
    this.currentHops = 0;
    this.lastSpokenYear = 0;
    this.lastSpokenDay = 0;
    this.lastSpokenSec = 0;
    this.hasSpoken = false;
    this.pendingInheritanceNotice = false;
    this.lastVortexEvapSeen = false;
    this.lastSource = 'uzu-local-L3';
    this.apiKey = '';
    this.model = 'gemini-helium';
    try {
      this.apiKey = localStorage.getItem('strata_gemini_key') || '';
      const savedModel = localStorage.getItem('strata_gemini_model');
      if (savedModel === 'gemini-helium' || savedModel === 'gemini-3.5-flash-lite') this.model = savedModel;
    } catch (_) {}
  }

  setApiKey(k, model) {
    this.apiKey = (k || '').trim();
    if (model === 'gemini-helium' || model === 'gemini-3.5-flash-lite') this.model = model;
    try {
      if (this.apiKey) localStorage.setItem('strata_gemini_key', this.apiKey);
      else localStorage.removeItem('strata_gemini_key');
      localStorage.setItem('strata_gemini_model', this.model);
    } catch (_) {}
    this.updateEngineLabel();
  }

  updateEngineLabel() {
    const el = document.getElementById('chatEngineLabel');
    if (!el) return;
    if (this.apiKey) el.textContent = `応答: ${this.model} (BYOK有効)`;
    else el.textContent = `応答: ${this.lastSource}（非言語→五感翻訳）`;
  }

  exportState() {
    return {
      messages: this.messages.slice(-36),
      prevDelusion: this.prevDelusion,
      currentCitizenId: this.currentCitizenId,
      currentHops: this.currentHops,
      lastSpokenYear: this.lastSpokenYear,
      lastSpokenDay: this.lastSpokenDay,
      lastSpokenSec: this.lastSpokenSec,
      hasSpoken: this.hasSpoken,
      lastSource: this.lastSource
    };
  }

  importState(s) {
    if (!s || typeof s !== 'object') return;
    this.messages = Array.isArray(s.messages) ? s.messages.slice(-36) : [];
    this.prevDelusion = String(s.prevDelusion || '');
    this.currentCitizenId = Number(s.currentCitizenId || 0);
    this.currentHops = Number(s.currentHops || 0);
    this.lastSpokenYear = Number(s.lastSpokenYear || 0);
    this.lastSpokenDay = Number(s.lastSpokenDay || 0);
    this.lastSpokenSec = Number(s.lastSpokenSec || 0);
    this.hasSpoken = Boolean(s.hasSpoken);
    this.lastSource = String(s.lastSource || 'uzu-local-L3');
    this.updateEngineLabel();
    this.render();
  }

  bindNewResident(f, t) {
    this.currentCitizenId = Math.floor(f[F.ID]);
    this.currentHops = Math.floor(f[F.GEN_HOPS]);
    this.prevDelusion = '';
    this.messages = [];
    this.hasSpoken = false;
    this.pendingInheritanceNotice = false;
    this.lastVortexEvapSeen = false;
    this.lastSpokenYear = Math.floor(t[T.YEAR]);
    this.lastSpokenDay = Math.floor(f[F.DAY_OF_YEAR] || 1);
    this.lastSpokenSec = f[F.DAY_SECONDS] || 0;
    const place = describePlace(f);
    const sex = getFocusSex(f);
    const role = describeRole(f[F.ROLE_TAG] || 0);
    if (this.archive) this.archive.recordLineageStart(f, t);
    this.pushSystem(`住民 #${this.currentCitizenId}（${describeAgeCohort(f[F.AGE_YEARS], sex)}・${Math.floor(f[F.AGE_YEARS])}歳・${role}・第${Math.floor(f[F.GEN])}世代）にフォーカス — ${place}`);
  }

  onClear() {
    this.currentCitizenId = 0;
    this.messages = [];
    this.prevDelusion = '';
    this.hasSpoken = false;
    this.render();
  }

  pushSystem(text) {
    this.messages.push({ role: 'sys', text });
    if (this.messages.length > 40) this.messages.shift();
    this.render();
  }

  syncWithCore(f, t) {
    if (f[F.ACTIVE] < 0.5) return;
    const id = Math.floor(f[F.ID]);
    const hops = Math.floor(f[F.GEN_HOPS]);
    const evMask = Math.floor(f[F.RECENT_EVENTS] || 0);

    if (this.currentCitizenId !== 0 && id !== this.currentCitizenId && hops > this.currentHops) {
      const causeWord = CAUSE_LABELS[Math.floor(f[F.ANCESTOR_CAUSE])] || '寿命';
      const sex = getFocusSex(f);
      this.currentCitizenId = id;
      this.currentHops = hops;
      this.pendingInheritanceNotice = true;
      const oldDel = this.prevDelusion;
      this.prevDelusion = `先代（${Math.floor(f[F.ANCESTOR_AGE])}歳没）が語り残した「風の声」の噂が気にかかっている`;
      if (this.archive) this.archive.recordLineageHop(f, t, oldDel);
      this.pushSystem(`先代（${Math.floor(f[F.ANCESTOR_AGE])}歳・${causeWord}で他界、石積み${Math.floor(f[F.ANCESTOR_BUILDS])}基）から直系の子孫 #${id}（${describeAgeCohort(f[F.AGE_YEARS], sex)}・${Math.floor(f[F.AGE_YEARS])}歳・第${Math.floor(f[F.GEN])}世代）へ継承されました`);
    } else if (this.archive) {
      this.archive.updateCurrentNode(f, this.prevDelusion);
    }

    if ((evMask & (EV.VORTEX_EVAP)) && !this.lastVortexEvapSeen) {
      this.lastVortexEvapSeen = true;
      this.pushSystem('27秒の記憶渦が蒸発 — ふと気が逸れて立ち止まった');
    } else if (!(evMask & (EV.VORTEX_EVAP))) {
      this.lastVortexEvapSeen = false;
    }
  }

  buildPerception(f, t) {
    const year = Math.floor(t[T.YEAR]);
    const season = Math.floor(t[T.SEASON]);
    const day = Math.floor(f[F.DAY_OF_YEAR] || 1);
    const daySec = f[F.DAY_SECONDS] || 0;
    const catNames = ['', '大崩落', '濃密な瘴気', '大火', '地盤陥没', '大洪水'];
    const seasonNames = ['', '増水期', '濃霧の夏', '乾風の秋', '凍結の冬'];
    const actNames = ['路地を歩いている', '石材を積み足している', '立ち止まって周囲をうかがっている', '崩落から必死に逃げている', '焚き火や軒先で体を休めている'];
    const stateIdx = Math.floor(f[F.STATE]);

    let timeGapYears = 0;
    let timeGapLabel = '初めて';
    if (this.hasSpoken) {
      const prevTotal = this.lastSpokenYear + (this.lastSpokenDay - 1) / 365 + this.lastSpokenSec / (365 * 86400);
      const curTotal = year + (day - 1) / 365 + daySec / (365 * 86400);
      timeGapYears = Math.max(0, curTotal - prevTotal);
      if (timeGapYears >= 1.5) timeGapLabel = `${Math.round(timeGapYears)}年ぶり`;
      else if (timeGapYears * 365 >= 1.5) timeGapLabel = `${Math.round(timeGapYears * 365)}日ぶり`;
      else if (timeGapYears * 365 * 24 >= 1.0) timeGapLabel = `${Math.round(timeGapYears * 365 * 24)}時間ぶり`;
      else timeGapLabel = '数秒前';
    }

    let ancestorLegacy = '';
    if (f[F.GEN_HOPS] > 0.5 && f[F.ANCESTOR_AGE] > 0.5) {
      const causeWord = CAUSE_LABELS[Math.floor(f[F.ANCESTOR_CAUSE])] || '寿命';
      ancestorLegacy = `先代（${Math.floor(f[F.ANCESTOR_AGE])}歳で${causeWord}により他界、生前に${Math.floor(f[F.ANCESTOR_BUILDS])}回石を積んだ）から風の声の噂を聞いた`;
    }

    const rHint = (this.archive && this.archive.latestRumorHint()) || this.prevDelusion;
    const sex = getFocusSex(f);
    const ageNum = Number(f[F.AGE_YEARS].toFixed(1));
    const ageGroup = ageNum < 15 ? 'child' : ageNum < 30 ? 'youth' : ageNum < 55 ? 'adult' : 'elder';
    const partnerAge = f.length > F.PARTNER_AGE ? Math.floor(f[F.PARTNER_AGE]) : -1;
    const partnerSexRaw = f.length > F.PARTNER_SEX ? Math.floor(f[F.PARTNER_SEX]) : -1;
    const satietyVal = f.length > F.SATIETY ? f[F.SATIETY] : 0.65;
    const stressCause = f.length > F.STRESS_CAUSE ? Math.floor(f[F.STRESS_CAUSE]) : 0;
    const healthState = f.length > F.HEALTH_STATE ? Math.floor(f[F.HEALTH_STATE]) : 0;

    return {
      citizen_id: Math.floor(f[F.ID]),
      lineage_id: Math.floor(f[F.LINEAGE_ID]),
      generation: Math.floor(f[F.GEN]),
      generation_hops: Math.floor(f[F.GEN_HOPS]),
      age_years: ageNum,
      sex,
      age_group: ageGroup,
      year,
      day_of_year: day,
      time_of_day_label: describeTimeOfDay(daySec),
      season_label: seasonNames[season] || '転換期',
      weather_label: describeWeather(Math.floor(t[T.WEATHER_KIND] || 0)),
      place_desc: describePlace(f),
      nearby_people: Math.floor(f[F.NEAR_PEOPLE]),
      nearby_megas: Math.floor(f[F.NEAR_MEGA]),
      nearby_courtyards: Math.floor(f[F.NEAR_COURTYARD]),
      nearby_bridges: Math.floor(f[F.NEAR_BRIDGE]),
      nearby_water: Math.floor(f[F.NEAR_WATER]),
      closed_bridges: Math.floor(t[T.CLOSED_BRIDGES] || 0),
      bridges_collapsed_total: Math.floor(t[T.BRIDGES_COLLAPSED] || 0),
      near_forest: Math.floor(f[F.NEAR_FOREST] || 0),
      local_scar: Number(f[F.LOCAL_SCAR].toFixed(2)),
      local_strata: Number(f[F.LOCAL_STRATA].toFixed(2)),
      action_state: actNames[stateIdx] || '歩いている',
      structures_built: Math.floor(f[F.BUILDS]),
      collapses_survived: Math.floor(f[F.COLLAPSES_SURVIVED]),
      g_scar: Number(f[F.G_SCAR].toFixed(2)),
      crowd_pref: Number(f[F.CROWD_PREF].toFixed(2)),
      gut_tone: Number(f[F.GUT_TONE].toFixed(2)),
      energy: Number(f[F.ENERGY].toFixed(2)),
      somatic_state: describeSomatic(f[F.GUT_TONE], f[F.ENERGY], healthState, stressCause, satietyVal),
      temperament_hint: describeTemperament(f[F.G_SCAR], f[F.CROWD_PREF], [f[F.NICHE_0], f[F.NICHE_1], f[F.NICHE_2]]),
      recent_sensations: decodeRecentSensations(f[F.RECENT_EVENTS]),
      time_gap_years: Number(timeGapYears.toFixed(2)),
      time_gap_label: timeGapLabel,
      ancestor_legacy: ancestorLegacy,
      prev_delusion: this.prevDelusion,
      in_catastrophe: t[T.CAT_ACTIVE] > 0.5,
      catastrophe_label: catNames[Math.floor(t[T.CAT_KIND])] || '',
      vortex_active: f[F.VORTEX_TTL] > 0.5,
      just_inherited: this.pendingInheritanceNotice,
      dialect_label: describeDialect(f[F.DIALECT] || 0),
      is_night: (f[F.NIGHT_FACTOR] || 0) > 0.45,
      carrying_rumor: (f[F.RUMOR_STRENGTH] || 0) > 0.12,
      rumor_tone_hint: describeRumorTone(f[F.RUMOR_TONE] || 0),
      nearby_rumor_carriers: Math.floor(f[F.NEAR_RUMOR_CARRIERS] || 0),
      city_rumor_carriers: Math.floor(f[F.CITY_RUMOR_CARRIERS] || 0),
      rumor_echo_hint: String(rHint || '').slice(0, 120),
      role_tag: Math.floor(f[F.ROLE_TAG] || 0),
      role_label: describeRole(Math.floor(f[F.ROLE_TAG] || 0)),
      bond_partner_id: Math.floor(f[F.BOND_PARTNER_ID] || 0),
      bond_kind_label: describeBondKind(Math.floor(f[F.BOND_KIND] || 0)),
      bond_partner_age: partnerAge,
      bond_partner_sex_label: partnerSexRaw === 1 ? '男性' : partnerSexRaw === 0 ? '女性' : '',
      bond_partner_alive: partnerAge >= 0,
      satiety: Number(satietyVal.toFixed(2)),
      satiety_label: describeSatiety(satietyVal),
      last_meal_kind: f.length > F.LAST_MEAL_KIND ? Math.floor(f[F.LAST_MEAL_KIND]) : 0,
      last_meal_label: describeMealKind(f.length > F.LAST_MEAL_KIND ? f[F.LAST_MEAL_KIND] : 0),
      near_food: Number((f.length > F.NEAR_FOOD ? f[F.NEAR_FOOD] : 0).toFixed(2)),
      granary_count: Math.floor(t[T.GRANARY_COUNT] || 0),
      hungry_citizens: Math.floor(t[T.HUNGRY_CITIZENS] || 0),
      stress_cause: stressCause,
      health_state: healthState,
      health_label: describeHealth(healthState),
      near_sick: f.length > F.NEAR_SICK ? Math.floor(f[F.NEAR_SICK]) : 0,
      infected_count: Math.floor(t[T.INFECTED_COUNT] || 0),
      epidemic_waves_total: Math.floor(t[T.EPIDEMIC_WAVES] || 0),
      mind_tier: f.length > F.MIND_TIER ? Math.floor(f[F.MIND_TIER]) : 0,
      near_ooparts: f.length > F.NEAR_OOPARTS ? Math.floor(f[F.NEAR_OOPARTS]) : 0,
      near_lost_ooparts: f.length > F.NEAR_LOST_OOPARTS ? Math.floor(f[F.NEAR_LOST_OOPARTS]) : 0,
      active_ooparts: Math.floor(t[T.ACTIVE_OOPARTS] || 0),
      ooparts_lost_total: Math.floor(t[T.OOPARTS_LOST] || 0),
      hub_tier: f.length > F.HUB_TIER ? Math.floor(f[F.HUB_TIER]) : 0,
      hub_stance: f.length > F.HUB_STANCE ? Math.floor(f[F.HUB_STANCE]) : 0,
      following_id: f.length > F.FOLLOW_ID ? Math.floor(f[F.FOLLOW_ID]) : 0,
      follow_stance: f.length > F.FOLLOW_STANCE ? Math.floor(f[F.FOLLOW_STANCE]) : 0,
      open_gathering_eras: Math.floor(t[T.OPEN_GATHERING_ERAS] || 0),
      closed_enclosure_eras: Math.floor(t[T.CLOSED_ENCLOSURE_ERAS] || 0)
    };
  }

  fallbackLocalReply(userMessage, p) {
    return generateOfflineResidentReply(userMessage, p);
  }

  async send(userMessage, f, t, wasm, worldPtr, sound) {
    const text = (userMessage || '').trim();
    if (!text || this.inFlight || f[F.ACTIVE] < 0.5) return false;
    this.inFlight = true;

    const perception = this.buildPerception(f, t);
    const history = this.messages
      .filter(m => m.role === 'user' || m.role === 'resident')
      .slice(-6)
      .map(m => ({ role: m.role, text: m.text }));

    this.messages.push({ role: 'user', text, meta: `Y${String(perception.year).padStart(3,'0')} ${formatDayClock(f[F.DAY_SECONDS] || 0)}` });
    this.render();

    const btn = document.getElementById('btnChatSend');
    if (btn) { btn.disabled = true; btn.textContent = '...'; }

    let resData = null;
    if (isHostedWorkerEnv()) {
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_message: text,
            api_key: this.apiKey || undefined,
            model: this.apiKey ? this.model : undefined,
            chat_history: history,
            perception
          })
        });
        if (res.ok) {
          const json = await res.json();
          if (json && json.reply) resData = json;
        }
      } catch (_) {}
    }
    if (!resData) resData = this.fallbackLocalReply(text, perception);

    this.prevDelusion = resData.inner_delusion || this.prevDelusion;
    this.lastSource = resData.source || 'uzu-local-L3';
    this.hasSpoken = true;
    this.pendingInheritanceNotice = false;
    this.lastSpokenYear = perception.year;
    this.lastSpokenDay = perception.day_of_year;
    this.lastSpokenSec = f[F.DAY_SECONDS] || 0;

    const wb = resData.writeback || {};
    wasm.world_focus_receive_voice(
      worldPtr,
      Number(wb.valence || 0),
      Number(wb.arousal || 0.25),
      Number(wb.scent_delta || 0),
      Number(wb.fear_delta || 0)
    );
    wasm.world_focus_clear_events(worldPtr);
    this.lastVortexEvapSeen = false;
    if (sound && sound.playWhisperChime) sound.playWhisperChime();

    const fAfter = new Float64Array(wasm.memory.buffer, wasm.world_focus_ptr(worldPtr), wasm.world_focus_len());
    if (this.archive && Math.floor(fAfter[F.RUMOR_ID] || 0) > 0 && perception.in_catastrophe === false) {
      this.archive.recordRumorWave(
        Math.floor(fAfter[F.RUMOR_ID]),
        perception.year,
        perception.citizen_id,
        this.prevDelusion || text,
        fAfter[F.RUMOR_TONE] || 0
      );
      this.archive.updateCurrentNode(fAfter, this.prevDelusion);
    }

    this.messages.push({
      role: 'resident',
      text: resData.reply,
      delusion: resData.inner_delusion || '',
      meta: `#${perception.citizen_id} (${Math.floor(perception.age_years)}歳・${describeAgeCohort(perception.age_years, perception.sex)}) · ${this.lastSource}`
    });
    if (this.messages.length > 44) this.messages.shift();
    this.updateEngineLabel();
    this.render();

    if (btn) { btn.disabled = false; btn.textContent = '送る'; }
    this.inFlight = false;
    return true;
  }

  render() {
    const el = document.getElementById('chatLog');
    if (!el) return;
    el.innerHTML = this.messages.map(m => {
      if (m.role === 'sys') return `<div class="chat-sys">${escHtml(m.text)}</div>`;
      if (m.role === 'user') {
        return `<div class="chat-msg user"><div class="chat-msg-meta"><span>風の声（あなた）</span><span>${escHtml(m.meta || '')}</span></div><div>${escHtml(m.text)}</div></div>`;
      }
      return `<div class="chat-msg resident">
        <div class="chat-msg-meta"><span>${escHtml(m.meta || '住民')}</span></div>
        <div>${escHtml(m.text)}</div>
        ${m.delusion ? `<div class="chat-delusion">胸の内の思い込み: 「${escHtml(m.delusion)}」</div>` : ''}
      </div>`;
    }).join('');
    el.scrollTop = el.scrollHeight;
  }
}
