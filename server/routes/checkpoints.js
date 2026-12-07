import { Router } from 'express';
import { requireRole } from '../auth.js';
import { handle } from './hikes.js';

export function checkpointsRouter(svc) {
  const r = Router();
  r.use(requireRole('leiding'));
  r.patch('/:id', handle((req) => { svc.move(req.params.id, req.body ?? {}, req.user.name); }));
  r.put('/:id/post', handle((req) => svc.zetPost(req.params.id, req.body ?? {}, req.user.name)));
  r.delete('/:id', handle((req) => { svc.remove(req.params.id, req.user.name); }));
  return r;
}
