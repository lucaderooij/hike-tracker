#!/usr/bin/env node
// Ronde 4 Taak 11: per-omgevingtabel (gemist % / vals per 100) voor varianten die in geen rapport per omgeving staan.
// Leest de ruwe bank-uitvoer van een eerdere taak; draait de bank niet opnieuw.
//   node scripts/onderzoek/eindtabel.js <vol.json> --varianten a,b,c [--afleiden] [--unie "uit+hmm+gang+offroad live60"]
// --afleiden: varianten van taak 9 afleiden uit de opgeslagen hits (cK−/cK+/a+; zie achteraf-rapport.js).
// --unie "A+B": extra variant "A ∪ B" = hits van A en B samen (zoals de aanvulling in taak 8). Het eerste '+' scheidt A en B.
import { readFileSync } from 'node:fs';
import { kruistabel } from './hmm-rapport.js';
import { afleiden } from './achteraf-rapport.js';

/** Voegt per run de variant "A ∪ B" toe: hits van A en B samen (zelfde fixes en grondwaarheid). */
export function unie(res, a, b) {
  const naam = `${a} ∪ ${b}`;
  for (const r of res) r.v[naam] = { ...r.v[b], hits: [...new Set([...r.v[a].hits, ...r.v[b].hits])], alleenRef: 0 };
  return naam;
}

/** Tabel per omgeving (rijen) × variant (kolommen), met "gemist % / vals per 100". */
export function perOmgeving(res, namen) {
  return kruistabel(res, namen, (r) => r.gebied, 'omgeving');
}

if (process.argv[1]?.endsWith('eindtabel.js')) {
  const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
  const res = JSON.parse(readFileSync(process.argv[2], 'utf8')).resultaten;
  if (process.argv.includes('--afleiden')) afleiden(res);
  const namen = (arg('varianten') ?? 'uit').split(',');
  const u = arg('unie');
  if (u) { const i = u.indexOf('+'); namen.push(unie(res, u.slice(0, i), u.slice(i + 1))); }
  console.log(perOmgeving(res, namen));
}
