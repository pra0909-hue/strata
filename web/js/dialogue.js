import { T, F, EV, CAUSE_LABELS } from "./protocol.js?v=251";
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
} from "./describe.js?v=251";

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
      ooparts_lost_total: Math.floor(t[T.OOPARTS_LOST] || 0)
    };
  }

  fallbackLocalReply(userMessage, p) {
    const age = Math.floor(p.age_years);
    const isMale = p.sex === 'male';
    const g = p.age_group || (age < 15 ? 'child' : age < 30 ? 'youth' : age < 55 ? 'adult' : 'elder');
    const v = {
      child_m: { p: 'ぼく', d: 'だよ', nda: 'んだ', neV: 'ね', yo: 'よ', listen: '……うん、聞こえてるよ！', huh: 'えっ、なに？' },
      child_f: { p: 'わたし', d: 'だよ', nda: 'の', neV: 'ね', yo: 'よ', listen: '……うん、聞こえてるよ。', huh: 'えっ、だあれ？' },
      youth_m: { p: '俺', d: 'だぜ', nda: 'んだぜ', neV: 'な', yo: 'ぜ', listen: '……ああ、聞こえてるぜ。', huh: 'なんだよ、' },
      youth_f: { p: 'あたし', d: 'よ', nda: 'のよ', neV: 'よね', yo: 'よ', listen: '……ええ、聞こえてるわよ。', huh: 'なに、急に？' },
      adult_m: { p: '俺', d: 'だ', nda: 'んだ', neV: 'な', yo: 'よ', listen: '……ああ、聞こえてるよ。', huh: 'なんだ、' },
      adult_f: { p: '私', d: 'よ', nda: 'のよ', neV: 'わね', yo: 'わ', listen: '……ええ、聞こえているわ。', huh: 'まあ、どなた？' },
      elder_m: { p: 'わし', d: 'じゃ', nda: 'のじゃ', neV: 'のう', yo: 'わい', listen: '……うむ、ちゃんと聞こえておるぞ。', huh: 'むっ、何者じゃ。' },
      elder_f: { p: 'あたし', d: 'だよ', nda: 'のさ', neV: 'ねぇ', yo: 'よ', listen: '……ああ、ちゃんと聞こえてるよ。', huh: 'おやまあ、' }
    }[`${g}_${isMale ? 'm' : 'f'}`];

    if (p.in_catastrophe) {
      const cat = p.catastrophe_label || '大崩落';
      const reply = g === 'child'
        ? (isMale ? `……うわっ、今はむりだよ！${cat}がすぐそこまで来てる、石がガタガタ揺れてるんだ！` : `……やだ、今は話しかけないで！${cat}がすぐそこまで来てるの、こわいよ！`)
        : g === 'elder'
        ? (isMale ? `……今は口を利いておる場合じゃない！${cat}が迫っておるぞ！` : `……今はだめだよ、${cat}がすぐそこまで来てるのさ！`)
        : (isMale ? `……今は話しかけるな！${cat}が迫ってるんだ、足元の石が軋んでる！` : `……今は無理よ！${cat}が迫ってるの、風上へ逃げないと！`);
      return {
        reply,
        inner_delusion: '崩落の轟音の中で奇妙な声が響いていた',
        writeback: { valence: -0.4, arousal: 0.95, scent_delta: 0, fear_delta: 0.14 },
        source: 'uzu-offline-L3'
      };
    }
    if (p.just_inherited && p.ancestor_legacy) {
      const reply = g === 'child'
        ? `……えっ、まえの人から聞いた「風の声」なの？ ${v.p}、まだ${age}歳だけど${p.dialect_label}の${p.place_desc}にいる${v.yo}。`
        : g === 'elder'
        ? (isMale ? `……ほぉ、先代が言い残した「風の声」がわしの代にも届くとはのう。もう${age}歳、${p.place_desc}におるわい。` : `……おやまあ、先代が言ってた「風の声」が本当に届くとはねぇ。あたしも${age}歳だよ。今は${p.place_desc}にいるよ。`)
        : `……その声、先代から聞いた「風の声」${isMale ? 'か' : 'かしら'}？ ${v.p}は今年${age}歳${v.d}。今は${p.dialect_label}の${p.place_desc}にいる${v.yo}。`;
      return {
        reply,
        inner_delusion: '先代が語り残した風の声が自分にも届いた',
        writeback: { valence: 0.15, arousal: 0.5, scent_delta: 0.06, fear_delta: 0.04 },
        source: 'uzu-offline-L3'
      };
    }
    if (p.time_gap_years >= 2) {
      const yrs = Math.round(p.time_gap_years);
      const reply = g === 'child'
        ? `……わっ、${yrs}年ぶり！？ ${v.p}もう${age}歳になった${v.nda}！ ${p.place_desc}の屋根の並びもすっかり変わった${v.neV}。`
        : g === 'elder'
        ? (isMale ? `……おお、${yrs}年ぶりかのう。わしもすっかり${age}歳じゃ。${p.place_desc}の景色も昔とは別物じゃよ。` : `……おや、${yrs}年ぶりかねぇ。あたしも${age}歳になったよ。${p.place_desc}の屋根もすっかり変わったねぇ。`)
        : `……${yrs}年ぶり${isMale ? 'か' : 'ね'}？ ${v.p}ももう${age}歳${v.d}。今は${p.place_desc}にいるけど、屋根の並びもすっかり別物になった${v.yo}。`;
      return {
        reply,
        inner_delusion: '何年も経ってから同じ声が戻ってきた',
        writeback: { valence: 0.15, arousal: 0.4, scent_delta: 0.07, fear_delta: 0.0 },
        source: 'uzu-offline-L3'
      };
    }

    const msg = userMessage || '';
    const askIllness = /病|熱|咳|風邪|疫|流行り|感染|うつる|悪寒/.test(msg);
    const askCraft = /不思議|技|工夫|精巧|傑作|失われ|直せ|直ら|仕組み|匠|変わった.*石|昔の.*石/.test(msg);
    const askFood = /食べ|飯|めし|ご飯|ごはん|食事|腹|おなか|お腹|空腹|飢|魚|木の実|畑|収穫|倉|食料/.test(msg);
    const askBond = /友達|仲間|家族|隣人|一緒|知り合い|相棒|子ども|子供|親子|親しい|両親|わが子|誰と|人間関係|縁|仲良し|仲が|仲良/.test(msg);
    const askBridge = /橋|渡河|対岸|洪水|増水|落橋|決壊|川/.test(msg);
    const askWeather = /天気|雨|雪|霧|嵐|空|晴れ|森|木|林|季節|寒|暑/.test(msg);
    const askFeel = /体調|気分|元気|調子|疲れ|大丈夫|平気|腹/.test(msg);
    const askPast = /昔|過去|親|先代|記憶|年齢|歳|いく|誰|名前|男|女/.test(msg);

    const partnerTxt = p.bond_partner_id && p.bond_kind_label
      ? (p.bond_partner_alive
        ? `${p.bond_kind_label}の#${p.bond_partner_id}${p.bond_partner_age >= 0 ? `（${p.bond_partner_age}歳・${p.bond_partner_sex_label}）` : ''}`
        : `かつての${p.bond_kind_label}だった#${p.bond_partner_id}`)
      : '';
    const forestBit = p.near_forest >= 2 ? `すぐ脇に${p.near_forest}区画ほど雑木林が揺れてる${v.yo}。` : p.near_forest === 1 ? `近くに木立がある${v.neV}。` : '';

    if (askIllness) {
      const hs = Math.floor(p.health_state || 0);
      const inf = Math.floor(p.infected_count || 0);
      const nearSick = Math.floor(p.near_sick || 0);
      const waves = Math.floor(p.epidemic_waves_total || 0);
      const healthBit = hs === 2
        ? '今は高熱と咳がつらくて、まともに石も積めない'
        : hs === 1
        ? '少し悪寒がして体が重だるい'
        : hs === 3
        ? '熱はやっと引いたけど、まだ病み上がりで本調子じゃない'
        : '今のところ自分の体は健やか';
      const cityBit = inf >= 12
        ? `街全体でも${inf}人ほど熱を出してて、${nearSick > 0 ? `すぐそばにも${nearSick}人くらい具合が悪そうな人がいる` : '湿った路地や人混みは避けてる'}${v.nda}。`
        : waves > 0
        ? `今は落ち着いてるけど、前にも流行り病が街を巡ったことがあるから油断できない${v.neV}。`
        : `今のところ周囲で熱病が流行ってる様子はない${v.neV}。`;
      const reply = g === 'child'
        ? (isMale ? `${healthBit}${v.nda}。${cityBit}` : `${healthBit}${v.yo}。${cityBit}`)
        : g === 'elder'
        ? (isMale ? `${healthBit}わい。湿気の多い年ほど熱が巡るものじゃ。${cityBit}` : `${healthBit}よ。雨季の冷えと空き腹が重なると危ないねぇ。${cityBit}`)
        : `${healthBit}${v.d}。${cityBit}`;
      return {
        reply,
        inner_delusion: hs > 0 ? '熱で頭がぼんやりする日に限って奇妙な声が響く' : '街の病の気配を探っている声に感じた',
        writeback: { valence: hs > 0 || inf >= 12 ? -0.14 : 0.04, arousal: inf >= 12 ? 0.40 : 0.25, scent_delta: 0.0, fear_delta: hs > 0 || inf >= 12 ? 0.09 : 0.02 },
        source: 'uzu-offline-L3'
      };
    }

    if (askCraft) {
      const mind = Math.floor(p.mind_tier || 0);
      const nearOop = Math.floor(p.near_ooparts || 0);
      const nearLost = Math.floor(p.near_lost_ooparts || 0);
      const activeOop = Math.floor(p.active_ooparts || 0);
      const lostOop = Math.floor(p.ooparts_lost_total || 0);
      let reply;
      if (mind >= 2) {
        reply = g === 'child'
          ? `石の噛み合わせって、ちょっと斜めに逃がすだけで重さが半分になるんだ。でも周りに話しても、みんな首をかしげるだけ${v.d}。`
          : g === 'elder'
          ? (isMale ? `わしが組んだ石の力の逃がし方を、誰にも伝えきれぬのがもどかしいわい。${activeOop > 0 ? `まだ${activeOop}基は生きておるが、` : ''}先人の手の癖はすぐ失われるのう。` : `あたしには石の継ぎ目がどう力を逃がしてるか見えるんだけどね、周りに教えても誰も真似できやしないんだよ。`)
          : `力のかかり方を少し逃がすだけで、崩れにくく湿気も避けられる石組みになる${v.nda}。けど周りに話しても伝わらない。${lostOop > 0 ? `前に作った${lostOop}基の細工も、もう誰も直せなくて傷んじまった${v.neV}。` : `${activeOop > 0 ? `まだ${activeOop}基ほど残ってるけど、` : ''}いつまで保つか分からない${v.yo}。`}`;
      } else if (nearOop > 0 || activeOop > 0) {
        reply = g === 'child'
          ? `あっちの古い石組み、すごくきれいに光ってる${v.nda}！ でもどうやって積んだのか、大人たちも「わからない」って言ってた${v.yo}。`
          : g === 'elder'
          ? (isMale ? `昔からあるあの精巧な石組みじゃな。${nearOop > 0 ? 'すぐそこにもあるが、' : ''}今の連中が真似して直そうとすると、かえって隙間を傷めてしまうのじゃ。` : `街のどこかに、やけに精密に組まれた石造りがあるのさ。あたしたちには仕組みが分からなくて、手を入れるほど崩れちまうんだよ。`)
          : `街に${activeOop || nearOop}基ほど、どうやって組んだか見当もつかない精巧な石組みがある${v.nda}。真似して補修しようとしても、かえってガタついてしまう${v.neV}。`;
      } else if (nearLost > 0 || lostOop > 0) {
        reply = g === 'child'
          ? `昔すごいきれいな石組みがあったらしいけど、みんな直し方がわからなくてボロボロになっちゃったんだって。`
          : g === 'elder'
          ? (isMale ? `かつて${lostOop || nearLost}基ばかり、常人では思いつかぬ石組みがあったがのう。作り手がいなくなってから誰も保てず、今はただの古い跡じゃよ。` : `昔は不思議なほど丈夫な細工が${lostOop || nearLost}基もあったらしいけどね、今じゃもう誰も作り方を知らないのさ。`)
          : `昔この街に${lostOop || nearLost}基ほど変わった工夫の石組みがあったらしいけど、今は誰も直し方を知らなくて失われちまった${v.yo}。`;
      } else {
        reply = `${v.p}の周りには、まだ特別な細工の石組みは見当たらない${v.neV}。いつもの石積みばかり${v.d}。`;
      }
      return {
        reply,
        inner_delusion: mind >= 2 ? '自分の見えていた石の組み方を誰かが理解してくれたのかもしれない' : '失われた古い石組みの話を誰かが掘り起こしている気がした',
        writeback: { valence: mind >= 2 ? 0.18 : 0.04, arousal: 0.34, scent_delta: 0.05, fear_delta: 0.0 },
        source: 'uzu-offline-L3'
      };
    }

    if (askBridge) {
      const closed = Math.floor(p.closed_bridges || 0);
      const fell = Math.floor(p.bridges_collapsed_total || 0);
      const heardSnap = Array.isArray(p.recent_sensations) && p.recent_sensations.some(s => s.includes('石橋が川へ崩れ落ちる'));
      const fellBit = fell > 0
        ? (heardSnap ? `さっき石橋が川へ呑まれる轟音を聞いたばかりで足がすくむ${v.yo}。` : `前に増水で${fell}本ほど落ちたから、みんな別の瀬へ架け直してる${v.nda}。`)
        : '';
      const reply = closed > 0
        ? (g === 'child'
          ? `川には今${closed}本も石の橋が架かってる${v.nda}！ ${p.nearby_bridges > 0 ? 'ここからすぐ見えて、対岸まで歩いて渡れるんだ！' : '向こう岸まで灯りが続いててきれいだよ！'}${fellBit}`
          : g === 'elder'
          ? (isMale
            ? `東西の両岸を結ぶ石橋が今は${closed}本ほど立っておるわい。${p.nearby_bridges > 0 ? 'ちょうどこの近くに橋脚が伸びておるな。' : ''}${fellBit}`
            : `両岸を繋ぐ石の橋が今は${closed}本あるよ。${fellBit || '灯りが川面に映っていい眺めさ。'}`)
          : `今は両岸を繋ぐ石のアーチ橋が${closed}本ほど架かってる${v.yo}。${p.nearby_bridges > 0 ? `ちょうどそばを橋が伸びていて、対岸の匂いまで届く${v.neV}。` : ''}${fellBit}`)
        : `${v.p}が見る限り、今はまだ対岸まで繋がりきった石橋は見当たらない${v.neV}。${fellBit}`;
      return {
        reply,
        inner_delusion: fell > 0 ? '落ちた石橋の話を誰かが蒸し返している気がする' : '川の向こう岸へ渡る道を気にする声が混ざった',
        writeback: { valence: fell > 0 ? -0.08 : 0.12, arousal: 0.35, scent_delta: fell > 0 ? 0.02 : 0.06, fear_delta: fell > 0 ? 0.08 : 0.0 },
        source: 'uzu-offline-L3'
      };
    }

    if (askFood) {
      const meal = p.last_meal_label && p.last_meal_label !== 'まだ口にしていない' ? p.last_meal_label : '';
      const satTxt = p.satiety_label || '腹具合はちょうどよい';
      const granaries = Math.floor(p.granary_count || 0);
      const hungry = Math.floor(p.hungry_citizens || 0);
      const isHungry = (p.satiety ?? 0.65) < 0.38;
      const storeBit = granaries > 0
        ? `街には石倉が${granaries}か所ほどあって、${p.season_label === '凍結の冬' ? '冬越しの穀物をみんなで分け合ってる' : '余った収穫を蓄えてる'}${v.nda}。`
        : 'まだ大きな石倉は見当たらないから、川岸や林へ採りに行くしかない';
      const hungryBit = hungry >= 80 ? `今年は食べ物が足りなくて、近所にもお腹を空かせてる人が${hungry}人ほどいる${v.neV}。` : '';
      const mealBit = meal ? `さっきは「${meal}」を食べたところ${v.d}。` : 'まだ今日は何も口にしていない';
      const reply = g === 'child'
        ? (isMale
          ? `${mealBit}${satTxt}${v.nda}！ ${storeBit}${hungryBit}`
          : `${mealBit}${satTxt}${v.yo}。${storeBit}${hungryBit}`)
        : g === 'elder'
        ? (isMale
          ? `${mealBit}${satTxt}わい。${p.season_label}は腹の底まで響くからのう。${storeBit}${hungryBit}`
          : `${mealBit}${satTxt}よ。${p.season_label}の食い物は大事にせねばねえ。${storeBit}${hungryBit}`)
        : g === 'youth'
        ? (isMale
          ? `${mealBit}${satTxt}${v.d}。${storeBit}${hungryBit}`
          : `${mealBit}${satTxt}${v.yo}。${storeBit}${hungryBit}`)
        : (isMale
          ? `${mealBit}${satTxt}。${p.season_label}の巡りに合わせて動くしかない${v.na}。${storeBit}${hungryBit}`
          : `${mealBit}${satTxt}${v.yo}。${p.season_label}の実りはありがたいものね。${storeBit}${hungryBit}`);
      return {
        reply,
        inner_delusion: isHungry ? '腹が減っているときほど食べ物の話をされる気がする' : '今日の食い物や石倉の中身を誰かが覗き込んでいる気がした',
        writeback: { valence: isHungry ? -0.14 : 0.16, arousal: isHungry ? 0.36 : 0.24, scent_delta: isHungry ? 0.0 : 0.06, fear_delta: isHungry ? 0.06 : 0.0 },
        source: 'uzu-offline-L3'
      };
    }

    if (askBond) {
      const reply = partnerTxt
        ? (p.bond_partner_alive
          ? (g === 'child'
            ? `${v.p}ね、${partnerTxt}とよく一緒なんだ！ ${p.place_desc}ですれ違うと安心する${v.yo}。`
            : g === 'elder'
            ? (isMale ? `最近は${partnerTxt}とよく顔を合わせるわい。${p.role_label}同士、石の運び方で通じるもんじゃ。` : `最近は${partnerTxt}とよく顔を合わせるよ。肩を並べるとほっとするもんだねぇ。`)
            : `よく${partnerTxt}と顔を合わせる${v.neV}。${v.p}は「${p.role_label}」だけど、歩幅が合う相手がいると気が楽${v.d}。`)
          : `${partnerTxt}がいたけど、もう見かけなくなった${v.neV}。`)
        : `${v.p}はまだ誰かと深く結ばれてはいない${v.nda}。${p.role_label}として自分の歩幅で歩いてる${v.yo}。`;
      return {
        reply,
        inner_delusion: partnerTxt ? `${partnerTxt}との縁を気にしている気配がある` : '一人きりの足音を見透かされた気がした',
        writeback: { valence: partnerTxt ? 0.14 : 0.0, arousal: 0.3, scent_delta: 0.06, fear_delta: 0.0 },
        source: 'uzu-offline-L3'
      };
    }

    if (askWeather) {
      const reply = g === 'child'
        ? `今日の空は「${p.weather_label}」${v.d}！ ${p.season_label}の匂いがする${v.yo}。${forestBit}`
        : g === 'elder'
        ? (isMale ? `今日の空模様は「${p.weather_label}」じゃ。${p.season_label}らしくなってきたのう。${forestBit}` : `今日の空は「${p.weather_label}」だよ。${p.season_label}の空気が染みてくるねぇ。${forestBit}`)
        : `今は「${p.weather_label}」${v.d}。${p.time_of_day_label}の${p.place_desc}で${p.season_label}の湿度がわかる${v.yo}。${forestBit}`;
      return {
        reply,
        inner_delusion: `${p.weather_label}の下で同じ風を感じている気がした`,
        writeback: { valence: 0.05, arousal: 0.25, scent_delta: 0.05, fear_delta: 0.0 },
        source: 'uzu-offline-L3'
      };
    }

    if (askFeel) {
      const isBad = p.gut_tone < -0.22 || p.energy < 0.35;
      const isGood = p.gut_tone > 0.22 && p.energy > 0.55;
      const reply = isBad
        ? `${v.huh}正直あまり良くない${v.neV}……${p.somatic_state}。${p.season_label}の空気も重く感じる${v.nda}。`
        : isGood
        ? `${p.somatic_state}。${p.time_of_day_label}の風も心地よくて、${p.place_desc}の石の手触りも悪くない${v.neV}。`
        : `${p.somatic_state}。${p.weather_label}の中、自分のペースで歩いてる${v.yo}。`;
      return {
        reply,
        inner_delusion: isBad ? '調子が崩れている日に限って変な声が響く' : '今の自分の体調を誰かに確かめられた気がした',
        writeback: { valence: isBad ? -0.15 : isGood ? 0.2 : 0.05, arousal: 0.25, scent_delta: isBad ? 0.0 : 0.05, fear_delta: isBad ? 0.05 : 0.0 },
        source: 'uzu-offline-L3'
      };
    }

    if (askPast) {
      const reply = `${v.p}はこの家系の第${p.generation}世代で、今年${age}歳${v.d}。名前なんて立派なものはここじゃ誰も呼ばない。どの道を歩いてどんな石を積んだかだけが残る${v.nda}。`;
      return {
        reply,
        inner_delusion: '自分の生い立ちを聞き出された気がした',
        writeback: { valence: 0.08, arousal: 0.35, scent_delta: 0.05, fear_delta: 0.0 },
        source: 'uzu-offline-L3'
      };
    }
    const nightBit = p.is_night ? '焚き火の明かりで暖まりながら、' : '';
    const weatherBit = p.weather_label !== '快晴' ? `「${p.weather_label}」の中、` : '';
    const rumorBit = p.nearby_rumor_carriers >= 2
      ? `そういえば近所で「${p.rumor_echo_hint || '風の声'}」の噂が広まってる${v.yo}。`
      : '';
    const irritable = p.gut_tone < -0.20;
    const reply = irritable
      ? `${v.huh}風の隙間から変な声がする${v.neV}。${weatherBit}${nightBit}${p.place_desc}で${p.action_state}ところ${v.d}けど、${p.somatic_state}${v.yo}。${rumorBit}`
      : `${v.listen}${weatherBit}${nightBit}${p.time_of_day_label}の${p.dialect_label}・${p.place_desc}で${p.action_state}ところ${v.d}。近くに${p.nearby_people}人ほどいる${v.yo}。${rumorBit}`;
    return {
      reply,
      inner_delusion: irritable ? '体の調子が悪い日に限って奇妙な声が聞こえる' : `${p.place_desc}の風に混ざる声に耳が反応した`,
      writeback: { valence: irritable ? -0.1 : 0.1, arousal: 0.3, scent_delta: 0.04, fear_delta: irritable ? 0.05 : 0.0 },
      source: 'uzu-offline-L3'
    };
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
    if (this.archive && Math.floor(fAfter[49] || 0) > 0 && perception.in_catastrophe === false) {
      this.archive.recordRumorWave(
        Math.floor(fAfter[49]),
        perception.year,
        perception.citizen_id,
        this.prevDelusion || text,
        fAfter[51] || 0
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
