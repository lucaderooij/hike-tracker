import { getToken } from './api.js';

const DB_NAME = 'ht-buffer';
const STORE = 'fixes';
const MAX_BATCH = 500;
const FETCH_TIMEOUT_MS = 15000;
const BLOCKED_BACKOFF_MS = 60000;

/** Identiteit uit de token-payload (rol + hike + team; zonder codevingerafdruk, zodat een nieuwe code de eigen buffer houdt), niet de token zelf. */
export function identityOf(token) {
  if (!token) return null;
  try {
    const b64 = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const p = JSON.parse(atob(b64));
    return p.role === 'team' ? `team:${p.hikeId}:${p.teamId}` : `${p.role}:${p.name ?? ''}`;
  } catch { return null; }
}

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
    t.onabort = () => reject(t.error || new Error('Transactie afgebroken'));
  });
}

/** In-memory fallback als IndexedDB ontbreekt (zie DECISIONS.md). */
function memoryStore() {
  let key = 0; const rows = new Map();
  return {
    add: async (row) => { rows.set(++key, row); },
    peek: async (n) => [...rows.entries()].slice(0, n).map(([k, v]) => ({ key: k, row: v })),
    remove: async (keys) => { keys.forEach((k) => rows.delete(k)); },
    count: async () => rows.size,
  };
}
async function idbStore() {
  const db = await openDb();
  return {
    add: (row) => run(db, 'readwrite', (s) => { s.add(row); }),
    // autoIncrement-sleutels = invoegvolgorde = ts-volgorde (enqueue weigert oudere ts).
    peek: (n) => new Promise((resolve, reject) => {
      const out = [];
      const t = db.transaction(STORE);
      const req = t.objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c && out.length < n) { out.push({ key: c.key, row: c.value }); c.continue(); } else resolve(out);
      };
      req.onerror = () => reject(req.error);
      t.onabort = () => reject(t.error || new Error('Transactie afgebroken'));
    }),
    remove: (keys) => run(db, 'readwrite', (s) => { keys.forEach((k) => s.delete(k)); }),
    count: () => run(db, 'readonly', (s) => s.count()),
  };
}

/**
 * Volgt de GPS en stuurt fixes (oudste eerst) in batches naar /api/locations.
 * Nieuwe fixes gaan altijd via de buffer, zodat oudere nooit worden ingehaald.
 * Elke rij draagt de identiteit waaronder hij is opgenomen; alleen rijen van de
 * huidige identiteit worden verstuurd, andere worden weggegooid.
 */
export function startSending({
  intervalMs = 3000,
  provider = globalThis.__geoProvider ?? globalThis.navigator?.geolocation,
  onStatus = () => {},
  onClock,
  telefoon = () => null, // Ronde 4 Taak 2: huidige telefoonvlaggen { batterijLaag, energieModus, gpsTraag } of null
} = {}) {
  const status = {
    lastSentAt: null, lastAccuracy: null, queued: 0, online: navigator.onLine, error: null, authRequired: false, permissionDenied: false,
  };
  const emit = () => { try { onStatus({ ...status }); } catch { /* negeren */ } };
  const storePromise = idbStore().catch(() => memoryStore());
  let lastQueuedAt = 0, lastQueuedTs = 0, pendingLatest = null, latestTimer = null;
  let flushing = false, again = false, retryTimer = null, backoff = 2000, stopped = false, watchId = null;
  let paused = false;
  let inflight = null; // AbortController van de lopende POST // 401: verzenden gepauzeerd tot retry()

  async function enqueue(fix) {
    if (fix.ts <= lastQueuedTs) return;
    lastQueuedTs = fix.ts; lastQueuedAt = Date.now();
    try {
      const store = await storePromise;
      await store.add({ id: identityOf(getToken()), fix });
      status.queued = await store.count(); emit();
    } catch {
      status.error = 'Positie kon niet worden opgeslagen'; emit(); return;
    }
    flush();
  }

  function onPosition(pos) {
    const c = pos.coords;
    const fix = { lat: c.latitude, lon: c.longitude, accuracy: c.accuracy, ts: pos.timestamp || Date.now() };
    status.lastAccuracy = c.accuracy;
    status.lastPosition = { lat: c.latitude, lon: c.longitude, accuracy: c.accuracy, ts: Date.now() };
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

  function onError(err) { status.permissionDenied = err?.code === 1; status.error = err?.code === 1 ? 'Locatietoegang geweigerd' : 'Geen GPS-signaal'; emit(); }

  function scheduleRetry(delay = backoff) {
    if (retryTimer || stopped) return;
    retryTimer = setTimeout(() => { retryTimer = null; flush(); }, delay);
    backoff = Math.min(backoff * 2, 60000);
  }

  function telefoonVeld() {
    try {
      const t = telefoon();
      return t ? { telefoon: { batterijLaag: !!t.batterijLaag, energieModus: !!t.energieModus, gpsTraag: !!t.gpsTraag } } : {};
    } catch { return {}; }
  }

  async function post(fixes) {
    const ctrl = new AbortController();
    inflight = ctrl;
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const headers = { 'Content-Type': 'application/json' };
      const token = getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/locations', {
        method: 'POST', headers, credentials: 'same-origin', signal: ctrl.signal, body: JSON.stringify({ fixes, ...telefoonVeld() }),
      });
      const data = res.status === 401 ? null : await res.json().catch(() => ({}));
      return { res, data };
    } finally { clearTimeout(timer); if (inflight === ctrl) inflight = null; }
  }

  /** Verstuurt de buffer. force=true negeert een lopende backoff (handmatige retry / online / zichtbaar). */
  async function flush(force = false) {
    if (stopped || paused) return;
    if (retryTimer && !force) return; // backoff ook respecteren bij flush vanuit enqueue
    if (force) { clearTimeout(retryTimer); retryTimer = null; }
    if (flushing) { again = true; return; }
    flushing = true;
    try {
      const store = await storePromise;
      do {
        again = false;
        for (;;) {
          if (stopped || paused) return;
          const rows = await store.peek(MAX_BATCH);
          if (!rows.length) break;
          const current = identityOf(getToken());
          const foreign = rows.filter((r) => r.row.id !== current);
          if (foreign.length) {
            console.warn(`geoSender: ${foreign.length} posities van een andere identiteit weggegooid`);
            await store.remove(foreign.map((r) => r.key));
            status.queued = await store.count(); emit();
            continue;
          }
          let res, data;
          try { ({ res, data } = await post(rows.map((r) => r.row.fix))); } catch {
            if (stopped) return;
            status.online = false; status.error = 'Offline, posities worden bewaard'; emit(); scheduleRetry(); return;
          }
          if (res.status === 401) {
            paused = true; status.authRequired = true; status.error = 'Opnieuw inloggen'; emit(); return;
          }
          if (res.status === 403) {
            status.online = true; status.error = data?.error || 'Geen toegang'; emit();
            scheduleRetry(BLOCKED_BACKOFF_MS); return;
          }
          if (!res.ok && res.status !== 400) {
            status.online = true; status.error = `Serverfout (${res.status})`; emit(); scheduleRetry(); return;
          }
          // 400 = onbruikbare batch: weggooien om niet eeuwig vast te lopen (zie DECISIONS.md), niet als verzonden tellen.
          await store.remove(rows.map((r) => r.key));
          backoff = 2000;
          status.online = true;
          if (res.ok) { status.error = null; status.lastSentAt = Date.now(); } else {
            console.warn(`geoSender: batch van ${rows.length} posities geweigerd (400): ${data?.error ?? ''}`);
            status.error = data?.error || 'Posities geweigerd';
          }
          status.queued = await store.count(); emit();
          if (res.ok && data?.clock && onClock) { try { onClock(data.clock); } catch { /* negeren */ } }
        }
      } while (again && !stopped && !paused);
    } catch {
      status.error = 'Buffer niet leesbaar'; emit(); scheduleRetry();
    } finally { flushing = false; }
  }

  /** Na opnieuw inloggen of handmatig: pauze opheffen en direct versturen. */
  function retry() {
    paused = false; status.authRequired = false; backoff = 2000; emit(); flush(true);
  }

  const onOnline = () => { status.online = true; emit(); backoff = 2000; flush(true); };
  const onOffline = () => { status.online = false; emit(); };
  const onVisible = () => { if (document.visibilityState === 'visible' && !paused) flush(true); };
  addEventListener('online', onOnline);
  addEventListener('offline', onOffline);
  globalThis.document?.addEventListener('visibilitychange', onVisible);

  if (provider?.watchPosition) {
    watchId = provider.watchPosition(onPosition, onError, { enableHighAccuracy: true, maximumAge: 0 });
  } else { status.error = 'GPS niet beschikbaar'; }
  storePromise.then(async (s) => { status.queued = await s.count(); emit(); flush(); }).catch(() => {});

  function stop() {
    stopped = true;
    inflight?.abort();
    if (watchId != null && provider?.clearWatch) provider.clearWatch(watchId);
    clearTimeout(retryTimer); clearTimeout(latestTimer);
    removeEventListener('online', onOnline); removeEventListener('offline', onOffline);
    globalThis.document?.removeEventListener('visibilitychange', onVisible);
  }
  return { stop, flush: () => flush(true), retry, status: () => ({ ...status }) };
}
