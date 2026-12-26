/**
 * STRATA v0.5 Cloudflare Worker
 * - Serves static 3D WebGL2 + Rust/WASM assets (via env.ASSETS or edge-cached GitHub fallback)
 * - POST /api/chronicle : Ultra-low-frequency L3 Archaeological Excavation Note
 * - POST /api/chat      : UZU L3 Focused Resident Post-Hoc Confabulation Dialogue
 *   Zero theory jargon: translates pure non-verbal physical & somatic state into 1st-person
 *   lived experience, returning safety-braked L3->L2 write-back deltas.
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
  "システム"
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
    rumor_echo_hint: sanitizeJargon(String(raw.rumor_echo_hint || "").slice(0, 120))
  };
}

function synthesizeDeterministicChronicle(d) {
  const hash = ((d.seed * 37) ^ (d.year * 131) ^ (d.collapses_total * 977) ^ (d.megastructures * 17)) >>> 0;
  const pick = (arr) => arr[hash % arr.length];

  const seasonWord = ["", "雪解けの増水期", "濃霧と湿潤期", "乾燥した強風期", "凍結と沈降期"][d.season] || "転換期";
  const verticalTilt = d.climate_vector[0] || 0;
  const resonanceTilt = d.climate_vector[3] || 0;
  const hasDialectSplit = d.dialect_divergence > 0.28;
  const hasRumorWave = d.rumor_peak_carriers >= 6 || d.rumor_gen_span >= 1;

  let eraTitle;
  let excavationNote;
  let mythicRumor;

  if (d.reason === "collapse") {
    eraTitle = pick(["灰層断絶期", "大沈降と再積層の時代", "黒焦げの境界層", "崩落後の中断期"]);
    excavationNote =
      `第${d.year}年層（${seasonWord}）に連続した焼灰と砕石の断層面を確認。` +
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
      `第${d.year}年層の試掘では、四方を隣接壁に支えられた高層尖塔が${d.megastructures}基確認された。` +
      `密集帯の内部には${d.courtyards}か所の囲い中庭が意図せず空洞として保存され、` +
      `周囲の乾いた石壁群とは対照的な湿潤土壌と${d.express_corridors}本の直線回廊が共存している。`;
    mythicRumor = pick([
      "「高い塔の根元を掘るほど古い時代の焼石が出る。天へ伸びる柱ほど過去の重みにしがみついている」",
      "「囲われた中庭の石畳だけはなぜか煤がつかない。壁の組み方そのものが風を折っているのだ」",
      "「四隅の支えが一つ抜けただけで、隣り合う塔まで一斉に軋んだという言い伝えが残る」"
    ]);
  } else if (d.river_bridges >= 50) {
    eraTitle = pick(["渡河回廊の拡張期", "双岸架橋網の定着層", "水脈横断と往来加速期"]);
    excavationNote =
      `第${d.year}年層では河川を跨ぐ張出し架橋が${d.river_bridges}か所に達し、` +
      `${d.express_corridors}本の直線回廊が両岸の集落を直接貫通している。` +
      `橋脚周辺の堆積物から、対岸同士で異質な石材加工と居住習性が混ざり始めた兆候が読み取れる。`;
    mythicRumor = pick([
      "「橋の上を歩く者ほど足取りが速くなる。誰も線を引いていないのに、道の方が勝手に伸びた」",
      "「対岸の連中は古い焦げ跡を恐れない。橋が繋がってから川面の霧の匂いまで変わった」"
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
      `第${d.year}年層は${d.structures}基の連結構造（連結点${d.bonds}か所）と${d.courtyards}か所の中庭空洞からなる。` +
      `繰り返された往来によって踏み固められた獣道が建築の侵食を押し留め、` +
      `${heightNote}を帯びた自然発生的な街路網の骨格が現れ始めている。`;
    mythicRumor = pick([
      "「最初に歩かれた細い獣道が、何十年経ってもそのまま大通りの輪郭になっている」",
      "「川霧が濃い季節に積まれた石ほど、乾いた年になっても崩れにくいと石工たちは語る」"
    ]);
  }

  if (hasDialectSplit) {
    excavationNote += " 東西の川岸で赤土瓦の切妻屋根と藍石板の方形屋根が明確に別々の文化圏を形成している。";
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

const DEFAULT_GEMINI_MODEL = "gemini-helium";
const ALLOWED_BYOK_MODELS = new Set([
  "gemini-helium",
  "gemini-3.5-flash-lite",
  "gemini-4-neon",
  "gemini-4-carbon"
]);

function resolveGeminiModel(env, requestedModel) {
  if (requestedModel && ALLOWED_BYOK_MODELS.has(requestedModel)) {
    return requestedModel;
  }
  const envModel = String(env.LLM_MODEL || "").trim();
  if (envModel) return envModel;
  return DEFAULT_GEMINI_MODEL;
}

function resolveThinkingLevel(model, preferred) {
  // MINIMAL is supported on gemini-helium and gemini-3.5-flash-lite; other Gemini 4 models start at LOW.
  if (preferred === "MINIMAL" && model !== "gemini-helium" && model !== "gemini-3.5-flash-lite") {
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
    excavation_note: { type: "string", description: "90〜150文字の発掘調査ノート" },
    mythic_rumor: { type: "string", description: "40〜70文字の当時の噂話（鉤括弧付き）" }
  },
  required: ["era_title", "excavation_note", "mythic_rumor"]
};

const CHAT_JSON_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string", description: "55〜140文字の自然な日本語の一人称台詞" },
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
    "- 専門理論用語・システム用語（川底、L0〜L3、SRP、DeltaNet、WASM、OU過程、シミュレーション、エージェント、パラメータ等）は一切禁止。",
    "- 物理的・感覚的な考古学フィールドノートとして簡潔に描写する。",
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
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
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
  const h = (Math.imul(Number(citizenId || 1), 2654435761) >>> 0);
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

  // Conjugation-safe endings:
  // d    : after noun / na-adj ("ところだ", "普通だよ", "手一杯じゃ")
  // nda  : after verb / i-adj  ("集まるんだ", "歩いているのよ", "眠っておるのじゃ")
  // neV  : exclamation after verb / i-adj / ta-form ("きたな", "おもしろいね", "きたわね")
  // neN  : exclamation after noun ("ところだね", "ところだな", "ところわね" -> "ところね")
  // yo   : emphatic after verb / i-adj ("いるよ", "いるわよ", "おるわい")
  // ka   : question after verb / じゃない ("じゃないか", "じゃないかしら", "じゃないかのう")
  const profiles = {
    child_m: {
      group, sex: "male", sexLabel: "男性", groupLabel: "子ども（男の子）",
      pronoun: "ぼく", you: "きみ",
      styleHint: "一人称「ぼく」。素直で好奇心が強く、背の低い子ども目線（石積みの高さや大人の動きを見上げる）。語尾は「〜だよ」「〜んだ」「〜ね」「〜かな？」。背伸びしつつも怖がりな一面がある。",
      d: "だよ", nda: "んだ", neV: "ね", neN: "だね", yo: "よ", na: "なあ", ka: "かな",
      sigh: "うーん……", huh: "えっ、なに？", listen: "……うん、聞こえてるよ！"
    },
    child_f: {
      group, sex: "female", sexLabel: "女性", groupLabel: "子ども（女の子）",
      pronoun: "わたし", you: "あなた",
      styleHint: "一人称「わたし」。無邪気で感覚が鋭く、匂いや音や光によく気づく子ども目線。語尾は「〜だよ」「〜の」「〜ね」「〜かな？」。不安な時は少し心細くなる。",
      d: "だよ", nda: "の", neV: "ね", neN: "だね", yo: "よ", na: "なぁ", ka: "かな",
      sigh: "うぅ……", huh: "えっ、だあれ？", listen: "……うん、聞こえてるよ。"
    },
    youth_m: {
      group, sex: "male", sexLabel: "男性", groupLabel: "若者（青年）",
      pronoun: "俺", you: "あんた",
      styleHint: "一人称「俺」。勢いがあり率直で少しぶっきらぼうな若い男性口調。語尾は「〜だぜ」「〜んだ」「〜な」「〜かよ」。街の変化や自分の腕に勢いと少しの焦りがある。",
      d: "だぜ", nda: "んだぜ", neV: "な", neN: "だな", yo: "ぜ", na: "な", ka: "かよ",
      sigh: "ったく……", huh: "なんだよ、", listen: "……ああ、聞こえてるぜ。"
    },
    youth_f: {
      group, sex: "female", sexLabel: "女性", groupLabel: "若者（若い女性）",
      pronoun: "あたし", you: "あんた",
      styleHint: "一人称「あたし」。快活で少し勝気、でも周囲の空気や噂には敏感な若い女性口調。語尾は「〜よ」「〜のよ」「〜よね」「〜じゃない」。",
      d: "よ", nda: "のよ", neV: "よね", neN: "よね", yo: "よ", na: "ね", ka: "よ",
      sigh: "はぁ……", huh: "なに、急に？", listen: "……ええ、聞こえてるわよ。"
    },
    adult_m: {
      group, sex: "male", sexLabel: "男性", groupLabel: "壮年（男性）",
      pronoun: "俺", you: "あんた",
      styleHint: "一人称「俺」。現実的で生活感と職人気質のある壮年男性口調。語尾は「〜だ」「〜んだ」「〜な」「〜だろう」。石積みや日々の暮らしに根ざした落ち着いた語り。",
      d: "だ", nda: "んだ", neV: "な", neN: "だな", yo: "よ", na: "な", ka: "か",
      sigh: "ふぅ……", huh: "なんだ、", listen: "……ああ、聞こえてるよ。"
    },
    adult_f: {
      group, sex: "female", sexLabel: "女性", groupLabel: "壮年（女性）",
      pronoun: "私", you: "あなた",
      styleHint: "一人称「私」。落ち着いて芯があり、街の暮らしや人の流れをよく見ている壮年女性口調。語尾は「〜よ」「〜のよ」「〜わね」「〜かしら」。",
      d: "よ", nda: "のよ", neV: "わね", neN: "ね", yo: "わ", na: "ね", ka: "かしら",
      sigh: "ふぅ……", huh: "まあ、どなた？", listen: "……ええ、聞こえているわ。"
    },
    elder_m: {
      group, sex: "male", sexLabel: "男性", groupLabel: "高齢（長老・男性）",
      pronoun: "わし", you: "おぬし",
      styleHint: "一人称「わし」。長い歳月と何層もの崩落を見てきた重みと達観のある高齢男性口調。語尾は「〜じゃ」「〜のじゃ」「〜のう」「〜わい」。昔と今を静かに比べる視点。",
      d: "じゃ", nda: "のじゃ", neV: "のう", neN: "じゃのう", yo: "わい", na: "のう", ka: "かのう",
      sigh: "やれやれ……", huh: "むっ、何者じゃ。", listen: "……うむ、ちゃんと聞こえておるぞ。"
    },
    elder_f: {
      group, sex: "female", sexLabel: "女性", groupLabel: "高齢（長老・女性）",
      pronoun: "あたし", you: "あんた",
      styleHint: "一人称「あたし」。穏やかで含蓄があり、長い暮らしの知恵と静かな諦観が滲む高齢女性口調。語尾は「〜だよ」「〜のさ」「〜ねぇ」「〜もんだよ」。",
      d: "だよ", nda: "のさ", neV: "ねぇ", neN: "だねぇ", yo: "よ", na: "ねぇ", ka: "かねぇ",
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

  const reqModel = typeof raw.model === "string" ? raw.model.trim() : "";
  const citizenId = clampInt(p.citizen_id, 1, 99999999, 1);
  const ageYears = clampFloat(p.age_years, 0, 150, 24);
  const sex = normalizeSex(p.sex, citizenId);

  return {
    user_message: userMessage,
    byok_key: typeof raw.api_key === "string" ? raw.api_key.trim().slice(0, 180) : "",
    requested_model: ALLOWED_BYOK_MODELS.has(reqModel) ? reqModel : "",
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
      city_rumor_carriers: clampInt(p.city_rumor_carriers, 0, 20000, 0)
    }
  };
}

function synthesizeLocalResidentReply(req) {
  const p = req.perception;
  const msg = req.user_message;
  const age = Math.floor(p.age_years);
  const v = getVoiceProfile(age, p.sex);
  const isMale = v.sex === "male";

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

  // 1. Sovereign Catastrophe overrides everything (cannot be calmed by user!)
  if (p.in_catastrophe) {
    const cat = p.catastrophe_label || "大崩落";
    if (v.group === "child") {
      reply = isMale
        ? `……うわっ、今はむりだよ！${cat}がすぐそこまで来てる、足元の石がガタガタ揺れてるんだ！`
        : `……やだ、今は話しかけないで！${cat}がすぐそこまで来てるの、壁が崩れそうでこわいよ！`;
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
    innerDelusion = "崩落の轟音の中で奇妙な声が響いていた気がしたが、生き延びるだけで精一杯だった";
    return {
      reply: sanitizeJargon(reply),
      inner_delusion: sanitizeJargon(innerDelusion),
      writeback: { valence: -0.4, arousal: 0.95, scent_delta: 0.0, fear_delta: 0.14 },
      source: "uzu-local-L3"
    };
  }

  // 2. Lineage Inheritance handoff reaction (first chat after parent passed away)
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
    innerDelusion = "先代が言い残していた『風の声』が自分の代にも降りてきた";
    return {
      reply: sanitizeJargon(reply),
      inner_delusion: sanitizeJargon(innerDelusion),
      writeback: { valence: isIrritable ? -0.15 : 0.2, arousal: 0.55, scent_delta: 0.06, fear_delta: isCautious ? 0.08 : 0.02 },
      source: "uzu-local-L3"
    };
  }

  // 3. Multi-year time jump reunion (e.g. after pressing +10年 自己進化!)
  if (p.time_gap_years >= 2.0) {
    const yrs = Math.round(p.time_gap_years);
    const towerChange = p.nearby_megas > 0
      ? `高い尖塔が${p.nearby_megas}本も空へ伸びて影を落としてる`
      : p.nearby_bridges > 0
      ? `川の上まで張り出し橋が伸びて対岸の匂いまで届くようになった`
      : `古い石の隙間にまた新しい壁が勝手に積み上がってる`;

    if (v.group === "child") {
      reply = isMale
        ? `……わっ、${yrs}年ぶり！？ ぼく、もう${age}歳になったんだよ！ 今は${p.place_desc}にいるんだけど、${towerChange}んだ。`
        : `……あっ、その声${yrs}年ぶりだよね！ わたしもう${age}歳になったんだよ。${p.place_desc}のほうも${towerChange}みたい！`;
    } else if (v.group === "elder") {
      reply = isMale
        ? `……おお、${yrs}年ぶりかのう。わしもすっかり${age}歳じゃ。今は${p.place_desc}におるが、${towerChange}わい。人の一生より石の巡りの方が早いのう。`
        : `……おや、${yrs}年ぶりかねぇ。あれからあたしも${age}歳になったよ。今は${p.place_desc}にいるけど、${towerChange}ねぇ。街は誰の指図もなしに姿を変えていくもんだよ。`;
    } else if (v.group === "youth") {
      reply = isMale
        ? `……おい、${yrs}年ぶりかよ！ あれから俺も${age}歳になったぜ。今は${p.place_desc}にいるんだが、${towerChange}し、昔とはすっかり別物だな。`
        : `……ちょっと、${yrs}年ぶりじゃない！ あれからあたしも${age}歳になったのよ。今は${p.place_desc}にいるんだけど、${towerChange}わ。街が変わるのって早いわよね。`;
    } else {
      reply = isMale
        ? `……その声、${yrs}年ぶりか。あれから俺も${age}歳になったよ。今は${p.place_desc}にいるんだが、${towerChange}。街は誰の指図もなしに形を変えていくな。`
        : `……まあ、${yrs}年ぶりね。あれから私も${age}歳になったわ。今は${p.place_desc}にいるけれど、${towerChange}のよ。人の手より早く街の方が育っていくわね。`;
    }
    innerDelusion = `${yrs}年ぶりに同じ声が戻ってきたが、街の石組みの方がずっと早く変わっている`;
    return {
      reply: sanitizeJargon(reply),
      inner_delusion: sanitizeJargon(innerDelusion),
      writeback: { valence: isIrritable ? -0.1 : 0.18, arousal: 0.45, scent_delta: 0.08, fear_delta: isIrritable ? 0.05 : -0.02 },
      source: "uzu-local-L3"
    };
  }

  // 4. Topic-grounded perceptual translation (non-verbal physical facts -> age x gender lived Japanese)
  const askWhere = /どこ|場所|景色|見え|周り|街|建物|塔|橋|川|風景/.test(msg);
  const askAction = /何して|なに|仕事|作|積|歩|暮らし|生活/.test(msg);
  const askFeel = /体調|気分|元気|調子|疲れ|大丈夫|平気|腹|寒|暑/.test(msg);
  const askPast = /昔|過去|親|先代|記憶|崩落|崩壊|年齢|歳|いく|誰|名前|男|女/.test(msg);
  const askWarn = /危な|逃げ|気をつけ|やめ|止|怖|焦げ|煙/.test(msg);
  const isWarm = /ありがと|すごい|綺麗|きれい|好き|応援|お疲れ|頑張|がんば|こんにちは|やあ|元気/.test(msg);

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
        ? `足元の石畳の下に、昔崩れた古い壁が何層も眠っておるのが足裏でわかるわい`
        : `足元の石畳の下に、もっと古い時代の崩れた壁が何層も埋まってるのが感触でわかる${v.nda}`
      : `踏み固められた石と湿った土の匂いがする${v.yo}`;

  if (askWhere) {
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
      reply = `${p.time_of_day_label}の${p.place_desc}（${p.dialect_label}）にいる${v.nda}！ ${lm}${crowdNote}。${scarNote}。`;
    } else if (v.group === "elder") {
      reply = isMale
        ? `${p.time_of_day_label}の${p.place_desc}（${p.dialect_label}）におるわい。${lm}${crowdNote}。${scarNote}。`
        : `${p.time_of_day_label}の${p.place_desc}（${p.dialect_label}）にいるよ。${lm}${crowdNote}。${scarNote}。`;
    } else {
      reply = `${p.time_of_day_label}の${p.place_desc}（${p.dialect_label}）にいる${v.yo}。${lm}${crowdNote}。${scarNote}。`;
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

    if (isIrritable) {
      if (v.group === "child") {
        reply = `今は${p.place_desc}で${p.action_state}ところ${v.d}けど……なんだか体がだるくてうまく動けない${v.yo}。${buildHistory}のに。`;
      } else if (v.group === "elder") {
        reply = `${v.sigh}今は${p.place_desc}で${p.action_state}ところ${v.d}が、どうにも体の節々が重くて${v.neV}。${buildHistory}が、無理は禁物${v.d}。`;
      } else if (!isMale) {
        reply = `見ればわかるでしょ、今は${p.place_desc}で${p.action_state}ところ${v.d}。${buildHistory}けど、今日はなんだか気分が重くて手が鈍る${v.neV}。`;
      } else {
        reply = `見ればわかるだろ、今は${p.place_desc}で${p.action_state}ところ${v.d}。${buildHistory}が、腹の調子が妙に重くて手が鈍るんだ。`;
      }
      innerDelusion = "作業の手元を覗き込まれている気がして落ち着かない";
      valence = -0.12;
    } else {
      if (v.group === "child") {
        reply = `今は${p.place_desc}のあたりで${p.action_state}${v.nda}！ ${buildHistory}${v.yo}。みんなが歩いた道の横に、いつのまにか石が集まってくるのがおもしろい${v.neV}。`;
      } else if (v.group === "youth") {
        reply = isMale
          ? `今は${p.place_desc}で${p.action_state}ところだぜ。${buildHistory}しな！ 誰の図面がなくても、人の足跡の脇にどんどん石が組み上がっていくのが痛快なんだ。`
          : `今は${p.place_desc}で${p.action_state}ところよ。${buildHistory}のよね。誰の指図もないのに、みんなの足跡の脇に自然と石が積み上がっていくのが不思議よね。`;
      } else if (v.group === "elder") {
        reply = `今は${p.place_desc}で${p.action_state}ところ${v.d}。${buildHistory}${v.neV}。誰が図面を引くでもなく、足跡の脇に自然と石が寄り集まるもん${v.d}。`;
      } else {
        reply = `今は${p.place_desc}のあたりで${p.action_state}ところ${v.d}。${buildHistory}${v.neV}。誰が設計図を引いたわけでもないのに、人が歩いた跡の脇に自然と石が寄り集まる${v.nda}。`;
      }
      innerDelusion = "自分の石積みの癖を誰かが覚えているのかもしれない";
      valence = 0.14;
    }
    scentDelta = 0.04;
  } else if (askFeel) {
    if (isIrritable) {
      reply = v.group === "child"
        ? `${v.sigh}あんまり元気ない${v.nda}……${p.somatic_state}。${p.season_label}の風にあたってると、なんだか壁の影までこわく見えてきちゃう${v.yo}。`
        : v.group === "elder"
        ? `${v.sigh}年寄りにはこたえる日${v.d}……${p.somatic_state}。${p.season_label}の湿気が古い傷に障るのか、影まで鬱陶しく見える${v.neV}。`
        : `正直あまり良くない${v.neV}……${p.somatic_state}。${p.season_label}の湿気のせいか、さっきから壁の影まで妙に鬱陶しく見える${v.nda}。`;
      fearDelta = 0.06;
      valence = -0.2;
      innerDelusion = "体調が悪い日に限って変な声が頭の中で響く";
    } else if (isCalm) {
      reply = v.group === "child"
        ? `うん、元気${v.d}！ ${p.somatic_state}。${p.time_of_day_label}の風が気持ちいいし、${p.place_desc}を走るのも楽しい${v.yo}！`
        : v.group === "elder"
        ? `おかげさんで悪くない${v.yo}。${p.somatic_state}。${p.time_of_day_label}の風がちょうどいいし、${p.place_desc}の石に腰を下ろすと落ち着くもん${v.d}。`
        : `${p.somatic_state}。${p.time_of_day_label}の風がちょうどいいし、${p.place_desc}の石の感触も悪くない${v.neV}。まあ、こういう日ばかりじゃないけど${v.na}。`;
      scentDelta = 0.07;
      valence = 0.25;
      innerDelusion = "今日は腹の具合がいいせいか、風の声も悪く聞こえない";
    } else {
      reply = v.group === "child"
        ? `まあまあ普通${v.d}。まだ${age}歳だけど、${p.season_label}の匂いが変わるとすぐわかるんだよ。`
        : v.group === "youth"
        ? (isMale
          ? `まあ悪くないぜ。まだ${age}歳だからな、多少風が冷たくても平気で歩き回れるさ。`
          : `まあまあ普通よ。まだ${age}歳だもの、季節の変わり目くらい平気で動けるわよ。`)
        : v.group === "elder"
        ? (isMale
          ? `まずまずといったところじゃ。${age}年も生きておると、季節が変わる前に体の方が先に街の軋みを察するようになるもんじゃ。`
          : `まずまずといったところだよ。${age}年も生きてるとねぇ、季節が変わる前に体の方が先に街の軋みを察するようになるもんだよ。`)
        : `可もなく不可もなく、というところ${v.neN}。${age}年生きてると、季節の変わり目ごとに体の方が先に街の軋みを察するようになる${v.nda}。`;
      scentDelta = 0.03;
    }
  } else if (askPast) {
    const selfIntro = p.ancestor_legacy
      ? `${p.ancestor_legacy}。${v.pronoun}はこの家系の第${p.generation}世代で、今年${age}歳${v.d}。`
      : v.group === "child"
      ? `${v.pronoun}は第${p.generation}世代で、まだ${age}歳${v.d}。${isMale ? "男の子" : "女の子"}だって見ればわかるでしょ？`
      : v.group === "elder"
      ? `${v.pronoun}はこの家系の第${p.generation}世代で、もう${age}歳になる${isMale ? "年寄り" : "おばあさん"}${v.d}。`
      : v.group === "youth"
      ? `${v.pronoun}はこの家系の第${p.generation}世代、まだ${age}歳${v.d}。`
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
        ? `そんなこわがらなくても平気${v.d}。焦げた跡のくぼみの方が人が来なくて秘密基地みたいに落ち着く${v.nda}。……ほんとに地面が割れたら逃げるけど！`
        : v.group === "elder"
        ? (isMale
          ? `そう慌てるでない。焦げた跡や古い瓦礫の窪地の方が、かえって人が来ずに静かなもんじゃ。……もっとも、本当に地が割れる時は誰にも止められんがのう。`
          : `そう慌てなくてもいいんだよ。焦げた跡や古い瓦礫の窪地の方が、かえって人が来ずに静かなもんさ。……本当に地面が割れる時は誰にも止められないけどねぇ。`)
        : `そんな大げさに怖がらなくていい${v.yo}。焦げた跡や古い瓦礫の窪地の方が、かえって人が来なくて安全だったりする${v.nda}。……本当に地面が割れる時は誰にも止められないけど${v.na}。`;
    } else {
      reply = v.group === "child"
        ? `……えっ、こわいこと言わないでよ！ ${scarNote}。そんなこと言われたら、あっちの暗い角まで変に見えてきちゃう${v.yo}！`
        : v.group === "elder"
        ? `……縁起でもないことを言うもんじゃない${v.yo}。${scarNote}。そう言われると、さっきまで何ともなかった角の影まで不気味に見えてくる${v.neV}。`
        : `……やめてよ、縁起でもない。${scarNote}。${v.you}にそう言われると、さっきまで平気だった角の影まで急に不気味に見えてくるじゃない${v.ka}。`;
    }
    innerDelusion = "あの声が警告した方角には何か嫌な澱みが溜まっている気がする";
  } else {
    const recent = p.recent_sensations.length ? `さっき${p.recent_sensations[0]}ばかり${v.d}けど、` : "";
    const nightNote = p.is_night ? "焚き火の明かりのそばで体を休めながら、" : "";
    const rumorNote = p.nearby_rumor_carriers >= 2
      ? `そういえば近所で「${p.rumor_echo_hint || "風の声"}」っていう噂が${p.nearby_rumor_carriers}人くらいに広まってる${v.yo}。`
      : p.carrying_rumor && p.rumor_echo_hint
      ? `さっき耳に残った「${p.rumor_echo_hint}」って感覚がまだ消えない${v.nda}。`
      : "";

    if (isIrritable) {
      if (isWarm) {
        reply = v.group === "child"
          ? `${v.sigh}やさしく言われても、今は${p.somatic_state}からあんまり話せない${v.yo}。${recent}${p.dialect_label}の${p.place_desc}にいるんだ。`
          : v.group === "elder"
          ? (isMale
            ? `……急に愛想よくされても、こっちは${p.somatic_state}のじゃ。${recent}変な気まぐれじゃあるまいな。今は${p.dialect_label}の${p.place_desc}におる。`
            : `……急に愛想よくされてもねぇ、こっちは${p.somatic_state}んだよ。${recent}変な気まぐれじゃないんだろうね。今は${p.dialect_label}の${p.place_desc}にいるよ。`)
          : `……急に愛想よく話しかけてきても、こっちは${p.somatic_state}${v.nda}。${recent}余計な罠じゃないんだろう${v.na}。今は${p.dialect_label}の${p.place_desc}にいる${v.yo}。`;
      } else {
        reply = `${v.huh}また風の向こうから声がする${v.neV}。${recent}${nightNote}${crowdNote}。こっちは${p.place_desc}で手一杯${v.d}。${rumorNote}`;
      }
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
      reply = `${v.listen}${recent}${nightNote}${p.time_of_day_label}の${p.place_desc}（${p.dialect_label}）で${p.action_state}ところ${v.d}。${crowdNote}。${tail}`;
      scentDelta = isWarm ? 0.08 : 0.04;
      valence = isWarm ? 0.22 : 0.08;
      innerDelusion = p.carrying_rumor && p.rumor_echo_hint
        ? p.rumor_echo_hint.slice(0, 40)
        : `${p.place_desc}の風に混ざる声に少しだけ耳を傾けてしまった`;
    }
  }

  return {
    reply: sanitizeJargon(reply),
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
    "【厳守ルール（人格創発・事後作話・年齢と性別による自然な語り分け）】",
    "1. 専門理論用語・システム用語（川底、L0〜L3、SRP、WASM、シミュレーション、パラメータ、エージェント、NPC、AI等）は絶対に使わない。",
    "2. 親切なAIアシスタント口調・迎合・優等生的なまとめ（「お手伝いします」「素晴らしいですね」等）を厳禁とする。",
    "3. 渡された性別（sex_label: 男性/女性）・年齢（age_years）・年代区分（age_group_label）・口調指針（speech_style_hint）を必ず反映し、一人称・語尾・語彙・世界の捉え方（子どもの低い目線、若者の勢い、壮年の生活感、高齢者の歳月と達観）を自然に演じ分ける。ただし誇張しすぎたアニメ的役割語は避け、路地に実在する生身の人間らしい自然な口語にする。",
    "4. 性格を固定せず、現在の身体感覚（somatic_state）・気質傾向（temperament_hint）・周囲の物理風景（place_desc, nearby_*）・経過歳月（time_gap_label）・先代の噂（ancestor_legacy）・前回の思い込み（prev_delusion）をフィルターにして答える。",
    "5. 体調が不調・疲労なら、相手の優しい言葉さえ少し疑ったりそっけなく曲解してよい。快調なら少し余裕が出る。",
    "6. in_catastrophe が true のときは崩壊・逃走の切迫感を最優先し、相手の言葉で落ち着かない。",
    "7. time_gap_years >= 2 なら経過した年月と自分の年齢・成長や老い・周囲の街並みの変化に必ず触れる。",
    "8. just_inherited が true なら、先代から聞いた『風の声』の噂を受け継いだ子孫として反応する。",
    "9. replyは55〜145文字の自然な日本語の台詞、inner_delusionは45文字以内の胸の内の勝手な思い込み、scent_deltaとfear_deltaは-0.18〜0.18の範囲で返す。"
  ].join("\n");

  const userPayload = {
    current_world_and_body: {
      age_years: Math.floor(p.age_years),
      sex: v.sex,
      sex_label: v.sexLabel,
      age_group: v.group,
      age_group_label: v.groupLabel,
      speech_style_hint: v.styleHint,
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
      rumor_echo_hint: p.rumor_echo_hint
    },
    recent_dialogue: req.chat_history,
    incoming_voice_from_wind: req.user_message
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const startMs = Date.now();

    if (url.pathname === "/api/health") {
      return Response.json({
        status: "ok",
        service: "strata-city",
        version: "1.1.0",
        default_model: resolveGeminiModel(env, null),
        asset_ref: env.ASSET_GIT_REF || "main",
        llm_configured: Boolean(env.GEMINI_API_KEY)
      });
    }

    if (url.pathname === "/api/chronicle") {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type"
          }
        });
      }
      if (request.method !== "POST") {
        return Response.json({ error: "Method not allowed" }, { status: 405 });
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

      const llmResult = await generateWithGemini(digest, env);
      const result = llmResult || synthesizeDeterministicChronicle(digest);

      console.log(
        JSON.stringify({
          event: "chronicle_excavated",
          year: digest.year,
          reason: digest.reason,
          source: result.source,
          structures: digest.structures,
          megastructures: digest.megastructures,
          duration_ms: Date.now() - startMs
        })
      );

      return Response.json(result, {
        headers: {
          "Cache-Control": "no-store",
          "X-Strata-Source": result.source
        }
      });
    }

    if (url.pathname === "/api/chat") {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type"
          }
        });
      }
      if (request.method !== "POST") {
        return Response.json({ error: "Method not allowed" }, { status: 405 });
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

      const llmReply = await generateResidentChatWithGemini(chatReq, env);
      const result = llmReply || synthesizeLocalResidentReply(chatReq);

      // Note: NEVER log api_key or raw secrets!
      console.log(
        JSON.stringify({
          event: "resident_chat_turn",
          citizen_id: chatReq.perception.citizen_id,
          generation: chatReq.perception.generation,
          year: chatReq.perception.year,
          in_catastrophe: chatReq.perception.in_catastrophe,
          source: result.source,
          duration_ms: Date.now() - startMs
        })
      );

      return Response.json(result, {
        headers: {
          "Cache-Control": "no-store",
          "X-Strata-Source": result.source
        }
      });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    const assetMap = {
      "/": { file: "index.html", contentType: "text/html; charset=utf-8" },
      "/index.html": { file: "index.html", contentType: "text/html; charset=utf-8" },
      "/strata_core.wasm": { file: "strata_core.wasm", contentType: "application/wasm" }
    };
    const asset = assetMap[url.pathname];
    if (!asset) {
      return new Response("Not Found", { status: 404 });
    }

    const ref = env.ASSET_GIT_REF || "main";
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
              "Cache-Control": "public, max-age=3600",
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
