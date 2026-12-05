export function getToken() {
  try { return localStorage.getItem('ht_token'); } catch { return null; }
}
export function setToken(token) {
  try { token ? localStorage.setItem('ht_token', token) : localStorage.removeItem('ht_token'); } catch { /* privemodus */ }
}

/** fetch naar de API met Bearer-token; gooit Error(body.error) bij een fout (err.status gezet). */
export async function apiFetch(path, { method = 'GET', body, headers: extra, timeoutMs } = {}) {
  const headers = { ...(extra || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  // timeoutMs: na zoveel ms afbreken; de fout heeft dan geen status (zelfde pad als "geen verbinding").
  const ctrl = timeoutMs ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  let res, text;
  try {
    res = await fetch(path, {
      method, headers, credentials: 'same-origin', signal: ctrl?.signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    text = await res.text();
  } finally { if (timer) clearTimeout(timer); }
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = null; } }
  if (!res.ok) {
    const err = new Error(data?.error || `Fout ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/** Socket.IO-verbinding (vereist /socket.io/socket.io.js op de pagina). */
// Ronde 2 Taak 13 (fix): auth als functie → elke (her)verbinding stuurt het actuele token.
const sockets = new Set();
export function connectSocket() {
  const s = globalThis.io({ auth: (cb) => cb({ token: getToken() }) });
  sockets.add(s);
  return s;
}
/** Nieuw token (bv. na het contactformulier): open sockets opnieuw laten verbinden, zodat de server de rooms opnieuw kiest. */
export function reconnectSockets() {
  for (const s of sockets) if (s.connected) { s.disconnect(); s.connect(); }
}
