import assert from "node:assert/strict";
import worker from "../worker/index.js";
import { T, F, TELEMETRY_LEN, FOCUS_LEN } from "../web/js/protocol.js";

// Minimal in-memory Cloudflare KV mock
class MockKV {
  constructor() {
    this.map = new Map();
  }
  async get(key, type) {
    if (!this.map.has(key)) return null;
    const val = this.map.get(key);
    if (type === "json") return JSON.parse(val);
    return val;
  }
  async put(key, value) {
    this.map.set(key, String(value));
  }
  async delete(key) {
    this.map.delete(key);
  }
}

// Minimal Cache API mock for ETag / 304 tests
const cacheStore = new Map();
if (!globalThis.caches) {
  globalThis.caches = {
    default: {
      async match(req) {
        const k = typeof req === "string" ? req : req.url;
        const hit = cacheStore.get(k);
        return hit ? hit.clone() : undefined;
      },
      async put(req, res) {
        const k = typeof req === "string" ? req : req.url;
        cacheStore.set(k, res.clone());
      }
    }
  };
}

const origFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes("raw.githubusercontent.com") || u.includes("cdn.jsdelivr.net")) {
    return new Response("/* mock asset */", { status: 200, headers: { "Content-Type": "application/javascript; charset=utf-8" } });
  }
  return origFetch(url, opts);
};

const env = {
  WORLDS_KV: new MockKV(),
  ASSET_GIT_REF: "abc1234"
};
const ctx = { waitUntil(p) { return p; } };

function makeReq(path, { method = "GET", headers = {}, body = null } = {}) {
  const init = { method, headers: { "CF-Connecting-IP": "203.0.113.10", ...headers } };
  if (body !== null) {
    init.body = JSON.stringify(body);
    init.headers["Content-Type"] = "application/json";
  }
  return new Request(`https://strata-test.local${path}`, init);
}

const VALID_SNAP_B64 = Buffer.from("STRATA01\x03\x00\x00\x00\x00\x00\x00\x00mockpayload", "binary").toString("base64");

async function run() {
  // 1. Health check v2.6.0
  {
    const res = await worker.fetch(makeReq("/api/health"), env, ctx);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.version, "2.6.0");
    assert.equal(json.cloud_worlds, true);
    assert.ok(Array.isArray(json.features));
    assert.ok(json.features.includes("shadow_map"));
    assert.ok(json.features.includes("somatic_homeostasis"));
    assert.ok(json.features.includes("cloud_gallery_moderation"));
    assert.ok(json.features.includes("arch_bridges_and_floods"));
    assert.ok(json.features.includes("organic_food_granaries"));
    assert.ok(json.features.includes("epidemic_immunity"));
    assert.ok(json.features.includes("visionary_ooparts"));
    assert.ok(json.features.includes("smooth_terrain_oldtown"));
  }

  // 2. Publish 2 worlds (different titles & weather)
  let w1, w2;
  {
    const r1 = await worker.fetch(makeReq("/api/worlds", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.1" },
      body: {
        title: "霧の尖塔都市",
        gz: false,
        snapshot_b64: VALID_SNAP_B64,
        meta: { seed: 4201, year: 12, pop: 900, structs: 3500, megas: 240, weather_label: "濃霧" }
      }
    }), env, ctx);
    assert.equal(r1.status, 201);
    w1 = await r1.json();
    assert.ok(w1.id && /^[a-z0-9]{8}$/.test(w1.id));
    assert.ok(typeof w1.delete_token === "string" && w1.delete_token.length === 24);

    const r2 = await worker.fetch(makeReq("/api/worlds", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.2" },
      body: {
        title: "陽光の大橋",
        gz: false,
        snapshot_b64: VALID_SNAP_B64,
        meta: { seed: 7777, year: 25, pop: 1200, structs: 4100, megas: 120, weather_label: "快晴" }
      }
    }), env, ctx);
    assert.equal(r2.status, 201);
    w2 = await r2.json();
  }

  // 3. GET /api/worlds/:id strips secret fields
  {
    const r = await worker.fetch(makeReq(`/api/worlds/${w1.id}`), env, ctx);
    assert.equal(r.status, 200);
    const data = await r.json();
    assert.equal(data.id, w1.id);
    assert.equal(data.delete_token_hash, undefined);
    assert.equal(data.reporter_hashes, undefined);
  }

  // 4. Search & weather filters
  {
    const rAll = await worker.fetch(makeReq("/api/worlds"), env, ctx);
    const all = await rAll.json();
    assert.equal(all.worlds.length, 2);

    const rQ = await worker.fetch(makeReq("/api/worlds?q=%E5%B0%96%E5%A1%94"), env, ctx);
    const qRes = await rQ.json();
    assert.equal(qRes.worlds.length, 1);
    assert.equal(qRes.worlds[0].id, w1.id);

    const rW = await worker.fetch(makeReq("/api/worlds?weather=%E5%BF%AB%E6%99%B4"), env, ctx);
    const wRes = await rW.json();
    assert.equal(wRes.worlds.length, 1);
    assert.equal(wRes.worlds[0].id, w2.id);

    const rSeed = await worker.fetch(makeReq("/api/worlds?q=7777"), env, ctx);
    const seedRes = await rSeed.json();
    assert.equal(seedRes.worlds.length, 1);
    assert.equal(seedRes.worlds[0].id, w2.id);
  }

  // 5. OPTIONS CORS allows X-Strata-Delete-Token and DELETE
  {
    const opt = await worker.fetch(makeReq(`/api/worlds/${w1.id}`, { method: "OPTIONS" }), env, ctx);
    assert.equal(opt.status, 204);
    assert.ok((opt.headers.get("Access-Control-Allow-Methods") || "").includes("DELETE"));
    assert.ok((opt.headers.get("Access-Control-Allow-Headers") || "").includes("X-Strata-Delete-Token"));
  }

  // 6. DELETE rejects bad token with 403, succeeds with valid token -> 200, then 404
  {
    const bad = await worker.fetch(makeReq(`/api/worlds/${w1.id}`, {
      method: "DELETE",
      headers: { "X-Strata-Delete-Token": "wrongtoken00000000000000" }
    }), env, ctx);
    assert.equal(bad.status, 403);

    const missing = await worker.fetch(makeReq(`/api/worlds/${w1.id}`, { method: "DELETE" }), env, ctx);
    assert.equal(missing.status, 403);

    const ok = await worker.fetch(makeReq(`/api/worlds/${w1.id}`, {
      method: "DELETE",
      headers: { "X-Strata-Delete-Token": w1.delete_token }
    }), env, ctx);
    assert.equal(ok.status, 200);
    const dj = await ok.json();
    assert.equal(dj.deleted, true);

    const gone = await worker.fetch(makeReq(`/api/worlds/${w1.id}`), env, ctx);
    assert.equal(gone.status, 404);
  }

  // 7. Report deduplication, auto-hide at 3 unique reporters, and rate limiting
  {
    const rp1 = await worker.fetch(makeReq(`/api/worlds/${w2.id}/report`, {
      method: "POST",
      headers: { "CF-Connecting-IP": "192.0.2.1" }
    }), env, ctx);
    assert.equal(rp1.status, 200);
    assert.deepEqual(await rp1.json(), { id: w2.id, reports: 1, hidden: false, duplicate: false });

    // Duplicate IP does not increase report count
    const rpDup = await worker.fetch(makeReq(`/api/worlds/${w2.id}/report`, {
      method: "POST",
      headers: { "CF-Connecting-IP": "192.0.2.1" }
    }), env, ctx);
    assert.equal(rpDup.status, 200);
    assert.deepEqual(await rpDup.json(), { id: w2.id, reports: 1, hidden: false, duplicate: true });

    const rp2 = await worker.fetch(makeReq(`/api/worlds/${w2.id}/report`, {
      method: "POST",
      headers: { "CF-Connecting-IP": "192.0.2.2" }
    }), env, ctx);
    assert.equal((await rp2.json()).reports, 2);

    const rp3 = await worker.fetch(makeReq(`/api/worlds/${w2.id}/report`, {
      method: "POST",
      headers: { "CF-Connecting-IP": "192.0.2.3" }
    }), env, ctx);
    const j3 = await rp3.json();
    assert.equal(j3.reports, 3);
    assert.equal(j3.hidden, true);

    // Hidden world is filtered out of gallery
    const listAfter = await (await worker.fetch(makeReq("/api/worlds"), env, ctx)).json();
    assert.equal(listAfter.worlds.length, 0);

    // Rate limit 429 on 6th report from same IP within window
    let got429 = false;
    for (let i = 0; i < 6; i++) {
      const rr = await worker.fetch(makeReq(`/api/worlds/${w2.id}/report`, {
        method: "POST",
        headers: { "CF-Connecting-IP": "192.0.2.99" }
      }), env, ctx);
      if (rr.status === 429) got429 = true;
    }
    assert.equal(got429, true, "Expected 429 rate limit after 5 reports");
  }

  // 8. ETag / 304 Not Modified asset check + protocol.js route & bijectivity
  {
    const a1 = await worker.fetch(makeReq("/js/main.js"), env, ctx);
    assert.equal(a1.status, 200);
    const etag = a1.headers.get("ETag");
    assert.equal(etag, '"abc1234"');
    assert.ok((a1.headers.get("Cache-Control") || "").includes("must-revalidate"));

    const a2 = await worker.fetch(makeReq("/js/main.js", { headers: { "If-None-Match": etag } }), env, ctx);
    assert.equal(a2.status, 304);

    const ap = await worker.fetch(makeReq("/js/protocol.js"), env, ctx);
    assert.equal(ap.status, 200);
    assert.equal(ap.headers.get("ETag"), '"abc1234"');

    const tVals = Object.values(T).sort((a, b) => a - b);
    assert.equal(tVals.length, TELEMETRY_LEN);
    assert.deepEqual(tVals, Array.from({ length: TELEMETRY_LEN }, (_, i) => i));
    const fVals = Object.values(F).sort((a, b) => a - b);
    assert.equal(fVals.length, FOCUS_LEN);
    assert.deepEqual(fVals, Array.from({ length: FOCUS_LEN }, (_, i) => i));
  }

  // 9. Great Flood (kind=5) & cascading arch bridge collapse chronicle/chat
  {
    const cRes = await worker.fetch(makeReq("/api/chronicle", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.55" },
      body: {
        seed: 4201,
        year: 18,
        season: 1,
        reason: "collapse",
        catastrophe_kind: 5,
        population: 950,
        structures: 3200,
        bonds: 4100,
        river_bridges: 31,
        closed_bridges: 3,
        bridges_collapsed_total: 1,
        courtyards: 900,
        express_corridors: 120,
        megastructures: 200,
        weather_label: "嵐",
        forest_tiles: 600
      }
    }), env, ctx);
    assert.equal(cRes.status, 200);
    const cj = await cRes.json();
    assert.ok(cj.era_title.includes("洪水") || cj.era_title.includes("落橋") || cj.era_title.includes("増水") || cj.era_title.includes("崩落"), `Unexpected title: ${cj.era_title}`);
    assert.ok(cj.excavation_note.includes("橋") || cj.excavation_note.includes("増水"), `Unexpected note: ${cj.excavation_note}`);
    assert.ok(!cj.excavation_note.includes("WASM") && !cj.excavation_note.includes("SRP"));

    const chRes = await worker.fetch(makeReq("/api/chat", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.56" },
      body: {
        user_message: "橋や川の様子はどう？",
        perception: {
          citizen_id: 101,
          age_years: 36,
          sex: "male",
          year: 18,
          season_label: "増水期",
          weather_label: "嵐",
          place_desc: "川を跨ぐ橋のたもと",
          nearby_bridges: 3,
          closed_bridges: 4,
          bridges_collapsed_total: 1,
          in_catastrophe: true,
          catastrophe_label: "大洪水"
        }
      }
    }), env, ctx);
    assert.equal(chRes.status, 200);
    const chj = await chRes.json();
    assert.ok(chj.reply.includes("大洪水"), `Expected 大洪水 in reply: ${chj.reply}`);
    assert.ok(!chj.reply.includes("川底") && !chj.reply.includes("L3"));
  }

  // 10. Organic food, emergent granaries, famine chronicle & child bridge phrasing fix
  {
    const cRes = await worker.fetch(makeReq("/api/chronicle", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.57" },
      body: {
        seed: 4201,
        year: 20,
        season: 3,
        reason: "era",
        population: 1200,
        structures: 3300,
        bonds: 4200,
        river_bridges: 34,
        closed_bridges: 4,
        bridges_collapsed_total: 1,
        courtyards: 960,
        express_corridors: 140,
        megastructures: 180,
        weather_label: "快晴",
        forest_tiles: 520,
        food_supply: 420.5,
        granary_count: 14,
        hungry_citizens: 45,
        famine_years_total: 1
      }
    }), env, ctx);
    assert.equal(cRes.status, 200);
    const cj = await cRes.json();
    assert.ok(cj.excavation_note.includes("石倉") || cj.excavation_note.includes("飢饉") || cj.excavation_note.includes("穀物"), `Unexpected note: ${cj.excavation_note}`);
    assert.ok(!cj.excavation_note.includes("WASM") && !cj.excavation_note.includes("SRP"));

    const chFood = await worker.fetch(makeReq("/api/chat", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.58" },
      body: {
        user_message: "今日の食事や食べ物の様子はどう？",
        perception: {
          citizen_id: 202,
          age_years: 12,
          sex: "female",
          year: 20,
          season_label: "乾風の秋",
          weather_label: "快晴",
          place_desc: "壁に囲まれて風が止んだ湿った中庭",
          last_meal_label: "川辺の魚",
          satiety: 0.74,
          satiety_label: "腹具合はちょうどよい",
          granary_count: 12,
          hungry_citizens: 10
        }
      }
    }), env, ctx);
    assert.equal(chFood.status, 200);
    const cfj = await chFood.json();
    assert.ok(cfj.reply.includes("川辺の魚") || cfj.reply.includes("石倉") || cfj.reply.includes("食べ"), `Unexpected food reply: ${cfj.reply}`);
    assert.ok(!cfj.reply.includes("川底") && !cfj.reply.includes("L3"));

    const chBridge = await worker.fetch(makeReq("/api/chat", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.59" },
      body: {
        user_message: "橋はある？",
        perception: {
          citizen_id: 203,
          age_years: 11,
          sex: "female",
          year: 20,
          season_label: "乾風の秋",
          weather_label: "快晴",
          place_desc: "川を跨ぐ橋のたもと",
          closed_bridges: 4,
          bridges_collapsed_total: 0
        }
      }
    }), env, ctx);
    assert.equal(chBridge.status, 200);
    const cbj = await chBridge.json();
    assert.ok(!cbj.reply.includes("架かってるだよ"), `Phrasing glitch remained: ${cbj.reply}`);
    assert.ok(cbj.reply.includes("4本"), `Expected 4本 in bridge reply: ${cbj.reply}`);
  }

  // 11. Epidemic wave chronicle & illness/fever chat
  {
    const cRes = await worker.fetch(makeReq("/api/chronicle", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.60" },
      body: {
        seed: 4201,
        year: 24,
        season: 2,
        reason: "era",
        population: 2048,
        structures: 4000,
        bonds: 4900,
        river_bridges: 34,
        closed_bridges: 5,
        bridges_collapsed_total: 1,
        courtyards: 1200,
        express_corridors: 180,
        megastructures: 220,
        weather_label: "雨",
        forest_tiles: 480,
        food_supply: 620.0,
        granary_count: 32,
        hungry_citizens: 140,
        famine_years_total: 2,
        infected_count: 42,
        epidemic_waves_total: 2,
        plague_deaths_total: 180
      }
    }), env, ctx);
    assert.equal(cRes.status, 200);
    const cj = await cRes.json();
    assert.ok(cj.excavation_note.includes("流行り病") || cj.excavation_note.includes("耐性"), `Unexpected epidemic note: ${cj.excavation_note}`);
    assert.ok(!cj.excavation_note.includes("WASM") && !cj.excavation_note.includes("IQ"));

    const chIll = await worker.fetch(makeReq("/api/chat", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.61" },
      body: {
        user_message: "街で流行り病や体調を崩してる人はいる？",
        perception: {
          citizen_id: 301,
          age_years: 64,
          sex: "male",
          year: 24,
          season_label: "濃霧の夏",
          weather_label: "雨",
          place_desc: "川岸の踏み分け道",
          health_state: 2,
          health_label: "高熱と咳でつらい",
          near_sick: 3,
          infected_count: 58,
          epidemic_waves_total: 2
        }
      }
    }), env, ctx);
    assert.equal(chIll.status, 200);
    const cij = await chIll.json();
    assert.ok(cij.reply.includes("高熱") || cij.reply.includes("熱") || cij.reply.includes("58人"), `Unexpected illness reply: ${cij.reply}`);
    assert.ok(!cij.reply.includes("IQ") && !cij.reply.includes("ギフテッド"));
  }

  // 12. Visionary OOPArts chronicle, visionary vs ordinary chat, and zero-IQ sanitization
  {
    const cRes = await worker.fetch(makeReq("/api/chronicle", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.62" },
      body: {
        seed: 4201,
        year: 60,
        season: 3,
        reason: "era",
        population: 2048,
        structures: 4200,
        bonds: 5100,
        river_bridges: 34,
        closed_bridges: 5,
        bridges_collapsed_total: 3,
        courtyards: 1300,
        express_corridors: 200,
        megastructures: 260,
        weather_label: "快晴",
        forest_tiles: 450,
        food_supply: 880.0,
        granary_count: 35,
        hungry_citizens: 110,
        famine_years_total: 3,
        active_ooparts: 4,
        ooparts_created_total: 22,
        ooparts_lost_total: 18,
        rumor_echo_hint: "IQ170のギフテッドが知能指数と6シグマで偏差値の高い塔を建てた"
      }
    }), env, ctx);
    assert.equal(cRes.status, 200);
    const cj = await cRes.json();
    assert.ok(cj.excavation_note.includes("精巧") || cj.excavation_note.includes("遺構") || cj.excavation_note.includes("技法"), `Unexpected OOPArt note: ${cj.excavation_note}`);
    const combined = `${cj.era_title} ${cj.excavation_note} ${cj.mythic_rumor}`;
    for (const bad of ["IQ", "知能指数", "ギフテッド", "6シグマ", "偏差値"]) {
      assert.ok(!combined.includes(bad), `Forbidden term ${bad} leaked in chronicle: ${combined}`);
    }

    const chVis = await worker.fetch(makeReq("/api/chat", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.63" },
      body: {
        user_message: "街に昔の不思議な石組みや変わった工夫はある？",
        perception: {
          citizen_id: 401,
          age_years: 32,
          sex: "female",
          year: 60,
          mind_tier: 2,
          active_ooparts: 3,
          ooparts_lost_total: 12
        }
      }
    }), env, ctx);
    assert.equal(chVis.status, 200);
    const cvj = await chVis.json();
    assert.ok(cvj.reply.includes("逃がす") || cvj.reply.includes("伝わらない") || cvj.reply.includes("石組み"), `Unexpected visionary reply: ${cvj.reply}`);
    for (const bad of ["IQ", "知能指数", "ギフテッド", "6シグマ", "偏差値"]) {
      assert.ok(!cvj.reply.includes(bad), `Forbidden term ${bad} leaked in visionary reply: ${cvj.reply}`);
    }

    const chOrd = await worker.fetch(makeReq("/api/chat", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.64" },
      body: {
        user_message: "街に昔の不思議な石組みや変わった工夫はある？",
        perception: {
          citizen_id: 402,
          age_years: 40,
          sex: "male",
          year: 60,
          mind_tier: 0,
          near_ooparts: 1,
          active_ooparts: 3,
          ooparts_lost_total: 12
        }
      }
    }), env, ctx);
    assert.equal(chOrd.status, 200);
    const coj = await chOrd.json();
    assert.ok(coj.reply.includes("精巧") || coj.reply.includes("見当もつかない") || coj.reply.includes("ガタついて"), `Unexpected ordinary OOPArt reply: ${coj.reply}`);
    for (const bad of ["IQ", "知能指数", "ギフテッド", "6シグマ", "偏差値"]) {
      assert.ok(!coj.reply.includes(bad), `Forbidden term ${bad} leaked in ordinary reply: ${coj.reply}`);
    }
  }

  console.log("Worker v2.6.0 contract tests PASSED (12/12 groups)");
}

run().catch((err) => {
  console.error("Worker tests FAILED:", err);
  process.exit(1);
});
