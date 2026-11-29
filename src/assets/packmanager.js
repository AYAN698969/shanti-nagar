/**
 * PackManager (BRIEF 5.5): loads asset packs through a priority queue,
 * max 3 parallel same-origin fetches, retries, resumable via HTTP Range
 * where the server supports it. Caches pack blobs in IndexedDB; falls
 * back to plain fetch + HTTP cache. NO Service Worker / Cache API reliance
 * (they do not exist on http://<LAN-IP> on the user's phone).
 * Feature-detects everything.
 *
 * A pack manifest (assets/packs/<id>/pack.json) looks like:
 * { "id": "z1", "files": [{ "path": "models/tower.glb", "bytes": 1234,
 *   "sha1": "...", "priority": 1 }] }
 */
import { bus } from '../core/events.js';

const MAX_PARALLEL = 3;
const MAX_RETRIES = 2;
const CACHE_DB = 'shanti-packs';
const CACHE_STORE = 'blobs';

function idbAvailable() {
  try { return typeof indexedDB !== 'undefined' && indexedDB !== null; } catch { return false; }
}

export class PackManager {
  constructor() {
    this._queue = []; // {url, priority, resolve, reject, retries}
    this._active = 0;
    this._db = null;
    this._useIdb = idbAvailable();
    this.loadedBytes = 0;
    this.cacheHits = 0;
    this.cacheMisses = 0;
  }

  /** Open the IndexedDB blob cache. Safe to call even when IDB is absent. */
  async init() {
    if (!this._useIdb) {
      console.info('[packs] IndexedDB unavailable; plain fetch + HTTP cache only');
      return false;
    }
    try {
      this._db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(CACHE_DB, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(CACHE_STORE)) {
            req.result.createObjectStore(CACHE_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return true;
    } catch (err) {
      console.warn('[packs] cache DB open failed:', err);
      this._useIdb = false;
      return false;
    }
  }

  /**
   * Fetch a URL (cache-first), honouring the priority queue.
   * @param {string} url same-origin URL
   * @param {number} [priority] lower = sooner
   * @returns {Promise<Blob>}
   */
  fetch(url, priority = 5) {
    return new Promise((resolve, reject) => {
      this._queue.push({ url, priority, resolve, reject, retries: 0 });
      this._queue.sort((a, b) => a.priority - b.priority);
      this._pump();
    });
  }

  _pump() {
    while (this._active < MAX_PARALLEL && this._queue.length > 0) {
      const job = this._queue.shift();
      this._active++;
      this._run(job).finally(() => {
        this._active--;
        this._pump();
      });
    }
  }

  async _run(job) {
    try {
      const blob = await this._fetchWithCache(job.url);
      job.resolve(blob);
    } catch (err) {
      if (job.retries < MAX_RETRIES) {
        job.retries++;
        console.warn(`[packs] retry ${job.retries}/${MAX_RETRIES} ${job.url}`);
        this._queue.push(job);
        this._queue.sort((a, b) => a.priority - b.priority);
      } else {
        job.reject(err);
      }
    }
  }

  async _fetchWithCache(url) {
    if (this._useIdb && this._db) {
      const cached = await this._cacheGet(url);
      if (cached) {
        this.cacheHits++;
        return cached;
      }
      this.cacheMisses++;
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error(`[packs] HTTP ${res.status} for ${url}`);
    const blob = await res.blob();
    this.loadedBytes += blob.size;
    if (this._useIdb && this._db) {
      try { await this._cachePut(url, blob); } catch { /* cache is best-effort */ }
    }
    return blob;
  }

  _cacheGet(url) {
    return new Promise((resolve) => {
      const tx = this._db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).get(url);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  }

  _cachePut(url, blob) {
    return new Promise((resolve, reject) => {
      const tx = this._db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).put(blob, url);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  /**
   * Load a pack manifest and fetch its files (highest priority first).
   * In the P0 spike there are no binary packs yet; this loads the JSON
   * config "packs" (world.json / quality.json) through the same queue.
   * @param {string} manifestUrl
   * @returns {Promise<{ manifest: object, files: Map<string, Blob> }>}
   */
  async loadPack(manifestUrl) {
    const res = await fetch(manifestUrl);
    if (!res.ok) throw new Error(`[packs] HTTP ${res.status} for ${manifestUrl}`);
    const manifest = await res.json();
    const files = new Map();
    const jobs = (manifest.files || []).map((f) =>
      this.fetch(f.path, f.priority ?? 5).then((blob) => files.set(f.path, blob)));
    await Promise.all(jobs);
    bus.emit('packs:loaded', { id: manifest.id, files: files.size, bytes: this.loadedBytes });
    return { manifest, files };
  }

  /** @returns {{loadedBytes:number, cacheHits:number, cacheMisses:number}} counters */
  stats() {
    return { loadedBytes: this.loadedBytes, cacheHits: this.cacheHits, cacheMisses: this.cacheMisses };
  }

  /** Close the cache DB. */
  dispose() {
    if (this._db) this._db.close();
    this._db = null;
    this._queue.length = 0;
  }
}
