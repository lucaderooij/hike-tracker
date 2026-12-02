import { Router } from 'express';
import { requireRole } from '../auth.js';
import { createHikeService, HttpError } from '../services/hikeService.js';

/** Wraps a sync handler: HttpError -> {error} with its status. */
export const handle = (fn) => (req, res, next) => {
  try {
    const out = fn(req, res);
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    next(e);
  }
};

export function hikesRouter(deps) {
  const svc = createHikeService(deps);
  const r = Router();
  r.use(requireRole('leiding'));
  const who = (req) => req.user.name;

  r.get('/', handle(() => svc.list()));
  r.post('/', handle((req) => ({ id: svc.create(req.body ?? {}, who(req)) })));
  r.get('/:id', handle((req) => svc.detail(req.params.id)));
  r.patch('/:id', handle((req) => { svc.update(req.params.id, req.body ?? {}, who(req)); }));
  r.post('/:id/activate', handle((req) => { svc.activate(req.params.id, who(req)); }));
  r.post('/:id/finish', handle((req) => { svc.finish(req.params.id, who(req)); }));
  r.post('/:id/reopen', handle((req) => { svc.reopen(req.params.id, who(req)); }));
  r.delete('/:id', handle((req) => { svc.remove(req.params.id, who(req)); }));
  r.post('/:id/teams', handle((req) => svc.createTeam(req.params.id, req.body ?? {}, who(req))));
  return r;
}
