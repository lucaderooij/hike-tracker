// Ronde 2 Taak 1c: status en bijwerken van het lokale wegennet (alleen leiding).
import { Router } from 'express';
import { requireRole } from '../auth.js';

export function osmRouter({ osmLocal }) {
  const r = Router();
  r.use(requireRole('leiding'));
  r.get('/', (req, res) => res.json(osmLocal.status()));
  r.post('/bijwerken', (req, res) => {
    try { res.status(202).json({ job: osmLocal.startUpdate() }); } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.message });
      throw e;
    }
  });
  return r;
}
