// Ronde 5 Taak 2 (I2, I3, I5, P3–P6): scans van QR-codes bij start en finish.
import { Router } from 'express';
import { requireRole, requireActiveTeam } from '../auth.js';
import { HttpError } from '../services/hikeService.js';
import { createScanService } from '../services/scanService.js';
import { qrSvg } from '../services/qrSvg.js';

/** Zoals `handle`, maar met extra velden uit de fout (zoals `gpsControle` in de 401). */
const handle = (fn) => async (req, res, next) => {
  try {
    const out = await fn(req, res);
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message, ...(e.extra ?? {}) });
    next(e);
  }
};
export const origin = (req) => `${req.protocol}://${req.get('host')}`;

export function scanRouter(deps) {
  deps.scanService ??= createScanService(deps);
  const svc = deps.scanService;
  const r = Router();
  r.post('/scan', handle((req) => svc.scan(req, req.body ?? {})));
  r.get('/scan/mijn-code.svg', requireRole('team'), requireActiveTeam, handle(async (req, res) => {
    res.type('image/svg+xml').send(await qrSvg(svc.mijnCodeUrl(origin(req), req.team, req.hike)));
  }));
  r.post('/scans/:id/gezien', requireRole('leiding'), handle((req) => { svc.gezien(req.params.id, req.user.name); }));
  return r;
}
