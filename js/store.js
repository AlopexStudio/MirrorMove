// Persistence: charts and optional local video files in IndexedDB, small data in localStorage.
const DB_NAME = 'mirrormove';
const DB_VERSION = 1;
let dbPromise = null;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('charts')) db.createObjectStore('charts', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(storeName, mode, fn) {
  dbPromise ??= openDb();
  const db = await dbPromise;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const req = fn(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const charts = {
  all: () => run('charts', 'readonly', (s) => s.getAll()),
  get: (id) => run('charts', 'readonly', (s) => s.get(id)),
  put: (chart) => run('charts', 'readwrite', (s) => s.put(chart)),
  remove: (id) => run('charts', 'readwrite', (s) => s.delete(id)),
};

export const videos = {
  get: (id) => run('videos', 'readonly', (s) => s.get(id)),
  put: (id, blob) => run('videos', 'readwrite', (s) => s.put(blob, id)),
  remove: (id) => run('videos', 'readwrite', (s) => s.delete(id)),
};

// ---------- Best results ----------
const BEST_KEY = 'mm.best';
export function getBest(chartId) {
  try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}')[chartId] ?? null; } catch { return null; }
}
/** Saves the result if it beats the previous best. Returns true when it is a new record. */
export function saveBest(chartId, result) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch { /* corrupted: start over */ }
  const prev = all[chartId];
  if (prev && prev.score >= result.score) return false;
  all[chartId] = result;
  localStorage.setItem(BEST_KEY, JSON.stringify(all));
  return true;
}
export function removeBest(chartId) {
  try {
    const all = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
    delete all[chartId];
    localStorage.setItem(BEST_KEY, JSON.stringify(all));
  } catch { /* ignore */ }
}

// ---------- Settings ----------
const SETTINGS_KEY = 'mm.settings';
const DEFAULTS = {
  cameraId: '',
  mirror: 'mirror',
  strict: 'normal',
  liveModel: 'lite',
  speed: 1,
  volume: 0.8,
  latencyMs: 120,
  refSkeleton: false,
  author: '',
};
export const settings = (() => {
  let data = { ...DEFAULTS };
  try { Object.assign(data, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch { /* defaults */ }
  return {
    get: (k) => data[k],
    set(k, v) { data[k] = v; localStorage.setItem(SETTINGS_KEY, JSON.stringify(data)); },
  };
})();
