/**
 * STRATA v2.9.2 Cloudflare Worker
 * - Serves modular zero-dependency WebGL2 + Rust/WASM assets (env.ASSETS or edge-cached GitHub fallback)
 * - Per-IP sliding-window rate limiting (chat, chronicle, cloud publish, cloud report)
 * - POST /api/chronicle       : Ultra-low-frequency L3 Archaeological Excavation Note (gathering/enclosure eras + granaries + epidemics + OOPArts + bridges + floods + weather + rumors)
 * - POST /api/chat            : UZU L3 Focused Resident Dialogue (11 emergent roles + 4 age x 2 gender voices + crisis followership/enclosure atmosphere + illness/immunity + OOPArts dilemma + food/meals + bridges + floods + bonds)
 * - GET/POST /api/worlds      : Cloud Shared Worlds gallery search/filter & publish backed by WORLDS_KV (90-day TTL)
 * - GET/DELETE /api/worlds/:id: Fetch sanitized snapshot or owner-delete with X-Strata-Delete-Token
 * - POST /api/worlds/:id/report: Deduplicated abuse report (auto-hides world at >= 3 unique reporters)
 */

const FORBIDDEN_TERMS = [
  "川底",
  "L0",
  "L1",
  "L2",
  "L3",
  "SRP",
  "DeltaNet",
  "WASM",
  "g_scar",
  "gut_tone",
  "OU過程",
  "パラメータ",
  "アルゴリズム",
  "シミュレーション",
  "エージェント",
  "NPC",
  "プロンプト",
  "システム",
  "IQ",
  "知能指数",
  "ギフテッド",
  "6シグマ",
  "偏差値",
  "異才の匠",
  "暴君",
  "救世主",
  "カリスマ",
  "支配度"
];

function sanitizeJargon(text) {
  let out = String(text || "").trim();
  for (const term of FORBIDDEN_TERMS) {
    if (out.includes(term)) {
      out = out.split(term).join("地層の気配");
    }
  }
  return out;
}

function clampInt(v, min, max, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function clampFloat(v, min, max, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function corsHeaders(methods = "POST, OPTIONS") {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": "Content-Type, X-Strata-Delete-Token"
  };
}

/* ============================================================================
 * PER-IP SLIDING WINDOW RATE LIMITER
 * ============================================================================ */

const RATE_BUCKETS = new Map();
const MAX_RATE_KEYS = 2000;

function checkRateLimit(request, bucketName, limit, windowMs) {
  const ip =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "local";
  const now = Date.now();
  const key = `${bucketName}:${ip}`;
  let entry = RATE_BUCKETS.get(key);
  if (!entry || now - entry.windowStart >= windowMs) {
    entry = { count: 0, windowStart: now };
  }
  entry.count += 1;
  RATE_BUCKETS.set(key, entry);

  if (RATE_BUCKETS.size > MAX_RATE_KEYS) {
    for (const [k, v] of RATE_BUCKETS.entries()) {
      if (now - v.windowStart >= windowMs || RATE_BUCKETS.size > MAX_RATE_KEYS) {
        RATE_BUCKETS.delete(k);
      }
      if (RATE_BUCKETS.size <= Math.floor(MAX_RATE_KEYS * 0.75)) break;
    }
  }

  if (entry.count > limit) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.windowStart + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
}

/* ============================================================================
 * CLOUD SHARED WORLDS (/api/worlds, /api/worlds/:id) — WORLDS_KV
 * ============================================================================ */

const WORLD_GALLERY_KEY = "world:gallery";
const WORLD_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days
const MAX_SNAPSHOT_B64_LEN = 2_800_000; // ~2 MiB binary cap
const MAX_META_JSON_LEN = 64_000;
const MAX_GALLERY_ITEMS = 20;

const WORLD_REPORT_HIDE_THRESHOLD = 3;

function generateWorldId() {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let id = "";
  for (let i = 0; i < 8; i++) {
    id += chars[bytes[i] % chars.length];
  }
  return id;
}

function generateDeleteToken() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let tok = "";
  for (let i = 0; i < 24; i++) {
    tok += chars[bytes[i] % chars.length];
  }
  return tok;
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(str || "")));
  const bytes = new Uint8Array(buf);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function validateSnapshotPrefix(b64, gz) {
  if (typeof b64 !== "string" || b64.length < 16 || b64.length > MAX_SNAPSHOT_B64_LEN) {
    return false;
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64.slice(0, 64)) || !/^[A-Za-z0-9+/=\s]+$/.test(b64)) {
    return false;
  }
  try {
    const head = atob(b64.slice(0, 16));
    if (head.length < 8) return false;
    if (gz) {
      return head.charCodeAt(0) === 0x1f && head.charCodeAt(1) === 0x8b;
    }
    return head.slice(0, 8) === "STRATA01";
  } catch (_) {
    return false;
  }
}

/* ============================================================================
 * L3 ARCHAEOLOGICAL CHRONICLE (/api/chronicle)
 * ============================================================================ */

function validateDigest(raw) {
  if (!raw || typeof raw !== "object") return null;
  const reason = ["era", "collapse", "manual"].includes(raw.reason) ? raw.reason : "era";
  const climate = Array.isArray(raw.climate_vector)
    ? raw.climate_vector.slice(0, 6).map((x) => clampFloat(x, -2, 2, 0))
    : [0, 0, 0, 0, 0, 0];
  return {
    seed: clampInt(raw.seed, 0, 9999999, 4201),
    year: clampInt(raw.year, 0, 100000, 1),
    season: clampInt(raw.season, 0, 4, 1),
    reason,
    population: clampInt(raw.population, 0, 20000, 0),
    structures: clampInt(raw.structures, 0, 20000, 0),
    bonds: clampInt(raw.bonds, 0, 80000, 0),
    river_bridges: clampInt(raw.river_bridges, 0, 20000, 0),
    closed_bridges: clampInt(raw.closed_bridges, 0, 500, 0),
    bridges_collapsed_total: clampInt(raw.bridges_collapsed_total, 0, 10000, 0),
    catastrophe_kind: clampInt(raw.catastrophe_kind, 0, 10, 0),
    collapses_total: clampInt(raw.collapses_total, 0, 100000, 0),
    courtyards: clampInt(raw.courtyards, 0, 20000, 0),
    express_corridors: clampInt(raw.express_corridors, 0, 20000, 0),
    megastructures: clampInt(raw.megastructures, 0, 20000, 0),
    cautious_ratio: clampFloat(raw.cautious_ratio, 0, 1, 0),
    ruin_dweller_ratio: clampFloat(raw.ruin_dweller_ratio, 0, 1, 0),
    climate_vector: climate,
    dialect_divergence: clampFloat(raw.dialect_divergence, 0, 1, 0),
    rumor_carriers: clampInt(raw.rumor_carriers, 0, 20000, 0),
    rumor_peak_carriers: clampInt(raw.rumor_peak_carriers, 0, 20000, 0),
    rumor_gen_span: clampInt(raw.rumor_gen_span, 0, 999, 0),
    rumor_tone: clampFloat(raw.rumor_tone, -1, 1, 0),
    rumor_echo_hint: sanitizeJargon(String(raw.rumor_echo_hint || "").slice(0, 120)),
    weather_label: sanitizeJargon(String(raw.weather_label || "快晴").slice(0, 20)),
    forest_tiles: clampInt(raw.forest_tiles, 0, 20000, 0),
    food_supply: clampFloat(raw.food_supply, 0, 100000, 0),
    granary_count: clampInt(raw.granary_count, 0, 20000, 0),
    hungry_citizens: clampInt(raw.hungry_citizens, 0, 20000, 0),
    famine_years_total: clampInt(raw.famine_years_total, 0, 100000, 0),
    infected_count: clampInt(raw.infected_count, 0, 20000, 0),
    epidemic_waves_total: clampInt(raw.epidemic_waves_total, 0, 10000, 0),
    plague_deaths_total: clampInt(raw.plague_deaths_total, 0, 1000000, 0),
    active_ooparts: clampInt(raw.active_ooparts, 0, 20000, 0),
    ooparts_created_total: clampInt(raw.ooparts_created_total, 0, 100000, 0),
    ooparts_lost_total: clampInt(raw.ooparts_lost_total, 0, 100000, 0),
    active_hubs: clampInt(raw.active_hubs, 0, 50, 0),
    open_gathering_eras: clampInt(raw.open_gathering_eras, 0, 10000, 0),
    closed_enclosure_eras: clampInt(raw.closed_enclosure_eras, 0, 10000, 0)
  };
}

function synthesizeDeterministicChronicle(d) {
  const hash = ((d.seed * 37) ^ (d.year * 131) ^ (d.collapses_total * 977) ^ (d.megastructures * 17) ^ (d.bridges_collapsed_total * 13)) >>> 0;
  const pick = (arr) => arr[hash % arr.length];

  const seasonWord = ["", "雪解けの増水期", "濃霧と湿潤期", "乾燥した強風期", "凍結と沈降期"][d.season] || "転換期";
  const verticalTilt = d.climate_vector[0] || 0;
  const resonanceTilt = d.climate_vector[3] || 0;
  const hasDialectSplit = d.dialect_divergence > 0.28;
  const hasRumorWave = d.rumor_peak_carriers >= 6 || d.rumor_gen_span >= 1;

  let eraTitle;
  let excavationNote;
  let mythicRumor;

  if (d.reason === "collapse" && (d.catastrophe_kind === 5 || d.bridges_collapsed_total > 0)) {
    eraTitle = pick(["大洪水と落橋の断層", "増水決壊と川底の碑", "石橋崩落の堆積期"]);
    excavationNote =
      `第${d.year}年層（${seasonWord}・${d.weather_label}）の河床から、濁流に流された石橋の橋脚と厚い泥砂層を確認。` +
      `累計${d.bridges_collapsed_total || 1}本のアーチ橋が増水で崩落したが、住民たちは旧橋跡の忌避痕を避け、` +
      `上流や下流へ新たな渡河橋（現在${d.closed_bridges}本）を架け直した痕跡が残る。`;
    mythicRumor = pick([
      "「あの増水の夜、中央の石が抜けた途端に橋ごと川へ呑み込まれた。以来、誰も同じ淵へは架けない」",
      "「川底をさらうと古い橋桁がまだ眠っている。それでも両岸の連中はまた別の瀬を選んで石を渡した」"
    ]);
  } else if (d.reason === "collapse") {
    eraTitle = pick(["灰層断絶期", "大沈降と再積層の時代", "黒焦げの境界層", "崩落後の中断期"]);
    excavationNote =
      `第${d.year}年層（${seasonWord}・${d.weather_label}）に連続した焼灰と砕石の断層面を確認。` +
      `直前まで連結していた${d.structures}基の石組のうち中核部が一気に基礎ごと沈降し、` +
      `その崩落縁を避ける形で${d.courtyards}か所の空き地と仮設回廊が再配置された痕跡が残る。`;
    mythicRumor = pick([
      "「あの崩落の翌朝から、古い石段の匂いを覚えている者は誰一人南の窪地へ戻らなかった」",
      "「塔の頂が折れた夜、砕けた梁を拾い集めた連中だけが煙の跡に新しい柱を立てたという」",
      "「地面が一度大きく沈んだあと、川沿いの踏み分け道はすべて別の方角へ折れ曲がった」"
    ]);
  } else if (d.megastructures >= 220) {
    eraTitle = pick(["四方支持・尖塔林立期", "巨石垂直集積の時代", "高塔群と中庭空洞期", "重層尖塔の隆盛層"]);
    excavationNote =
      `第${d.year}年層（${d.weather_label}）の試掘では、四方を隣接壁に支えられた高層尖塔が${d.megastructures}基確認された。` +
      `密集帯の内部には${d.courtyards}か所の囲い中庭が意図せず空洞として保存され、` +
      `周囲の乾いた石壁群とは対照的な湿潤土壌と${d.express_corridors}本の直線回廊が共存している。`;
    mythicRumor = pick([
      "「高い塔の根元を掘るほど古い時代の焼石が出る。天へ伸びる柱ほど過去の重みにしがみついている」",
      "「囲われた中庭の石畳だけはなぜか煤がつかない。壁の組み方そのものが風を折っているのだ」",
      "「四隅の支えが一つ抜けただけで、隣り合う塔まで一斉に軋んだという言い伝えが残る」"
    ]);
  } else if (d.closed_bridges >= 2 || d.river_bridges >= 50) {
    eraTitle = pick(["渡河回廊の拡張期", "双岸石橋の定着期", "アーチ架橋網の時代"]);
    excavationNote =
      `第${d.year}年層では両岸を完全に結ぶ石造アーチ橋が${d.closed_bridges}本（計${d.river_bridges}区画）確認され、` +
      `${d.express_corridors}本の直線回廊が両岸の集落を直接貫通している。` +
      `橋脚周辺の堆積物から、対岸同士で異質な石材加工と居住習性が混ざり始めた兆候が読み取れる。`;
    mythicRumor = pick([
      "「石橋の灯りが対岸まで繋がってから、川面の霧の匂いまで両岸で混ざり始めた」",
      "「対岸の連中は古い焦げ跡を恐れない。橋が繋がってから境界の空気が変わった」"
    ]);
  } else if (d.ruin_dweller_ratio >= 0.18 || resonanceTilt > 0.35) {
    eraTitle = pick(["旧層再占有と二極化期", "瓦礫共生区の分化層", "禁忌跡の再利用期"]);
    excavationNote =
      `第${d.year}年層の層位解析では、かつて忌避されていた旧崩落跡の直上に再利用石材の構造群が集中している。` +
      `住民層のうち約${Math.round(d.cautious_ratio * 100)}%を占める水辺の慎重な定住帯と、` +
      `旧地層の上で独自に増築を続ける${Math.round(d.ruin_dweller_ratio * 100)}%の再占有帯とが明瞭に分離した。`;
    mythicRumor = pick([
      "「瓦礫を掘り起こして暮らす者たちと、新しい水辺だけを好む者たちは、同じ街にいて交わらない」",
      "「誰も近寄らないはずの古い窪地で、夕暮れになると細い窓明かりがいくつも点る」"
    ]);
  } else {
    const heightNote = verticalTilt > 0.15 ? "上層への積み増し傾向" : "水平な張り出し傾向";
    eraTitle = pick(["初期定着と獣道硬化期", "水辺集落の萌芽層", "自然街路骨格の形成期"]);
    excavationNote =
      `第${d.year}年層（${d.weather_label}）は${d.structures}基の連結構造（連結点${d.bonds}か所）と${d.courtyards}か所の中庭空洞からなる。` +
      `繰り返された往来によって踏み固められた獣道が建築の侵食を押し留め、` +
      `${heightNote}を帯びた自然発生的な街路網の骨格が現れ始めている。`;
    mythicRumor = pick([
      "「最初に歩かれた細い獣道が、何十年経ってもそのまま大通りの輪郭になっている」",
      "「川霧が濃い季節に積まれた石ほど、乾いた年になっても崩れにくいと石工たちは語る」"
    ]);
  }

  if (d.closed_bridges >= 1 && !eraTitle.includes("橋") && !eraTitle.includes("渡河")) {
    excavationNote += ` 東西を結ぶ石橋は現在${d.closed_bridges}本${d.bridges_collapsed_total > 0 ? `（過去の落橋${d.bridges_collapsed_total}本）` : ""}。`;
  }
  if (d.forest_tiles > 400) {
    excavationNote += ` 外縁にはなお約${d.forest_tiles}区画の豊かな雑木林が残り、雨期のたびに土を留めていた。`;
  }
  if (hasDialectSplit) {
    excavationNote += " 東西の川岸で赤土瓦の切妻屋根と藍石板の方形屋根が明確に別々の文化圏を形成している。";
  }
  if (d.famine_years_total > 0) {
    excavationNote += ` 過去の飢饉（累計${d.famine_years_total}年）を経た層には、冬の欠乏に備えて中庭の畑と石倉（現在${d.granary_count}か所）へ穀物を蓄えた痕跡が残る。`;
  } else if (d.granary_count >= 3) {
    excavationNote += ` 街の要所に${d.granary_count}か所の石倉が自然発生し、中庭の収穫や川魚・森の木の実を冬越し用に蓄えていた。`;
  }
  if (d.epidemic_waves_total > 0 || d.plague_deaths_total >= 15) {
    excavationNote += ` 密集した湿潤層には流行り病の波（累計${d.epidemic_waves_total || 1}波）が通過した痕跡が残り、回復した住民はわずかに耐性を得たが世代や季節を越えて再燃を繰り返した。`;
  }
  if (d.ooparts_created_total > 0 || d.active_ooparts > 0 || d.ooparts_lost_total > 0) {
    excavationNote += ` 地層からは周囲の建築水準を遥かに超える精巧な石組み・傑作遺構（現存${d.active_ooparts}基／散逸${d.ooparts_lost_total}基）が掘り出されたが、後世の住民はその構造を再現・補修できず、やがて風化とともに失われた技法として記録される。`;
  }
  if (d.closed_enclosure_eras > 0 && d.open_gathering_eras > 0) {
    excavationNote += ` 欠乏や疫病の層では、名も残らぬ案内者のもとで石倉を開いた集いの時期（${d.open_gathering_eras}期）と、同じ匂いの身内だけで倉口を固めた囲い込みの時期（${d.closed_enclosure_eras}期）とが、幾度も振り子のように入れ替わっていた。`;
  } else if (d.closed_enclosure_eras > 0) {
    excavationNote += ` 欠乏が長引いた層位には、名も残らぬ先導者の周囲へ同じ方角の住民だけが寄り集まり、よそ者を石倉から遠ざけた囲い込みの痕跡（${d.closed_enclosure_eras}期）が刻まれている。`;
  } else if (d.open_gathering_eras > 0) {
    excavationNote += ` 危機の年層からは、名も残らぬ穏やかな者の軒先へ人々が自然と集まり、石倉の穀物を分け合った開かれた集いの跡（${d.open_gathering_eras}期）が確認された。`;
  }
  if (hasRumorWave) {
    const spanTxt = d.rumor_gen_span >= 1 ? `約${d.rumor_gen_span + 1}世代にわたり` : "路地や中庭の焚き火づてに";
    const toneWord = d.rumor_tone >= 0.12 ? "不思議な安らぎの言い伝え" : d.rumor_tone <= -0.12 ? "不吉な風の予兆" : "姿なき声の噂";
    excavationNote += ` さらに${spanTxt}最大${d.rumor_peak_carriers}名へ広がった「${toneWord}」の残響が、石積みの向きや禁忌跡に微かな痕跡として刻まれている。`;
    if (d.rumor_echo_hint) {
      mythicRumor = `「${d.rumor_echo_hint}——やがて元の言葉は忘れられ、夜の中庭にだけ言い伝えが残った」`;
    }
  }

  return {
    era_title: sanitizeJargon(eraTitle),
    excavation_note: sanitizeJargon(excavationNote),
    mythic_rumor: sanitizeJargon(mythicRumor),
    source: "cf-worker-L3"
  };
}

const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
const ALLOWED_BYOK_MODELS = new Set([
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-4-neon",
  "gemini-4-carbon",
  "gemini-4-argon"
]);

function normalizeGeminiModel(name) {
  const m = String(name || "").trim();
  if (m === "gemini-helium") return DEFAULT_GEMINI_MODEL;
  return m;
}

function resolveGeminiModel(env, requestedModel) {
  const reqNorm = normalizeGeminiModel(requestedModel);
  if (reqNorm && ALLOWED_BYOK_MODELS.has(reqNorm)) {
    return reqNorm;
  }
  const envModel = normalizeGeminiModel(env.LLM_MODEL);
  if (envModel) return envModel;
  return DEFAULT_GEMINI_MODEL;
}

function resolveThinkingLevel(model, preferred) {
  if (preferred === "MINIMAL" && model !== "gemini-3.5-flash-lite") {
    return "LOW";
  }
  return preferred;
}

function extractCandidateJson(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const text = parts
    .filter((pt) => pt && !pt.thought && typeof pt.text === "string")
    .map((pt) => pt.text)
    .join("")
    .trim();
  if (!text) return null;
  return JSON.parse(text);
}

const CHRONICLE_JSON_SCHEMA = {
  type: "object",
  properties: {
    era_title: { type: "string", description: "8〜14文字の時代名" },
    excavation_note: { type: "string", description: "90〜155文字の発掘調査ノート" },
    mythic_rumor: { type: "string", description: "40〜70文字の当時の噂話（鉤括弧付き）" }
  },
  required: ["era_title", "excavation_note", "mythic_rumor"]
};

const CHAT_JSON_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string", description: "55〜145文字の自然な日本語の一人称台詞" },
    inner_delusion: { type: "string", description: "会話後に胸の内に沈殿した1文の勝手な思い込み(45文字以内)" },
    valence: { type: "number" },
    arousal: { type: "number" },
    scent_delta: { type: "number" },
    fear_delta: { type: "number" }
  },
  required: ["reply", "inner_delusion", "valence", "arousal", "scent_delta", "fear_delta"]
};

async function generateWithGemini(digest, env) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const model = resolveGeminiModel(env, null);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const prompt = [
    "あなたは数百年後の都市考古学者です。以下の発掘データ（JSON）のみを根拠に、この時代の地層から読み取れる都市の変遷を日本語で記録してください。",
    "絶対制約:",
    "- 専門理論用語・システム用語（川底、L0〜L3、SRP、DeltaNet、WASM、OU過程、シミュレーション、エージェント、パラメータ、IQ、知能指数、ギフテッド、6シグマ、偏差値、異才の匠、暴君、救世主、カリスマ、支配度等）は一切禁止。",
    "- 物理的・感覚的な考古学フィールドノートとして簡潔に描写する。",
    "- weather_label や forest_tiles（残存森林量）から季節・植生・気候の手触りを織り込む。",
    "- closed_bridges（両岸を繋ぐ石橋の本数）・bridges_collapsed_total（過去の落橋数）・catastrophe_kind===5（大洪水）がある場合は、増水と落橋・別の瀬での架け直しを物理的痕跡として織り込む。",
    "- granary_count（石倉数）・famine_years_total（過去の飢饉年数）・food_supply がある場合は、中庭の畑・川魚・木の実・冬越し石倉への備蓄痕を自然に織り込む。",
    "- epidemic_waves_total > 0 または plague_deaths_total >= 15 の場合は、湿潤層や密集帯を通過した流行り病の痕跡と回復後の微弱な耐性を自然に織り込む。",
    "- ooparts_created_total > 0 または active_ooparts > 0 または ooparts_lost_total > 0 の場合は、周囲の建築水準を遥かに超える精巧な石組み・傑作遺構と、後世が再現・補修できず風化した「失われた技法」の痕跡を自然に織り込む。",
    "- open_gathering_eras > 0 または closed_enclosure_eras > 0 の場合は、名も残らぬ案内者のもとで石倉を開いた集いの時期や、同じ匂いの身内だけで倉口を固めた囲い込みの時期を、英雄・悪役の名を付けず物理的な痕跡として織り込む。",
    "- dialect_divergence > 0.28 の場合は東西や地区ごとの屋根様式（赤土瓦・藍石板）の文化分化に言及する。",
    "- rumor_peak_carriers >= 6 または rumor_gen_span >= 1 の場合は、rumor_echo_hint と世代を跨いだ噂・言い伝えの痕跡を織り込む。",
    "",
    "発掘データ:",
    JSON.stringify(digest)
  ].join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, "LOW") },
          responseMimeType: "application/json",
          responseJsonSchema: CHRONICLE_JSON_SCHEMA
        }
      }),
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    const parsed = extractCandidateJson(data);
    if (!parsed?.era_title || !parsed?.excavation_note) return null;
    return {
      era_title: sanitizeJargon(parsed.era_title),
      excavation_note: sanitizeJargon(parsed.excavation_note),
      mythic_rumor: sanitizeJargon(parsed.mythic_rumor || ""),
      source: model
    };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/* ============================================================================
 * UZU L3 FOCUSED RESIDENT DIALOGUE (/api/chat)
 * ============================================================================ */

function normalizeSex(rawSex, citizenId) {
  const s = String(rawSex || "").trim().toLowerCase();
  if (s === "female" || s === "f" || s === "0" || s === "女性") return "female";
  if (s === "male" || s === "m" || s === "1" || s === "男性") return "male";
  const h = Math.imul(Number(citizenId || 1), 2654435761) >>> 0;
  return (((h >>> 16) ^ (h >>> 8)) & 1) === 1 ? "male" : "female";
}

function classifyAgeGroup(ageYears) {
  const age = Number(ageYears || 24);
  if (age < 15) return "child";
  if (age < 30) return "youth";
  if (age < 55) return "adult";
  return "elder";
}

function getVoiceProfile(ageYears, sex) {
  const age = Math.floor(ageYears);
  const group = classifyAgeGroup(age);
  const isMale = sex === "male";
  const key = `${group}_${isMale ? "m" : "f"}`;

  const profiles = {
    child_m: {
      group, sex: "male", sexLabel: "男性", groupLabel: "子ども（男の子）",
      pronoun: "ぼく", you: "きみ",
      styleHint: "一人称「ぼく」。素直で好奇心が強く、背の低い子ども目線（石積みの高さや大人の動きを見上げる）。語尾は「〜だよ」「〜んだ」「〜ね」「〜かな？」。",
      horizonHint: "あそび、ともだち、ごはんやおやつ、高い石のかべ、橋をわたる冒険、あつい/さむい/おなかがすいた等、子どもの目線の世界だけで話す。",
      kanjiRule: "小学1〜3年までのやさしい漢字とひらがなだけを使う。難しい熟語（崩落・尖塔・備蓄・穀物・流行り病・精巧・往来・作柄・囲い込み・気配・遺構・継承・警戒・瓦礫・石畳・軒先など）は絶対に使わない。",
      d: "だよ", nda: "んだ", neV: "ね", neN: "だね", yo: "よ", na: "なあ", ka: "かな", kedo: "なんだけど、",
      sigh: "うーん……", huh: "えっ、なに？", listen: "……うん、聞こえてるよ！"
    },
    child_f: {
      group, sex: "female", sexLabel: "女性", groupLabel: "子ども（女の子）",
      pronoun: "わたし", you: "あなた",
      styleHint: "一人称「わたし」。無邪気で感覚が鋭く、匂いや音や光によく気づく子ども目線。語尾は「〜だよ」「〜の」「〜ね」「〜かな？」。",
      horizonHint: "あそび、ともだち、ごはん、お花や木のみ、橋のむこう、においや音、あつい/さむい等、子どもの目線の世界だけで話す。",
      kanjiRule: "小学1〜3年までのやさしい漢字とひらがなだけを使う。難しい熟語（崩落・尖塔・備蓄・穀物・流行り病・精巧・往来・作柄・囲い込み・気配・遺構・継承・警戒・瓦礫・石畳・軒先など）は絶対に使わない。",
      d: "だよ", nda: "の", neV: "ね", neN: "だね", yo: "よ", na: "なぁ", ka: "かな", kedo: "なんだけど、",
      sigh: "うぅ……", huh: "えっ、だあれ？", listen: "……うん、聞こえてるよ。"
    },
    youth_m: {
      group, sex: "male", sexLabel: "男性", groupLabel: "若者（青年）",
      pronoun: "俺", you: "あんた",
      styleHint: "一人称「俺」。勢いがあり率直で少しぶっきらぼうな若い男性口調。語尾は「〜だぜ」「〜んだぜ」「〜な」「〜かよ」。",
      horizonHint: "対岸への移動や旅、街の噂、仕事や腕試し、仲間との関係など、若者らしい好奇心と行動範囲で話す。",
      kanjiRule: "自然な大人の口語日本語を使う。",
      d: "だぜ", nda: "んだぜ", neV: "な", neN: "だな", yo: "ぜ", na: "な", ka: "かよ", kedo: "なんだけど、",
      sigh: "ったく……", huh: "なんだよ、", listen: "……ああ、聞こえてるぜ。"
    },
    youth_f: {
      group, sex: "female", sexLabel: "女性", groupLabel: "若者（若い女性）",
      pronoun: "あたし", you: "あんた",
      styleHint: "一人称「あたし」。快活で少し勝気、でも周囲の空気や噂には敏感な若い女性口調。語尾は「〜よ」「〜のよ」「〜よね」。",
      horizonHint: "対岸の様子、街の噂や人付き合いの空気、手仕事やこれからどう暮らすかなど、若者らしい好奇心と敏感さで話す。",
      kanjiRule: "自然な大人の口語日本語を使う。",
      d: "よ", nda: "のよ", neV: "よね", neN: "よね", yo: "よ", na: "ね", ka: "よ", kedo: "なんだけど、",
      sigh: "はぁ……", huh: "なに、急に？", listen: "……ええ、聞こえてるわよ。"
    },
    adult_m: {
      group, sex: "male", sexLabel: "男性", groupLabel: "壮年（男性）",
      pronoun: "俺", you: "あんた",
      styleHint: "一人称「俺」。現実的で生活感と職人気質のある壮年男性口調。語尾は「〜だ」「〜んだ」「〜な」「〜だろう」。",
      horizonHint: "日々の仕事、石倉や食料のやりくり、家族や隣人、痛んだ壁や橋の手入れなど、生活を支える現実的な目線で話す。",
      kanjiRule: "自然な大人の口語日本語を使う。",
      d: "だ", nda: "んだ", neV: "な", neN: "だな", yo: "よ", na: "な", ka: "か", kedo: "なんだが、",
      sigh: "ふぅ……", huh: "なんだ、", listen: "……ああ、聞こえてるよ。"
    },
    adult_f: {
      group, sex: "female", sexLabel: "女性", groupLabel: "壮年（女性）",
      pronoun: "私", you: "あなた",
      styleHint: "一人称「私」。落ち着いて芯があり、街の暮らしや人の流れをよく見ている壮年女性口調。語尾は「〜よ」「〜のよ」「〜わね」「〜かしら」。",
      horizonHint: "日々の暮らし、石倉と食料、ご近所の様子、季節ごとの手間や家の傷みなど、街を支える落ち着いた目線で話す。",
      kanjiRule: "自然な大人の口語日本語を使う。",
      d: "よ", nda: "のよ", neV: "わね", neN: "ね", yo: "わ", na: "ね", ka: "かしら", kedo: "なんだけど、",
      sigh: "ふぅ……", huh: "まあ、どなた？", listen: "……ええ、聞こえているわ。"
    },
    elder_m: {
      group, sex: "male", sexLabel: "男性", groupLabel: "高齢（長老・男性）",
      pronoun: "わし", you: "おぬし",
      styleHint: "一人称「わし」。長い歳月と何層もの崩落を見てきた重みと達観のある高齢男性口調。語尾は「〜じゃ」「〜のじゃ」「〜のう」「〜わい」。",
      horizonHint: "何十年にもわたる崩落、落ちて消えた橋、埋もれた古い石層、入れ替わっていく若者たちを静かに見守る目線で話す。",
      kanjiRule: "年長者らしい落ち着いた自然な日本語を使う。",
      d: "じゃ", nda: "のじゃ", neV: "のう", neN: "じゃのう", yo: "わい", na: "のう", ka: "かのう", kedo: "じゃが、",
      sigh: "やれやれ……", huh: "むっ、何者じゃ。", listen: "……うむ、ちゃんと聞こえておるぞ。"
    },
    elder_f: {
      group, sex: "female", sexLabel: "女性", groupLabel: "高齢（長老・女性）",
      pronoun: "あたし", you: "あんた",
      styleHint: "一人称「あたし」。穏やかで含蓄があり、長い暮らしの知恵と静かな諦観が滲む高齢女性口調。語尾は「〜だよ」「〜のさ」「〜ねぇ」「〜もんだよ」。",
      horizonHint: "何十年も見てきた街の盛衰、消えた橋や古い石、世代が入れ替わる暮らしの知恵を穏やかに語る。",
      kanjiRule: "年長者らしい落ち着いた自然な日本語を使う。",
      d: "だよ", nda: "のさ", neV: "ねぇ", neN: "だねぇ", yo: "よ", na: "ねぇ", ka: "かねぇ", kedo: "なんだけどね、",
      sigh: "やれやれ……", huh: "おやまあ、", listen: "……ああ、ちゃんと聞こえてるよ。"
    }
  };
  return profiles[key] || profiles.adult_m;
}

function validateChatRequest(raw) {
  if (!raw || typeof raw !== "object" || !raw.perception || typeof raw.perception !== "object") {
    return null;
  }
  const userMessage = String(raw.user_message || "").trim().slice(0, 400);
  if (!userMessage) return null;

  const p = raw.perception;
  const history = Array.isArray(raw.chat_history)
    ? raw.chat_history.slice(-6).map((h) => ({
        role: h && h.role === "resident" ? "resident" : "user",
        text: String(h?.text || "").slice(0, 240)
      }))
    : [];

  const reqModel = normalizeGeminiModel(typeof raw.model === "string" ? raw.model : "");
  const citizenId = clampInt(p.citizen_id, 1, 99999999, 1);
  const ageYears = clampFloat(p.age_years, 0, 150, 24);
  const sex = normalizeSex(p.sex, citizenId);

  return {
    user_message: userMessage,
    byok_key: typeof raw.api_key === "string" ? raw.api_key.trim().slice(0, 180) : "",
    requested_model: ALLOWED_BYOK_MODELS.has(reqModel) ? reqModel : "",
    past_conversation_summary: typeof raw.past_conversation_summary === "string" ? sanitizeJargon(raw.past_conversation_summary.trim().slice(0, 160)) : "",
    chat_history: history,
    perception: {
      citizen_id: citizenId,
      lineage_id: clampInt(p.lineage_id, 1, 99999999, 1),
      generation: clampInt(p.generation, 1, 9999, 1),
      generation_hops: clampInt(p.generation_hops, 0, 999, 0),
      age_years: ageYears,
      sex,
      age_group: classifyAgeGroup(ageYears),
      year: clampInt(p.year, 1, 100000, 5),
      day_of_year: clampInt(p.day_of_year, 1, 365, 1),
      time_of_day_label: String(p.time_of_day_label || "昼").slice(0, 20),
      season_label: String(p.season_label || "増水期").slice(0, 20),
      place_desc: String(p.place_desc || "石畳の路地").slice(0, 120),
      nearby_people: clampInt(p.nearby_people, 0, 500, 0),
      nearby_megas: clampInt(p.nearby_megas, 0, 50, 0),
      nearby_courtyards: clampInt(p.nearby_courtyards, 0, 50, 0),
      nearby_bridges: clampInt(p.nearby_bridges, 0, 50, 0),
      nearby_water: clampInt(p.nearby_water, 0, 50, 0),
      closed_bridges: clampInt(p.closed_bridges, 0, 500, 0),
      bridges_collapsed_total: clampInt(p.bridges_collapsed_total, 0, 10000, 0),
      near_forest: clampInt(p.near_forest, 0, 50, 0),
      local_scar: clampFloat(p.local_scar, 0, 1, 0),
      local_strata: clampFloat(p.local_strata, 0, 10, 0),
      action_state: String(p.action_state || "歩いている").slice(0, 40),
      structures_built: clampInt(p.structures_built, 0, 100000, 0),
      collapses_survived: clampInt(p.collapses_survived, 0, 1000, 0),
      g_scar: clampFloat(p.g_scar, -2, 2, 0.2),
      crowd_pref: clampFloat(p.crowd_pref, -1, 1, 0),
      gut_tone: clampFloat(p.gut_tone, -1, 1, 0),
      energy: clampFloat(p.energy, 0, 2, 0.7),
      somatic_state: String(p.somatic_state || "落ち着いている").slice(0, 80),
      temperament_hint: String(p.temperament_hint || "慎重な気質").slice(0, 100),
      recent_sensations: Array.isArray(p.recent_sensations)
        ? p.recent_sensations.slice(0, 6).map((s) => String(s).slice(0, 80))
        : [],
      time_gap_years: clampFloat(p.time_gap_years, 0, 1000, 0),
      time_gap_label: String(p.time_gap_label || "初めて").slice(0, 40),
      ancestor_legacy: String(p.ancestor_legacy || "").slice(0, 180),
      prev_delusion: String(p.prev_delusion || "").slice(0, 140),
      in_catastrophe: Boolean(p.in_catastrophe),
      catastrophe_label: String(p.catastrophe_label || "").slice(0, 40),
      vortex_active: Boolean(p.vortex_active),
      just_inherited: Boolean(p.just_inherited),
      dialect_label: sanitizeJargon(String(p.dialect_label || "石畳の混成地区").slice(0, 60)),
      is_night: Boolean(p.is_night),
      carrying_rumor: Boolean(p.carrying_rumor),
      rumor_tone_hint: sanitizeJargon(String(p.rumor_tone_hint || "").slice(0, 40)),
      nearby_rumor_carriers: clampInt(p.nearby_rumor_carriers, 0, 500, 0),
      rumor_echo_hint: sanitizeJargon(String(p.rumor_echo_hint || "").slice(0, 120)),
      city_rumor_carriers: clampInt(p.city_rumor_carriers, 0, 20000, 0),
      recent_self_speech: sanitizeJargon(String(p.recent_self_speech || "").slice(0, 180)),
      weather_label: sanitizeJargon(String(p.weather_label || "快晴").slice(0, 20)),
      role_tag: clampInt(p.role_tag, 0, 10, 0),
      role_label: sanitizeJargon(String(p.role_label || "路地歩み").slice(0, 30)),
      bond_partner_id: clampInt(p.bond_partner_id, 0, 99999999, 0),
      bond_kind_label: sanitizeJargon(String(p.bond_kind_label || "").slice(0, 30)),
      bond_partner_age: clampInt(p.bond_partner_age, -1, 150, -1),
      bond_partner_sex_label: sanitizeJargon(String(p.bond_partner_sex_label || "").slice(0, 12)),
      bond_partner_alive: Boolean(p.bond_partner_alive),
      satiety: clampFloat(p.satiety, 0, 1, 0.65),
      satiety_label: sanitizeJargon(String(p.satiety_label || "腹具合はちょうどよい").slice(0, 40)),
      last_meal_kind: clampInt(p.last_meal_kind, 0, 10, 0),
      last_meal_label: sanitizeJargon(String(p.last_meal_label || "まだ口にしていない").slice(0, 40)),
      near_food: clampFloat(p.near_food, 0, 100, 0),
      granary_count: clampInt(p.granary_count, 0, 20000, 0),
      hungry_citizens: clampInt(p.hungry_citizens, 0, 20000, 0),
      stress_cause: clampInt(p.stress_cause, 0, 4, 0),
      health_state: clampInt(p.health_state, 0, 3, 0),
      health_label: sanitizeJargon(String(p.health_label || "健やか").slice(0, 40)),
      near_sick: clampInt(p.near_sick, 0, 500, 0),
      infected_count: clampInt(p.infected_count, 0, 20000, 0),
      epidemic_waves_total: clampInt(p.epidemic_waves_total, 0, 10000, 0),
      mind_tier: clampInt(p.mind_tier, 0, 2, 0),
      near_ooparts: clampInt(p.near_ooparts, 0, 50, 0),
      near_lost_ooparts: clampInt(p.near_lost_ooparts, 0, 50, 0),
      active_ooparts: clampInt(p.active_ooparts, 0, 20000, 0),
      ooparts_lost_total: clampInt(p.ooparts_lost_total, 0, 20000, 0),
      hub_tier: clampInt(p.hub_tier, 0, 2, 0),
      hub_stance: clampInt(p.hub_stance, -1, 1, 0),
      following_id: clampInt(p.following_id, 0, 99999999, 0),
      follow_stance: clampInt(p.follow_stance, -1, 1, 0),
      open_gathering_eras: clampInt(p.open_gathering_eras, 0, 10000, 0),
      closed_enclosure_eras: clampInt(p.closed_enclosure_eras, 0, 10000, 0),
      age_label: sanitizeJargon(String(p.age_label || "").slice(0, 24)),
      goal_kind: clampInt(p.goal_kind, 0, 5, 0),
      goal_dist: clampInt(p.goal_dist, 0, 256, 0),
      goal_label: sanitizeJargon(String(p.goal_label || "").slice(0, 60))
    }
  };
}

const ROLE_LEXICON = [
  { label: "路地歩み", work: "路地を巡って様子を見る", partnerPhrase: "歩幅を合わせる", sensory: "石畳の乾き具合" },
  { label: "石工", work: "石を割って壁を積む", partnerPhrase: "石の運び方で通じる", sensory: "石の重さと継ぎ目" },
  { label: "渡河人", work: "両岸の街道を往き来する", partnerPhrase: "同じ道を渡る", sensory: "川風と両岸の匂い" },
  { label: "廃墟守", work: "古い瓦礫や埋没跡を見回る", partnerPhrase: "静かな窪地を分かち合う", sensory: "古い焦げ跡と苔の匂い" },
  { label: "炉端守", work: "中庭の焚き火と畑を守る", partnerPhrase: "炉端で肩を並べる", sensory: "薪の煙と土の温み" },
  { label: "川漁師", work: "浅瀬で網を打ち魚を揚げる", partnerPhrase: "川辺で籠を並べる", sensory: "水面の濁りと川藻の匂い" },
  { label: "森番", work: "外縁の林で木の実や山菜を摘む", partnerPhrase: "木立の下を連れ立つ", sensory: "葉の湿りと樹脂の香り" },
  { label: "倉番", work: "石倉の湿気と備蓄穀物を確かめる", partnerPhrase: "倉の扉を見守る", sensory: "乾いた穀物と石室の冷気" },
  { label: "橋守", work: "石橋の欄干や橋脚を点検する", partnerPhrase: "橋桁の音を聞き分ける", sensory: "橋脚を叩く水音と揺れ" },
  { label: "看病役", work: "水や布を運んで熱のある人を看る", partnerPhrase: "弱った隣人に寄り添う", sensory: "額の熱と湯気の香り" },
  { label: "語り部", work: "街に流れた噂や先人の話を伝える", partnerPhrase: "話を交わして記憶を繋ぐ", sensory: "路地裏の囁きと反響" }
];

function getRoleLexicon(roleTag, roleLabel) {
  const idx = clampInt(roleTag, 0, ROLE_LEXICON.length - 1, -1);
  if (idx >= 0 && roleTag !== undefined && roleTag !== null) {
    return ROLE_LEXICON[idx];
  }
  const byLabel = ROLE_LEXICON.find((r) => r.label === roleLabel);
  return byLabel || ROLE_LEXICON[0];
}

function describePartnerSnippet(p) {
  if (!p.bond_partner_id || !p.bond_kind_label) return "";
  const ageSex =
    p.bond_partner_age >= 0
      ? `（${p.bond_partner_age}歳・${p.bond_partner_sex_label || "住民"}）`
      : "";
  if (p.bond_partner_alive) {
    return `${p.bond_kind_label}の#${p.bond_partner_id}${ageSex}`;
  }
  return `かつての${p.bond_kind_label}だった#${p.bond_partner_id}`;
}

const CHILD_WORD_MAP = [
  ["東岸・赤土切妻屋根の地区", "川のひがしの赤いかわらのおうち"],
  ["西岸・藍石板屋根の地区", "川のにしのあおい石のやね"],
  ["両岸の様式が混ざる石畳地区", "川のまんなかあたり"],
  ["川霧が立ち上るアーチ架橋の上", "川の上の石の橋"],
  ["四方を壁に支えられた高層尖塔の足元", "とっても高い石のとうの下"],
  ["往来が速い直線回廊の石畳", "まっすぐな大きいみち"],
  ["焚き火が揺れる囲い中庭のそば", "たきびのあるかべの中のにわ"],
  ["壁に囲まれて風が止んだ湿った中庭", "かべにかこまれたにわ"],
  ["高い尖塔群に挟まれた古い石組の軒先", "高いとうにはさまれたおうちの前"],
  ["人が積み上げた石組の軒下", "石のおうちののきした"],
  ["川を跨ぐ橋のたもと", "橋のそば"],
  ["囲い中庭へ抜ける狭い路地", "にわにつづくほそいみち"],
  ["冷たい湿気が漂う川岸の踏み分け道", "つめたい川のそばのみち"],
  ["焦げた匂いの残る古い窪地の縁", "こげたにおいのするくぼち"],
  ["過去の瓦礫が厚く埋まった高台の獣道", "むかしの石がいっぱいのおかの道"],
  ["踏み固められた自然街路の途中", "みんなが歩く石のみち"],
  ["石倉の備蓄穀物", "おくらのおこめやむぎ"],
  ["備蓄穀物", "おこめやむぎ"],
  ["備蓄", "ためたごはん"],
  ["穀物", "おこめやむぎ"],
  ["石倉", "おくら"],
  ["路地", "みち"],
  ["中庭", "にわ"],
  ["石畳", "石のみち"],
  ["石組み", "石のかべ"],
  ["石組", "石のかべ"],
  ["石造り", "石のおうち"],
  ["軒先", "おうちの前"],
  ["軒下", "やねの下"],
  ["流行り病", "あついねつ"],
  ["疫病", "あついねつ"],
  ["飢饉", "ごはんが足りない年"],
  ["精巧", "とってもきれい"],
  ["往来", "行きき"],
  ["作柄", "はたけのでき"],
  ["囲い込み", "しめだし"],
  ["身内びいき", "なかよしだけ"],
  ["共倒れ", "みんながたいへん"],
  ["崩落", "くずれ"],
  ["崩壊", "くずれ"],
  ["大洪水", "おおみず"],
  ["増水期", "雨の多いきせつ"],
  ["増水", "川がふえること"],
  ["濃霧の夏", "きりの夏"],
  ["濃霧", "きり"],
  ["快晴", "はれ"],
  ["嵐", "あらし"],
  ["凍結の冬", "さむい冬"],
  ["乾風の秋", "かぜの秋"],
  ["尖塔", "高いとう"],
  ["瓦礫", "われた石"],
  ["橋脚", "橋のあし"],
  ["欄干", "橋のてすり"],
  ["気配", "かんじ"],
  ["澱んで", "たまって"],
  ["澱", "もやもや"],
  ["緊迫", "ドキドキ"],
  ["湿潤", "じめじめ"],
  ["遺構", "ふるい石"],
  ["補修", "なおすこと"],
  ["継承", "ひきつぐこと"],
  ["境界", "さかいめ"],
  ["警戒", "こわがる"],
  ["物騒", "こわい"],
  ["切妻", "さんかくやね"],
  ["藍石板", "あおい石のやね"],
  ["腹の底に疲れが", "おなかが重くて"],
  ["高熱と咳で息が荒く、立っているだけでもつらい", "すごくあつくて、せきがでてつらい"],
  ["悪寒がして体が重く、熱が出かけている気がする", "さむくて、ねつがでそう"],
  ["熱は引いたばかりだが病み上がりでまだ本調子ではない", "ねつは下がったけど、まだちょっとだるい"],
  ["腹が減って力が入らず、食べ物のことばかり気になる", "おなかがぺこぺこで、ごはんのことばっかり考えちゃう"],
  ["空腹と疲労で足元がふらつき、余裕がない", "おなかがすいて、もうあるくのがたいへん"],
  ["胸の奥がざわつき、周囲の物音に神経が尖っている", "むねがドキドキして、いろんな音がこわい"],
  ["やや体が重だるく、慎重に周囲を窺っている", "ちょっと体がだるくて、まわりを見てる"],
  ["心が晴れやかで、風や石の手触りを穏やかに味わっている", "きぶんがよくて、風がとってもきもちいい"],
  ["気持ちが落ち着いていて足取りが軽い", "なんだかたのしくて、かるく歩ける"],
  ["良くも悪くも平常で、淡々と過ごしている", "ふつうで、元気にしてる"],
  ["空腹で少し力が出ない", "おなかがすいてちからが出ない"],
  ["そろそろ腹が減ってきた", "そろそろおなかがすいてきた"],
  ["しっかり食べて腹が満たされている", "いっぱい食べておなかいっぱい"],
  ["腹具合はちょうどよい", "おなかはちょうどいい"],
  ["中庭の畑の収穫", "にわのはたけのやさい"],
  ["森の木の実と山菜", "もりの木のみ"],
  ["川辺の魚", "川のさかな"],
  ["雑木林", "はやし"],
  ["油断できない", "気をつけないといけない"],
  ["熱病", "あついねつ"],
  ["窪地", "くぼみ"],
  ["焦げ臭さ", "こげたにおい"],
  ["轟音", "大きい音"],
  ["反響", "やまびこ"],
  ["湿度", "じめじめ"]
];

function simplifyTextForChild(str) {
  let out = String(str || "");
  for (const [hard, easy] of CHILD_WORD_MAP) {
    if (out.includes(hard)) out = out.split(hard).join(easy);
  }
  return out;
}

function simplifyRoleForChild(roleTag, fallback) {
  const labels = ["みちを歩く人", "石をつむ人", "川をわたる人", "ふるい石の見回り", "たきびの番", "さかなつり", "もりの見回り", "おくらの番", "橋の見回り", "かんびょう", "お話する人"];
  return labels[Math.floor(roleTag || 0)] || simplifyTextForChild(fallback || "みちを歩く人");
}

function synthesizeLocalResidentReply(req) {
  const p = req.perception;
  const msg = req.user_message;
  const age = Math.floor(p.age_years);
  const v = getVoiceProfile(age, p.sex);
  const isMale = v.sex === "male";
  const isChild = v.group === "child";
  const roleLex = getRoleLexicon(p.role_tag, p.role_label);
  const roleLabel = isChild ? simplifyRoleForChild(p.role_tag, p.role_label) : (p.role_label || roleLex.label);
  const goalLabel = p.goal_label ? (isChild ? simplifyTextForChild(p.goal_label) : p.goal_label) : "";

  const isIrritable = p.gut_tone < -0.22 || p.energy < 0.35;
  const isCalm = p.gut_tone > 0.22 && p.energy > 0.55;
  const isRuinDweller = p.g_scar < -0.10;
  const isCautious = p.g_scar > 0.30;

  let valence = 0.0;
  let arousal = 0.25;
  let scentDelta = 0.02;
  let fearDelta = 0.0;
  let reply = "";
  let innerDelusion = p.prev_delusion || "風の隙間から誰かの声が紛れ込んでくる";

  if (p.in_catastrophe) {
    const cat = p.catastrophe_label || "大崩落";
    if (v.group === "child") {
      reply = isMale
        ? `……うわっ、今はむりだよ！${cat}がすぐそこまで来てる、足元の石がガタガタ揺れてるんだ！`
        : `……やだ、今は話しかけないで！${cat}がすぐそこまで来てるの、壁がくずれそうでこわいよ！`;
    } else if (v.group === "elder") {
      reply = isMale
        ? `……今は口を利いておる場合じゃない！${cat}が迫っておる、昔よりずっと激しい揺れじゃ！`
        : `……今はだめだよ、${cat}がすぐそこまで来てるのさ！石が鳴いてる、早く風上へ逃げなくちゃ！`;
    } else if (v.group === "youth") {
      reply = isMale
        ? `……今は話しかけるな！${cat}がすぐそこまで来てるんだ、足元の石が軋んでる！`
        : `……ちょっと、今は無理よ！${cat}がすぐそこまで来てるの、とにかく風上へ走らないと！`;
    } else {
      reply = isMale
        ? `……今は手が離せん！${cat}がすぐそこまで来てるんだ、${p.place_desc}の奥が崩れ始めてる！`
        : `……今は構っていられないわ！${cat}が迫ってるの、${p.place_desc}の壁が傾き始めてるわ！`;
    }
    const safeCatReply = isChild ? simplifyTextForChild(sanitizeJargon(reply)) : sanitizeJargon(reply);
    return {
      reply: safeCatReply,
      inner_delusion: sanitizeJargon("崩落の轟音の中で奇妙な声が響いていた気がしたが、生き延びるだけで精一杯だった"),
      writeback: { valence: -0.4, arousal: 0.95, scent_delta: 0.0, fear_delta: 0.14 },
      source: "uzu-local-L3"
    };
  }

  if (p.just_inherited && p.ancestor_legacy) {
    if (v.group === "child") {
      reply = isMale
        ? `……えっ、今だれか呼んだ？ まえの人から「${p.ancestor_legacy}」って聞いたことがあるけど、ほんとにぼくにも聞こえるんだ！ 今は${p.place_desc}にいるよ。`
        : `……あれ、だれかの声？ まえに「${p.ancestor_legacy}」って聞いたけど、ほんとにわたしの耳にも届いたみたい。今は${p.place_desc}にいるの。`;
    } else if (v.group === "elder") {
      reply = isMale
        ? `……ほぉ、その声はまさか。昔、${p.ancestor_legacy}と聞いておったが、わしが${age}歳になってから降りてくるとはのう。今は${p.place_desc}におるわい。`
        : `……おやまあ、その声かい。昔、${p.ancestor_legacy}と聞いていたけど、あたしが${age}歳になって本当に聞こえるとはねぇ。今は${p.place_desc}にいるよ。`;
    } else if (v.group === "youth") {
      reply = isMale
        ? `……おい、今の声ってまさか${p.ancestor_legacy}っていう噂の「風の声」かよ？ 俺はまだ${age}歳だぜ、今は${p.place_desc}を歩いてるところだ。`
        : `……ちょっと待って、今の声って${p.ancestor_legacy}っていう噂の「風の声」？ あたしも${age}歳になったけど、まさか本当に聞こえるなんてね。今は${p.place_desc}よ。`;
    } else {
      reply = isMale
        ? `……なんだ、その声は。${p.ancestor_legacy}と聞いていたが、まさか俺の代にも届くとはな。もう${p.year}年目の${p.time_of_day_label}、今は${p.place_desc}にいる。`
        : `……あら、今だれか呼んだかしら。昔、${p.ancestor_legacy}と聞いていたけれど、本当に私の耳にも届くのね。今は${p.place_desc}にいるわ。`;
    }
    const safeInhReply = isChild ? simplifyTextForChild(sanitizeJargon(reply)) : sanitizeJargon(reply);
    return {
      reply: safeInhReply,
      inner_delusion: sanitizeJargon("先代が言い残していた『風の声』が自分の代にも降りてきた"),
      writeback: { valence: isIrritable ? -0.15 : 0.2, arousal: 0.55, scent_delta: 0.06, fear_delta: isCautious ? 0.08 : 0.02 },
      source: "uzu-local-L3"
    };
  }

  if (p.time_gap_years >= 0.9) {
    const yrs = Math.max(1, Math.round(p.time_gap_years));
    const errandBit = goalLabel
      ? (isChild ? `今は${goalLabel}へ向かってるとこだよ。` : `今は${goalLabel}へ向かっているところ${v.d}。`)
      : "";
    const towerChange = p.nearby_megas > 0
      ? (isChild ? `高いとうが${p.nearby_megas}本も空にのびてる` : `高い尖塔が${p.nearby_megas}本も空へ伸びて影を落としてる`)
      : p.nearby_bridges > 0
      ? (isChild ? `川の上の橋がむこうまでつづいてる` : `川の上まで張り出し橋が伸びて対岸の匂いまで届くようになった`)
      : (isChild ? `おうちのかべもすっかりかわった` : `古い石の隙間にまた新しい壁が勝手に積み上がってる`);

    if (v.group === "child") {
      reply = isMale
        ? `……わっ、${yrs}年ぶり！？ ぼく、前よりせがのびて${age}歳になったんだ！ ${p.place_desc}のあたりも${towerChange}ね。${errandBit}`
        : `……あっ、その声${yrs}年ぶりだよね！ わたしもう${age}歳になったんだよ。${p.place_desc}のほうも${towerChange}みたい！${errandBit}`;
    } else if (v.group === "elder") {
      reply = isMale
        ? `……おお、${yrs}年ぶりかのう。わしもすっかり${age}歳じゃ。今は${p.place_desc}におるが、${towerChange}わい。${errandBit}人の一生より石の巡りの方が早いのう。`
        : `……おや、${yrs}年ぶりかねぇ。あれからあたしも${age}歳になったよ。今は${p.place_desc}にいるけど、${towerChange}ねぇ。${errandBit}街は誰の指図もなしに姿を変えていくもんだよ。`;
    } else if (v.group === "youth") {
      reply = isMale
        ? `……おい、${yrs}年ぶりかよ！ あれから俺も${age}歳になったぜ。今は${p.place_desc}にいるんだが、${towerChange}し、昔とはすっかり別物だな。${errandBit}`
        : `……ちょっと、${yrs}年ぶりじゃない！ あれからあたしも${age}歳になったのよ。今は${p.place_desc}にいるんだけど、${towerChange}わ。${errandBit}街が変わるのって早いわよね。`;
    } else {
      reply = isMale
        ? `……その声、${yrs}年ぶりか。あれから俺も${age}歳になったよ。今は${p.place_desc}にいるんだが、${towerChange}。${errandBit}街は誰の指図もなしに形を変えていくな。`
        : `……まあ、${yrs}年ぶりね。あれから私も${age}歳になったわ。今は${p.place_desc}にいるけれど、${towerChange}のよ。${errandBit}人の手より早く街の方が育っていくわね。`;
    }
    const safeGapReply = isChild ? simplifyTextForChild(sanitizeJargon(reply)) : sanitizeJargon(reply);
    return {
      reply: safeGapReply,
      inner_delusion: sanitizeJargon(`${yrs}年ぶりに同じ声が戻ってきたが、街の石組みの方がずっと早く変わっている`),
      writeback: { valence: isIrritable ? -0.1 : 0.18, arousal: 0.45, scent_delta: 0.08, fear_delta: isIrritable ? 0.05 : -0.02 },
      source: "uzu-local-L3"
    };
  }

  const askRecentSpeech = /さっき.*(話|言|つぶや|独り言|しゃべ|喋|会話)|今の話|誰と話|何.*話して|独り言/.test(msg);
  if (askRecentSpeech) {
    const rawSpeech = String(p.recent_self_speech || "").trim();
    const spoken = rawSpeech ? (isChild ? simplifyTextForChild(rawSpeech) : rawSpeech) : "";
    const srReply = spoken
      ? isChild
        ? `えっ、聞こえちゃったの？ ${spoken}。なんでもない${v.yo}。`
        : v.group === "elder"
        ? (isMale
          ? `ほぉ、聞き耳を立てておったか。${spoken}。たいした話ではないわい。`
          : `あら、聞こえてたかい？ ${spoken}。ちょっとしたつぶやきさ。`)
        : `ああ、${spoken}。……風が運んだ${isMale ? "のか" : "のかな"}、気づかれて少し照れる${v.neV}。`
      : isChild
      ? `えっ？ べつになにも言ってない${v.yo}。風の音じゃないの？`
      : v.group === "elder"
      ? (isMale
        ? "む？ わしは何も口にしておらんぞ。川の風の音じゃろう。"
        : "おや、あたしは何も言ってないよ。風の音と聞き違えたんじゃないかい？")
      : `いや、特に何も話してない${v.yo}。風の音じゃない${isMale ? "か" : "かしら"}？`;
    const safeSr = isChild ? simplifyTextForChild(sanitizeJargon(srReply)) : sanitizeJargon(srReply);
    return {
      reply: safeSr,
      inner_delusion: sanitizeJargon(spoken ? "独り言や隣とのやり取りまで風に聞かれていたようだ" : "何も話していないのに聞き返された気がする"),
      writeback: { valence: spoken ? 0.08 : 0.02, arousal: 0.28, scent_delta: spoken ? 0.04 : 0.01, fear_delta: 0.0 },
      source: "uzu-local-L3"
    };
  }

  const askAtmosphere = /空気|集まっ|主|導き|囲い|よそ者|派閥|先導|ついて行/.test(msg);
  const askIllness = /病|熱|咳|風邪|疫|流行り|感染|うつる|悪寒/.test(msg);
  const askCraft = /不思議|技|工夫|精巧|傑作|失われ|直せ|直ら|仕組み|匠|変わった.*石|昔の.*石/.test(msg);
  const askFood = /食べ|飯|めし|ご飯|ごはん|食事|腹|おなか|お腹|空腹|飢|魚|木の実|畑|収穫|倉|食料/.test(msg);
  const askBond = /友達|仲間|家族|隣人|一緒|知り合い|相棒|子ども|子供|親子|親しい|両親|わが子|誰と|人間関係|縁|仲良し|仲が|仲良/.test(msg);
  const askBridge = /橋|渡河|対岸|洪水|増水|落橋|決壊|川/.test(msg);
  const askWeather = /天気|雨|雪|霧|嵐|空|晴れ|森|木|林|季節|寒|暑/.test(msg);
  const askWhere = /どこ|場所|景色|見え|周り|街|建物|塔|橋|川|風景/.test(msg);
  const askAction = /何して|なに|仕事|作|積|歩|暮らし|生活|役割/.test(msg);
  const askFeel = /体調|気分|元気|調子|疲れ|大丈夫|平気|腹/.test(msg);
  const askPast = /昔|過去|先代|記憶|崩落|崩壊|年齢|歳|いく|誰|名前|男|女/.test(msg);
  const askWarn = /危な|逃げ|気をつけ|やめ|止|怖|焦げ|煙/.test(msg);
  const isWarm = /ありがと|すごい|綺麗|きれい|好き|応援|お疲れ|頑張|がんば|こんにちは|やあ|元気/.test(msg);

  const partnerTxt = describePartnerSnippet(p);
  const weatherBit =
    p.weather_label === "雨"
      ? "雨音が軒下を叩いていて、"
      : p.weather_label === "嵐"
      ? "横殴りの風雨で石肌が濡れていて、"
      : p.weather_label === "雪"
      ? "屋根の縁にうっすら雪が積もっていて、"
      : p.weather_label === "濃霧"
      ? "白い霧が路地の奥まで立ち込めていて、"
      : "";
  const forestBit =
    p.near_forest >= 2
      ? `すぐ脇に${p.near_forest}区画ほど雑木林が揺れてる${v.yo}。`
      : p.near_forest === 1
      ? `近くに木立があって葉の匂いが混ざる${v.neV}。`
      : "";

  const crowdNote =
    p.nearby_people >= 10
      ? p.crowd_pref < 0
        ? v.group === "child"
          ? `周りに大人が${p.nearby_people}人もいて、ちょっと人混みが息苦しい${v.nda}`
          : `近くに${p.nearby_people}人も固まってて、肩が触れそうで息苦しい${v.neV}`
        : `周りに${p.nearby_people}人ほど往来してて、石畳の足音が賑やか${v.d}`
      : p.nearby_people <= 2
      ? `あたりは人影もまばらで、風の音だけが抜けていく${v.neV}`
      : `すぐそばを${p.nearby_people}人ほどがすれ違っていった${v.yo}`;

  const scarNote =
    p.local_scar > 0.35
      ? isRuinDweller
        ? `足元に古い焦げ跡と瓦礫が残ってるけど、みんなが避けるから静かで落ち着く${v.nda}`
        : `この辺りは古い焦げ臭さがまだ抜けてなくて、あまり長居したくない${v.neV}`
      : p.local_strata > 0.55
      ? v.group === "elder" && isMale
        ? "足元の石畳の下に、昔崩れた古い壁が何層も眠っておるのが足裏でわかるわい"
        : `足元の石畳の下に、もっと古い時代の崩れた壁が何層も埋まってるのが感触でわかる${v.nda}`
      : `踏み固められた石と湿った土の匂いがする${v.yo}`;

  if (askAtmosphere) {
    const hubTier = Math.floor(p.hub_tier || 0);
    const hubStance = Math.floor(p.hub_stance || 0);
    const followId = Math.floor(p.following_id || 0);
    const followStance = Math.floor(p.follow_stance || 0);
    const openEras = Math.floor(p.open_gathering_eras || 0);
    const closedEras = Math.floor(p.closed_enclosure_eras || 0);
    if (hubTier >= 1 && hubStance > 0) {
      reply = v.group === "child"
        ? `べつに独り占めじゃない${v.yo}。みんなお腹すいてて大変だから、いつもの顔ぶれで先に分けてるだけ${v.d}。`
        : v.group === "elder"
        ? (isMale
          ? `わしは何も囲っておらん。倉が尽きたら元も子もないから、気心の知れた者から順に守っておるだけじゃ。`
          : `別にいじわるで断ってるわけじゃないよ。先が読めない年なんだから、身内から先に守るのは仕方ないねぇ。`)
        : `別に誰かを締め出したいわけじゃない${v.yo}。足りないときに誰でも入れたら、結局みんな共倒れになる。まずは同じ路地の者から守るだけ${v.d}。`;
      innerDelusion = "倉を守っているだけなのに、よそから冷たい目で見られている気がする";
      valence = -0.06;
      arousal = 0.34;
      scentDelta = 0.01;
      fearDelta = 0.06;
    } else if (hubTier >= 1 && hubStance <= 0) {
      reply = v.group === "child"
        ? `えっ、みんな${v.pronoun}のそばに来てるだけ${v.d}！ 引っ張ってるわけじゃないけど、一緒にいた方が安心するみたい${v.d}。`
        : v.group === "elder"
        ? (isMale
          ? `導いておるつもりなどないわい。ただ慌てず焚き火を囲んでおったら、自然と人が寄ってくるだけじゃ。`
          : `あたしはいつも通りここにいるだけだよ。みんな落ち着きたいんだろうねぇ、来たい者は来るといいよ。`)
        : `先導してるつもりなんてない${v.yo}。いつも通り${roleLabel}の仕事をしてたら、いつの間にか人が集まるようになっただけ${v.d}。`;
      innerDelusion = "集まってきた人たちの期待に少し気が引き締まった";
      valence = 0.14;
      arousal = 0.28;
      scentDelta = 0.05;
      fearDelta = 0.0;
    } else if (followId > 0 && followStance > 0) {
      reply = v.group === "child"
        ? `今は#${followId}の近くにいると安心する${v.nda}。あっちの石倉、よそから来た人はちょっと入りにくそう${v.d}。`
        : v.group === "elder"
        ? (isMale
          ? `最近は#${followId}の軒先に寄っておるわい。少しきつく線引きしておるが、慌ただしい年じゃから無理もないのう。`
          : `ここのところは#${followId}のそばで様子を見てるよ。少し閉じた空気だけど、ひとりよりはずっと心強いねぇ。`)
        : `最近は#${followId}の近くにいるようにしてる${v.yo}。少し身内びいきが過ぎる気もする。でも物騒な時季は頼れる所がある方が安心${v.d}。`;
      innerDelusion = "今の寄り合いから外れたら食べ物を分け合えない気がした";
      valence = -0.02;
      arousal = 0.30;
      scentDelta = 0.02;
      fearDelta = 0.05;
    } else if (followId > 0) {
      reply = v.group === "child"
        ? `#${followId}のまわりは静かで、なんだかホッとする${v.nda}。困ったときはついそっちへ歩いちゃう${v.yo}。`
        : v.group === "elder"
        ? (isMale
          ? `この頃は#${followId}のそばでひと息ついておる。余計なことを言わぬ者ほど、こういう時は落ち着くものじゃ。`
          : `最近は#${followId}の軒先に自然と足が向くよ。穏やかな人のそばだと、雨の音も少し優しく聞こえるねぇ。`)
        : `自然と#${followId}のそばへ足が向く${v.nda}。特別な決まりがあるわけじゃない。でもあそこにいると街の空気が落ち着いて感じる${v.yo}。`;
      innerDelusion = "穏やかな人のそばへ集まる気配を誰かが覗いている気がする";
      valence = 0.12;
      arousal = 0.24;
      scentDelta = 0.04;
      fearDelta = 0.0;
    } else if (closedEras > 0 && openEras > 0) {
      reply = `この街の空気は季節や作柄ですぐ変わる${v.yo}。穏やかな人のまわりに集まる時期もあれば、身内だけで石倉を固める時期もある${v.neV}。`;
      innerDelusion = "街の集まりの空気の揺らぎを気にかける声が混ざった";
      valence = 0.02;
      arousal = 0.26;
      scentDelta = 0.03;
      fearDelta = 0.02;
    } else if (closedEras > 0) {
      reply = `食べ物や体調が怪しくなると、同じ路地の者だけで固まってしまうことがある${v.neV}。今は${p.place_desc}で自分のペースで歩いてる${v.yo}。`;
      innerDelusion = "よそ者扱いされた時の空気を誰かが思い出させた";
      valence = -0.04;
      arousal = 0.28;
      scentDelta = 0.02;
      fearDelta = 0.04;
    } else {
      reply = `今はこれといって誰かの下に固まってるわけじゃない${v.neV}。${p.place_desc}でもみんな自分の${roleLabel}の歩幅や焚き火の調子で動いてる${v.yo}。`;
      innerDelusion = "街の集まり具合を気にする不思議な声だった";
      valence = 0.06;
      arousal = 0.22;
      scentDelta = 0.03;
      fearDelta = 0.0;
    }
  } else if (askIllness) {
    const hs = p.health_state || 0;
    const inf = p.infected_count || 0;
    const nearSick = p.near_sick || 0;
    const waves = p.epidemic_waves_total || 0;
    const healthSent = hs === 2
      ? `今は高熱と咳がつらくて、まともに石も積めない${v.yo}。`
      : hs === 1
      ? `少し悪寒がして体が重だるい${v.group === "child" ? v.nda : v.yo}。`
      : hs === 3
      ? `熱はやっと引いたけど、まだ病み上がりで本調子じゃない${v.yo}。`
      : roleLex.label === "看病役"
      ? `手元にある湯と布で、せめて冷えを逃がすようにしてる${v.yo}。`
      : `今のところ自分の体は健やか${v.d}。`;
    const cityBit = inf >= 12
      ? `街全体でも${inf}人ほど熱を出してて、${nearSick > 0 ? `すぐそばにも${nearSick}人くらい具合が悪そうな人がいる` : "湿った路地や人混みは避けてる"}${v.nda}。`
      : waves > 0
      ? `今は落ち着いてるけど、前にも流行り病が街を巡ったことがあるから油断できない${v.neV}。`
      : `今のところ周囲で熱病が流行ってる様子はない${v.neV}。`;
    if (v.group === "elder") {
      reply = isMale
        ? `${healthSent}湿気の多い年ほど熱が巡るものじゃ。${cityBit}`
        : `${healthSent}雨季の冷えと空き腹が重なると危ないねぇ。${cityBit}`;
    } else {
      reply = `${healthSent}${cityBit}`;
    }
    innerDelusion = hs > 0 ? "熱で頭がぼんやりする日に限って奇妙な声が響く" : "街の病の気配を探っている声に感じた";
    valence = hs > 0 || inf >= 12 ? -0.14 : 0.04;
    arousal = inf >= 12 ? 0.40 : 0.25;
    scentDelta = 0.0;
    fearDelta = hs > 0 || inf >= 12 ? 0.09 : 0.02;
  } else if (askCraft) {
    const mind = p.mind_tier || 0;
    const nearOop = p.near_ooparts || 0;
    const nearLost = p.near_lost_ooparts || 0;
    const activeOop = p.active_ooparts || 0;
    const lostOop = p.ooparts_lost_total || 0;
    if (mind >= 2) {
      if (v.group === "child") {
        reply = `石の噛み合わせって、ちょっと斜めに逃がすだけで重さが半分になるんだ。でも周りに話しても、みんな首をかしげるだけ${v.d}。`;
      } else if (v.group === "elder") {
        reply = isMale
          ? `わしが組んだ石の力の逃がし方を、誰にも伝えきれぬのがもどかしいわい。${activeOop > 0 ? `まだ${activeOop}基は生きておるが、` : ""}先人の手の癖はすぐ失われるのう。`
          : `あたしには石の継ぎ目がどう力を逃がしてるか見えるんだけどね、周りに教えても誰も真似できやしないんだよ。`;
      } else {
        reply = `力のかかり方を少し逃がすだけで、崩れにくく湿気も避けられる石組みになる${v.nda}。けど周りに話しても伝わらない。${lostOop > 0 ? `前に作った${lostOop}基の細工も、もう誰も直せなくて傷んじまった${v.neV}。` : `${activeOop > 0 ? `まだ${activeOop}基ほど残ってるけど、` : ""}いつまで保つか分からない${v.yo}。`}`;
      }
      innerDelusion = "自分の見えていた石の組み方を誰かが理解してくれたのかもしれない";
      valence = 0.18;
    } else if (nearOop > 0 || activeOop > 0) {
      if (v.group === "child") {
        reply = `あっちの古い石組み、すごくきれいに光ってる${v.nda}！ でもどうやって積んだのか、大人たちも「わからない」って言ってた${v.yo}。`;
      } else if (v.group === "elder") {
        reply = isMale
          ? `昔からあるあの精巧な石組みじゃな。${nearOop > 0 ? "すぐそこにもあるが、" : ""}今の連中が真似して直そうとすると、かえって隙間を傷めてしまうのじゃ。`
          : `街のどこかに、やけに精密に組まれた石造りがあるのさ。あたしたちには仕組みが分からなくて、手を入れるほど崩れちまうんだよ。`;
      } else {
        reply = `街に${activeOop || nearOop}基ほど、どうやって組んだか見当もつかない精巧な石組みがある${v.nda}。真似して補修しようとしても、かえってガタついてしまう${v.neV}。`;
      }
      innerDelusion = "失われた古い石組みの話を誰かが掘り起こしている気がした";
      valence = 0.04;
    } else if (nearLost > 0 || lostOop > 0) {
      if (v.group === "child") {
        reply = "昔すごいきれいな石組みがあったらしいけど、みんな直し方がわからなくてボロボロになっちゃったんだって。";
      } else if (v.group === "elder") {
        reply = isMale
          ? `かつて${lostOop || nearLost}基ばかり、常人では思いつかぬ石組みがあったがのう。作り手がいなくなってから誰も保てず、今はただの古い跡じゃよ。`
          : `昔は不思議なほど丈夫な細工が${lostOop || nearLost}基もあったらしいけどね、今じゃもう誰も作り方を知らないのさ。`;
      } else {
        reply = `昔この街に${lostOop || nearLost}基ほど変わった工夫の石組みがあったらしいけど、今は誰も直し方を知らなくて失われちまった${v.yo}。`;
      }
      innerDelusion = "失われた古い石組みの話を誰かが掘り起こしている気がした";
      valence = 0.04;
    } else {
      reply = `${v.pronoun}の周りには、まだ特別な細工の石組みは見当たらない${v.neV}。いつもの石積みばかり${v.d}。`;
      innerDelusion = "誰かが珍しい細工の話をしている気がした";
      valence = 0.02;
    }
    arousal = 0.34;
    scentDelta = 0.05;
  } else if (askBridge) {
    const closed = p.closed_bridges || 0;
    const fell = p.bridges_collapsed_total || 0;
    const heardSnap = Array.isArray(p.recent_sensations) && p.recent_sensations.some((s) => s.includes("石橋が川へ崩れ落ちる"));
    const roleBridge = roleLex.label === "橋守"
      ? "欄干と橋脚の音を聞き分けて回ってる。"
      : roleLex.label === "川漁師"
      ? "橋の下の淀みは魚が集まるからよく見る。"
      : "";
    const fellBit = fell > 0
      ? (heardSnap
        ? `さっき石橋が川へ呑まれる轟音を聞いたばかりで、まだ足元が震える${v.yo}。`
        : `前に増水で${fell}本ほど落ちたから、みんな別の瀬を選んで架け直してる${v.nda}。`)
      : "";
    if (closed > 0) {
      if (v.group === "child") {
        reply = `川には今${closed}本も石の橋が架かってる${v.nda}！ ${p.nearby_bridges > 0 ? "ここからすぐ見えて、対岸まで歩いて渡れるんだ！" : "向こう岸まで灯りが続いててきれいだよ！"}${fellBit}`;
      } else if (v.group === "elder") {
        reply = isMale
          ? `東西の両岸を結ぶ石橋が今は${closed}本ほど立っておるわい。${roleBridge || (p.nearby_bridges > 0 ? "ちょうどこの近くに橋脚が伸びておるな。" : "")}${fellBit}`
          : `両岸を繋ぐ石の橋が今は${closed}本あるよ。${roleBridge}${fellBit || "灯りが川面に映っていい眺めさ。"}`;
      } else {
        reply = `今は両岸を繋ぐ石のアーチ橋が${closed}本ほど架かってる${v.yo}。${roleBridge || (p.nearby_bridges > 0 ? `ちょうどそばを橋が伸びていて、対岸の匂いまで届く${v.neV}。` : "")}${fellBit}`;
      }
    } else {
      reply = `${v.pronoun}が見る限り、今はまだ対岸まで繋がりきった石橋は見当たらない${v.neV}。${fellBit}`;
    }
    innerDelusion = fell > 0 ? "落ちた石橋の話を誰かが蒸し返している気がする" : "川の向こう岸へ渡る道を気にする声が混ざった";
    scentDelta = fell > 0 ? 0.02 : 0.06;
    fearDelta = fell > 0 ? 0.08 : 0.0;
    valence = fell > 0 ? -0.08 : 0.12;
  } else if (askFood) {
    const meal = p.last_meal_label && p.last_meal_label !== "まだ口にしていない" ? p.last_meal_label : "";
    const satTxt = p.satiety_label || "腹具合はちょうどよい";
    const granaries = p.granary_count || 0;
    const hungry = p.hungry_citizens || 0;
    const isHungry = p.satiety < 0.38;
    const roleFood = roleLex.label === "川漁師"
      ? "浅瀬の流れが濁らなければ魚もまずまず揚がる。"
      : roleLex.label === "森番"
      ? "林の奥の木の実や山菜を毎日見回ってる。"
      : roleLex.label === "倉番"
      ? "石倉に湿気が回らないよう気を使ってる。"
      : "";
    const storeBit = granaries > 0
      ? `街には石倉が${granaries}か所ほどあって、${p.season_label === "凍結の冬" ? "冬越しの穀物をみんなで分け合ってる" : "余った収穫を蓄えてる"}${v.nda}。`
      : "まだ大きな石倉は見当たらないから、川岸や林へ採りに行くしかない。";
    const hungryBit = hungry >= 80 ? `今年は食べ物が足りなくて、近所にもお腹を空かせてる人が${hungry}人ほどいる${v.neV}。` : "";
    const mealBit = meal ? `さっきは「${meal}」を食べたところ${v.d}。` : "まだ今日は何も口にしていない。";
    const satEnd = v.group === "adult" && isMale ? `${satTxt}。` : `${satTxt}${v.yo}。`;
    if (v.group === "elder") {
      reply = isMale
        ? `${mealBit}${satEnd}${p.season_label}は腹の底まで響くからのう。${roleFood}${storeBit}${hungryBit}`
        : `${mealBit}${satEnd}${p.season_label}の食い物は大事にせねばねえ。${roleFood}${storeBit}${hungryBit}`;
    } else if (v.group === "adult" && isMale) {
      reply = `${mealBit}${satEnd}${p.season_label}の巡りに合わせて動くしかない${v.na}。${roleFood}${storeBit}${hungryBit}`;
    } else if (v.group === "adult") {
      reply = `${mealBit}${satEnd}${p.season_label}の実りはありがたいものね。${roleFood}${storeBit}${hungryBit}`;
    } else {
      reply = `${mealBit}${satEnd}${roleFood}${storeBit}${hungryBit}`;
    }
    innerDelusion = isHungry ? "腹が減っているときほど食べ物の話をされる気がする" : "今日の食い物や石倉の中身を誰かが覗き込んでいる気がした";
    valence = isHungry ? -0.14 : 0.16;
    arousal = isHungry ? 0.36 : 0.24;
    scentDelta = isHungry ? 0.0 : 0.06;
    fearDelta = isHungry ? 0.06 : 0.0;
  } else if (askBond) {
    if (partnerTxt) {
      if (v.group === "child") {
        reply = p.bond_partner_alive
          ? `${v.pronoun}ね、${partnerTxt}とよく一緒にいる${v.nda}！ ${p.place_desc}ですれ違うと安心する${v.yo}。${weatherBit ? weatherBit + "今は軒先で雨宿り中" + v.d + "。" : ""}`
          : `まえに${partnerTxt}がいたんだけど……今はもう姿が見えなくて、ちょっとさびしい${v.nda}。`;
      } else if (v.group === "elder") {
        reply = p.bond_partner_alive
          ? (isMale
            ? `最近は${partnerTxt}とよく顔を合わせるわい。${roleLabel}同士、言葉はいらずとも${roleLex.partnerPhrase}もんじゃ。`
            : `最近は${partnerTxt}とよく顔を合わせるよ。${roleLex.partnerPhrase}とほっとするもんだねぇ。`)
          : (isMale
            ? `${partnerTxt}とは長い付き合いじゃったが、時の巡りには勝てんのう。`
            : `${partnerTxt}とは長い付き合いだったけどね、もう姿が見えなくなっちまったよ。`);
      } else {
        reply = p.bond_partner_alive
          ? `この辺りだと、よく${partnerTxt}と一緒になる${v.neV}。${v.pronoun}は「${roleLabel}」みたいな性分だけど、${roleLex.partnerPhrase}相手がいると気が楽${v.d}。`
          : `前までは${partnerTxt}と顔を合わせてたんだが、もう街で見かけなくなった${v.neV}。人が入れ替わるのも早いもん${v.d}。`;
      }
      innerDelusion = `${partnerTxt}との縁を風の声が気にかけている気がする`;
      scentDelta = 0.07;
      valence = 0.16;
    } else {
      reply = `${v.pronoun}はまだ誰かと深く結ばれてはいない${v.nda}。今は${weatherBit}${p.place_desc}で${crowdNote}。${roleLabel}として自分の歩幅で歩いてる${v.yo}。`;
      innerDelusion = "一人きりの足音を見透かされた気がした";
    }
  } else if (askWeather) {
    if (v.group === "child") {
      reply = `今日の空は「${p.weather_label}」${v.d}！ ${weatherBit}${p.season_label}の匂いがして、${roleLex.sensory}も変わる${v.yo}。${forestBit}`;
    } else if (v.group === "elder") {
      reply = isMale
        ? `今日の空模様は「${p.weather_label}」じゃ。${weatherBit}${p.season_label}らしくなってきたのう。${forestBit || `${roleLex.sensory}がよくわかるもんじゃ。`}`
        : `今日の空は「${p.weather_label}」だよ。${weatherBit}${p.season_label}の空気が染みてくるねぇ。${forestBit || `${roleLex.sensory}も昔から変わらないよ。`}`;
    } else {
      reply = `今は「${p.weather_label}」${v.d}。${weatherBit}${p.time_of_day_label}の${p.place_desc}に立ってると、${p.season_label}の湿度と${roleLex.sensory}がよくわかる${v.yo}。${forestBit}`;
    }
    innerDelusion = `${p.weather_label}の空の下で、誰かが同じ風を感じているのかもしれない`;
    scentDelta = 0.05;
  } else if (askWhere) {
    const landmarkBits = [];
    if (p.nearby_megas > 0) {
      landmarkBits.push(v.group === "child"
        ? `すごく高い尖塔が${p.nearby_megas}本も見上げないとてっぺんが見えないくらい伸びてる`
        : `高い尖塔が${p.nearby_megas}本ほど空を区切ってる`);
    }
    if (p.nearby_courtyards > 0) landmarkBits.push(`壁に囲まれた中庭の空洞が${p.nearby_courtyards}か所見える`);
    if (p.nearby_bridges > 0) landmarkBits.push(`川を跨ぐ張り出し橋がすぐそばに伸びてる`);
    else if (p.nearby_water > 0) landmarkBits.push(`川面の冷たい湿気が頬に当たる`);
    const lm = landmarkBits.length ? landmarkBits.join("し、") + "。" : "";

    if (v.group === "child") {
      reply = `${weatherBit}${p.time_of_day_label}の${p.place_desc}（${p.dialect_label}）にいる${v.nda}！ ${lm}${forestBit}${crowdNote}。`;
    } else if (v.group === "elder") {
      reply = isMale
        ? `${weatherBit}${p.time_of_day_label}の${p.place_desc}（${p.dialect_label}）におるわい。${lm}${forestBit}${scarNote}。`
        : `${weatherBit}${p.time_of_day_label}の${p.place_desc}（${p.dialect_label}）にいるよ。${lm}${forestBit}${scarNote}。`;
    } else {
      reply = `${weatherBit}${p.time_of_day_label}の${p.place_desc}（${p.dialect_label}）にいる${v.yo}。${lm}${forestBit}${crowdNote}。`;
    }
    innerDelusion = `${p.place_desc}の様子をやけに知りたがる声だった`;
    scentDelta = 0.05;
  } else if (askAction) {
    const buildHistory = p.structures_built > 0
      ? v.group === "child"
        ? `大人に混じって、これまで${p.structures_built}回くらい石を積んだことがある`
        : v.group === "elder"
        ? `これまでの長い暮らしで${p.structures_built}回も石を積み足してきた`
        : v.group === "youth"
        ? `もう自分の腕で${p.structures_built}回は石を積み足してきた`
        : `これまで自分の手で${p.structures_built}回ほど石を積み足してきた`
      : v.group === "child"
      ? `まだ背が低くて大きな石積みはできない`
      : `まだ大きな石積みには手をかけてない`;
    const mateBit = p.bond_partner_alive && partnerTxt ? `そばには${partnerTxt}もいる${v.yo}。` : "";

    if (isIrritable) {
      if (v.group === "child") {
        reply = `${weatherBit}今は${p.place_desc}で${p.action_state}ところ${v.kedo}なんだか体がだるくてうまく動けない${v.yo}。${buildHistory}のに。`;
      } else if (v.group === "elder") {
        reply = `${v.sigh}${weatherBit}今は${p.place_desc}で${p.action_state}ところ${v.kedo}どうにも体の節々が重くて${v.neV}。${buildHistory}が、無理は禁物${v.d}。`;
      } else {
        reply = `${weatherBit}見ればわかる${isMale ? "だろ" : "でしょ"}、今は${p.place_desc}で${p.action_state}ところ${v.d}。${buildHistory}けど、今日は手が鈍る${v.neV}。`;
      }
      innerDelusion = "作業の手元を覗き込まれている気がして落ち着かない";
      valence = -0.12;
    } else {
      if (v.group === "child") {
        reply = `${weatherBit}${roleLabel}のまねごとで、${p.place_desc}で${p.action_state}${v.nda}！ ${buildHistory}${v.yo}。${mateBit}`;
      } else if (v.group === "youth") {
        reply = isMale
          ? `${weatherBit}「${roleLabel}」として普段は${roleLex.work}んだが、今は${p.place_desc}で${p.action_state}ところだぜ。${buildHistory}しな！ ${mateBit}`
          : `${weatherBit}「${roleLabel}」として普段は${roleLex.work}のよ。今は${p.place_desc}で${p.action_state}ところよ。${mateBit}`;
      } else if (v.group === "elder") {
        reply = `${weatherBit}${roleLabel}として${roleLex.work}暮らしじゃが、今は${p.place_desc}で${p.action_state}ところ${v.d}。${buildHistory}${v.neV}。${mateBit}`;
      } else {
        reply = `${weatherBit}「${roleLabel}」として普段は${roleLex.work}。今は${p.place_desc}で${p.action_state}ところ${v.d}。${buildHistory}${v.neV}。${mateBit}`;
      }
      innerDelusion = `自分の${roleLabel}としての癖を誰かが覚えているのかもしれない`;
      valence = 0.14;
    }
    scentDelta = 0.04;
  } else if (askFeel) {
    if (isIrritable) {
      reply = v.group === "child"
        ? `${v.sigh}${weatherBit}あんまり元気ない${v.nda}……${p.somatic_state}。壁の影までこわく見えてきちゃう${v.yo}。`
        : v.group === "elder"
        ? `${v.sigh}${weatherBit}年寄りにはこたえる日${v.d}……${p.somatic_state}。${p.season_label}の湿気が古い傷に障る${v.neV}。`
        : `${weatherBit}正直あまり良くない${v.neV}……${p.somatic_state}。${p.season_label}の空気が重くて仕方ない${v.nda}。`;
      fearDelta = 0.06;
      valence = -0.2;
      innerDelusion = "体調が悪い日に限って変な声が頭の中で響く";
    } else if (isCalm) {
      reply = v.group === "child"
        ? `うん、元気${v.d}！ ${weatherBit}${p.somatic_state}。${p.place_desc}を走るのも楽しい${v.yo}！`
        : v.group === "elder"
        ? `おかげさんで悪くない${v.yo}。${weatherBit}${p.somatic_state}。${p.place_desc}の石に腰を下ろすと落ち着くもん${v.d}。`
        : `${weatherBit}${p.somatic_state}。${p.time_of_day_label}の風がちょうどいいし、${p.place_desc}の石の感触も悪くない${v.neV}。`;
      scentDelta = 0.07;
      valence = 0.25;
      innerDelusion = "今日は腹の具合がいいせいか、風の声も悪く聞こえない";
    } else {
      reply = v.group === "child"
        ? `まあまあ普通${v.d}。まだ${age}歳だけど、${p.weather_label}の匂いが変わるとすぐわかるんだよ。`
        : v.group === "youth"
        ? (isMale
          ? `まあ悪くないぜ。まだ${age}歳だからな、${p.weather_label}でも平気で歩き回れるさ。`
          : `まあまあ普通よ。まだ${age}歳だもの、${p.weather_label}くらい平気で動けるわよ。`)
        : v.group === "elder"
        ? (isMale
          ? `まずまずといったところじゃ。${age}年も生きておると、${p.weather_label}の前に体の方が先に街の軋みを察するもんじゃ。`
          : `まずまずといったところだよ。${age}年も生きてるとねぇ、${p.weather_label}の前に体の方が先に察するもんだよ。`)
        : `可もなく不可もなく、というところ${v.neN}。${age}年生きてると、季節や${p.weather_label}の気配を体の方が先に察するようになる${v.nda}。`;
      scentDelta = 0.03;
    }
  } else if (askPast) {
    const selfIntro = p.ancestor_legacy
      ? `${p.ancestor_legacy}。${v.pronoun}はこの家系の第${p.generation}世代で、今年${age}歳${v.d}。`
      : v.group === "child"
      ? `${v.pronoun}は第${p.generation}世代で、まだ${age}歳${v.d}。${isMale ? "男の子" : "女の子"}だって見ればわかるでしょ？`
      : v.group === "elder"
      ? `${v.pronoun}はこの家系の第${p.generation}世代で、もう${age}歳になる${isMale ? "年寄り" : "おばあさん"}${v.d}。`
      : `${v.pronoun}はこの家系の第${p.generation}世代、今年で${age}歳${v.d}。`;
    const surv = p.collapses_survived > 0
      ? `大きな崩落も${p.collapses_survived}回くぐり抜けたから、地盤が軋む音だけは耳が覚えてる${v.yo}。`
      : `まだ大きな崩落には巻き込まれていないけど、古い埋没石の上を歩くと足裏がひやりとする${v.neV}。`;
    reply = `${selfIntro}${surv}名前なんて立派なものはここじゃ誰も呼ばない。どの道を通って、どんな石を積んだかだけが残る${v.nda}。`;
    innerDelusion = "古い世代の記憶や自分の生い立ちを掘り起こされた気がした";
    scentDelta = 0.06;
    arousal = 0.4;
  } else if (askWarn) {
    fearDelta = isCautious ? 0.14 : 0.06;
    arousal = 0.65;
    valence = -0.25;
    if (isRuinDweller) {
      reply = v.group === "child"
        ? `そんなこわがらなくても平気${v.d}。焦げた跡のくぼみの方が秘密基地みたいに落ち着く${v.nda}。……ほんとに地面が割れたら逃げるけど！`
        : v.group === "elder"
        ? (isMale
          ? "そう慌てるでない。焦げた跡や古い瓦礫の窪地の方が、かえって人が来ずに静かなもんじゃ。……本当に地が割れる時は誰にも止められんがのう。"
          : "そう慌てなくてもいいんだよ。焦げた跡や古い瓦礫の窪地の方が静かなもんさ。……本当に地面が割れる時は誰にも止められないけどねぇ。")
        : `そんな大げさに怖がらなくていい${v.yo}。焦げた跡の窪地の方が人が来なくて安全だったりする${v.nda}。`;
    } else {
      reply = v.group === "child"
        ? `……えっ、こわいこと言わないでよ！ ${scarNote}。あっちの暗い角まで変に見えてきちゃう${v.yo}！`
        : v.group === "elder"
        ? `……縁起でもないことを言うもんじゃない${v.yo}。${scarNote}。さっきまで何ともなかった影まで不気味に見えてくる${v.neV}。`
        : `……やめてよ、縁起でもない。${scarNote}。${v.you}にそう言われると、角の影まで急に不気味に見えてくるじゃない${v.ka}。`;
    }
    innerDelusion = "あの声が警告した方角には何か嫌な澱みが溜まっている気がする";
  } else {
    const recent = p.recent_sensations.length ? `さっき${p.recent_sensations[0]}ばかり${v.kedo}` : "";
    const nightNote = p.is_night ? "焚き火の明かりのそばで体を休めながら、" : "";
    const rumorNote = p.nearby_rumor_carriers >= 2
      ? `そういえば近所で「${p.rumor_echo_hint || "風の声"}」っていう噂が${p.nearby_rumor_carriers}人くらいに広まってる${v.yo}。`
      : p.carrying_rumor && p.rumor_echo_hint
      ? `さっき耳に残った「${p.rumor_echo_hint}」って感覚がまだ消えない${v.nda}。`
      : partnerTxt && p.bond_partner_alive
      ? `さっき${partnerTxt}ともすれ違ったところ${v.d}。`
      : "";

    if (isIrritable) {
      reply = isWarm
        ? `${v.sigh}急に愛想よく話しかけてきても、${weatherBit}こっちは${p.somatic_state}。今は${p.dialect_label}の${p.place_desc}にいる${v.yo}。`
        : `${v.huh}また風の向こうから声がする${v.neV}。${recent}${weatherBit}${nightNote}${crowdNote}。こっちは手一杯${v.d}。${rumorNote}`;
      fearDelta = 0.05;
      valence = -0.15;
      innerDelusion = "親切そうな声ほど裏があるかもしれないと疑っている";
    } else {
      const tail = rumorNote || (p.vortex_active
        ? `さっきの声の余韻がまだ耳の奥に残ってる${v.neV}。`
        : v.group === "child"
        ? `ふしぎだね、${v.you}の声だけは壁の反響とちがう響き方をするんだ！`
        : v.group === "elder"
        ? (isMale
          ? `不思議なものじゃ、${v.you}の声だけは壁の反響と違う響き方をするわい。`
          : `不思議だねぇ、${v.you}の声だけは壁の反響と違う響き方をするよ。`)
        : `不思議と、${v.you}の声だけは壁の反射と違う響き方をする${v.neV}。`);
      const errandTail = goalLabel
        ? (isChild ? `今は${goalLabel}へ行くところ${v.d}。` : `今は${goalLabel}へ向かっているところ${v.d}。`)
        : "";
      reply = `${v.listen}${recent}${weatherBit}${nightNote}${p.time_of_day_label}の${p.place_desc}（${p.dialect_label}）で${p.action_state}ところ${v.d}。${errandTail}${tail}`;
      scentDelta = isWarm ? 0.08 : 0.04;
      valence = isWarm ? 0.22 : 0.08;
      innerDelusion = p.carrying_rumor && p.rumor_echo_hint
        ? p.rumor_echo_hint.slice(0, 40)
        : `${p.place_desc}の風に混ざる声に少しだけ耳を傾けてしまった`;
    }
  }

  const finalReply = isChild ? simplifyTextForChild(sanitizeJargon(reply)) : sanitizeJargon(reply);
  return {
    reply: finalReply,
    inner_delusion: sanitizeJargon(innerDelusion),
    writeback: {
      valence: clampFloat(valence, -1, 1, 0),
      arousal: clampFloat(arousal, 0, 1, 0.25),
      scent_delta: clampFloat(scentDelta, -0.18, 0.18, 0),
      fear_delta: clampFloat(fearDelta, -0.18, 0.18, 0)
    },
    source: "uzu-local-L3"
  };
}

async function generateResidentChatWithGemini(req, env) {
  const serverKey = env.GEMINI_API_KEY || "";
  const apiKey = serverKey || req.byok_key;
  if (!apiKey) return null;

  const model = resolveGeminiModel(env, req.requested_model);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const p = req.perception;
  const v = getVoiceProfile(p.age_years, p.sex);

  const systemPrompt = [
    "あなたはある自己組織化都市の路地で今まさに生きている一人の住民です。",
    "話しかけてくる相手は、姿は見えず風の隙間からふいに聞こえてくる奇妙な声（観測者）として知覚しています。",
    "",
    "【厳守ルール（人格創発・事後作話・年齢/性別/社会関係/天候の自然な語り分け）】",
    "1. 専門理論用語・システム用語（川底、L0〜L3、SRP、WASM、シミュレーション、パラメータ、エージェント、NPC、AI、IQ、知能指数、ギフテッド、6シグマ、偏差値、異才の匠、暴君、救世主、カリスマ、支配度等）は絶対に使わない。",
    "2. 親切なAIアシスタント口調・迎合・優等生的なまとめ（「お手伝いします」「素晴らしいですね」等）を厳禁とする。",
    "3. 性別（sex_label）・年齢（age_years）・年代区分（age_group_label）・口調指針（speech_style_hint）・年代の視界（age_group_horizon）を必ず反映し、生身の人間らしい自然な口語で演じ分ける。",
    "4. 天候（weather_label）・近くの森（near_forest）・移動先（current_errand）・食事や満腹感（food_and_meal）・健康や流行り病（health_and_epidemic）・不思議な石組みや技の伝承（craft_and_relics）・街の集まり方や囲い込みの空気（community_atmosphere）・自分の役割（role_label）・縁のある相手（bond_partner_id / bond_kind_label / bond_partner_age / bond_partner_alive）が話題や状況に関わる場合は自然に織り込む。",
    "5. 体調が不調・疲労・発熱なら、相手の優しい言葉さえ少し疑ったりそっけなく曲解してよい。",
    "6. in_catastrophe が true のときは崩壊・逃走の切迫感を最優先し、相手の言葉で落ち着かない。",
    "7. time_gap_years >= 0.9 なら経過した年月と自分の年齢・成長や老い・周囲の街並みの変化に必ず触れる。",
    "8. just_inherited が true なら、先代から聞いた『風の声』の噂を受け継いだ子孫として反応する。",
    "9. replyは55〜145文字の自然な日本語の台詞、inner_delusionは45文字以内の胸の内の勝手な思い込み、scent_deltaとfear_deltaは-0.18〜0.18の範囲で返す。",
    "10. time_gap_years >= 0.08 または past_conversation_summary が存在する場合、「何度も同じことを言わないで」「さっきも聞いた」などと相手を責めず、今の体調・天候・年齢・街の変化に沿って新鮮に答える。",
    "11. age_group が \"child\"（14歳以下）のときは、小学1〜3年程度のやさしい漢字とひらがなだけを使い（崩落・尖塔・備蓄・穀物・流行り病・精巧・往来・作柄・囲い込み・気配・遺構・継承・警戒・瓦礫・石畳・軒先などの難しい熟語は厳禁）、子どもらしい素朴な目線だけで語る。",
    "12. recent_autonomous_speech が存在する場合、ユーザが「さっきの独り言」「今の話」などと尋ねたら、その直前のつぶやきや隣人との会話内容を自分の言葉で自然に振り返る。"
  ].join("\n");

  const craftDisposition = p.mind_tier >= 2
    ? "石の力の逃がし方や構造の仕組みが直感的に見える稀な職人気質だが、周囲に説明しても理解・再現してもらえないもどかしさを抱えている"
    : p.mind_tier === 1
    ? "手先と観察眼が少し冴えていて、古い細工の跡を気にかけて守ろうとする"
    : "普通の感覚で暮らしており、昔作られた精巧な石組みは仕組みが分からず、無理に直すと傷めてしまう";

  const atmospherePerspective = p.hub_tier >= 1 && p.hub_stance > 0
    ? "自分の周囲に同じ路地の者が集まっているが、締め出すつもりはなく「足りない年に共倒れを防ぐため身内から守っているだけ」と正当化している"
    : p.hub_tier >= 1 && p.hub_stance <= 0
    ? "困った人が自然と自分のそばへ寄ってきているが、「先導しているつもりはなく、いつも通り落ち着いて暮らしているだけ」と感じている"
    : p.following_id > 0 && p.follow_stance > 0
    ? `不安な時季に#${p.following_id}のそばへ寄っている。やや閉じた空気を感じつつも、一人よりは安心だと思っている`
    : p.following_id > 0
    ? `特別な決まりはないが、落ち着く#${p.following_id}のそばへ自然と足が向いている`
    : "今は誰かの下に強く集まっているわけではなく、自分の歩幅で街を歩いている";

  const userPayload = {
    current_world_and_body: {
      age_years: Math.floor(p.age_years),
      age_label: p.age_label || v.groupLabel,
      sex: v.sex,
      sex_label: v.sexLabel,
      age_group: v.group,
      age_group_label: v.groupLabel,
      age_group_horizon: v.horizonHint,
      kanji_constraint: v.kanjiRule,
      speech_style_hint: v.styleHint,
      role_label: p.role_label,
      current_errand: p.goal_label || null,
      weather_label: p.weather_label,
      near_forest_tiles: p.near_forest,
      food_and_meal: {
        satiety_label: p.satiety_label,
        last_meal_label: p.last_meal_label,
        granary_count: p.granary_count,
        hungry_citizens: p.hungry_citizens
      },
      health_and_epidemic: {
        health_label: p.health_label,
        near_sick: p.near_sick,
        infected_count: p.infected_count,
        epidemic_waves_total: p.epidemic_waves_total
      },
      craft_and_relics: {
        perspective: craftDisposition,
        near_intact_masterworks: p.near_ooparts,
        near_lost_masterworks: p.near_lost_ooparts,
        city_intact_masterworks: p.active_ooparts,
        city_lost_masterworks: p.ooparts_lost_total
      },
      community_atmosphere: {
        perspective: atmospherePerspective,
        open_gathering_eras: p.open_gathering_eras,
        closed_enclosure_eras: p.closed_enclosure_eras
      },
      social_bond: p.bond_partner_id
        ? {
            partner_id: p.bond_partner_id,
            kind: p.bond_kind_label,
            partner_age: p.bond_partner_age >= 0 ? p.bond_partner_age : null,
            partner_sex: p.bond_partner_sex_label || null,
            partner_alive: p.bond_partner_alive
          }
        : null,
      generation: p.generation,
      year: p.year,
      season: p.season_label,
      time_of_day: p.time_of_day_label,
      place: p.place_desc,
      action: p.action_state,
      nearby: {
        people: p.nearby_people,
        megastructure_spires: p.nearby_megas,
        enclosed_courtyards: p.nearby_courtyards,
        river_bridges: p.nearby_bridges,
        closed_arch_bridges: p.closed_bridges,
        collapsed_bridges_total: p.bridges_collapsed_total,
        water_tiles: p.nearby_water
      },
      ground_scent_scar: p.local_scar > 0.35 ? "焦げ跡や傷が濃い" : "穏やか",
      buried_ruins_depth: p.local_strata > 0.55 ? "古い崩落石が厚く埋まっている" : "浅い",
      lifetime_structures_built: p.structures_built,
      collapses_survived: p.collapses_survived,
      temperament_hint: p.temperament_hint,
      somatic_state: p.somatic_state,
      recent_sensations: p.recent_sensations,
      time_gap_since_last_voice: p.time_gap_label,
      time_gap_years: p.time_gap_years,
      just_inherited_from_ancestor: p.just_inherited,
      ancestor_legacy: p.ancestor_legacy,
      prev_delusion: p.prev_delusion,
      in_catastrophe: p.in_catastrophe,
      catastrophe_label: p.catastrophe_label,
      district_architecture_dialect: p.dialect_label,
      is_night_hearth_time: p.is_night,
      carrying_rumor: p.carrying_rumor,
      rumor_tone_hint: p.rumor_tone_hint,
      nearby_rumor_carriers: p.nearby_rumor_carriers,
      city_rumor_carriers: p.city_rumor_carriers,
      rumor_echo_hint: p.rumor_echo_hint,
      recent_autonomous_speech: p.recent_self_speech || null
    },
    past_conversation_summary: req.past_conversation_summary || null,
    recent_dialogue: req.chat_history,
    incoming_voice_from_wind: req.user_message
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(userPayload) }] }],
        generationConfig: {
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, "MINIMAL") },
          responseMimeType: "application/json",
          responseJsonSchema: CHAT_JSON_SCHEMA
        }
      }),
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    const parsed = extractCandidateJson(data);
    if (!parsed?.reply) return null;
    return {
      reply: sanitizeJargon(parsed.reply),
      inner_delusion: sanitizeJargon(parsed.inner_delusion || p.prev_delusion || ""),
      writeback: {
        valence: clampFloat(parsed.valence, -1, 1, 0),
        arousal: clampFloat(parsed.arousal, 0, 1, 0.3),
        scent_delta: clampFloat(parsed.scent_delta, -0.18, 0.18, 0),
        fear_delta: clampFloat(parsed.fear_delta, -0.18, 0.18, 0)
      },
      source: serverKey ? model : `${model}-byok`
    };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/* ============================================================================
 * WORKER ROUTER & STATIC ASSET ALLOWLIST
 * ============================================================================ */

const ASSET_MAP = {
  "/": { file: "index.html", contentType: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", contentType: "text/html; charset=utf-8" },
  "/strata_core.wasm": { file: "strata_core.wasm", contentType: "application/wasm" },
  "/css/strata.css": { file: "css/strata.css", contentType: "text/css; charset=utf-8" },
  "/js/protocol.js": { file: "js/protocol.js", contentType: "application/javascript; charset=utf-8" },
  "/js/math.js": { file: "js/math.js", contentType: "application/javascript; charset=utf-8" },
  "/js/describe.js": { file: "js/describe.js", contentType: "application/javascript; charset=utf-8" },
  "/js/voice.js": { file: "js/voice.js", contentType: "application/javascript; charset=utf-8" },
  "/js/vault.js": { file: "js/vault.js", contentType: "application/javascript; charset=utf-8" },
  "/js/archive.js": { file: "js/archive.js", contentType: "application/javascript; charset=utf-8" },
  "/js/chronicle.js": { file: "js/chronicle.js", contentType: "application/javascript; charset=utf-8" },
  "/js/dialogue.js": { file: "js/dialogue.js", contentType: "application/javascript; charset=utf-8" },
  "/js/audio.js": { file: "js/audio.js", contentType: "application/javascript; charset=utf-8" },
  "/js/shaders.js": { file: "js/shaders.js", contentType: "application/javascript; charset=utf-8" },
  "/js/renderer.js": { file: "js/renderer.js", contentType: "application/javascript; charset=utf-8" },
  "/js/main.js": { file: "js/main.js", contentType: "application/javascript; charset=utf-8" }
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const startMs = Date.now();

    if (url.pathname === "/api/health") {
      return Response.json({
        status: "ok",
        service: "strata-city",
        version: "2.9.2",
        default_model: resolveGeminiModel(env, null),
        asset_ref: env.ASSET_GIT_REF || "main",
        llm_configured: Boolean(env.GEMINI_API_KEY),
        cloud_worlds: Boolean(env.WORLDS_KV),
        features: ["shadow_map", "somatic_homeostasis", "cloud_gallery_moderation", "arch_bridges_and_floods", "organic_food_granaries", "epidemic_immunity", "visionary_ooparts", "smooth_terrain_oldtown", "emergent_roles_roster", "overheard_whispers", "crisis_followership_enclosure", "purposeful_travel_living_cycles_memorials", "dynamic_carrying_capacity_demography", "spontaneous_focus_speech"]
      });
    }

    if (url.pathname === "/api/worlds") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders("GET, POST, OPTIONS") });
      }
      if (request.method === "GET") {
        if (!env.WORLDS_KV) {
          return Response.json({ configured: false, worlds: [] }, { headers: { "Cache-Control": "no-store", ...corsHeaders("GET, POST, OPTIONS") } });
        }
        try {
          const raw = await env.WORLDS_KV.get(WORLD_GALLERY_KEY, "json");
          const q = (url.searchParams.get("q") || "").trim().toLowerCase();
          const weatherFilter = (url.searchParams.get("weather") || "").trim();
          let worlds = Array.isArray(raw) ? raw.filter((w) => w && !w.hidden) : [];
          if (weatherFilter && weatherFilter !== "all") {
            worlds = worlds.filter((w) => String(w.weather_label || "") === weatherFilter);
          }
          if (q) {
            worlds = worlds.filter((w) =>
              String(w.title || "").toLowerCase().includes(q) ||
              String(w.id || "").toLowerCase().includes(q) ||
              String(w.seed || "").toLowerCase().includes(q) ||
              String(w.weather_label || "").toLowerCase().includes(q)
            );
          }
          return Response.json({ configured: true, worlds: worlds.slice(0, MAX_GALLERY_ITEMS) }, { headers: { "Cache-Control": "no-store", ...corsHeaders("GET, POST, OPTIONS") } });
        } catch (_) {
          return Response.json({ configured: true, worlds: [] }, { status: 200 });
        }
      }
      if (request.method === "POST") {
        if (!env.WORLDS_KV) {
          return Response.json({ error: "Cloud worlds KV not configured" }, { status: 503 });
        }
        const rl = checkRateLimit(request, "worlds_post", 6, 300_000);
        if (!rl.allowed) {
          return Response.json(
            { error: "Too many requests", retry_after_sec: rl.retryAfterSec },
            { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
          );
        }
        let body;
        try {
          body = await request.json();
        } catch (_) {
          return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
        }
        const gz = Boolean(body?.gz);
        const snapshotB64 = typeof body?.snapshot_b64 === "string" ? body.snapshot_b64.trim() : "";
        if (!validateSnapshotPrefix(snapshotB64, gz)) {
          return Response.json({ error: "Invalid snapshot payload or size exceeded" }, { status: 400 });
        }
        const meta = body?.meta && typeof body.meta === "object" ? body.meta : {};
        const metaStr = JSON.stringify(meta);
        if (metaStr.length > MAX_META_JSON_LEN) {
          return Response.json({ error: "Metadata too large" }, { status: 400 });
        }
        const id = generateWorldId();
        const deleteToken = generateDeleteToken();
        const deleteTokenHash = await sha256Hex(deleteToken);
        const createdAtMs = Date.now();
        const title = sanitizeJargon(String(body?.title || `第${clampInt(meta.year, 1, 100000, 1)}年の都市`).slice(0, 60));
        const record = {
          id,
          title,
          gz,
          snapshot_b64: snapshotB64,
          meta,
          createdAtMs,
          delete_token_hash: deleteTokenHash,
          reports: 0,
          reporter_hashes: [],
          hidden: false
        };
        const summary = {
          id,
          title,
          seed: clampInt(meta.seed, 0, 9999999, 4201),
          year: clampInt(meta.year, 1, 100000, 1),
          pop: clampInt(meta.pop, 0, 20000, 0),
          structs: clampInt(meta.structs, 0, 20000, 0),
          megas: clampInt(meta.megas, 0, 20000, 0),
          weather_label: sanitizeJargon(String(meta.weather_label || "快晴").slice(0, 16)),
          createdAtMs,
          hidden: false
        };
        await env.WORLDS_KV.put(`world:data:${id}`, JSON.stringify(record), { expirationTtl: WORLD_TTL_SECONDS });
        let gallery = [];
        try {
          const cur = await env.WORLDS_KV.get(WORLD_GALLERY_KEY, "json");
          if (Array.isArray(cur)) gallery = cur;
        } catch (_) {}
        gallery = [summary, ...gallery.filter((x) => x && x.id !== id)].slice(0, MAX_GALLERY_ITEMS);
        await env.WORLDS_KV.put(WORLD_GALLERY_KEY, JSON.stringify(gallery));
        console.log(JSON.stringify({ event: "cloud_world_published", id, year: summary.year, bytes_b64: snapshotB64.length, gz, duration_ms: Date.now() - startMs }));
        return Response.json(
          { id, url: `${url.origin}/?world=${id}`, delete_token: deleteToken, summary },
          { status: 201, headers: { "Cache-Control": "no-store", ...corsHeaders("GET, POST, OPTIONS") } }
        );
      }
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    const reportMatch = url.pathname.match(/^\/api\/worlds\/([a-z0-9]{6,16})\/report$/);
    if (reportMatch) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders("POST, OPTIONS") });
      }
      if (request.method !== "POST") {
        return Response.json({ error: "Method not allowed" }, { status: 405 });
      }
      if (!env.WORLDS_KV) {
        return Response.json({ error: "Cloud worlds KV not configured" }, { status: 503 });
      }
      const rl = checkRateLimit(request, "worlds_report", 5, 600_000);
      if (!rl.allowed) {
        return Response.json(
          { error: "Too many requests", retry_after_sec: rl.retryAfterSec },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSec), ...corsHeaders("POST, OPTIONS") } }
        );
      }
      const id = reportMatch[1];
      const rec = await env.WORLDS_KV.get(`world:data:${id}`, "json");
      if (!rec) {
        return Response.json({ error: "World not found" }, { status: 404, headers: corsHeaders("POST, OPTIONS") });
      }
      const ip =
        request.headers.get("CF-Connecting-IP") ||
        request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
        "local";
      const rHash = await sha256Hex(`${ip}:${id}`);
      const hashes = Array.isArray(rec.reporter_hashes) ? rec.reporter_hashes : [];
      const duplicate = hashes.includes(rHash);
      if (!duplicate) {
        hashes.push(rHash);
        rec.reporter_hashes = hashes;
        rec.reports = hashes.length;
        if (rec.reports >= WORLD_REPORT_HIDE_THRESHOLD) {
          rec.hidden = true;
        }
        await env.WORLDS_KV.put(`world:data:${id}`, JSON.stringify(rec), { expirationTtl: WORLD_TTL_SECONDS });
        if (rec.hidden) {
          try {
            const cur = await env.WORLDS_KV.get(WORLD_GALLERY_KEY, "json");
            if (Array.isArray(cur)) {
              const updated = cur.map((x) => (x && x.id === id ? { ...x, hidden: true } : x));
              await env.WORLDS_KV.put(WORLD_GALLERY_KEY, JSON.stringify(updated));
            }
          } catch (_) {}
        }
      }
      return Response.json(
        { id, reports: rec.reports || hashes.length, hidden: Boolean(rec.hidden), duplicate },
        { status: 200, headers: { "Cache-Control": "no-store", ...corsHeaders("POST, OPTIONS") } }
      );
    }

    const worldMatch = url.pathname.match(/^\/api\/worlds\/([a-z0-9]{6,16})$/);
    if (worldMatch) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders("GET, DELETE, OPTIONS") });
      }
      if (!env.WORLDS_KV) {
        return Response.json({ error: "Cloud worlds KV not configured" }, { status: 503 });
      }
      const id = worldMatch[1];
      if (request.method === "DELETE") {
        const token = (request.headers.get("X-Strata-Delete-Token") || "").trim();
        const rec = await env.WORLDS_KV.get(`world:data:${id}`, "json");
        if (!rec) {
          return Response.json({ error: "World not found" }, { status: 404, headers: corsHeaders("GET, DELETE, OPTIONS") });
        }
        if (!token || !rec.delete_token_hash || (await sha256Hex(token)) !== rec.delete_token_hash) {
          return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders("GET, DELETE, OPTIONS") });
        }
        await env.WORLDS_KV.delete(`world:data:${id}`);
        try {
          const cur = await env.WORLDS_KV.get(WORLD_GALLERY_KEY, "json");
          if (Array.isArray(cur)) {
            await env.WORLDS_KV.put(WORLD_GALLERY_KEY, JSON.stringify(cur.filter((x) => x && x.id !== id)));
          }
        } catch (_) {}
        console.log(JSON.stringify({ event: "cloud_world_deleted", id, duration_ms: Date.now() - startMs }));
        return Response.json({ deleted: true, id }, { status: 200, headers: { "Cache-Control": "no-store", ...corsHeaders("GET, DELETE, OPTIONS") } });
      }
      if (request.method !== "GET") {
        return Response.json({ error: "Method not allowed" }, { status: 405 });
      }
      const rec = await env.WORLDS_KV.get(`world:data:${id}`, "json");
      if (!rec) {
        return Response.json({ error: "World not found" }, { status: 404 });
      }
      const sanitized = {
        id: rec.id,
        title: rec.title,
        gz: Boolean(rec.gz),
        snapshot_b64: rec.snapshot_b64,
        meta: rec.meta || {},
        createdAtMs: rec.createdAtMs,
        reports: rec.reports || 0,
        hidden: Boolean(rec.hidden)
      };
      return Response.json(sanitized, {
        headers: {
          "Cache-Control": "public, max-age=300",
          ...corsHeaders("GET, DELETE, OPTIONS")
        }
      });
    }

    if (url.pathname === "/api/chronicle") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders("POST, OPTIONS") });
      }
      if (request.method !== "POST") {
        return Response.json({ error: "Method not allowed" }, { status: 405 });
      }
      const rl = checkRateLimit(request, "chronicle", 15, 60_000);
      if (!rl.allowed) {
        return Response.json(
          { error: "Too many requests", retry_after_sec: rl.retryAfterSec },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
        );
      }
      let raw;
      try {
        raw = await request.json();
      } catch (_) {
        return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
      }
      const digest = validateDigest(raw);
      if (!digest) {
        return Response.json({ error: "Invalid EraDigest schema" }, { status: 400 });
      }
      const result = (await generateWithGemini(digest, env)) || synthesizeDeterministicChronicle(digest);
      console.log(
        JSON.stringify({
          event: "chronicle_excavated",
          year: digest.year,
          reason: digest.reason,
          weather: digest.weather_label,
          source: result.source,
          structures: digest.structures,
          duration_ms: Date.now() - startMs
        })
      );
      return Response.json(result, {
        headers: { "Cache-Control": "no-store", "X-Strata-Source": result.source, ...corsHeaders("POST, OPTIONS") }
      });
    }

    if (url.pathname === "/api/chat") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders("POST, OPTIONS") });
      }
      if (request.method !== "POST") {
        return Response.json({ error: "Method not allowed" }, { status: 405 });
      }
      const rl = checkRateLimit(request, "chat", 45, 60_000);
      if (!rl.allowed) {
        return Response.json(
          { error: "Too many requests", retry_after_sec: rl.retryAfterSec },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
        );
      }
      let raw;
      try {
        raw = await request.json();
      } catch (_) {
        return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
      }
      const chatReq = validateChatRequest(raw);
      if (!chatReq) {
        return Response.json({ error: "Invalid chat request" }, { status: 400 });
      }
      const result = (await generateResidentChatWithGemini(chatReq, env)) || synthesizeLocalResidentReply(chatReq);
      console.log(
        JSON.stringify({
          event: "resident_chat_turn",
          citizen_id: chatReq.perception.citizen_id,
          sex: chatReq.perception.sex,
          age_group: chatReq.perception.age_group,
          weather: chatReq.perception.weather_label,
          has_bond: chatReq.perception.bond_partner_id > 0,
          source: result.source,
          duration_ms: Date.now() - startMs
        })
      );
      return Response.json(result, {
        headers: { "Cache-Control": "no-store", "X-Strata-Source": result.source, ...corsHeaders("POST, OPTIONS") }
      });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    const asset = ASSET_MAP[url.pathname];
    if (!asset) {
      return new Response("Not Found", { status: 404 });
    }

    const ref = env.ASSET_GIT_REF || "main";
    const etag = `"${ref}"`;
    const cacheControl = "public, max-age=0, s-maxage=3600, must-revalidate";
    if (request.headers.get("If-None-Match") === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          "ETag": etag,
          "Cache-Control": cacheControl,
          "X-Strata-Asset-Source": ref
        }
      });
    }
    const cache = caches.default;
    const cacheKey = new Request(`${url.origin}${url.pathname}?v=${encodeURIComponent(ref)}`, { method: "GET" });
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    const upstreamUrls = [
      `https://raw.githubusercontent.com/pra0909-hue/strata/${ref}/web/${asset.file}`,
      `https://cdn.jsdelivr.net/gh/pra0909-hue/strata@${ref}/web/${asset.file}`
    ];

    for (const upstream of upstreamUrls) {
      try {
        const up = await fetch(upstream, { cf: { cacheTtl: 3600, cacheEverything: true } });
        if (up.ok) {
          const resp = new Response(up.body, {
            status: 200,
            headers: {
              "Content-Type": asset.contentType,
              "Cache-Control": cacheControl,
              "ETag": etag,
              "X-Strata-Asset-Source": ref
            }
          });
          ctx.waitUntil(cache.put(cacheKey, resp.clone()));
          return resp;
        }
      } catch (_) {}
    }

    return new Response("STRATA upstream asset temporarily unavailable", { status: 502 });
  }
};
