import { Router } from 'express';
import QRCode from 'qrcode';
import { requireRole } from '../auth.js';
import { createHikeService, HttpError } from '../services/hikeService.js';
import { handle } from './hikes.js';
import { createTimingService } from '../services/timingService.js';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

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
  r.put('/:id/checkpoints/:seq', handle((req) => timing.setOverride(req.params.id, req.params.seq, req.body, who(req))));

  r.get('/:id/qr.svg', async (req, res, next) => {
    try {
      const team = svc.getTeam(req.params.id);
      const url = `${req.protocol}://${req.get('host')}/?code=${encodeURIComponent(team.code)}`;
      const svg = await QRCode.toString(url, { type: 'svg', margin: 2 });
      // <title> met de URL: handig voor verificatie en toegankelijkheid.
      const out = svg.replace(/^\s*(<svg[^>]*>)/, `$1<title>${esc(url)}</title>`);
      res.type('image/svg+xml').send(out);
    } catch (e) {
      if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
      next(e);
    }
  });
  return r;
}
