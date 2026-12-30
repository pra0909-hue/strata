import assert from "node:assert/strict";
import worker from "../worker/index.js";
import { T, F, EV, R, OH, M, TELEMETRY_LEN, FOCUS_LEN, ROSTER_STRIDE, OVERHEARD_LEN, MEMORIAL_STRIDE, MAX_FOCUS_MEMORIALS } from "../web/js/protocol.js";
import { SPONTANEOUS_TRIGGER_META, generateSpontaneousMonologue, generateDirectNeighborExchange, OverhearScheduler } from "../web/js/voice.js";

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
  // 1. Health check v2.9.2
  {
    const res = await worker.fetch(makeReq("/api/health"), env, ctx);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.version, "2.9.2");
    assert.equal(json.default_model, "gemini-4-hydrogen");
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
    assert.ok(json.features.includes("emergent_roles_roster"));
    assert.ok(json.features.includes("crisis_followership_enclosure"));
    assert.ok(json.features.includes("overheard_whispers"));
    assert.ok(json.features.includes("purposeful_travel_living_cycles_memorials"));
    assert.ok(json.features.includes("dynamic_carrying_capacity_demography"));
    assert.ok(json.features.includes("spontaneous_focus_speech"));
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

    const av = await worker.fetch(makeReq("/js/voice.js"), env, ctx);
    assert.equal(av.status, 200);
    assert.equal(av.headers.get("ETag"), '"abc1234"');

    const tVals = Object.values(T).sort((a, b) => a - b);
    assert.equal(tVals.length, TELEMETRY_LEN);
    assert.deepEqual(tVals, Array.from({ length: TELEMETRY_LEN }, (_, i) => i));
    const fVals = Object.values(F).sort((a, b) => a - b);
    assert.equal(FOCUS_LEN, 86);
    assert.equal(fVals.length, FOCUS_LEN);
    assert.deepEqual(fVals, Array.from({ length: FOCUS_LEN }, (_, i) => i));
    const rVals = Object.values(R).sort((a, b) => a - b);
    assert.equal(rVals.length, ROSTER_STRIDE);
    assert.deepEqual(rVals, Array.from({ length: ROSTER_STRIDE }, (_, i) => i));
    const ohVals = Object.values(OH).sort((a, b) => a - b);
    assert.equal(ohVals.length, OVERHEARD_LEN);
    assert.deepEqual(ohVals, Array.from({ length: OVERHEARD_LEN }, (_, i) => i));
    const mVals = Object.values(M).sort((a, b) => a - b);
    assert.equal(MEMORIAL_STRIDE, 14);
    assert.equal(MAX_FOCUS_MEMORIALS, 8);
    assert.equal(mVals.length, MEMORIAL_STRIDE);
    assert.deepEqual(mVals, Array.from({ length: MEMORIAL_STRIDE }, (_, i) => i));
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

  // 13. 11 emergent roles x 8 age/sex grammar & forbidden-term sweep
  {
    const ROLE_LABELS = [
      "路地歩み", "石工", "渡河人", "廃墟守", "炉端守",
      "川漁師", "森番", "倉番", "橋守", "看病役", "語り部"
    ];
    const BAD_JOIN_RE = /(?:だぜ|だよ|わよ|じゃ|よ)けど|(?:だぜ|だよ|わよ|[^い]よ)が|(?:重だるい|積めない|じゃない|減ってきた|ちょうどよい|満たされている|出ない|してる)(?:だぜ|だよ|じゃ|だ[。、！])|健やかんだ|ところわね|気分(?:ぜ|わ|わい|んだ|のよ)|架かってるだよ|だけんだ/;
    const FORBIDDEN_RE = /IQ|知能指数|ギフテッド|6シグマ|偏差値|異才の匠|暴君|救世主|カリスマ|支配度/;
    const cohorts = [
      [10, "male"], [10, "female"],
      [22, "male"], [22, "female"],
      [40, "male"], [40, "female"],
      [66, "male"], [66, "female"]
    ];
    let seq = 0;
    const sendChat = async (user_message, perception) => {
      seq += 1;
      const ipBucket = Math.floor(seq / 30) + 1;
      const res = await worker.fetch(makeReq("/api/chat", {
        method: "POST",
        headers: { "CF-Connecting-IP": `203.0.113.${ipBucket}` },
        body: { user_message, perception }
      }), env, ctx);
      assert.equal(res.status, 200, `Unexpected status ${res.status} for seq=${seq} msg=${user_message}`);
      const json = await res.json();
      assert.ok(!BAD_JOIN_RE.test(json.reply), `Broken join in "${json.reply}" (role=${perception.role_tag} age=${perception.age_years} sex=${perception.sex} msg=${user_message})`);
      assert.ok(!FORBIDDEN_RE.test(json.reply), `Forbidden term in "${json.reply}"`);
      return json;
    };

    for (let role = 0; role < 11; role++) {
      for (const [age, sex] of cohorts) {
        const base = {
          citizen_id: 500 + role * 10 + age,
          age_years: age,
          sex,
          year: 24,
          role_tag: role,
          role_label: ROLE_LABELS[role],
          season_label: "濃霧の夏",
          weather_label: "雨",
          place_desc: "石畳の路地",
          action_state: "歩いている",
          recent_sensations: ["石材を積み足した"],
          gut_tone: (role + age) % 2 === 0 ? 0.35 : -0.35,
          energy: (role + age) % 2 === 0 ? 0.75 : 0.25,
          somatic_state: (role + age) % 2 === 0 ? "心が晴れやかで落ち着いた気分" : "腹の底に疲れが澱んで、少し気むずかしい気分",
          last_meal_label: "川辺の魚",
          satiety: role % 2 === 0 ? 0.25 : 0.70,
          satiety_label: role % 2 === 0 ? "空腹で少し力が出ない" : "腹具合はちょうどよい",
          granary_count: 8,
          closed_bridges: 3,
          bond_partner_id: 901,
          bond_kind_label: "石積み仲間",
          bond_partner_age: 30,
          bond_partner_sex_label: "男性",
          bond_partner_alive: true
        };
        await sendChat("こんにちは", base);
        await sendChat("今そこで何をしているの？", base);
        await sendChat("今の体調や流行り病はどう？", { ...base, health_state: role % 4, infected_count: 20, near_sick: 2 });
        await sendChat("今日の食事はどう？", base);
      }
    }
    assert.ok(seq >= 352, `Expected 11*8*4 chat sweep requests, ran ${seq}`);
  }

  // 14. Crisis-driven followership & soft scarcity enclosure (5 states x 8 cohorts + hostile chronicle)
  {
    const BAD_JOIN_RE = /(?:だぜ|だよ|わよ|じゃ|よ)けど|(?:だぜ|だよ|わよ|[^い]よ)が|(?:重だるい|積めない|じゃない|減ってきた|ちょうどよい|満たされている|出ない|してる)(?:だぜ|だよ|じゃ|だ[。、！])|健やかんだ|ところわね|気分(?:ぜ|わ|わい|んだ|のよ)|架かってるだよ|だけんだ/;
    const FORBIDDEN_RE = /IQ|知能指数|ギフテッド|6シグマ|偏差値|異才の匠|暴君|救世主|カリスマ|支配度/;
    const cohorts = [
      [10, "male"], [10, "female"],
      [22, "male"], [22, "female"],
      [40, "male"], [40, "female"],
      [66, "male"], [66, "female"]
    ];
    const states = [
      { label: "territorial_hub", hub_tier: 1, hub_stance: 1, following_id: 0, follow_stance: 0, open_gathering_eras: 1, closed_enclosure_eras: 2 },
      { label: "open_hub", hub_tier: 1, hub_stance: -1, following_id: 0, follow_stance: 0, open_gathering_eras: 2, closed_enclosure_eras: 0 },
      { label: "follower_territorial", hub_tier: 0, hub_stance: 0, following_id: 777, follow_stance: 1, open_gathering_eras: 0, closed_enclosure_eras: 2 },
      { label: "follower_open", hub_tier: 0, hub_stance: 0, following_id: 778, follow_stance: -1, open_gathering_eras: 2, closed_enclosure_eras: 0 },
      { label: "neutral", hub_tier: 0, hub_stance: 0, following_id: 0, follow_stance: 0, open_gathering_eras: 2, closed_enclosure_eras: 2 }
    ];
    let idx = 0;
    for (const st of states) {
      for (const [age, sex] of cohorts) {
        idx += 1;
        const ipOct = 200 + Math.floor(idx / 25);
        const res = await worker.fetch(makeReq("/api/chat", {
          method: "POST",
          headers: { "CF-Connecting-IP": `198.51.100.${ipOct}` },
          body: {
            user_message: "最近みんなが集まっている人や、街の空気はどう？",
            perception: {
              citizen_id: 800 + idx,
              age_years: age,
              sex,
              year: 40,
              role_tag: idx % 11,
              place_desc: "石倉のある路地",
              season_label: "凍結の冬",
              weather_label: "雪",
              ...st
            }
          }
        }), env, ctx);
        assert.equal(res.status, 200, `Group 14 failed HTTP ${res.status} for ${st.label} ${age} ${sex}`);
        const json = await res.json();
        assert.ok(json.reply && json.reply.length > 10, `Empty reply for ${st.label} ${age} ${sex}`);
        assert.ok(!BAD_JOIN_RE.test(json.reply), `Broken join in Group 14 "${json.reply}" (${st.label} ${age} ${sex})`);
        assert.ok(!FORBIDDEN_RE.test(json.reply), `Forbidden term in Group 14 "${json.reply}"`);
        assert.ok(!FORBIDDEN_RE.test(json.inner_delusion || ""), `Forbidden term in delusion "${json.inner_delusion}"`);
      }
    }
    assert.equal(idx, 40);

    const cRes = await worker.fetch(makeReq("/api/chronicle", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.240" },
      body: {
        seed: 4201,
        year: 64,
        season: 4,
        reason: "era",
        population: 2048,
        structures: 4200,
        bonds: 5100,
        river_bridges: 34,
        closed_bridges: 4,
        bridges_collapsed_total: 2,
        courtyards: 1200,
        express_corridors: 190,
        megastructures: 250,
        weather_label: "雪",
        forest_tiles: 420,
        active_hubs: 3,
        open_gathering_eras: 3,
        closed_enclosure_eras: 2,
        rumor_peak_carriers: 12,
        rumor_echo_hint: "暴君と救世主がカリスマと支配度で街を支配した"
      }
    }), env, ctx);
    assert.equal(cRes.status, 200);
    const cj = await cRes.json();
    assert.ok(cj.excavation_note.includes("囲い込み") && cj.excavation_note.includes("集い"), `Expected gathering/enclosure note: ${cj.excavation_note}`);
    const combined = `${cj.era_title} ${cj.excavation_note} ${cj.mythic_rumor}`;
    assert.ok(!FORBIDDEN_RE.test(combined), `Forbidden term leaked in Group 14 chronicle: ${combined}`);
  }

  // 15. v2.9.0 child-grade kanji, 1-year gap non-repetition, model migration & thinkingLevel
  {
    const BAD_JOIN_RE = /だぜけど|よけど|じゃけど|のよけど|だよねけど|のさけど/;
    const FORBIDDEN_RE = /IQ|知能指数|ギフテッド|cog_potential|6シグマ|偏差値|異才の匠|暴君|救世主|カリスマ|支配度/i;
    const CHILD_HARD_RE = /(?:崩壊|崩落|瓦礫|尖塔|瘴気|緊迫|湿潤|遺構|補修|継承|境界|警戒|物騒|切妻|藍石板|備蓄|穀物|流行り病|精巧|往来|作柄|囲い込|鬱蒼|飢饉|疫病|臨界|陥没|澱|気配|軒先|石畳|石組|石倉|路地|中庭|濃霧)/;
    const childPrompts = [
      "今どう？",
      "食事は足りてる？",
      "病気は大丈夫？",
      "この街や橋はどう？",
      "古い石や技の話は？",
      "みんなが集まってる人の噂は？"
    ];
    let tested = 0;
    for (let r = 0; r < 11; r++) {
      for (const sex of ["male", "female"]) {
        for (const msg of childPrompts) {
          tested += 1;
          const res = await worker.fetch(makeReq("/api/chat", {
            method: "POST",
            headers: { "CF-Connecting-IP": `198.51.101.${10 + Math.floor(tested / 25)}` },
            body: {
              user_message: msg,
              perception: {
                citizen_id: 900 + r,
                age_years: 10,
                sex,
                role_tag: r,
                place_desc: "四方を壁に支えられた高層尖塔の足元",
                season_label: "凍結の冬",
                weather_label: "濃霧",
                dialect_label: "西岸・藍石板屋根の地区",
                somatic_state: "胸の奥がざわつき、周囲の物音に神経が尖っている",
                satiety_label: "空腹で少し力が出ない",
                last_meal_label: "石倉の備蓄穀物",
                goal_kind: 2,
                goal_dist: 18,
                goal_label: "橋をわたって川のむこうへ",
                near_ooparts: 1,
                near_lost_ooparts: 1,
                closed_bridges: 3,
                bridges_collapsed_total: 1,
                granary_count: 5,
                infected_count: 14,
                near_sick: 2,
                open_gathering_eras: 2,
                closed_enclosure_eras: 1,
                carrying_rumor: true,
                rumor_tone_hint: "少し物騒な気配"
              }
            }
          }), env, ctx);
          assert.equal(res.status, 200);
          const json = await res.json();
          assert.ok(!CHILD_HARD_RE.test(json.reply), `Hard kanji in child reply (r=${r}, ${sex}, ${msg}): ${json.reply} [matched: ${json.reply.match(CHILD_HARD_RE)?.[0]}]`);
          assert.ok(!BAD_JOIN_RE.test(json.reply), `Bad join in child reply: ${json.reply}`);
          assert.ok(!FORBIDDEN_RE.test(json.reply), `Forbidden term in child reply: ${json.reply}`);
        }
      }
    }
    assert.equal(tested, 132);

    // 1-year gap non-repetition check
    const gapRes = await worker.fetch(makeReq("/api/chat", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.101.200" },
      body: {
        user_message: "元気？",
        past_conversation_summary: "1年前に同じことを聞いた",
        perception: {
          citizen_id: 950,
          age_years: 28,
          sex: "female",
          time_gap_years: 1.0,
          time_gap_label: "1年ぶり",
          place_desc: "川を跨ぐ橋のたもと",
          goal_kind: 2,
          goal_dist: 14,
          goal_label: "橋を渡って対岸へ"
        }
      }
    }), env, ctx);
    assert.equal(gapRes.status, 200);
    const gj = await gapRes.json();
    assert.ok(gj.reply.includes("1年"), `Expected 1年 mention in gap reply: ${gj.reply}`);
    assert.ok(!/何度も|同じこと|さっきも/.test(gj.reply), `Unexpected repetition scolding: ${gj.reply}`);

    // Model migration & thinkingLevel check via mocked Gemini endpoint
    const prevFetch = globalThis.fetch;
    const seen = [];
    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.includes("generativelanguage.googleapis.com")) {
        const body = JSON.parse(opts.body);
        seen.push({ url: u, thinkingLevel: body.generationConfig?.thinkingConfig?.thinkingLevel });
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: "風がすずしいよ。", inner_delusion: "おもしろい声", valence: 0.1, arousal: 0.2, scent_delta: 0.02, fear_delta: 0.0 }) }] } }]
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return prevFetch(url, opts);
    };
    try {
      for (const [reqModel, expectModel, expectThink, ip] of [
        ["gemini-helium", "gemini-4-hydrogen", "LOW", "198.51.101.210"],
        ["gemini-3.8-flash", "gemini-3.8-flash", "LOW", "198.51.101.211"],
        ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite", "MINIMAL", "198.51.101.212"]
      ]) {
        const r = await worker.fetch(makeReq("/api/chat", {
          method: "POST",
          headers: { "CF-Connecting-IP": ip },
          body: {
            user_message: "今どう？",
            api_key: "test-byok-key",
            model: reqModel,
            perception: { citizen_id: 960, age_years: 22, sex: "male" }
          }
        }), env, ctx);
        assert.equal(r.status, 200);
        const j = await r.json();
        assert.equal(j.source, `${expectModel}-byok`);
      }
      assert.equal(seen.length, 3);
      assert.ok(seen[0].url.includes("/models/gemini-4-hydrogen:generateContent"));
      assert.equal(seen[0].thinkingLevel, "LOW");
      assert.ok(seen[1].url.includes("/models/gemini-3.8-flash:generateContent"));
      assert.equal(seen[1].thinkingLevel, "LOW");
      assert.ok(seen[2].url.includes("/models/gemini-3.5-flash-lite:generateContent"));
      assert.equal(seen[2].thinkingLevel, "MINIMAL");
    } finally {
      globalThis.fetch = prevFetch;
    }
  }

  // 16. v2.9.2 Spontaneous Focus Monologue (36 triggers), Direct Neighbor Dialogue & Continuity
  {
    assert.equal(SPONTANEOUS_TRIGGER_META.length, 36);
    const forbiddenRe = /IQ|知能指数|ギフテッド|cog_potential|6シグマ|偏差値|異才の匠|暴君|救世主|カリスマ|支配度/;
    const badJoinRe = /だぜけど|よけど|じゃけど|だよだ|だぜよ/;
    const childBannedRe = /崩落|尖塔|備蓄|穀物|流行り病|精巧|往来|作柄|囲い込み|気配|遺構|継承|警戒|瓦礫|石畳|軒先/;
    const profiles = [
      [8, 0], [8, 1],
      [22, 0], [22, 1],
      [42, 0], [42, 1],
      [68, 0], [68, 1]
    ];

    const tView = new Float64Array(TELEMETRY_LEN);
    tView[T.YEAR] = 18;
    tView[T.SEASON] = 3;
    tView[T.POP] = 1420;
    tView[T.STRUCTS] = 2800;
    tView[T.WEATHER_KIND] = 2;

    for (let ti = 0; ti < SPONTANEOUS_TRIGGER_META.length; ti++) {
      const trig = SPONTANEOUS_TRIGGER_META[ti];
      for (const [age, sex] of profiles) {
        const fView = new Float64Array(FOCUS_LEN);
        fView[F.ACTIVE] = 1;
        fView[F.ID] = 500 + ti;
        fView[F.AGE_YEARS] = age;
        fView[F.SEX] = sex;
        fView[F.ROLE_TAG] = (ti + age) % 11;
        fView[F.GUT_TONE] = ti % 3 === 0 ? -0.35 : ti % 3 === 1 ? 0.40 : 0.05;
        fView[F.ENERGY] = 0.68;
        fView[F.SATIETY] = 0.55;
        fView[F.BUILDS] = 7;
        fView[F.GEN_HOPS] = 1;
        fView[F.BOND_KIND] = 1;
        fView[F.BOND_PARTNER_ID] = 321;
        fView[F.LAST_MEAL_KIND] = (ti % 4) + 1;
        const m = generateSpontaneousMonologue(trig.id, fView, tView, ti, null);
        assert.equal(m.mode, "solo");
        assert.equal(m.triggerId, trig.id);
        assert.ok(m.aLine.length > 0 && m.aLine.length <= 32, `Line length out of range for ${trig.id}: ${m.aLine}`);
        assert.ok(!forbiddenRe.test(m.aLine) && !forbiddenRe.test(m.chatSummary), `Forbidden term in ${trig.id}: ${m.aLine}`);
        assert.ok(!badJoinRe.test(m.aLine), `Broken join in ${trig.id}: ${m.aLine}`);
        if (age <= 14) {
          assert.ok(!childBannedRe.test(m.aLine), `Child banned kanji in ${trig.id} (age=${age}, sex=${sex}): ${m.aLine}`);
        }
      }
    }

    // Direct neighbor exchange across all 12 topics, bond kinds 0..3, child/elder, focusSide alternation & dedup
    const fChild = new Float64Array(FOCUS_LEN);
    fChild[F.ACTIVE] = 1;
    fChild[F.ID] = 700;
    for (let topic = 1; topic <= 12; topic++) {
      const oh = new Float64Array(OVERHEARD_LEN);
      oh[OH.VALID] = 1;
      oh[OH.TOPIC] = topic;
      oh[OH.A_ID] = 700;
      oh[OH.A_AGE] = topic % 2 === 0 ? 10 : 66;
      oh[OH.A_SEX] = topic % 2;
      oh[OH.A_ROLE] = topic % 11;
      oh[OH.A_SATIETY] = 0.30;
      oh[OH.B_ID] = 701;
      oh[OH.B_AGE] = topic % 2 === 0 ? 36 : 22;
      oh[OH.B_SEX] = (topic + 1) % 2;
      oh[OH.B_ROLE] = (topic + 3) % 11;
      oh[OH.B_SATIETY] = 0.80;
      oh[OH.BOND_KIND] = topic % 4;
      oh[OH.WEATHER] = topic % 5;
      const d1 = generateDirectNeighborExchange(oh, fChild, tView, 0, null);
      const d2 = generateDirectNeighborExchange(oh, fChild, tView, 1, new Set([d1.lineKey]));
      assert.equal(d1.mode, "direct");
      assert.equal(d1.focusSide, "A");
      assert.equal(d2.focusSide, "B");
      assert.ok(d1.aLine.length > 0 && d1.bLine.length > 0);
      assert.ok(!forbiddenRe.test(d1.chatSummary) && !badJoinRe.test(d1.aLine) && !badJoinRe.test(d1.bLine));
      if (oh[OH.A_AGE] <= 14) {
        assert.ok(!childBannedRe.test(d1.aLine), `Child direct A banned kanji topic=${topic}: ${d1.aLine}`);
        assert.ok(!childBannedRe.test(d2.bLine), `Child direct B banned kanji topic=${topic}: ${d2.bLine}`);
      }
    }

    // OverhearScheduler.updateUnified: solo emission, suppression window, autoSpeechEnabled=false, direct emission
    const sched = new OverhearScheduler();
    sched.reset(1000);
    const emitted = [];
    const fSched = new Float64Array(FOCUS_LEN);
    fSched[F.ACTIVE] = 1;
    fSched[F.ID] = 888;
    fSched[F.AGE_YEARS] = 28;
    fSched[F.SEX] = 1;
    fSched[F.FX] = 40;
    fSched[F.FY] = 40;
    fSched[F.WORLD_Y] = 2;
    fSched[F.SATIETY] = 0.7;
    fSched[F.ENERGY] = 0.8;
    // Suppressed during user interaction window
    assert.equal(sched.updateUnified(9000, {
      ohView: null, fView: fSched, tView, autoSpeechEnabled: true, overhearEnabled: true,
      allowTrigger: true, suppressUntilMs: 12000, onEmit: (b) => emitted.push(b)
    }), null);
    assert.equal(emitted.length, 0);
    // Disabled autoSpeech emits nothing without ohView
    assert.equal(sched.updateUnified(15000, {
      ohView: null, fView: fSched, tView, autoSpeechEnabled: false, overhearEnabled: true,
      allowTrigger: true, suppressUntilMs: 0, onEmit: (b) => emitted.push(b)
    }), null);
    // Emits solo monologue when eligible
    const bSolo = sched.updateUnified(15500, {
      ohView: null, fView: fSched, tView, autoSpeechEnabled: true, overhearEnabled: true,
      allowTrigger: true, suppressUntilMs: 0, onEmit: (b) => emitted.push(b)
    });
    assert.ok(bSolo && bSolo.mode === "solo");
    assert.equal(emitted.length, 1);
    // Advance past solo expiry + cooldown with valid focus pair -> emits direct neighbor conversation
    const ohDirect = new Float64Array(OVERHEARD_LEN);
    ohDirect[OH.VALID] = 1;
    ohDirect[OH.TOPIC] = 6;
    ohDirect[OH.A_ID] = 888;
    ohDirect[OH.A_AGE] = 28;
    ohDirect[OH.A_SEX] = 1;
    ohDirect[OH.B_ID] = 889;
    ohDirect[OH.B_AGE] = 31;
    ohDirect[OH.B_SEX] = 0;
    ohDirect[OH.BOND_KIND] = 1;
    // Expire active bubble
    assert.equal(sched.updateUnified(25000, {
      ohView: ohDirect, fView: fSched, tView, autoSpeechEnabled: true, overhearEnabled: true,
      allowTrigger: true, suppressUntilMs: 0, onEmit: (b) => emitted.push(b)
    }), null);
    const bDirect = sched.updateUnified(60000, {
      ohView: ohDirect, fView: fSched, tView, autoSpeechEnabled: true, overhearEnabled: true,
      allowTrigger: true, suppressUntilMs: 0, onEmit: (b) => emitted.push(b)
    });
    assert.ok(bDirect && bDirect.mode === "direct");
    assert.equal(emitted.length, 2);

    // /api/chat continuity with recent_self_speech
    const rChat = await worker.fetch(makeReq("/api/chat", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.101.240" },
      body: {
        user_message: "さっきの独り言、何だったの？",
        perception: {
          citizen_id: 888,
          age_years: 28,
          sex: "male",
          recent_self_speech: "さっき「橋の上は川風が涼しいな」と独り言をつぶやいた（橋渡りの風）"
        }
      }
    }), env, ctx);
    assert.equal(rChat.status, 200);
    const jChat = await rChat.json();
    assert.ok(jChat.reply.includes("橋の上は川風が涼しいな"), `Expected reply to reference recent_self_speech: ${jChat.reply}`);
  }

  console.log("Worker v2.9.2 contract tests PASSED (16/16 groups)");
}

run().catch((err) => {
  console.error("Worker tests FAILED:", err);
  process.exit(1);
});
