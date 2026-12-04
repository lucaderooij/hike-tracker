// Geen DOM-toegang op module-niveau: ook importeerbaar in Node (pariteitstest).
const p = (n) => String(n).padStart(2, '0');

/** 'u:mm:ss', ongepadde uren; identiek aan server/services/export.js. */
export function formatDuration(ms) {
  const neg = ms < 0;
  const s = Math.floor(Math.abs(ms) / 1000);
  return `${neg && s > 0 ? '-' : ''}${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}

/** Leeftijd in ms -> '12 s geleden' / '3 min geleden' / '2 u geleden'. */
export function formatAgo(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s geleden`;
  if (s < 3600) return `${Math.floor(s / 60)} min geleden`;
  return `${Math.floor(s / 3600)} u geleden`;
}

/** Epoch-ms -> 'HH:MM:SS' (lokale tijd). */
export function formatTime(ts) {
  const d = new Date(ts);
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** E.164 -> leesbaar: '+31612345678' -> '+31 6 12345678', ander NL-nummer '+31 …', buitenland ongewijzigd. */
export function formatPhone(e164) {
  const s = String(e164 ?? '');
  const m = /^\+31(6)(\d{8})$/.exec(s);
  if (m) return `+31 6 ${m[2]}`;
  if (s.startsWith('+31')) return `+31 ${s.slice(3)}`;
  return s;
}

/** Meters -> '850 m' (< 1 km, hele meters) / '3,41 km' (2 decimalen, komma). Eerst afronden op hele meters. */
export function formatDistance(m) {
  const r = Math.round(m);
  return r < 1000 ? `${r} m` : `${(Math.round(r / 10) / 100).toFixed(2).replace('.', ',')} km`;
}
