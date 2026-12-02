import { Router } from 'express';
import { requireRole } from '../auth.js';
import { createTimingService } from '../services/timingService.js';
import { handle } from './hikes.js';

export function correctionsRouter(deps) {
  deps.timingService ??= createTimingService(deps);
  const timing = deps.timingService;
  const r = Router();
  r.use(requireRole('leiding'));
  r.delete('/:id', handle((req) => { timing.deleteCorrection(req.params.id, req.user.name); }));
  return r;
}
