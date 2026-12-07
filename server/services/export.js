import { clockState, totalWithCorrections } from '../logic/clock.js';
import { statusesFrom } from '../logic/progress.js';
import { bezochtOp } from '../logic/postVerplicht.js';

export const CSV_HEADER = 'Plaats;Team;Kleur;Gemeten tijd;Correcties;Eindtijd;Gehaald;Overgeslagen goedgekeurd;Overgeslagen open;Afgekeurd;Gemist;Wacht op post;afstand_m;Controle;Pauze bij posten';
const STATUSES = ['hit', 'skipped_approved', 'skipped_open', 'rejected', 'pending', 'wacht_op_post'];

/** ms -> 'u:mm:ss' (uren niet opgevuld), afgerond richting nul; negatief met '-'. */
export function formatDuration(ms) {
  const neg = ms < 0;
  const s = Math.floor(Math.abs(ms) / 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${neg && s > 0 ? '-' : ''}${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}

/** Ronde 6 Taak 7 (J12): totale pauzetijd bij posten (klokpauzes met by 'post:<id>') tot de volgende resume/stop of `now`. */
export function pauzeBijPostenMs(events, now) {
  const s = [...events].sort((a, b) => a.at - b.at);
  let ms = 0;
  s.forEach((e, i) => {
    if (e.type !== 'pause' || !/^post:\d+$/.test(e.by ?? '')) return;
    const eind = s.slice(i + 1).find((x) => x.type === 'resume' || x.type === 'stop');
    ms += Math.max(0, (eind?.at ?? now) - e.at);
  });
  return ms;
}

/** Houdt hoogstens 1 fix per `intervalMs` over (eerste in elk venster vanaf de vorige behouden fix). */
export function decimateFixes(fixes, intervalMs = 5000) {
  const out = [];
  let last = -Infinity;
  for (const f of fixes) if (f.ts - last >= intervalMs) { out.push(f); last = f.ts; }
  const tail = fixes[fixes.length - 1];
  if (tail && out[out.length - 1] !== tail) out.push(tail); // laatste fix altijd behouden
  return out;
}

/**
 * Uitbreiding Taak 13: checkpointstatussen per moment voor de archiefschuifbalk. Eén entry per
 * verschillend hit-/override-moment (oplopend), berekend uit hits en overrides met at ≤ moment.
 * Vóór de eerste entry is alles 'pending'; de laatste entry is gelijk aan de eindstand.
 */
export function statusTimeline({ checkpointCount, hits, overrides, posten = [], bezoeken = [] }) {
  // Ronde 6 Taak 8: posten = verplichte posten [{id, seq}], bezoeken = post_bezoeken van het team (alles met at ≤ moment).
  const bij = (at) => {
    if (!posten.length) return null;
    const h = hits.filter((x) => x.at <= at), o = overrides.filter((x) => x.at <= at), b = bezoeken.filter((x) => x.at <= at);
    return new Map(posten.map((cp) => [cp.seq, bezochtOp({ cp, hits: h, overrides: o, bezoeken: b })]));
  };
  const aan = bezoeken.filter((b) => b.soort === 'aan' && posten.some((p) => p.id === b.checkpointId));
  const moments = [...new Set([...hits, ...overrides, ...aan].map((x) => x.at))].sort((a, b) => a - b);
  return moments.map((at) => ({ at, statuses: statusesFrom({ count: checkpointCount,
    hits: hits.filter((h) => h.at <= at), overrides: overrides.filter((o) => o.at <= at), verplicht: bij(at) }) }));
}

/** data: {hike, checkpoints, teams:[{team, statuses, events, corrections}], alerts, log, now} */
export function buildResults({ hike, checkpoints, teams, alerts, log, now }) {
  const rows = teams.map(({ team, statuses, wachtOpPost = null, bronnen = [], openVoorstellen = 0, statusTimeline = [], events, corrections, distanceM = 0, distanceSource = 'gps' }) => {
    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    for (const s of statuses) counts[s] = (counts[s] ?? 0) + 1;
    const clock = clockState(events, now);
    return { id: team.id, name: team.name, color: team.color, statuses, wachtOpPost, bronnen, openVoorstellen, statusTimeline, counts, clock, corrections,
      totalMs: totalWithCorrections(clock.elapsedMs, corrections), distanceM, distanceSource, postPauzeMs: pauzeBijPostenMs(events, now), rank: null };
  });
  const finished = rows.filter((r) => r.clock.status === 'finished').sort((a, b) => a.totalMs - b.totalMs);
  finished.forEach((r, i) => { r.rank = i > 0 && r.totalMs === finished[i - 1].totalMs ? finished[i - 1].rank : i + 1; });
  return { hike, checkpoints, teams: rows, alerts, log };
}

const csvField = (v) => {
  const s = String(v ?? '');
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Ronde 5 Taak 8: kolom "Controle" — "wordt berekend" zolang de run bezig is, anders "open voorstellen: N" of leeg. */
export function buildCsv(teams, { bezig = false } = {}) {
  const sorted = [...teams].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.name.localeCompare(b.name, 'nl'));
  const lines = sorted.map((t) => {
    const corr = t.corrections.reduce((s, c) => s + c.deltaMs, 0);
    const corrStr = corr >= 1000 ? '+' + formatDuration(corr) : formatDuration(corr);
    const name = /^[=+\-@]/.test(t.name) ? "'" + t.name : t.name; // formule-injectie voorkomen
    return [t.rank ?? '', name, t.color, formatDuration(t.clock.elapsedMs), corrStr, formatDuration(t.totalMs),
      t.counts.hit, t.counts.skipped_approved, t.counts.skipped_open, t.counts.rejected, t.counts.pending, t.counts.wacht_op_post ?? 0, Math.round(t.distanceM ?? 0),
      bezig ? 'wordt berekend' : t.openVoorstellen > 0 ? `open voorstellen: ${t.openVoorstellen}` : '',
      Math.round((t.postPauzeMs ?? 0) / 60_000)].map(csvField).join(';');
  });
  return '\uFEFF' + [CSV_HEADER, ...lines].join('\r\n') + '\r\n';
}

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildTeamGpx(team, fixes) {
  const pts = fixes.map((f) => `      <trkpt lat="${f.lat}" lon="${f.lon}"><time>${new Date(f.ts).toISOString()}</time></trkpt>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Hike Tracker" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${xmlEsc(team.name)}</name>
    <trkseg>
${pts.join('\n')}
    </trkseg>
  </trk>
</gpx>
`;
}

export const slug = (s, fallback = 'export') =>
  String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || fallback;
