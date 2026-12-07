// Ronde 6 Taak 8 (J11, Q6 keuze B met beveiligingen): verplichte post.
//  - Voortgang per patrouille met verplichte posten (statusesFrom + bezochtOp): checkpoints ná een niet-bezochte verplichte post
//    krijgen 'wacht_op_post' (niets weg); zodra de post bezocht is tellen ze weer, met hun eigen tijd.
//  - Melding: één keer per post per patrouille (alerts-tabel, kind 'post_verplicht', ref_at = checkpoint-id; blijft na een
//    herstart), pas na een checkpoint ná de post, en nooit meer als de post intussen bezocht of vrijgegeven is. Een open melding
//    verdwijnt vanzelf zodra de post bezocht of vrijgegeven is (ook bij een late wachtrij of QR-scan).
//  - Live postvoorstel: m1 (logic/voorstellen.js) op de fixes tot nu toe, alleen voor die post.
import { statusesFrom, bronnenVan } from '../logic/progress.js';
import { normaliseerPost } from '../logic/post.js';
import { bezochtOp, postVoorstelTekst, patrouilleTekst } from '../logic/postVerplicht.js';
import { postVoorstel } from '../logic/voorstellen.js';
import { klokVenster } from './nauwkeurigheidKaart.js';

export const VERPLICHT_KIND = 'post_verplicht';
const isVerplicht = (c) => {
  if (!c.post) return false;
  try { return normaliseerPost(c.postInstellingen ?? {}).verplicht; } catch { return false; }
};
export const verplichtePosten = (cps) => cps.filter(isVerplicht).sort((a, b) => a.seq - b.seq);
const labelVan = (cp) => cp.postInstellingen?.naam || String(cp.seq + 1);

function reken(repo, team, cps) {
  const hits = repo.listHits(team.id);
  const overrides = repo.listOverrides(team.id);
  const posten = verplichtePosten(cps);
  let verplicht = null;
  if (posten.length) {
    const bezoeken = repo.listPostBezoeken(team.hikeId).filter((b) => b.teamId === team.id);
    verplicht = new Map(posten.map((cp) => [cp.seq, bezochtOp({ cp, hits, overrides, bezoeken })]));
  }
  const statuses = statusesFrom({ count: cps.length, hits, overrides, verplicht });
  const vrij = new Set(overrides.filter((o) => o.status === 'vrijgegeven').map((o) => o.checkpointSeq));
  // Per verplichte post: open (niet bezocht, niet vrijgegeven) en wachten er checkpoints erna op?
  const open = posten.filter((cp) => verplicht.get(cp.seq) == null && !vrij.has(cp.seq))
    .map((cp) => ({ cp, wacht: statuses.some((s, i) => i > cp.seq && s === 'wacht_op_post') }));
  return { hits, overrides, statuses, posten, verplicht, open };
}

/** Voortgang van één patrouille (tracking.progressOf). wachtOpPost = eerste post waarop checkpoints wachten, of null. */
export function teamVoortgang(repo, team, cps) {
  const r = reken(repo, team, cps);
  const hitTimes = [...r.hits.map((h) => h.at), ...r.overrides.filter((o) => o.status === 'hit').map((o) => o.at)];
  const w = r.open.find((o) => o.wacht)?.cp;
  return { statuses: r.statuses, bronnen: bronnenVan(r.statuses, r.hits, r.overrides),
    lastHitAt: hitTimes.length ? Math.max(...hitTimes) : null,
    wachtOpPost: w ? { checkpointId: w.id, seq: w.seq, postLabel: labelVan(w) } : null };
}

/** Live postvoorstel (m1 tot nu toe, alleen voor deze post) of null. */
export function livePostVoorstel(repo, team, cps, cp, t) {
  const fixes = repo.listFixes({ hikeId: team.hikeId, teamId: team.id });
  const venster = klokVenster(repo.listClockEvents(team.id), fixes, t);
  const v = postVoorstel({ cps, fixes, seq: cp.seq, klokVan: venster.van, klokTot: venster.tot });
  return v ? { kans: v.kans, afstandM: Math.round(v.afstandM * 10) / 10, at: v.at } : null;
}

const leidingTekst = (team, cp, v) => `Patrouille ${team.name} is nog niet bij post ${labelVan(cp)} gezien. ${postVoorstelTekst(v)}`;

function alertVan(repo, team, cps, cp, { id, createdAt }, t) {
  const voorstel = livePostVoorstel(repo, team, cps, cp, t);
  return { id, teamId: team.id, teamName: team.name, color: team.color, kind: VERPLICHT_KIND, checkpointId: cp.id, seq: cp.seq,
    postLabel: labelVan(cp), voorstel, tekst: leidingTekst(team, cp, voorstel), createdAt };
}

/** /live: open meldingen 'post_verplicht' aanvullen (post, voorstel, tekst); andere meldingen ongewijzigd. */
export function verrijkAlerts(repo, hike, alerts, t) {
  if (!alerts.some((a) => a.kind === VERPLICHT_KIND)) return alerts;
  const cps = repo.listCheckpoints(hike.id);
  return alerts.map((a) => {
    if (a.kind !== VERPLICHT_KIND) return a;
    const cp = cps.find((c) => c.id === a.refAt), team = repo.getTeam(a.teamId);
    return cp && team ? { ...a, ...alertVan(repo, team, cps, cp, a, t) } : a;
  });
}

/**
 * Na elke wijziging die "bezocht" of de checkpoints erna kan veranderen (hits, bezoek, override): open meldingen van bezochte
 * of vrijgegeven posten afhandelen, en (alleen bij een actieve hike) een nieuwe melding voor een post waarop checkpoints wachten.
 */
export function controleerVerplicht({ repo, realtime, teamId, t }) {
  const team = repo.getTeam(Number(teamId));
  const hike = team && repo.getHike(team.hikeId);
  if (!hike) return;
  const cps = repo.listCheckpoints(hike.id);
  const r = reken(repo, team, cps);
  if (!r.posten.length) return;
  const openIds = new Set(r.open.map((o) => o.cp.id));
  if (hike.status === 'active') {
    for (const a of repo.listAlerts(hike.id, { open: true })) {
      if (a.kind !== VERPLICHT_KIND || a.teamId !== team.id || openIds.has(a.refAt)) continue;
      repo.dismissAlert(a.id, 'auto', t);
      realtime?.emitAlertDismissed?.(hike.id, { id: a.id });
    }
  }
  if (hike.status !== 'active') return;
  for (const { cp, wacht } of r.open) {
    if (!wacht) continue;
    const id = repo.transaction(() => (repo.maxAlertN(team.id, cp.id, VERPLICHT_KIND) >= 1 ? null
      : repo.insertAlert({ teamId: team.id, refAt: cp.id, n: 1, createdAt: t, kind: VERPLICHT_KIND })));
    if (id == null) continue;
    repo.log(hike.id, 'auto', 'post.verplicht', { teamId: team.id, checkpointId: cp.id, postNaam: labelVan(cp) }, t);
    realtime?.emitAlert?.(hike.id, alertVan(repo, team, cps, cp, { id, createdAt: t }, t));
    realtime?.emitPostVerplicht?.(hike.id, team.id, { teamId: team.id, checkpointId: cp.id, postLabel: labelVan(cp), tekst: patrouilleTekst(labelVan(cp)) });
  }
}

/** GET /api/patrol/status: de melding aan de patrouille zolang hij geldt (na herladen of op een tweede telefoon), anders null. */
export function patrouilleWacht(repo, team) {
  const hike = repo.getHike(team.hikeId);
  if (!hike || hike.status !== 'active') return null;
  const cps = repo.listCheckpoints(hike.id);
  const r = reken(repo, team, cps);
  const o = r.open.find((x) => x.wacht && repo.maxAlertN(team.id, x.cp.id, VERPLICHT_KIND) >= 1);
  return o ? { checkpointId: o.cp.id, postLabel: labelVan(o.cp), tekst: patrouilleTekst(labelVan(o.cp)) } : null;
}
