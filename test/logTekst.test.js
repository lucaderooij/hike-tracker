// Ronde 3 Taak 11 (G13.5): elke actie die de server logt heeft een Nederlandse tekst in het archief.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeAction } from '../public/js/hike/logTekst.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const bestanden = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? bestanden(p) : p.endsWith('.js') ? [p] : [];
});
const lijst = (src, naam) => {
  const m = src.match(new RegExp(`const ${naam} = \\[([^\\]]*)\\]`));
  assert.ok(m, `${naam} niet gevonden`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
};

/** Alle actienamen uit repo.log(hikeId, actor, <actie>, …) in server/; templates worden uitgeklapt. */
function serverActies() {
  const timing = readFileSync(join(root, 'server/services/timingService.js'), 'utf8');
  const tracking = readFileSync(join(root, 'server/services/tracking.js'), 'utf8');
  const uitklap = {
    'clock.all.': lijst(timing, 'ALL_ACTIONS'),
    // teamklok door leiding + automatische klokgebeurtenissen (record('start'|'stop', …) in tracking.js)
    'clock.': [...new Set([...lijst(timing, 'TEAM_ACTIONS'), ...[...tracking.matchAll(/record\('([a-z_]+)'/g)].map((x) => x[1])])],
  };
  const acties = new Set(); let aanroepen = 0;
  for (const f of bestanden(join(root, 'server'))) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/repo\.log\(\s*[^,]+,\s*[^,]+,\s*([^,]+),/g)) {
      aanroepen++;
      const arg = m[1];
      const strings = [...arg.matchAll(/'([^']+)'|`([^`]+)`/g)];
      assert.ok(strings.length, `${f}: actie zonder string: ${arg}`);
      for (const s of strings) {
        if (s[1]) { acties.add(s[1]); continue; }
        const prefix = s[2].split('${')[0];
        assert.ok(uitklap[prefix], `${f}: onbekende actie-template ${s[2]}; voeg uitklap toe in deze test`);
        for (const x of uitklap[prefix]) acties.add(prefix + x);
      }
    }
  }
  assert.ok(aanroepen > 20, `te weinig repo.log-aanroepen gevonden (${aanroepen})`);
  return [...acties].sort();
}

test('elke serveractie heeft een Nederlandse logtekst in het archief', () => {
  const acties = serverActies();
  for (const verwacht of ['team.enable-all', 'team.delete-all', 'clock.all.undo_stop', 'team.bulk']) assert.ok(acties.includes(verwacht), verwacht);
  const naam = () => 'Patrouille 12';
  const zonder = acties.filter((a) => {
    const t = describeAction({ action: a, detail: { teamId: 1 } }, naam);
    return t === a || /[a-z]+[._][a-z]/.test(t.replace(/Patrouille 12/, '')) ;
  });
  assert.deepEqual(zonder, [], `acties zonder leesbare tekst: ${zonder.join(', ')}`);
});

test('onbekende klokactie geeft de ruwe actienaam (wordt dan door de dekkingstest gevangen)', () => {
  assert.equal(describeAction({ action: 'clock.vliegen', detail: { teamId: 1 } }, () => 'Patrouille 12'), 'clock.vliegen');
  assert.equal(describeAction({ action: 'clock.all.vliegen', detail: {} }, () => null), 'clock.all.vliegen');
});

test('voorbeeldteksten', () => {
  const naam = () => 'Patrouille 12';
  assert.equal(describeAction({ action: 'team.enable-all', detail: { teamIds: Array.from({ length: 12 }, (_, i) => i) } }, naam), 'Alle patrouilles aangezet (12)');
  assert.equal(describeAction({ action: 'team.disable', detail: { teamId: 3 } }, naam), 'Patrouille 12 uitgezet');
  assert.equal(describeAction({ action: 'team.bulk', detail: { aantal: 20, vanNummer: 1 } }, naam), '20 patrouilles toegevoegd vanaf nummer 1');
  assert.equal(describeAction({ action: 'activate', detail: { disabledTeams: 3 } }, naam), 'Hike geactiveerd (3 patrouilles niet aangemeld, uitgezet)');
  assert.equal(describeAction({ action: 'clock.all.undo_stop', detail: {} }, naam), 'Klok alle teams stop teruggedraaid');
  assert.equal(describeAction({ action: 'checkpoint.technique', detail: { seq: 2, label: 'Kompas' } }, naam), 'Routetechniek bij checkpoint 3 gezet: Kompas');
});
