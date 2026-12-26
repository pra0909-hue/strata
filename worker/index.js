/**
 * STRATA v0.4 Cloudflare Worker
 * - Serves static 3D WebGL2 + Rust/WASM assets via env.ASSETS
 * - Provides ultra-low-frequency POST /api/chronicle (L3 Archaeological Excavation Note)
 *   Zero theory jargon: translates pure physical/topological EraDigest telemetry into
 *   post-hoc archaeological field notes and folkloric rumors.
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
  "OU過程",
  "パラメータ",
  "アルゴリズム",
  "シミュレーション",
  "エージェント"
];

function sanitizeJargon(text) {
  let out = String(text || "").trim();
  for (const term of FORBIDDEN_TERMS) {
    if (out.includes(term)) {
      out = out.split(term).join("地層痕");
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
    climate_vector: climate
  };
}

function synthesizeDeterministicChronicle(d) {
  const hash = ((d.seed * 37) ^ (d.year * 131) ^ (d.collapses_total * 977) ^ (d.megastructures * 17)) >>> 0;
  const pick = (arr) => arr[hash % arr.length];

  const seasonWord = ["", "雪解けの増水期", "濃霧と湿潤期", "乾燥した強風期", "凍結と沈降期"][d.season] || "転換期";
  const verticalTilt = d.climate_vector[0] || 0;
  const resonanceTilt = d.climate_vector[3] || 0;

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

  return {
    era_title: sanitizeJargon(eraTitle),
    excavation_note: sanitizeJargon(excavationNote),
    mythic_rumor: sanitizeJargon(mythicRumor),
    source: "cf-worker-L3"
  };
}

async function generateWithGemini(digest, env) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const model = env.LLM_MODEL || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const prompt = [
    "あなたは数百年後の都市考古学者です。以下の発掘データ（JSON）のみを根拠に、この時代の地層から読み取れる都市の変遷を日本語で記録してください。",
    "絶対制約:",
    "- 専門理論用語・システム用語（川底、L0〜L3、SRP、DeltaNet、WASM、OU過程、シミュレーション、エージェント、パラメータ等）は一切禁止。",
    "- 物理的・感覚的な考古学フィールドノートとして簡潔に描写する。",
    "- 必ず以下のJSON形式のみを返す:",
    '{"era_title":"8〜14文字の時代名","excavation_note":"90〜150文字の発掘調査ノート","mythic_rumor":"40〜70文字の当時の噂話（鉤括弧付き）"}',
    "",
    "発掘データ:",
    JSON.stringify(digest)
  ].join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);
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
          temperature: 0.7,
          maxOutputTokens: 320,
          responseMimeType: "application/json"
        }
      }),
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    const parsed = JSON.parse(text);
    if (!parsed?.era_title || !parsed?.excavation_note) return null;
    return {
      era_title: sanitizeJargon(parsed.era_title),
      excavation_note: sanitizeJargon(parsed.excavation_note),
      mythic_rumor: sanitizeJargon(parsed.mythic_rumor || ""),
      source: `gemini-${model}`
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
        version: "0.4.0",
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

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    // Fallback for direct Worker script deployments without a static-assets bundle:
    // Fetch pinned files from the public repository and cache at the Cloudflare edge.
    const assetMap = {
      "/": { file: "index.html", contentType: "text/html; charset=utf-8" },
      "/index.html": { file: "index.html", contentType: "text/html; charset=utf-8" },
      "/strata_core.wasm": { file: "strata_core.wasm", contentType: "application/wasm" }
    };
    const asset = assetMap[url.pathname];
    if (!asset) {
      return new Response("Not Found", { status: 404 });
    }

    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: "GET" });
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const ref = env.ASSET_GIT_REF || "main";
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
      } catch (_) {
        // Try next upstream mirror
      }
    }

    return new Response("STRATA upstream asset temporarily unavailable", { status: 502 });
  }
};
