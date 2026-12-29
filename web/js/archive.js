import { T, F, CAUSE_LABELS } from "./protocol.js?v=291";
import { escHtml, describeDialect, getFocusSex, describeSex, describeRole, describeMemorialPlace, describeHeirRelation } from "./describe.js?v=291";

export class StrataArchiveTracker {
  constructor() {
    this.lineageTree = [];
    this.rumorArchive = [];
    this.eraHistory = [];
    this.lastSampleYear = -1;
  }

  reset() {
    this.lineageTree = [];
    this.rumorArchive = [];
    this.eraHistory = [];
    this.lastSampleYear = -1;
    this.renderAll(0);
  }

  exportState() {
    return {
      lineageTree: this.lineageTree.slice(-18),
      rumorArchive: this.rumorArchive.slice(0, 16),
      eraHistory: this.eraHistory.slice(-120),
      lastSampleYear: this.lastSampleYear
    };
  }

  importState(s, divSigma = 0) {
    if (!s || typeof s !== 'object') return;
    this.lineageTree = Array.isArray(s.lineageTree) ? s.lineageTree.slice(-18) : [];
    this.rumorArchive = Array.isArray(s.rumorArchive) ? s.rumorArchive.slice(0, 16) : [];
    this.eraHistory = Array.isArray(s.eraHistory) ? s.eraHistory.slice(-120) : [];
    this.lastSampleYear = Number(s.lastSampleYear ?? -1);
    this.renderAll(divSigma);
  }

  recordLineageStart(f, t) {
    this.lineageTree = [{
      citizenId: Math.floor(f[F.ID]),
      lineageId: Math.floor(f[F.LINEAGE_ID]),
      gen: Math.floor(f[F.GEN]),
      sex: getFocusSex(f),
      role: describeRole(f[F.ROLE_TAG] || 0),
      yearBorn: Math.max(1, Math.floor(t[T.YEAR] - f[F.AGE_YEARS])),
      age: Math.floor(f[F.AGE_YEARS]),
      cause: '',
      builds: Math.floor(f[F.BUILDS]),
      dialect: describeDialect(f[F.DIALECT] || 0),
      delusion: '',
      current: true
    }];
    this.renderTree();
  }

  recordMemorial(m, prevDelusion) {
    if (!m || !m.id) return;
    const causeWord = CAUSE_LABELS[m.cause] || '老衰';
    const placeWord = describeMemorialPlace(m.place);
    const heirWord = describeHeirRelation(m.heirRel);
    const sex = m.sex === 1 ? 'male' : 'female';
    const existing = this.lineageTree.find(n => n.citizenId === m.id);
    if (existing) {
      existing.current = false;
      existing.age = Math.floor(m.age);
      existing.yearBorn = m.birthYear || existing.yearBorn;
      existing.deathYear = m.deathYear;
      existing.cause = causeWord;
      existing.builds = m.builds;
      existing.collapses = m.collapses;
      existing.place = placeWord;
      existing.heirId = m.heirId;
      existing.heirRel = heirWord;
      if (prevDelusion && !existing.delusion) existing.delusion = prevDelusion;
    } else {
      for (const n of this.lineageTree) n.current = false;
      this.lineageTree.push({
        citizenId: m.id,
        lineageId: this.lineageTree.length ? this.lineageTree[0].lineageId : m.id,
        gen: m.gen,
        sex,
        role: describeRole(m.role),
        yearBorn: m.birthYear || Math.max(1, m.deathYear - Math.floor(m.age)),
        deathYear: m.deathYear,
        age: Math.floor(m.age),
        cause: causeWord,
        builds: m.builds,
        collapses: m.collapses,
        place: placeWord,
        heirId: m.heirId,
        heirRel: heirWord,
        dialect: '',
        delusion: prevDelusion || '',
        current: false
      });
    }
    if (this.lineageTree.length > 24) this.lineageTree.shift();
    this.renderTree();
  }

  recordLineageHop(f, t, prevDelusion) {
    const causeWord = CAUSE_LABELS[Math.floor(f[F.ANCESTOR_CAUSE])] || '寿命';
    if (this.lineageTree.length > 0) {
      const prev = this.lineageTree[this.lineageTree.length - 1];
      if (prev.current) {
        prev.current = false;
        prev.age = Math.floor(f[F.ANCESTOR_AGE]);
        prev.deathYear = Math.floor(f[F.ANCESTOR_DEATH_YEAR] || t[T.YEAR]);
        prev.cause = causeWord;
        prev.builds = Math.floor(f[F.ANCESTOR_BUILDS]);
        if (prevDelusion && !prev.delusion) prev.delusion = prevDelusion;
      }
    }
    const newId = Math.floor(f[F.ID]);
    if (!this.lineageTree.some(n => n.citizenId === newId && n.current)) {
      this.lineageTree.push({
        citizenId: newId,
        lineageId: Math.floor(f[F.LINEAGE_ID]),
        gen: Math.floor(f[F.GEN]),
        sex: getFocusSex(f),
        role: describeRole(f[F.ROLE_TAG] || 0),
        yearBorn: Math.max(1, Math.floor(t[T.YEAR] - f[F.AGE_YEARS])),
        age: Math.floor(f[F.AGE_YEARS]),
        cause: '',
        builds: Math.floor(f[F.BUILDS]),
        dialect: describeDialect(f[F.DIALECT] || 0),
        delusion: prevDelusion ? `先代の噂: ${prevDelusion.slice(0, 32)}` : '',
        current: true
      });
    }
    if (this.lineageTree.length > 24) this.lineageTree.shift();
    this.renderTree();
  }

  updateCurrentNode(f, delusion) {
    if (!this.lineageTree.length || f[F.ACTIVE] < 0.5) return;
    const cur = this.lineageTree[this.lineageTree.length - 1];
    if (cur && cur.citizenId === Math.floor(f[F.ID])) {
      cur.age = Math.floor(f[F.AGE_YEARS]);
      cur.sex = cur.sex || getFocusSex(f);
      cur.role = f.length > F.ROLE_TAG ? describeRole(f[F.ROLE_TAG] || 0) : (cur.role || '');
      cur.builds = Math.floor(f[F.BUILDS]);
      cur.dialect = describeDialect(f[F.DIALECT] || 0);
      if (delusion) cur.delusion = delusion;
    }
  }

  recordRumorWave(rumorId, year, seedCitizenId, text, tone) {
    if (!rumorId) return;
    this.rumorArchive.unshift({
      id: rumorId,
      year,
      seedCitizenId,
      hint: String(text || '').slice(0, 48),
      tone: Number(tone || 0),
      carriers: 1,
      peak: 1,
      genSpan: 0
    });
    if (this.rumorArchive.length > 16) this.rumorArchive.pop();
    this.renderRumors(0);
  }

  syncRumorMetrics(t, f) {
    const activeId = Math.floor(f[F.RUMOR_ID] || 0);
    const carriers = Math.floor(t[T.RUMOR_CARRIERS] || 0);
    const peak = Math.floor(t[T.RUMOR_PEAK] || 0);
    const genSpan = Math.floor(t[T.RUMOR_GEN_SPAN] || 0);
    if (this.rumorArchive.length > 0) {
      const latest = this.rumorArchive[0];
      if (!activeId || latest.id === activeId || peak >= latest.peak) {
        latest.carriers = carriers;
        latest.peak = Math.max(latest.peak, peak);
        latest.genSpan = Math.max(latest.genSpan, genSpan);
      }
    }
    this.renderRumors(t[T.DIALECT_DIV] || 0);
  }

  latestRumorHint() {
    return this.rumorArchive.length > 0 ? this.rumorArchive[0].hint : '';
  }

  sampleYear(t) {
    const y = Math.floor(t[T.YEAR]);
    if (y <= this.lastSampleYear) return;
    this.lastSampleYear = y;
    this.eraHistory.push({
      y,
      pop: Math.floor(t[T.POP] || 0),
      structs: Math.floor(t[T.STRUCTS] || 0),
      megas: Math.floor(t[T.MEGASTRUCTURES] || 0),
      sigma: Number((t[T.DIALECT_DIV] || 0).toFixed(3))
    });
    if (this.eraHistory.length > 120) this.eraHistory.shift();
    this.renderChart();
  }

  renderAll(divSigma = 0) {
    this.renderTree();
    this.renderRumors(divSigma);
    this.renderChart();
  }

  renderTree() {
    const el = document.getElementById('lineageTreeList');
    const meta = document.getElementById('treeHeaderMeta');
    if (!el) return;
    if (!this.lineageTree.length) {
      if (meta) meta.textContent = '未選択';
      el.innerHTML = '<div class="hint">1人にフォーカスすると、先代から子孫へ継承される思い込み・石積み・様式・役割が系譜として記録されます。</div>';
      return;
    }
    const cur = this.lineageTree[this.lineageTree.length - 1];
    if (meta) meta.textContent = `家系 #${cur.lineageId} · ${this.lineageTree.length}代記録`;
    el.innerHTML = this.lineageTree.slice().reverse().map(n => {
      const sexMark = n.sex ? (n.sex === 'male' ? '♂' : '♀') : '';
      const sexLabel = n.sex ? `${describeSex(n.sex)}${sexMark}` : '住民';
      const roleBit = n.role ? ` · ${escHtml(n.role)}` : '';
      const spanBit = n.current
        ? `Y${n.yearBorn || '?'}〜`
        : `Y${n.yearBorn || '?'}–Y${n.deathYear || '?'}`;
      const placeBit = n.place ? ` · ${escHtml(n.place)}` : '';
      const heirBit = !n.current && n.heirId ? ` → ${escHtml(n.heirRel || '縁者')} #${n.heirId}` : '';
      return `
      <div class="tree-node ${n.current ? 'current' : ''}">
        <div style="display:flex;justify-content:space-between;gap:4px;">
          <strong style="color:${n.current ? '#ffe8b0' : '#d6dde8'};">第${n.gen}世代 · #${n.citizenId} (${n.age}歳・${sexLabel})</strong>
          <span style="font-family:monospace;color:var(--muted);">${n.current ? '生存中' : `${escHtml(n.cause)}没`}</span>
        </div>
        <div style="color:#9eacc0;">${spanBit}${n.dialect ? ` · ${escHtml(n.dialect)}` : ''}${roleBit} · 石積み ${n.builds}回${placeBit}${heirBit}</div>
        ${n.delusion ? `<div style="color:#bba8e4;font-style:italic;">「${escHtml(n.delusion)}」</div>` : ''}
      </div>`;
    }).join('');
  }

  renderRumors(divSigma = 0) {
    const el = document.getElementById('rumorArchiveList');
    const meta = document.getElementById('rumorHeaderMeta');
    if (meta) meta.textContent = `文化圏 σ ${(divSigma || 0).toFixed(2)}`;
    if (!el) return;
    if (!this.rumorArchive.length) {
      el.innerHTML = '<div class="hint">住民に言葉を吹き込むと、路地や中庭の焚き火づてに伝染した噂の拡散規模・世代数がここに刻まれます。</div>';
      return;
    }
    el.innerHTML = this.rumorArchive.map(r => `
      <div class="rumor-card">
        <div style="display:flex;justify-content:space-between;font-family:monospace;color:#cbb8ff;font-size:9.5px;">
          <span>Y${String(r.year).padStart(3,'0')} · 発端 #${r.seedCitizenId}</span>
          <span>現在${r.carriers}人 / 最大${r.peak}人${r.genSpan >= 1 ? ` · ${r.genSpan+1}世代` : ''}</span>
        </div>
        <div style="color:#eef2f7;margin-top:2px;">「${escHtml(r.hint)}」</div>
      </div>
    `).join('');
  }

  renderChart() {
    const canvas = document.getElementById('eraChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(8,12,18,0.45)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let y = 20; y < h; y += 20) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    const data = this.eraHistory;
    if (data.length < 2) {
      ctx.fillStyle = '#7c8799';
      ctx.font = '10px ui-monospace, sans-serif';
      ctx.fillText('年次データを収集中...', 12, h / 2 + 3);
      return;
    }
    const maxS = Math.max(1000, ...data.map(d => d.structs));
    const maxM = Math.max(100, ...data.map(d => d.megas));
    const drawLine = (fn, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      data.forEach((d, i) => {
        const x = (i / (data.length - 1)) * (w - 16) + 8;
        const y = h - 10 - fn(d) * (h - 20);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };
    if (data.some(d => d.pop > 0)) {
      drawLine(d => Math.min(1, (d.pop || 0) / 2048), '#f29e74');
    }
    drawLine(d => d.structs / maxS, '#7cc4b5');
    drawLine(d => d.megas / maxM, '#b798ff');
    drawLine(d => Math.min(1, d.sigma / 0.8), '#f0c26e');
    ctx.fillStyle = '#9aa6b8';
    ctx.font = '9px ui-monospace, sans-serif';
    ctx.fillText(`Y${data[0].y}`, 6, h - 2);
    ctx.fillText(`Y${data[data.length - 1].y}`, w - 34, h - 2);
  }
}
