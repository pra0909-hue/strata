export function bytesToBase64(u8) {
  const chunk = 0x8000;
  let bin = '';
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export class StrataVault {
  constructor() {
    this.dbName = 'strata_world_vault_v1';
    this.storeName = 'snapshots';
    this.db = null;
    this.lastSavedLabel = '待機中';
  }

  async open() {
    if (this.db) return this.db;
    if (typeof indexedDB === 'undefined') return null;
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(this.storeName)) {
            db.createObjectStore(this.storeName, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => { this.db = req.result; resolve(this.db); };
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }

  async compressBytes(u8) {
    if (typeof CompressionStream === 'undefined') return { bytes: u8, gz: false };
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      writer.write(u8);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return { bytes: new Uint8Array(buf), gz: true };
    } catch (_) { return { bytes: u8, gz: false }; }
  }

  async decompressBytes(u8, gz) {
    if (!gz || typeof DecompressionStream === 'undefined') return u8;
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    writer.write(u8);
    writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  }

  async save(slotId, label, meta, rawSnapshotU8) {
    const db = await this.open();
    if (!db) return false;
    const packed = await this.compressBytes(rawSnapshotU8);
    const rec = {
      id: slotId,
      label,
      savedAtMs: Date.now(),
      seed: meta.seed,
      year: meta.year,
      pop: meta.pop,
      structs: meta.structs,
      gz: packed.gz,
      rawBytes: packed.bytes.buffer,
      meta
    };
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).put(rec);
        tx.oncomplete = () => {
          if (slotId === 'autosave') {
            const now = new Date();
            this.lastSavedLabel = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;
            const el = document.getElementById('autosaveStatus');
            if (el) el.textContent = `自動保存: ${this.lastSavedLabel}`;
          }
          resolve(true);
        };
        tx.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  }

  async load(slotId) {
    const db = await this.open();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).get(slotId);
        req.onsuccess = async () => {
          const rec = req.result;
          if (!rec || !rec.rawBytes) { resolve(null); return; }
          try {
            const u8 = await this.decompressBytes(new Uint8Array(rec.rawBytes), rec.gz);
            resolve({ rec, snapshot: u8 });
          } catch (_) { resolve(null); }
        };
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }

  async listManualSlots() {
    const db = await this.open();
    if (!db) return [];
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).getAll();
        req.onsuccess = () => {
          const rows = (req.result || [])
            .filter(r => r.id !== 'autosave')
            .sort((a, b) => (b.savedAtMs || 0) - (a.savedAtMs || 0));
          resolve(rows);
        };
        req.onerror = () => resolve([]);
      } catch (_) { resolve([]); }
    });
  }

  async remove(slotId) {
    const db = await this.open();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).delete(slotId);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  }

  async exportToFile(meta, rawSnapshotU8) {
    const packed = await this.compressBytes(rawSnapshotU8);
    const metaJson = new TextEncoder().encode(JSON.stringify({ ...meta, gz: packed.gz, v: 2 }));
    const header = new Uint8Array(8);
    header.set([0x53, 0x54, 0x56, 0x31], 0);
    new DataView(header.buffer).setUint32(4, metaJson.length, true);
    const blob = new Blob([header, metaJson, packed.bytes], { type: 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `strata-seed${meta.seed}-y${String(meta.year).padStart(3,'0')}.strata`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  async importFromFile(file) {
    const arr = new Uint8Array(await file.arrayBuffer());
    if (arr.length > 12 && arr[0] === 0x53 && arr[1] === 0x54 && arr[2] === 0x56 && arr[3] === 0x31) {
      const mLen = new DataView(arr.buffer, arr.byteOffset, arr.byteLength).getUint32(4, true);
      if (8 + mLen > arr.length) throw new Error('Invalid .strata header');
      const meta = JSON.parse(new TextDecoder().decode(arr.subarray(8, 8 + mLen)));
      const payload = arr.subarray(8 + mLen);
      const snapshot = await this.decompressBytes(payload, Boolean(meta.gz));
      return { meta, snapshot };
    }
    return { meta: null, snapshot: arr };
  }

  _tokenStoreKey = 'strata_cloud_tokens_v1';

  _readTokens() {
    try {
      const raw = localStorage.getItem(this._tokenStoreKey);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  _saveToken(id, token) {
    if (!id || !token) return;
    try {
      const map = this._readTokens();
      map[id] = token;
      localStorage.setItem(this._tokenStoreKey, JSON.stringify(map));
    } catch (_) {}
  }

  _removeToken(id) {
    if (!id) return;
    try {
      const map = this._readTokens();
      delete map[id];
      localStorage.setItem(this._tokenStoreKey, JSON.stringify(map));
    } catch (_) {}
  }

  getDeleteToken(id) {
    const map = this._readTokens();
    return typeof map[id] === 'string' ? map[id] : '';
  }

  hasDeleteToken(id) {
    return Boolean(this.getDeleteToken(id));
  }

  async publishCloudWorld(title, meta, rawSnapshotU8) {
    const packed = await this.compressBytes(rawSnapshotU8);
    const snapshot_b64 = bytesToBase64(packed.bytes);
    const res = await fetch('/api/worlds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        gz: packed.gz,
        snapshot_b64,
        meta
      })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    if (json.id && json.delete_token) {
      this._saveToken(json.id, json.delete_token);
    }
    return json;
  }

  async fetchCloudWorld(id) {
    const res = await fetch(`/api/worlds/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`World HTTP ${res.status}`);
    const rec = await res.json();
    const raw = base64ToBytes(rec.snapshot_b64);
    const snapshot = await this.decompressBytes(raw, Boolean(rec.gz));
    return { id: rec.id, title: rec.title, meta: rec.meta || null, snapshot };
  }

  async listCloudWorlds(q = '', weather = '') {
    const params = new URLSearchParams();
    if (q && String(q).trim()) params.set('q', String(q).trim());
    if (weather && weather !== 'all') params.set('weather', weather);
    const qs = params.toString();
    const res = await fetch(`/api/worlds${qs ? `?${qs}` : ''}`);
    if (!res.ok) return { configured: false, worlds: [] };
    const json = await res.json().catch(() => null);
    if (!json) return { configured: false, worlds: [] };
    return { configured: Boolean(json.configured), worlds: Array.isArray(json.worlds) ? json.worlds : [] };
  }

  async deleteCloudWorld(id) {
    const token = this.getDeleteToken(id);
    if (!token) throw new Error('削除トークンが見つかりません');
    const res = await fetch(`/api/worlds/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'X-Strata-Delete-Token': token }
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    this._removeToken(id);
    return json;
  }

  async reportCloudWorld(id) {
    const res = await fetch(`/api/worlds/${encodeURIComponent(id)}/report`, {
      method: 'POST'
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    return json;
  }
}
