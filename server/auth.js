import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const COOKIE_NAME = 'ht_token';

const sign = (body, secret) => createHmac('sha256', secret).update(body).digest('base64url');

export function signToken(payload, secret) {
  const body = Buffer.from(JSON.stringify({ ...payload, iat: Date.now() })).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

export function verifyToken(token, secret) {
  try {
    if (typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const expected = Buffer.from(sign(parts[0], secret));
    const given = Buffer.from(parts[1]);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : null;
  } catch {
    return null;
  }
}

/** Constant-time string comparison (via HMAC digests, so lengths don't leak). */
export function safeEqual(a, b) {
  const h = (s) => createHmac('sha256', 'cmp').update(String(s)).digest();
  return timingSafeEqual(h(a), h(b));
}

export function generateTeamCode() {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k) continue;
    let v = part.slice(i + 1).trim();
    try { v = decodeURIComponent(v); } catch { /* keep raw */ }
    out[k] = v;
  }
  return out;
}

/** Token from `Authorization: Bearer` or the ht_token cookie (works for express req and socket.io handshake). */
export function tokenFromRequest(req) {
  const h = req?.headers ?? {};
  const m = /^Bearer\s+(.+)$/i.exec(h.authorization ?? '');
  if (m) return m[1].trim();
  return parseCookies(h.cookie)[COOKIE_NAME] ?? null;
}

export function userFromRequest(req, secret) {
  return verifyToken(tokenFromRequest(req), secret);
}

export function requireRole(...roles) {
  return (req, res, next) => {
    const user = userFromRequest(req, req.app.locals.deps.config.tokenSecret);
    if (!user) return res.status(401).json({ error: 'Niet ingelogd' });
    if (roles.length && !roles.includes(user.role)) return res.status(403).json({ error: 'Geen toegang' });
    req.user = user;
    next();
  };
}

export function setTokenCookie(req, res, token) {
  const secure = req.secure || String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https';
  res.append('Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`);
}

/** Code-vingerafdruk voor teamtokens (R11): wijzigt de code, dan vervalt het token. */
export function codeFingerprint(code, secret) {
  return createHmac('sha256', secret).update(`code:${code}`).digest('base64url').slice(0, 8);
}

// Ronde 2 Taak 9 (K6): melding bij inloggen met de code van een uitgezette patrouille.
export const DISABLED_MSG = 'Deze patrouille doet niet mee. Vraag de leiding om hem aan te zetten.';
// Ronde 2 Taak 9 (fix): aangemeld bij een concept-hike → patrouillescherm wacht (`wachten: true` in het 403-antwoord).
// Ronde 3 eindreview: patrouillescherm herkent hieraan "hike afgerond".
export const NIET_ACTIEF_MSG = 'Deze hike is niet actief';
export const WACHT_MSG = 'De hike is nog niet begonnen.';

/** Controleert een team-token tegen de actuele DB-stand. Levert {team, hike} of {status, error[, wachten]}. */
export function checkActiveTeam(repo, user, secret) {
  const team = user?.teamId != null ? repo.getTeam(user.teamId) : null;
  if (!team || team.hikeId !== user.hikeId || typeof user.cf !== 'string'
    || !safeEqual(user.cf, codeFingerprint(team.code, secret))) return { status: 401, error: 'Niet ingelogd' };
  const hike = repo.getHike(team.hikeId);
  if (team.disabledAt != null) return { status: 403, error: DISABLED_MSG };
  if (hike?.status === 'concept') return { status: 403, error: WACHT_MSG, wachten: true, team, hike };
  if (!hike || hike.status !== 'active') return { status: 403, error: NIET_ACTIEF_MSG };
  return { team, hike };
}

/** Middleware na requireRole: rol team moet een actief, geldig team zijn. */
export function requireActiveTeam(req, res, next) {
  if (req.user?.role !== 'team') return next();
  const { repo, config } = req.app.locals.deps;
  const r = checkActiveTeam(repo, req.user, config.tokenSecret);
  if (r.error) {
    // Wachten (concept): eigen teamnaam/kleur en hikenaam mee, zodat het wachtscherm die kan tonen.
    return res.status(r.status).json(!r.wachten ? { error: r.error } : { error: r.error, wachten: true,
      team: { id: r.team.id, name: r.team.name, color: r.team.color }, hike: { name: r.hike.name } });
  }
  req.team = r.team; req.hike = r.hike;
  next();
}
