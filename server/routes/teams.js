import { Router } from 'express';
import { requireRole } from '../auth.js';
import { createHikeService, HttpError } from '../services/hikeService.js';
import { handle } from './hikes.js';
import { createTimingService } from '../services/timingService.js';
import { qrSvg } from '../services/qrSvg.js';
import { publicOrigin } from './origin.js';

const fail409 = () => { throw new HttpError(409, 'Dat kan nu niet'); };
const POST_FOUT = {
  niet_actief: 'Hike is niet actief', geen_post: 'Dit checkpoint is geen post', geen_pauze: 'Deze post heeft geen pauze',
  regel_uit: 'Dat staat uit voor deze post', klok_loopt_niet: 'De klok loopt niet', al_op_pauze: 'Staat al op pauze bij deze post', geen_postpauze: 'Er is geen pauze bij een post',
};

export function teamsRouter(deps) {
  const svc = createHikeService(deps);
  const r = Router();
  r.use(requireRole('leiding'));
  const who = (req) => req.user.name;

  r.patch('/:id', handle((req) => { svc.updateTeam(req.params.id, req.body ?? {}, who(req)); }));
  r.delete('/:id', handle((req) => { svc.deleteTeam(req.params.id, who(req)); }));
  r.post('/:id/enable', handle((req) => { svc.setTeamEnabled(req.params.id, true, who(req)); }));
  r.post('/:id/disable', handle((req) => { svc.setTeamEnabled(req.params.id, false, who(req)); }));
  r.post('/:id/new-code', handle((req) => svc.newCode(req.params.id, who(req))));
  deps.timingService ??= createTimingService(deps);
  const timing = deps.timingService;
  r.post('/:id/clock', handle((req) => timing.teamClock(req.params.id, req.body?.action, who(req))));
  r.post('/:id/corrections', handle((req) => timing.addCorrection(req.params.id, req.body, who(req))));
  // Ronde 6 Taak 5: postpauze door leiding (reden 'leiding'). Taak 7 (Q10): met "Alleen bedienen op de post" aan controleert
  // de server de laatste leidinglocatie (403 "Je bent niet bij deze post").
  r.post('/:id/post-pauze', handle((req) => {
    const pp = deps.postPauze ?? fail409();
    const team = svc.getTeam(req.params.id);
    const actie = req.body?.actie;
    const fout = pp.bedienFout(team.id, { actie, checkpointId: req.body?.checkpointId }, who(req));
    if (fout) throw new HttpError(403, fout);
    const uit = actie === 'start' ? pp.start(team.id, req.body?.checkpointId, { reden: 'leiding' }, who(req))
      : actie === 'einde' ? pp.einde(team.id, { reden: 'leiding' }, who(req)) : null;
    if (!uit) throw new HttpError(400, 'Onbekende actie');
    // Post zonder pauze: leiding bevestigt alleen het bezoek (200, gepauzeerd false, bezocht true).
    if (uit.bezocht) return { ok: true, gepauzeerd: false, bezocht: true };
    if (!uit.ok || (actie === 'start' && !uit.gepauzeerd)) throw new HttpError(409, POST_FOUT[uit.reden] ?? 'Dat kan nu niet');
    return { ok: true, gepauzeerd: actie === 'start', at: uit.at, clock: uit.clock };
  }));
  r.put('/:id/checkpoints/:seq', handle((req) => timing.setOverride(req.params.id, req.params.seq, req.body, who(req))));

  r.get('/:id/qr.svg', async (req, res, next) => {
    try {
      const team = svc.getTeam(req.params.id);
      const url = `${publicOrigin(req)}/?code=${encodeURIComponent(team.code)}`;
      res.type('image/svg+xml').send(await qrSvg(url));
    } catch (e) {
      if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
      next(e);
    }
  });
  return r;
}
