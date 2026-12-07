// Ronde 5 Taak 6 (I10, P9–P11): voorstellen na de hike. Na "afronden" op de achtergrond (zoals de nauwkeurigheidskaart): per
// patrouille rekenen (buiten de transactie, met een setImmediate ertussen), daarna één transactie die de oude voorstellen van de
// hike weghaalt en de nieuwe schrijft (idempotent). Alleen runs met status 'bezig' worden gerekend; inhalen() doet dat bij opstarten.
// Beslissen (akkoord/weigeren) is de enige schrijfactie op een afgeronde hike (P10); elk besluit komt in action_log.
import { HttpError } from './hikeService.js';
import { klokVenster } from './nauwkeurigheidKaart.js';
import { voorstellenVoorTeam, uitlegTekst, M1, STANDAARD_DREMPEL, geldigeDrempel, DREMPEL_MSG } from '../logic/voorstellen.js';

const volgendeTik = () => new Promise((r) => setImmediate(r));
export const AANTAL_VOORSTELLEN_VERANDERD_MSG = 'Het aantal voorstellen is veranderd. Laad de pagina opnieuw.';
const SPOOR_MS = M1.GAP_S * 1000;

export function createVoorstelService({ repo, realtime = null, now = Date.now }) {
  const bezig = new Map(); // hikeId → promise
  let langsteTeamMs = 0;

  function begin(hikeId) {
    const hike = repo.getHike(Number(hikeId));
    if (!hike || hike.status !== 'finished' || repo.voorstelRun(hike.id)?.status !== 'bezig') return null;
    return { hike, cps: repo.listCheckpoints(hike.id), eind: hike.finishedAt ?? now(), teams: repo.actieveTeams(hike.id), t0: performance.now() };
  }

  function rekenTeam(job, team) {
    const t0 = performance.now();
    const fixes = repo.listFixes({ hikeId: job.hike.id, teamId: team.id });
    const venster = klokVenster(repo.listClockEvents(team.id), fixes, job.eind);
    const r = voorstellenVoorTeam({ cps: job.cps, fixes, hits: repo.listHits(team.id), overrides: repo.listOverrides(team.id),
      klokVan: venster.van, klokTot: venster.tot });
    langsteTeamMs = Math.max(langsteTeamMs, performance.now() - t0);
    return { teamId: team.id, ...r };
  }

  function vastleggen(job, uitkomsten) {
    const klaar = repo.transaction(() => {
      if (repo.getHike(job.hike.id)?.status !== 'finished' || repo.voorstelRun(job.hike.id)?.status !== 'bezig') return false;
      repo.wisVoorstellen(job.hike.id);
      for (const u of uitkomsten) {
        for (const v of u.voorstellen) repo.insertVoorstel({ hikeId: job.hike.id, teamId: u.teamId, checkpointSeq: v.seq, at: v.at, kans: v.kans,
          afstandM: Math.round(v.afstandM * 10) / 10, locaties: v.locaties });
        for (const z of u.zonder) repo.insertVoorstelZonder({ hikeId: job.hike.id, teamId: u.teamId, checkpointSeq: z.seq, reden: z.reden, dichtstbijM: z.dichtstbijM });
      }
      repo.zetVoorstelRun(job.hike.id, { status: 'klaar', klaarOp: now(), ms: Math.round(performance.now() - job.t0) });
      return true;
    });
    if (klaar) realtime?.emitVoorstellen?.(job.hike.id, stand(job.hike.id));
    return klaar;
  }

  function fout(hikeId, e) {
    console.error(`Voorstellen: hike ${hikeId} niet verwerkt (${e.message})`);
    try { repo.zetVoorstelRun(hikeId, { status: 'fout', fout: String(e.message).slice(0, 500) }); } catch { /* */ }
    return false;
  }

  /** Synchroon en idempotent: false als de hike niet afgerond is of de run niet (meer) 'bezig' is. */
  function verwerk(hikeId) {
    const job = begin(hikeId);
    if (!job) return false;
    return vastleggen(job, job.teams.map((t) => rekenTeam(job, t)));
  }

  async function verwerkAsync(hikeId) {
    await volgendeTik();
    const job = begin(hikeId);
    if (!job) return false;
    const uit = [];
    for (const t of job.teams) { uit.push(rekenTeam(job, t)); await volgendeTik(); }
    return vastleggen(job, uit);
  }

  /** Na afronden (hikeService zet de run al op 'bezig' in de afrond-transactie): op de achtergrond, na het antwoord. */
  function planVerwerking(hikeId) {
    const id = Number(hikeId);
    const vorige = bezig.get(id) ?? Promise.resolve();
    const p = vorige.then(() => verwerkAsync(id)).catch((e) => fout(id, e))
      .finally(() => { if (bezig.get(id) === p) bezig.delete(id); });
    bezig.set(id, p);
    return p;
  }

  async function wachtOpVerwerking() {
    while (bezig.size) await Promise.all([...bezig.values()]);
  }

  /** Bij opstarten: runs die nog 'bezig' zijn (herstart tijdens het rekenen) opnieuw; oude voorstellen eerst weg (in vastleggen). */
  function inhalen() {
    let verwerkt = 0;
    for (const id of repo.voorstelRunsBezig()) {
      try { if (verwerk(id)) verwerkt++; } catch (e) { fout(id, e); }
    }
    return { verwerkt };
  }

  function stand(hikeId) {
    const run = repo.voorstelRun(Number(hikeId));
    const open = repo.listVoorstellen(Number(hikeId)).filter((v) => v.status === 'open');
    return { status: run?.status ?? null, open: open.length, teamsOpen: [...new Set(open.map((v) => v.teamId))] };
  }

  function lijst(hikeId) {
    const hike = repo.getHike(Number(hikeId));
    if (!hike) throw new HttpError(404, 'Hike niet gevonden');
    const run = repo.voorstelRun(hike.id);
    const vs = repo.listVoorstellen(hike.id), zonder = repo.listVoorstelZonder(hike.id);
    const teams = repo.actieveTeams(hike.id).map((t) => ({
      teamId: t.id,
      voorstellen: vs.filter((v) => v.teamId === t.id).map((v) => ({ id: v.id, seq: v.checkpointSeq, at: v.at, kans: v.kans, afstandM: v.afstandM,
        locaties: v.locaties, status: v.status, uitleg: uitlegTekst(v) })),
      zonder: zonder.filter((z) => z.teamId === t.id).map(({ seq, reden, dichtstbijM }) => ({ seq, reden, dichtstbijM })),
    }));
    return { run: { status: run?.status ?? null, ms: run?.ms ?? null }, teams };
  }

  function voorstelVan(id) {
    const v = repo.getVoorstel(Number(id));
    if (!v) throw new HttpError(404, 'Voorstel niet gevonden');
    if (repo.getHike(v.hikeId)?.status !== 'finished') throw new HttpError(409, 'Voorstellen kunnen alleen bij een afgeronde hike worden beoordeeld');
    return v;
  }

  /** Eén besluit, binnen een transactie van de aanroeper. true als er iets veranderde. */
  function zet(v, besluit, by, at) {
    if (v.status === besluit) return false;
    if (besluit === 'akkoord') repo.insertHit({ teamId: v.teamId, checkpointSeq: v.checkpointSeq, at: v.at, bron: 'voorstel' });
    else if (v.status === 'akkoord') repo.deleteVoorstelHit(v.teamId, v.checkpointSeq);
    if (besluit === 'open') repo.zetVoorstelStatus(v.id, 'open', null, null);
    else repo.zetVoorstelStatus(v.id, besluit, by, at);
    return true;
  }

  function beslis(id, besluit, by) {
    // Ronde 5 Taak 8: 'open' = terugdraaien (beslist_door/op weer leeg).
    if (!['akkoord', 'geweigerd', 'open'].includes(besluit)) throw new HttpError(400, 'Besluit moet akkoord, geweigerd of open zijn');
    const v = voorstelVan(id);
    const at = now();
    const veranderd = repo.transaction(() => {
      if (!zet(v, besluit, by, at)) return false;
      repo.log(v.hikeId, by, 'voorstel.besluit', { voorstelId: v.id, teamId: v.teamId, seq: v.checkpointSeq, besluit }, at);
      return true;
    });
    const s = stand(v.hikeId);
    if (veranderd) realtime?.emitVoorstellen?.(v.hikeId, s);
    return { ok: true, status: besluit, stand: s };
  }

  /** "Alles met kans ≥ 90 % overnemen" (oude route): vaste drempel 90. */
  function neemAllesOver(hikeId, by, { verwacht } = {}) {
    return allesBoven(hikeId, { drempel: STANDAARD_DREMPEL, verwacht }, by);
  }

  /**
   * Ronde 6 Taak 2: "Alles met kans ≥ X % overnemen". drempel in procenten (50–99); ontbreekt → de instelling van de hike
   * (voorstelDrempel, standaard 90). verwacht = het aantal dat de leiding zag; anders 409.
   */
  function allesBoven(hikeId, { drempel, verwacht } = {}, by) {
    if (drempel !== undefined && !geldigeDrempel(drempel)) throw new HttpError(400, DREMPEL_MSG);
    if (!Number.isInteger(verwacht) || verwacht < 0) throw new HttpError(400, 'Geef het verwachte aantal voorstellen mee');
    const hike = repo.getHike(Number(hikeId));
    if (!hike) throw new HttpError(404, 'Hike niet gevonden');
    if (hike.status !== 'finished') throw new HttpError(409, 'Voorstellen kunnen alleen bij een afgeronde hike worden beoordeeld');
    const d = drempel ?? (geldigeDrempel(hike.settings?.voorstelDrempel) ? hike.settings.voorstelDrempel : STANDAARD_DREMPEL);
    const at = now();
    const aantal = repo.transaction(() => {
      // Vergelijken in procenten, zodat 0.9 * 100 geen afrondingsfout geeft.
      const zeker = repo.listVoorstellen(hike.id).filter((v) => v.status === 'open' && v.kans * 100 >= d - 1e-9);
      if (zeker.length !== verwacht) throw new HttpError(409, AANTAL_VOORSTELLEN_VERANDERD_MSG);
      for (const v of zeker) zet(v, 'akkoord', by, at);
      if (zeker.length) repo.log(hike.id, by, 'voorstel.alles', { aantal: zeker.length, drempel: d, voorstelIds: zeker.map((v) => v.id) }, at);
      return zeker.length;
    });
    const s = stand(hike.id);
    if (aantal) realtime?.emitVoorstellen?.(hike.id, s);
    return { ok: true, aantal, drempel: d, stand: s };
  }

  /** Ronde 6 Taak 2: drempel bewaren als hike-instelling; mag ook bij een afgeronde hike (alleen deze sleutel). */
  function zetDrempel(hikeId, drempel, by) {
    if (!geldigeDrempel(drempel)) throw new HttpError(400, DREMPEL_MSG);
    const hike = repo.getHike(Number(hikeId));
    if (!hike) throw new HttpError(404, 'Hike niet gevonden');
    if (hike.settings?.voorstelDrempel !== drempel) {
      repo.updateHike(hike.id, { settings: { voorstelDrempel: drempel } });
      repo.log(hike.id, by, 'voorstel.drempel', { drempel }, now());
    }
    return { ok: true, drempel };
  }

  /** Fixes van de patrouille rond de passage (at ± 120 s) en het checkpoint, voor het kaartje. */
  function spoor(id) {
    const v = repo.getVoorstel(Number(id));
    if (!v) throw new HttpError(404, 'Voorstel niet gevonden');
    const cp = repo.listCheckpoints(v.hikeId).find((c) => c.seq === v.checkpointSeq);
    const fixes = repo.listFixes({ hikeId: v.hikeId, teamId: v.teamId, since: v.at - SPOOR_MS })
      .filter((f) => f.ts <= v.at + SPOOR_MS).map(({ lat, lon, accuracy, ts }) => ({ lat, lon, accuracy, ts }));
    return { voorstelId: v.id, teamId: v.teamId, at: v.at, checkpoint: cp ? { seq: cp.seq, lat: cp.lat, lon: cp.lon } : null, fixes };
  }

  return { planVerwerking, verwerk, verwerkAsync, wachtOpVerwerking, inhalen, lijst, beslis, neemAllesOver, allesBoven, zetDrempel, stand, spoor,
    langsteTeamMs: () => langsteTeamMs };
}

