// Ronde 2 Taak 15 (F18, K9): wedstrijdmodus — patrouilles in één keer aanmaken, max. 150, naam = nummer, kleur 'geen'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';

async function withApp(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 1_000_000 };
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const tokens = {};
  const call = async (method, path, body, rol = 'leiding') => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json',
      ...(tokens[rol] ? { authorization: `Bearer ${tokens[rol]}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* */ }
    return { status: r.status, body: json };
  };
  tokens.leiding = (await call('POST', '/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
  const nieuweHike = async (wedstrijd = true) => {
    const id = repo.createHike({ name: 'Wedstrijd', date: '2026-12-05' });
    repo.setRoute(id, [[52.2, 4.9], [52.21, 4.91]], 1500);
    repo.replaceCheckpoints(id, [0, 1, 2].map((seq) => ({ seq, lat: 52.2 + seq / 1000, lon: 4.9, routeDistanceM: seq * 100 })));
    if (wedstrijd) assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { wedstrijd: true } })).status, 200);
    return id;
  };
  try { await fn({ call, repo, clock, tokens, nieuweHike, db }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('wedstrijdmodus aanzetten zet afstand over de weg uit; standaard uit', () => withApp(async ({ call, repo, nieuweHike }) => {
  const gewoon = repo.createHike({ name: 'Gewoon' });
  assert.equal(repo.getHike(gewoon).settings.wedstrijd, false);
  assert.equal(repo.getHike(gewoon).settings.afstandOverWeg, true);
  const id = await nieuweHike();
  assert.equal(repo.getHike(id).settings.afstandOverWeg, false);
  // Leiding mag hem weer aanzetten.
  assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { afstandOverWeg: true } })).status, 200);
  assert.equal(repo.getHike(id).settings.afstandOverWeg, true);
}));

test('64 patrouilles → 64 unieke codes, namen "1"–"64", kleur geen; inloggen met een bulk-code werkt', () => withApp(async ({ call, repo, nieuweHike }) => {
  const id = await nieuweHike();
  const r = await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 64, vanNummer: 1 });
  assert.equal(r.status, 200);
  const teams = repo.listTeams(id);
  assert.equal(teams.length, 64);
  assert.equal(new Set(teams.map((t) => t.code)).size, 64);
  assert.deepEqual(teams.map((t) => t.name).sort((a, b) => a - b), Array.from({ length: 64 }, (_, i) => String(i + 1)));
  assert.ok(teams.every((t) => t.color === 'geen'));
  const login = await call('POST', '/api/auth/team', { code: teams[11].code, name: 'Piet', phone: '0611111111' }, 'geen');
  assert.equal(login.status, 200);
  assert.ok(login.body.token);
}));

test('dubbel nummer weigert alles; daarna aanvullen lukt; meer dan 150 geweigerd', () => withApp(async ({ call, repo, nieuweHike }) => {
  const id = await nieuweHike();
  assert.equal((await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 64, vanNummer: 1 })).status, 200);
  const dub = await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 11, vanNummer: 60 });
  assert.equal(dub.status, 400);
  assert.match(dub.body.error, /Nummer 60 bestaat al/);
  assert.equal(repo.listTeams(id).length, 64); // niets half aangemaakt
  assert.equal((await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 6, vanNummer: 65 })).status, 200);
  assert.equal(repo.listTeams(id).length, 70);
  const teveel = await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 81, vanNummer: 200 });
  assert.equal(teveel.status, 400);
  assert.match(teveel.body.error, /Maximaal 150/);
  assert.equal(repo.listTeams(id).length, 70);
  assert.equal((await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 80, vanNummer: 200 })).status, 200);
  assert.equal(repo.listTeams(id).length, 150);
  const id2 = await nieuweHike();
  assert.equal((await call('POST', `/api/hikes/${id2}/teams/bulk`, { aantal: 151, vanNummer: 1 })).status, 400);
  for (const body of [{ aantal: 0, vanNummer: 1 }, { aantal: 1.5, vanNummer: 1 }, { aantal: '5', vanNummer: 1 },
    { aantal: 5, vanNummer: -1 }, { aantal: 5, vanNummer: 10000 }, { aantal: 5 }]) {
    assert.equal((await call('POST', `/api/hikes/${id2}/teams/bulk`, body)).status, 400, JSON.stringify(body));
  }
  assert.equal(repo.listTeams(id2).length, 0);
}));

test('wedstrijd omzetten met teams of in een actieve hike wordt geweigerd', () => withApp(async ({ call, repo, nieuweHike }) => {
  const id = await nieuweHike();
  assert.equal((await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 2, vanNummer: 1 })).status, 200);
  const r = await call('PATCH', `/api/hikes/${id}`, { settings: { wedstrijd: false } });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /patrouilles worden verwijderd/);
  assert.equal(repo.getHike(id).settings.wedstrijd, true);
  assert.equal(repo.listTeams(id).length, 2);
  // Gelijke waarde meesturen is geen wijziging.
  assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { wedstrijd: true, radiusM: 20 } })).status, 200);
  // Actieve hike (gewone modus): omzetten geweigerd.
  const g = await nieuweHike(false);
  repo.createTeam({ hikeId: g, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  await call('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' }, 'geen');
  assert.equal((await call('POST', `/api/hikes/${g}/activate`)).status, 200);
  assert.equal((await call('PATCH', `/api/hikes/${g}`, { settings: { wedstrijd: true } })).status, 409);
  // Ronde 3 Taak 4: ook met bevestiging blijft een actieve hike 409, en er wordt niets verwijderd.
  assert.equal((await call('PATCH', `/api/hikes/${g}`, { settings: { wedstrijd: true }, verwijderPatrouilles: 1 })).status, 409);
  assert.equal(repo.listTeams(g).length, 1);
  assert.equal((await call('POST', `/api/hikes/${g}/finish`)).status, 200);
  assert.equal((await call('PATCH', `/api/hikes/${g}`, { settings: { wedstrijd: true }, verwijderPatrouilles: 1 })).status, 409);
  assert.equal(repo.listTeams(g).length, 1);
}));

test('Ronde 3 Taak 4 (L3): concept met patrouilles omzetten met verwijderPatrouilles — teams, contacten en tokens weg; andere hike onaangeroerd', () => withApp(async ({ call, repo, tokens, nieuweHike }) => {
  // Gewone modus → aan: 2 teams met aanmelding.
  const g = await nieuweHike(false);
  const ander = await nieuweHike(false);
  for (const [name, color] of [['Rood', 'rood'], ['Blauw', 'blauw']]) assert.equal((await call('POST', `/api/hikes/${g}/teams`, { name, color })).status, 200);
  assert.equal((await call('POST', `/api/hikes/${ander}/teams`, { name: 'Groen', color: 'groen' })).status, 200);
  const [t1] = repo.listTeams(g);
  const login = await call('POST', '/api/auth/team', { code: t1.code, name: 'Piet', phone: '0611111111' }, 'geen');
  assert.equal(login.status, 200);
  tokens.team = login.body.token;
  assert.equal((await call('GET', '/api/patrol/status', undefined, 'team')).status, 403); // concept: wachten, wel ingelogd
  assert.equal(repo.contactsForTeam(t1.id).length, 1);
  const andereCode = repo.listTeams(ander)[0].code;
  await call('POST', '/api/auth/team', { code: andereCode, name: 'Jan', phone: '0622222222' }, 'geen');
  // Zonder bevestiging: 409, niets veranderd.
  const r0 = await call('PATCH', `/api/hikes/${g}`, { settings: { wedstrijd: true } });
  assert.equal(r0.status, 409);
  assert.match(r0.body.error, /2 patrouilles worden verwijderd/);
  assert.equal(repo.listTeams(g).length, 2);
  // Met bevestiging.
  // Ander aantal dan nu (bv. intussen een team toegevoegd) of alleen `true`: 409, niets verwijderd.
  for (const v of [1, 3, true]) {
    const rx = await call('PATCH', `/api/hikes/${g}`, { settings: { wedstrijd: true }, verwijderPatrouilles: v });
    assert.equal(rx.status, 409);
    assert.match(rx.body.error, /Het aantal patrouilles is veranderd\. Laad de pagina opnieuw\./);
  }
  assert.equal(repo.listTeams(g).length, 2);
  const r = await call('PATCH', `/api/hikes/${g}`, { settings: { wedstrijd: true }, verwijderPatrouilles: 2 });
  assert.equal(r.status, 200);
  assert.equal(repo.listTeams(g).length, 0);
  assert.equal(repo.contactsForTeam(t1.id).length, 0);
  assert.equal(repo.getTeam(t1.id) ?? null, null);
  assert.equal(repo.getHike(g).settings.wedstrijd, true);
  assert.equal(repo.getHike(g).settings.afstandOverWeg, false);
  assert.equal((await call('GET', '/api/patrol/status', undefined, 'team')).status, 401);
  const regels = repo.listLog(g).filter((l) => l.action === 'team.delete-all');
  assert.equal(regels.length, 1);
  assert.equal(regels[0].detail.aantal, 2);
  // Andere hike onaangeroerd.
  assert.equal(repo.listTeams(ander).length, 1);
  assert.equal(repo.contactsForTeam(repo.listTeams(ander)[0].id).length, 1);
  // Uitzetten met nummerpatrouilles werkt ook.
  assert.equal((await call('POST', `/api/hikes/${g}/teams/bulk`, { aantal: 12, vanNummer: 1 })).status, 200);
  const r2 = await call('PATCH', `/api/hikes/${g}`, { settings: { wedstrijd: false }, verwijderPatrouilles: 12 });
  assert.equal(r2.status, 200);
  assert.equal(repo.listTeams(g).length, 0);
  assert.equal(repo.getHike(g).settings.wedstrijd, false);
  assert.equal(repo.listLog(g).filter((l) => l.action === 'team.delete-all').at(-1).detail.aantal, 12);
  // Zonder patrouilles: geen bevestiging nodig en geen logregel.
  assert.equal((await call('PATCH', `/api/hikes/${g}`, { settings: { wedstrijd: true } })).status, 200);
  assert.equal(repo.listLog(g).filter((l) => l.action === 'team.delete-all').length, 2);
}));

test('Ronde 3 Taak 4: alles in één transactie — bij een fout wordt niets verwijderd', (t) => withApp(async ({ call, repo, nieuweHike, db }) => {
  const id = await nieuweHike();
  assert.equal((await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 3, vanNummer: 1 })).status, 200);
  // De instelling opslaan faalt (na het verwijderen van de teams in dezelfde transactie).
  db.exec("CREATE TRIGGER boem BEFORE UPDATE ON hikes BEGIN SELECT RAISE(ABORT, 'boem'); END");
  const fout = t.mock.method(console, 'error', () => {});
  const r = await call('PATCH', `/api/hikes/${id}`, { settings: { wedstrijd: false }, verwijderPatrouilles: 3 });
  assert.equal(r.status, 500);
  assert.equal(fout.mock.callCount(), 1);
  db.exec('DROP TRIGGER boem');
  assert.equal(repo.listTeams(id).length, 3);
  assert.equal(repo.getHike(id).settings.wedstrijd, true);
}));

test('gewone POST in wedstrijdmodus 400; bulk buiten wedstrijdmodus 400; kleur blijft verplicht buiten wedstrijdmodus', () => withApp(async ({ call, repo, nieuweHike }) => {
  const id = await nieuweHike();
  const r = await call('POST', `/api/hikes/${id}/teams`, { name: 'X', color: 'rood' });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "Gebruik 'Patrouilles toevoegen' in de wedstrijdmodus");
  const g = await nieuweHike(false);
  assert.equal((await call('POST', `/api/hikes/${g}/teams/bulk`, { aantal: 3, vanNummer: 1 })).status, 400);
  assert.equal((await call('POST', `/api/hikes/${g}/teams`, { name: 'X', color: 'geen' })).status, 400);
  assert.equal(repo.listTeams(g).length, 0);
}));

test('patrouille-token kan niet bulken (403)', () => withApp(async ({ call, repo, tokens, nieuweHike }) => {
  const id = await nieuweHike();
  await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 1, vanNummer: 1 });
  const code = repo.listTeams(id)[0].code;
  tokens.team = (await call('POST', '/api/auth/team', { code, name: 'Piet', phone: '0611111111' }, 'geen')).body.token;
  assert.equal((await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 1, vanNummer: 2 }, 'team')).status, 403);
  assert.equal(repo.listTeams(id).length, 1);
}));

test('Kopie van een wedstrijd-hike: instellingen mee, patrouilles niet', () => withApp(async ({ call, repo, nieuweHike }) => {
  const id = await nieuweHike();
  await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 5, vanNummer: 1 });
  const r = await call('POST', '/api/hikes', { name: 'Kopie', copyFrom: id });
  assert.equal(r.status, 200);
  const kopie = repo.getHike(r.body.id);
  assert.equal(kopie.settings.wedstrijd, true);
  assert.equal(kopie.settings.afstandOverWeg, false);
  assert.equal(repo.listTeams(kopie.id).length, 0);
}));

test('wedstrijd aanzetten in een concept met gewone teams wordt geweigerd', () => withApp(async ({ call, repo, nieuweHike }) => {
  const g = await nieuweHike(false);
  assert.equal((await call('POST', `/api/hikes/${g}/teams`, { name: 'Rood', color: 'rood' })).status, 200);
  const r = await call('PATCH', `/api/hikes/${g}`, { settings: { wedstrijd: true } });
  assert.equal(r.status, 409);
  assert.equal(repo.getHike(g).settings.wedstrijd, false);
  assert.equal(repo.getHike(g).settings.afstandOverWeg, true);
}));

test('hernoemen in wedstrijdmodus: alleen een nummer, genormaliseerd, uniek; bulk vergelijkt numeriek', () => withApp(async ({ call, repo, nieuweHike }) => {
  const id = await nieuweHike();
  await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 3, vanNummer: 1 });
  const [t1, t2] = repo.listTeams(id).sort((a, b) => a.name - b.name);
  assert.equal((await call('PATCH', `/api/teams/${t1.id}`, { name: 'Aap' })).status, 400);
  assert.equal((await call('PATCH', `/api/teams/${t1.id}`, { name: '10000' })).status, 400);
  const dub = await call('PATCH', `/api/teams/${t1.id}`, { name: '02' });
  assert.equal(dub.status, 400);
  assert.match(dub.body.error, /Nummer 2 bestaat al/);
  assert.equal((await call('PATCH', `/api/teams/${t1.id}`, { name: '07' })).status, 200);
  assert.equal(repo.getTeam(t1.id).name, '7');
  assert.equal((await call('PATCH', `/api/teams/${t2.id}`, { name: '2' })).status, 200); // eigen nummer mag
  // Bulk vergelijkt numeriek: 7 bestaat al.
  const b = await call('POST', `/api/hikes/${id}/teams/bulk`, { aantal: 3, vanNummer: 6 });
  assert.equal(b.status, 400);
  assert.match(b.body.error, /Nummer 7 bestaat al/);
  // Gewone modus: vrije naam blijft mogelijk.
  const g = await nieuweHike(false);
  const t = (await call('POST', `/api/hikes/${g}/teams`, { name: 'Rood', color: 'rood' })).body;
  assert.equal((await call('PATCH', `/api/teams/${t.id}`, { name: 'De Vossen' })).status, 200);
}));
