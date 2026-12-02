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
