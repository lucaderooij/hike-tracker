import { getToken } from './api.js';

const DB_NAME = 'ht-buffer';
const STORE = 'fixes';
const MAX_BATCH = 500;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function run(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
    t.onerror = () => reject(t.error);
  });
}

/** In-memory fallback als IndexedDB ontbreekt. */
function memoryStore() {
  let key = 0; const rows = new Map();
  return {
    add: async (fix) => { rows.set(++key, fix); },
    peek: async (n) => [...rows.entries()].slice(0, n).map(([k, v]) => ({ key: k, fix: v })),
    remove: async (keys) => { keys.forEach((k) => rows.delete(k)); },
    count: async () => rows.size,
  };
}
async function idbStore() {
  const db = await openDb();
  return {
    add: (fix) => run(db, 'readwrite', (s) => { s.add(fix); }),
    // autoIncrement-sleutels = invoegvolgorde = ts-volgorde (enqueue weigert oudere ts).
    peek: (n) => new Promise((resolve, reject) => {
      const out = [];
      const req = db.transaction(STORE).objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c && out.length < n) { out.push({ key: c.key, fix: c.value }); c.continue(); } else resolve(out);
      };
      req.onerror = () => reject(req.error);
    }),
    remove: (keys) => run(db, 'readwrite', (s) => { keys.forEach((k) => s.delete(k)); }),
    count: () => run(db, 'readonly', (s) => s.count()),
  };
}

/**
 * Volgt de GPS en stuurt fixes (oudste eerst) in batches naar /api/locations.
 * Nieuwe fixes gaan altijd via de buffer, zodat oudere nooit worden ingehaald.
 */
export function startSending({
  intervalMs = 3000,
  provider = globalThis.__geoProvider ?? globalThis.navigator?.geolocation,
  onStatus = () => {},
  onClock,
} = {}) {
  const status = { lastSentAt: null, lastAccuracy: null, queued: 0, online: navigator.onLine, error: null };
  const emit = () => { try { onStatus({ ...status }); } catch { /* negeren */ } };
  const storePromise = idbStore().catch(() => memoryStore());
  let lastQueuedAt = 0, lastQueuedTs = 0, pendingLatest = null, latestTimer = null;
  let flushing = false, again = false, retryTimer = null, backoff = 2000, stopped = false, watchId = null;

  async function enqueue(fix) {
    if (fix.ts <= lastQueuedTs) return;
    lastQueuedTs = fix.ts; lastQueuedAt = Date.now();
    const store = await storePromise;
    await store.add(fix);
    status.queued = await store.count(); emit();
    flush();
  }

  function onPosition(pos) {
    const c = pos.coords;
    const fix = { lat: c.latitude, lon: c.longitude, accuracy: c.accuracy, ts: pos.timestamp || Date.now() };
    status.lastAccuracy = c.accuracy;
    if (status.error === 'Geen GPS-signaal') status.error = null;
    emit();
    // Throttle: max. een fix per intervalMs, maar de laatste altijd bewaren.
    const wait = intervalMs - (Date.now() - lastQueuedAt);
    if (wait <= 0) {
      pendingLatest = null; clearTimeout(latestTimer); latestTimer = null; enqueue(fix); return;
    }
    pendingLatest = fix;
    if (!latestTimer) {
      latestTimer = setTimeout(() => {
        latestTimer = null; const f = pendingLatest; pendingLatest = null; if (f) enqueue(f);
      }, wait);
    }
  }

  function onError(err) { status.error = err?.code === 1 ? 'Locatietoegang geweigerd' : 'Geen GPS-signaal'; emit(); }

  function scheduleRetry() {
    if (retryTimer || stopped) return;
    retryTimer = setTimeout(() => { retryTimer = null; flush(); }, backoff);
    backoff = Math.min(backoff * 2, 60000);
  }

  async function flush() {
    if (stopped) return;
    if (flushing) { again = true; return; }
    flushing = true;
    try {
      const store = await storePromise;
      do {
        again = false;
        for (;;) {
          const rows = await store.peek(MAX_BATCH);
          if (!rows.length) break;
          let res;
          try {
            const headers = { 'Content-Type': 'application/json' };
            const token = getToken();
            if (token) headers.Authorization = `Bearer ${token}`;
            res = await fetch('/api/locations', {
              method: 'POST', headers, credentials: 'same-origin',
              body: JSON.stringify({ fixes: rows.map((r) => r.fix) }),
            });
          } catch {
            status.online = false; status.error = 'Offline, posities worden bewaard'; emit(); scheduleRetry(); return;
          }
          if (res.status === 401) { status.error = 'Opnieuw inloggen'; emit(); stop(); return; }
          if (!res.ok && res.status !== 400) {
            status.online = true; status.error = `Serverfout (${res.status})`; emit(); scheduleRetry(); return;
          }
          // 400 = onbruikbare batch: weggooien om niet eeuwig vast te lopen.
          const data = await res.json().catch(() => ({}));
          await store.remove(rows.map((r) => r.key));
          backoff = 2000;
          status.online = true; status.error = null; status.lastSentAt = Date.now();
          status.queued = await store.count(); emit();
          if (data?.clock && onClock) { try { onClock(data.clock); } catch { /* negeren */ } }
        }
      } while (again && !stopped);
    } finally { flushing = false; }
  }

  const onOnline = () => {
    status.online = true; emit(); clearTimeout(retryTimer); retryTimer = null; backoff = 2000; flush();
  };
  const onOffline = () => { status.online = false; emit(); };
  addEventListener('online', onOnline);
  addEventListener('offline', onOffline);

  if (provider?.watchPosition) {
    watchId = provider.watchPosition(onPosition, onError, { enableHighAccuracy: true, maximumAge: 0 });
  } else { status.error = 'GPS niet beschikbaar'; }
  storePromise.then(async (s) => { status.queued = await s.count(); emit(); flush(); });

  function stop() {
    stopped = true;
    if (watchId != null && provider?.clearWatch) provider.clearWatch(watchId);
    clearTimeout(retryTimer); clearTimeout(latestTimer);
    removeEventListener('online', onOnline); removeEventListener('offline', onOffline);
  }
  return { stop, flush, status: () => ({ ...status }) };
}
