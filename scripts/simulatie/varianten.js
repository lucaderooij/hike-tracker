// Ronde 4 Taak 3: varianten voor de simulatiebank. Een variant = instellingen + eventueel een patchset op een KOPIE van server/.
// De echte code blijft onaangeroerd. Latere onderzoekstaken voegen hier alleen een variant toe; de meting en de grondwaarheid
// (run.js, paden.js, ruis.js, netwerk.js) veranderen daarvoor niet.
//
// Vorm: { settings: { … }, patch: { 'logic/adaptief.js': [[zoek, vervang], …], … } | null }
// - zoek is een tekst (letterlijk, alle voorkomens) of { re: 'regex', flags: 'g' }; past een patch niet meer, dan stopt de run.
// - 'nieuw:<pad>' als sleutel maakt een nieuw bestand onder server/ met de vervangtekst als inhoud.
import { readFileSync, writeFileSync, cpSync, rmSync, mkdtempSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { laad } from '../vergelijk-adaptief.js';
import { ROOT } from './omgevingen.js';
import { hoogRisicoSleutels } from '../onderzoek/risicoscore.js';

/** Referentie (M10): productiegedrag = gpsAdaptief uit, met de klokstart-fix (zit in server/). "aan" ter vergelijking. */
export const VARIANTEN = {
  uit: { settings: { gpsAdaptief: false }, patch: null },
  aan: { settings: { gpsAdaptief: true }, patch: null },
};
export const REFERENTIE = 'uit';

/**
 * Ronde 4 Taak 6 (O6.3): "ruimere straal bij risico, voor iedereen gelijk". Hoog-risico-checkpoints (scripts/onderzoek/risicoscore.js,
 * drempels vooraf vastgelegd in DECISIONS) krijgen hitRadiusM = straal + RISICO_EXTRA_M; verder als `uit`. Lui en niet-opsombaar,
 * zodat Object.entries(VARIANTEN) (tests, standaardrun) alleen uit/aan blijft; op naam (--varianten uit,aan,risico) werkt hij wel.
 */
export const RISICO_EXTRA_M = 10;
let risicoDef = null;
Object.defineProperty(VARIANTEN, 'risico', { enumerable: false, get() {
  risicoDef ??= { settings: { gpsAdaptief: false }, patch: {
    'nieuw:logic/risico.js': `export const RISICO = new Set(${JSON.stringify(hoogRisicoSleutels())});\nexport const RISICO_EXTRA_M = ${RISICO_EXTRA_M};\n`,
    'services/tracking.js': [
      ["import { extraStraal, matchTolVoor } from '../logic/adaptief.js';",
        "import { extraStraal, matchTolVoor } from '../logic/adaptief.js';\nimport { RISICO, RISICO_EXTRA_M } from '../logic/risico.js';"],
      ['const v = { key, index, cps: eff };',
        'const v = { key, index, cps: eff.map((c) => (RISICO.has(`${Number(c.lat).toFixed(6)},${Number(c.lon).toFixed(6)}`) ? { ...c, hitRadiusM: (c.hitRadiusM ?? radiusM) + RISICO_EXTRA_M } : c)) };'],
    ] } };
  return risicoDef;
} });

const PREFIX = `simbank-${process.pid}-`;
/** Past de patchset toe op een kopie van server/ in tmp en geeft de modules (zelfde vorm als laad() uit vergelijk-adaptief). */
export async function laadVariant(def, tmp = tmpdir()) {
  if (!def?.patch || !Object.keys(def.patch).length) return laad(null);
  const dir = mkdtempSync(join(tmp, PREFIX));
  cpSync(join(ROOT, 'server'), join(dir, 'server'), { recursive: true });
  cpSync(join(ROOT, 'package.json'), join(dir, 'package.json'));
  for (const [bestand, regels] of Object.entries(def.patch)) {
    if (bestand.startsWith('nieuw:')) {
      const f = join(dir, 'server', bestand.slice(6)); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, regels); continue;
    }
    const f = join(dir, 'server', bestand);
    let src = readFileSync(f, 'utf8');
    for (const [zoek, vervang] of regels) {
      const na = typeof zoek === 'string' ? src.replaceAll(zoek, vervang) : src.replace(new RegExp(zoek.re, zoek.flags ?? 'g'), vervang);
      if (na === src) throw new Error(`patch past niet meer op server/${bestand}: ${JSON.stringify(zoek).slice(0, 80)}`);
      src = na;
    }
    writeFileSync(f, src);
  }
  const imp = (p) => import(pathToFileURL(join(dir, 'server', p)).href);
  const [{ openDb }, { createRepo, DEFAULT_SETTINGS }, { createTracking }, { createAlertLoop }] = await Promise.all([
    imp('db/index.js'), imp('db/repo.js'), imp('services/tracking.js'), imp('services/alertLoop.js')]);
  return { openDb, createRepo, DEFAULT_SETTINGS, createTracking, createAlertLoop };
}
/** Ruimt alle kopieën van dit proces op (werkers delen process.pid). */
export function ruimVariantenOp(tmp = tmpdir()) {
  for (const n of readdirSync(tmp)) if (n.startsWith(PREFIX)) rmSync(join(tmp, n), { recursive: true, force: true });
}
