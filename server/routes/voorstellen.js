// Ronde 5 Taak 6 (I10, P10): voorstellen na de hike (alleen leiding). Gemount op /api: requireRole per route, niet via r.use,
// zodat andere /api-routers er niet langs hoeven.
import { Router } from 'express';
import { requireRole } from '../auth.js';
import { handle } from './hikes.js';

export function voorstellenRouter({ voorstelService: svc }) {
  const r = Router();
  const leiding = requireRole('leiding');
  r.get('/hikes/:id/voorstellen', leiding, handle((req) => svc.lijst(req.params.id)));
  r.post('/hikes/:id/voorstellen/alles-boven-90', leiding, handle((req) => svc.neemAllesOver(req.params.id, req.user.name, { verwacht: req.body?.verwacht })));
  // Ronde 6 Taak 2: instelbare drempel; zonder drempel geldt de instelling van de hike.
  r.post('/hikes/:id/voorstellen/alles-boven', leiding, handle((req) => svc.allesBoven(req.params.id,
    { drempel: req.body?.drempel, verwacht: req.body?.verwacht }, req.user.name)));
  r.put('/hikes/:id/voorstellen/drempel', leiding, handle((req) => svc.zetDrempel(req.params.id, req.body?.drempel, req.user.name)));
  r.get('/voorstellen/:id/spoor', leiding, handle((req) => svc.spoor(req.params.id)));
  r.post('/voorstellen/:id', leiding, handle((req) => svc.beslis(req.params.id, req.body?.besluit, req.user.name)));
  return r;
}
