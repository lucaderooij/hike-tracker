// Ronde 4 Taak 4 (M3): nauwkeurigheidskaart, alleen voor leiding.
import { Router } from 'express';
import { requireRole } from '../auth.js';
import { handle } from './hikes.js';

export function nauwkeurigheidRouter(deps) {
  const r = Router();
  r.use(requireRole('leiding'));
  r.get('/kaart', handle(() => deps.nauwkeurigheidKaart.kaart()));
  return r;
}
