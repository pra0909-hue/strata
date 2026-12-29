import { T } from "./protocol.js?v=291";
import { escHtml, describeWeather } from "./describe.js?v=291";

function isHostedWorkerEnv() {
  const b64 = typeof window !== 'undefined' ? String(window.__STRATA_WASM_BASE64__ || '__STRATA') : '__STRATA';
  return (location.protocol === 'http:' || location.protocol === 'https:') && b64.startsWith('__STRATA');
}

export class ArchaeologicalChronicleL3 {
  constructor() {
    this.entries = [];
    this.lastYear = 0;
    this.lastCollapseCount = 0;
    this.inFlight = false;
  }

  buildEraDigest(seed, t, srp, reason, rumorHint = '') {
    return {
      seed,
      year: Math.floor(t[T.YEAR]),
      season: Math.floor(t[T.SEASON]),
      reason,
      population: Math.floor(t[T.POP]),
      structures: Math.floor(t[T.STRUCTS]),
      bonds: Math.floor(t[T.BONDS]),
      river_bridges: Math.floor(t[T.BRIDGES]),
      closed_bridges: Math.floor(t[T.CLOSED_BRIDGES] || 0),
      bridges_collapsed_total: Math.floor(t[T.BRIDGES_COLLAPSED] || 0),
      catastrophe_kind: Math.floor(t[T.CAT_KIND] || 0),
      collapses_total: Math.floor(t[T.COLLAPSES]),
      courtyards: Math.floor(t[T.COURTYARDS] || 0),
      express_corridors: Math.floor(t[T.CORRIDORS] || 0),
      megastructures: Math.floor(t[T.MEGASTRUCTURES] || 0),
      cautious_ratio: Number((t[T.POS_COUNT] / Math.max(1, t[T.POP])).toFixed(2)),
      ruin_dweller_ratio: Number((t[T.NEG_COUNT] / Math.max(1, t[T.POP])).toFixed(2)),
      climate_vector: Array.from(srp).map(x => Number(x.toFixed(2))),
      dialect_divergence: Number((t[T.DIALECT_DIV] || 0).toFixed(3)),
      rumor_carriers: Math.floor(t[T.RUMOR_CARRIERS] || 0),
      rumor_peak_carriers: Math.floor(t[T.RUMOR_PEAK] || 0),
      rumor_tone: Number((t[T.RUMOR_TONE] || 0).toFixed(2)),
      rumor_gen_span: Math.floor(t[T.RUMOR_GEN_SPAN] || 0),
      rumor_echo_hint: String(rumorHint || '').slice(0, 120),
      weather_label: describeWeather(Math.floor(t[T.WEATHER_KIND] || 0)),
      forest_tiles: Math.floor(t[T.FOREST_TILES] || 0),
      food_supply: Number((t[T.FOOD_SUPPLY] || 0).toFixed(1)),
      granary_count: Math.floor(t[T.GRANARY_COUNT] || 0),
      hungry_citizens: Math.floor(t[T.HUNGRY_CITIZENS] || 0),
      famine_years_total: Math.floor(t[T.FAMINE_YEARS] || 0),
      infected_count: Math.floor(t[T.INFECTED_COUNT] || 0),
      epidemic_waves_total: Math.floor(t[T.EPIDEMIC_WAVES] || 0),
      plague_deaths_total: Math.floor(t[T.PLAGUE_DEATHS] || 0),
      active_ooparts: Math.floor(t[T.ACTIVE_OOPARTS] || 0),
      ooparts_created_total: Math.floor(t[T.OOPARTS_CREATED] || 0),
      ooparts_lost_total: Math.floor(t[T.OOPARTS_LOST] || 0),
      active_hubs: Math.floor(t[T.ACTIVE_HUBS] || 0),
      open_gathering_eras: Math.floor(t[T.OPEN_GATHERING_ERAS] || 0),
      closed_enclosure_eras: Math.floor(t[T.CLOSED_ENCLOSURE_ERAS] || 0)
    };
  }

  synthesizeLocal(d) {
    const h = (d.seed * 31 + d.year * 17 + d.collapses_total * 13 + (d.bridges_collapsed_total || 0) * 7) >>> 0;
    const pick = arr => arr[h % arr.length];

    let title, note, rumor;
    if (d.reason === 'collapse' && (d.catastrophe_kind === 5 || (d.bridges_collapsed_total || 0) > 0)) {
      title = pick(['大洪水と落橋の断層', '増水決壊と川底の碑', '石橋崩落の堆積期']);
      note = `第${d.year}年層（${d.weather_label}）の河床から、流された石橋の橋脚と厚い泥砂層を確認。累計${d.bridges_collapsed_total || 1}本のアーチ橋が増水で崩れ落ちたが、住民たちは旧橋跡を避け、上流や下流へ新たな渡河橋（現在${d.closed_bridges || 0}本）を架け直した痕跡が残る。`;
      rumor = pick([
        '「あの増水の夜、真ん中の石が抜けた途端に橋ごと川へ呑み込まれた。以来、誰も同じ淵へは架けない」',
        '「川底をさらうと古い橋桁がまだ眠っている。それでも両岸の連中はまた別の瀬を選んで石を渡した」'
      ]);
    } else if (d.reason === 'collapse') {
      title = pick(['灰層の断絶期', '崩壊と沈降の層位', '大亀裂の刻印層', '崩落後の中断期']);
      note = `第${d.year}年層（${d.weather_label}）に厚い焼灰と砕石の堆積を確認。直前の連結構造（${d.structures}基）の一部が一気に基礎ごと沈み込み、その上に別の石材で仮設の回廊が張り直された痕跡が残る。`;
      rumor = pick([
        '「あの年の崩落で古い壁の匂いが消えた。だが誰も南の窪地へは戻らなかった」',
        '「崩れた尖塔の石を拾い集めた連中だけが、煙の跡に新しい柱を立てた」',
        '「地面が一度大きく息を吐いたあと、川沿いの道筋がまるごと書き換わった」'
      ]);
    } else if (d.megastructures > 260) {
      title = pick(['尖塔群立期', '四方支持の巨石層', '垂直集積の時代', '高塔林立期']);
      note = `第${d.year}年層（${d.weather_label}）の調査では、四方を隣接壁に支えられた高層尖塔が${d.megastructures}基確認された。内部には${d.courtyards}か所の囲い中庭が意図せず空洞として残り、周囲の密集帯とは明確に異なる湿潤な土壌を保っている。`;
      rumor = pick([
        '「塔の根元を掘るほど古い時代の石が出てくる。高い場所ほど昔の匂いが濃いという」',
        '「中庭の石畳だけはなぜか煤がつかない。風向きではなく、壁の囲い方そのもののせいだ」',
        '「四隅の柱が一つ抜けただけで、隣り合う塔まで一斉に軋んだ記録が残っている」'
      ]);
    } else if ((d.closed_bridges || 0) >= 2 || d.river_bridges > 60) {
      title = pick(['渡河回廊の拡張期', '双岸石橋の定着期', 'アーチ架橋網の時代']);
      note = `第${d.year}年層では両岸を完全に繋ぐ石造アーチ橋が${d.closed_bridges || 0}本（計${d.river_bridges}区画）確認され、${d.express_corridors}本の直線回廊が東西の集落を貫通している。橋脚周辺の堆積物から、対岸同士で異質な建築様式が混ざり始めた兆候が見られる。`;
      rumor = pick([
        '「石橋の灯りが対岸まで繋がってから、霧の匂いまで両岸で混ざり始めた」',
        '「対岸の連中は焦げた跡を嫌わない。橋が架かってから境界の空気が変わった」'
      ]);
    } else if (d.ruin_dweller_ratio > 0.20) {
      title = pick(['廃墟再住と二極化の層', '旧層再利用期', '禁忌跡の再占有期']);
      note = `第${d.year}年層の堆積解析では、かつて忌避されていた旧崩壊跡の直上に再利用石材の構造群が集中している。清浄な川岸の定住帯と、旧地層の上で独自に育つ高共鳴区画とが明瞭に分離した。`;
      rumor = pick([
        '「古い瓦礫を掘り返して暮らす者たちと、新しい水辺だけを好む者たちは、同じ街にいて交わらない」',
        '「誰も近寄らないはずの灰の窪地で、夜になると細い窓明かりがいくつも点る」'
      ]);
    } else {
      title = pick(['初期定着と獣道硬化期', '水辺集落の萌芽層', '自然街路の形成期']);
      note = `第${d.year}年層（${d.weather_label}）は${d.structures}基の初期構造と${d.courtyards}か所の中庭空洞からなる。頻繁な往来によって踏み固められた獣道が建築の侵食を押し留め、自然発生的な街路網の骨格が現れ始めている。`;
      rumor = pick([
        '「最初に歩かれた細い道が、何十年経ってもそのまま大通りの輪郭になっている」',
        '「川の湿気が強い季節だけ、石の積み方が少し歪むと古い記録にある」'
      ]);
    }
    if ((d.closed_bridges || 0) >= 1 && !title.includes('橋') && !title.includes('渡河')) {
      note += ` 東西を結ぶ石橋は現在${d.closed_bridges}本${(d.bridges_collapsed_total || 0) > 0 ? `（過去の落橋${d.bridges_collapsed_total}本）` : ''}。`;
    }
    if (d.forest_tiles > 400) {
      note += ` 外縁にはなお約${d.forest_tiles}区画の雑木林が残り、雨期の土留めとなっていた。`;
    }
    if (d.dialect_divergence > 0.28) {
      note += ' 東西の川岸で赤土瓦の切妻屋根と藍石板の方形屋根が別々の文化圏を築いている。';
    }
    if ((d.famine_years_total || 0) > 0) {
      note += ` 過去の飢饉（累計${d.famine_years_total}年）を経た層には、冬の欠乏に備えて中庭の畑と石倉（現在${d.granary_count || 0}か所）へ穀物を蓄えた痕跡が残る。`;
    } else if ((d.granary_count || 0) >= 3) {
      note += ` 街の要所に${d.granary_count}か所の石倉が自然発生し、中庭の収穫や川魚・森の木の実を冬越し用に蓄えていた。`;
    }
    if ((d.epidemic_waves_total || 0) > 0 || (d.plague_deaths_total || 0) >= 15) {
      note += ` 密集した湿潤層には流行り病の波（累計${d.epidemic_waves_total || 1}波）が通過した痕跡が残り、回復した住民はわずかに耐性を得たが世代や季節を越えて再燃を繰り返した。`;
    }
    if ((d.ooparts_created_total || 0) > 0 || (d.active_ooparts || 0) > 0 || (d.ooparts_lost_total || 0) > 0) {
      note += ` 地層からは周囲の建築水準を遥かに超える精巧な石組み・傑作遺構（現存${d.active_ooparts || 0}基／散逸${d.ooparts_lost_total || 0}基）が掘り出されたが、後世の住民はその構造を再現・補修できず、やがて風化とともに失われた技法として記録される。`;
    }
    if ((d.closed_enclosure_eras || 0) > 0 && (d.open_gathering_eras || 0) > 0) {
      note += ` 欠乏や疫病の層では、名も残らぬ案内者のもとで石倉を開いた集いの時期（${d.open_gathering_eras}期）と、同じ匂いの身内だけで倉口を固めた囲い込みの時期（${d.closed_enclosure_eras}期）とが、幾度も振り子のように入れ替わっていた。`;
    } else if ((d.closed_enclosure_eras || 0) > 0) {
      note += ` 欠乏が長引いた層位には、名も残らぬ先導者の周囲へ同じ方角の住民だけが寄り集まり、よそ者を石倉から遠ざけた囲い込みの痕跡（${d.closed_enclosure_eras}期）が刻まれている。`;
    } else if ((d.open_gathering_eras || 0) > 0) {
      note += ` 危機の年層からは、名も残らぬ穏やかな者の軒先へ人々が自然と集まり、石倉の穀物を分け合った開かれた集いの跡（${d.open_gathering_eras}期）が確認された。`;
    }
    if (d.rumor_peak_carriers >= 6 || d.rumor_gen_span >= 1) {
      note += ` 中庭の焚き火づてに最大${d.rumor_peak_carriers}名へ広がった噂の残響が、石積みの向きに微かな痕跡として残る。`;
      if (d.rumor_echo_hint) rumor = `「${d.rumor_echo_hint}——元の言葉は失われ、言い伝えだけが残った」`;
    }
    return { year: d.year, era_title: title, excavation_note: note, mythic_rumor: rumor, source: 'local-L3', reason: d.reason };
  }

  async excavate(seed, t, srp, reason = 'era', rumorHint = '') {
    if (this.inFlight) return false;
    this.inFlight = true;
    const digest = this.buildEraDigest(seed, t, srp, reason, rumorHint);
    this.lastYear = digest.year;
    this.lastCollapseCount = digest.collapses_total;

    let entry = null;
    if (isHostedWorkerEnv()) {
      try {
        const res = await fetch('/api/chronicle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(digest)
        });
        if (res.ok) {
          const json = await res.json();
          if (json && json.era_title && json.excavation_note) {
            entry = { ...json, year: digest.year, reason };
          }
        }
      } catch (_) {}
    }
    if (!entry) entry = this.synthesizeLocal(digest);

    this.entries.unshift(entry);
    if (this.entries.length > 20) this.entries.pop();
    this.render();
    this.inFlight = false;
    return true;
  }

  maybeAutoTrigger(seed, t, srp, rumorHint = '') {
    const year = Math.floor(t[T.YEAR]);
    const collapses = Math.floor(t[T.COLLAPSES]);
    if (this.entries.length === 0 && year >= 4) {
      return this.excavate(seed, t, srp, 'era', rumorHint);
    } else if (collapses > this.lastCollapseCount) {
      return this.excavate(seed, t, srp, 'collapse', rumorHint);
    } else if (year >= this.lastYear + 10) {
      return this.excavate(seed, t, srp, 'era', rumorHint);
    }
    return false;
  }

  exportState() {
    return { entries: this.entries.slice(0, 20), lastYear: this.lastYear, lastCollapseCount: this.lastCollapseCount };
  }

  importState(s) {
    if (!s || !Array.isArray(s.entries)) return;
    this.entries = s.entries.slice(0, 20);
    this.lastYear = Number(s.lastYear || 0);
    this.lastCollapseCount = Number(s.lastCollapseCount || 0);
    this.render();
  }

  reset() {
    this.entries = [];
    this.lastYear = 0;
    this.lastCollapseCount = 0;
    this.render();
  }

  render() {
    const el = document.getElementById('chronicleList');
    if (!el) return;
    if (!this.entries.length) {
      el.innerHTML = '<div class="hint">発掘調査記録を待機中...</div>';
      return;
    }
    el.innerHTML = this.entries.map(e => `
      <div class="chron-card ${e.reason === 'collapse' ? 'collapse' : ''}">
        <div class="chron-head">
          <span class="chron-title">${escHtml(e.era_title)}</span>
          <span class="chron-meta">Y${String(e.year).padStart(3,'0')} · ${escHtml(e.source || 'L3')}</span>
        </div>
        <div class="chron-body">${escHtml(e.excavation_note)}</div>
        ${e.mythic_rumor ? `<div class="chron-rumor">${escHtml(e.mythic_rumor)}</div>` : ''}
      </div>
    `).join('');
  }
}
