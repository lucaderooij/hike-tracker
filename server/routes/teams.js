import { Router } from 'express';
import QRCode from 'qrcode';
import { requireRole } from '../auth.js';
import { createHikeService, HttpError } from '../services/hikeService.js';
import { handle } from './hikes.js';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function teamsRouter(deps) {
  const svc = createHikeService(deps);
  const r = Router();
  r.use(requireRole('leiding'));
  const who = (req) => req.user.name;

  r.patch('/:id', handle((req) => { svc.updateTeam(req.params.id, req.body ?? {}, who(req)); }));
  r.delete('/:id', handle((req) => { svc.deleteTeam(req.params.id, who(req)); }));
  r.post('/:id/new-code', handle((req) => svc.newCode(req.params.id, who(req))));

  r.get('/:id/qr.svg', async (req, res, next) => {
    try {
      const team = svc.getTeam(req.params.id);
      const url = `${req.protocol}://${req.get('host')}/patrol.html?code=${encodeURIComponent(team.code)}`;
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
