import { Router } from 'express';
import { signToken, safeEqual, setTokenCookie, requireRole, requireActiveTeam, codeFingerprint } from '../auth.js';

export function authRouter({ repo, config }) {
  const r = Router();

  r.post('/team', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const team = code ? repo.getTeamByCode(code) : null;
    if (!team) return res.status(401).json({ error: 'Onbekende teamcode' });
    const hike = repo.getHike(team.hikeId);
    if (!hike || hike.status !== 'active') return res.status(403).json({ error: 'Deze hike is niet actief' });
    const token = signToken({ role: 'team', teamId: team.id, hikeId: hike.id, cf: codeFingerprint(team.code, config.tokenSecret) }, config.tokenSecret);
    setTokenCookie(req, res, token);
    res.json({ token, team: { id: team.id, name: team.name, color: team.color }, hike: { id: hike.id, name: hike.name } });
  });

  r.post('/leiding', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!config.leidingCode || !safeEqual(code, config.leidingCode)) {
      return res.status(401).json({ error: 'Onjuiste leidingcode' });
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (name.length < 1 || name.length > 40) return res.status(400).json({ error: 'Naam is verplicht' });
    const token = signToken({ role: 'leiding', name }, config.tokenSecret);
    setTokenCookie(req, res, token);
    res.json({ token, name });
  });

  r.get('/me', requireRole(), requireActiveTeam, (req, res) => res.json(req.user));
  return r;
}
