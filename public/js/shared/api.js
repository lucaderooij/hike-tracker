export function getToken() {
  try { return localStorage.getItem('ht_token'); } catch { return null; }
}
export function setToken(token) {
  try { token ? localStorage.setItem('ht_token', token) : localStorage.removeItem('ht_token'); } catch { /* privemodus */ }
}

/** fetch naar de API met Bearer-token; gooit Error(body.error) bij een fout (err.status gezet). */
export async function apiFetch(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, {
    method, headers, credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  const text = await res.text();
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
export function connectSocket() {
  return globalThis.io({ auth: { token: getToken() } });
}
