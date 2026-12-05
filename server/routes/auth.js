import { Router } from 'express';
import { signToken, safeEqual, setTokenCookie, requireRole, requireActiveTeam, codeFingerprint, DISABLED_MSG } from '../auth.js';
import { normalizePhone } from '../logic/phone.js';

/** Naam + telefoon uit de body; levert { name, phone } of { error }. */
function readContact(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (name.length < 1 || name.length > 60) return { error: 'Vul je naam in' };
  const phone = normalizePhone(body?.phone);
  if (!phone) return { error: 'Vul een geldig telefoonnummer in' };
  return { name, phone };
}

export function authRouter({ repo, config, realtime, now = Date.now }) {
  const r = Router();

  /** Slaat het contact op voor dit team / deze leiding; geeft het contact-id (token-claim `cid`). */
  // Na opslaan: socket `contact` naar de leiding van die hike (Uitbreiding Taak 9).
  const storeContact = (user, { name, phone }) => {
    if (user.role === 'team') {
      const id = repo.upsertContact({ hikeId: user.hikeId, teamId: user.teamId, name, phone });
      const contacts = repo.contactsForTeam(user.teamId).map((c) => ({ name: c.name, phone: c.phone }));
      realtime?.emitContact(user.hikeId, { kind: 'team', teamId: user.teamId, contacts });
      return id;
    }
    const hikeId = repo.getActiveHike()?.id ?? null;
    const id = repo.upsertContact({ hikeId, leidingName: user.name, name, phone });
    const c = repo.contactForLeiding(user.name);
    if (hikeId != null) realtime?.emitContact(hikeId, { kind: 'leiding', name: user.name, contacts: c ? [c] : [] });
    return id;
  };

  const issue = (req, res, payload) => {
    const token = signToken(payload, config.tokenSecret);
    setTokenCookie(req, res, token);
    return token;
  };

  r.post('/team', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const team = code ? repo.getTeamByCode(code) : null;
    if (!team) return res.status(401).json({ error: 'Onbekende teamcode' });
    const hike = repo.getHike(team.hikeId);
    // Ronde 2 Taak 9 (fix): aanmelden mag al bij een concept-hike (zo wordt een patrouille geclaimd vóór het starten).
    if (!hike || (hike.status !== 'active' && hike.status !== 'concept')) return res.status(403).json({ error: 'Deze hike is niet actief' });
    if (team.disabledAt != null) return res.status(403).json({ error: DISABLED_MSG });
    const contact = readContact(req.body);
    if (contact.error) return res.status(400).json({ error: contact.error });
    repo.claimTeam(team.id, now()); // F14: eerste login = geclaimd
    const user = { role: 'team', teamId: team.id, hikeId: hike.id, cf: codeFingerprint(team.code, config.tokenSecret) };
    const token = issue(req, res, { ...user, cid: storeContact(user, contact) });
    res.json({ token, team: { id: team.id, name: team.name, color: team.color }, hike: { id: hike.id, name: hike.name } });
  });

  r.post('/leiding', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!config.leidingCode || !safeEqual(code, config.leidingCode)) {
      return res.status(401).json({ error: 'Onjuiste leidingcode' });
    }
    const contact = readContact(req.body);
    if (contact.error) return res.status(400).json({ error: contact.error });
    const user = { role: 'leiding', name: contact.name };
    const token = issue(req, res, { ...user, cid: storeContact(user, contact) });
    res.json({ token, name: contact.name });
  });

  // Aanvullen voor een al ingelogd toestel (oud token zonder naam/telefoon): nieuw token met `cid`.
  r.post('/contact', requireRole('team', 'leiding'), requireActiveTeam, (req, res) => {
    const contact = readContact(req.body);
    if (contact.error) return res.status(400).json({ error: contact.error });
    const { iat, ...user } = req.user;
    const token = issue(req, res, { ...user, cid: storeContact(user, contact) });
    res.json({ token, contact: { name: contact.name, phone: contact.phone } });
  });

  r.get('/me', requireRole(), requireActiveTeam, (req, res) => {
    const { cid, ...user } = req.user;
    // Alleen het eigen contact (zelfde leidingnaam / zelfde team): contact-id's worden na wissen hergebruikt.
    const c = user.role === 'leiding' ? repo.leidingContactVoor(req.user) : repo.teamContactVoor(req.user);
    res.json({ ...user, contact: c && user.role === 'leiding' ? repo.getContact(c.id) : c });
  });
  return r;
}
