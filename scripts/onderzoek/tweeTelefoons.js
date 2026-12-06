// Ronde 4 Taak 10 (O10, optie 1): twee telefoons per patrouille. Pure functies; de bankadapter staat in andere-bank.js.
// Parameters vooraf vastgelegd in docs/DECISIONS.md (ronde 4 taak 10).
import { ruisVoor } from '../simulatie/ruis.js';
import { rng } from '../vergelijk-adaptief.js';

export const TWEE = {
  ONENIG_M: 25,      // X: liggen de twee fixes van hetzelfde moment verder uit elkaar, dan vertrouwen we er maar één
  TS_VERSCHUIVING_MS: 1000, // telefoon 2 meet 1 s na telefoon 1 (zelfde verzendmomenten)
  RHO_GEDEELD: 0.5,  // variant 'gedeeld': deel van de fout dat beide telefoons op dezelfde plek delen
  SEED_OFFSET: 1000, // telefoon 2: eigen ruis met seed + 1000
};
/** Paren (telefoon 1 → telefoon 2): gelijk = zelfde klasse; mix = vaste andere klasse (bevat T1+T4 en T3+T5). */
export const MIX = { T1: 'T4', T2: 'T3', T3: 'T5', T4: 'T1', T5: 'T3' };

const M_PER_GRAAD = 111195;
const afstM = (a, b) => {
  const k = M_PER_GRAAD * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot((a.lat - b.lat) * M_PER_GRAAD, (a.lon - b.lon) * k);
};

/**
 * Let op: telefoon 2 krijgt de ware positie van moment t maar ts = t + 1 s (± 1 m verschil bij wandeltempo; bewust zo gelaten).
 * Fixes van telefoon 2 op hetzelfde ware pad (run.tijden), met eigen ruis (seed + SEED_OFFSET) en dezelfde verzendmomenten.
 * rho > 0: fout2 = rho·fout1 + √(1−rho²)·eigen fout (gedeelde fout, bv. dezelfde boomkruin of gevel). fixes1 = fixes van telefoon 1.
 */
export function tweedeTelefoon(D, run, { gebied, padNr, seed, klasse, fixes1, rho = 0 }) {
  const n = ruisVoor({ omgevingSoort: D.kaart.soortOp, telefoonKlasse: klasse, rng: rng('ruis', gebied, padNr, klasse, seed + TWEE.SEED_OFFSET), straatRichting: D.straatRichting });
  const w = Math.sqrt(1 - rho * rho);
  return run.tijden.map((x, i) => {
    const f = n.fout(x.lat, x.lon, x.t);
    let dLat = f.dLat, dLon = f.dLon;
    if (rho > 0) { dLat = rho * (fixes1[i].lat - x.lat) + w * f.dLat; dLon = rho * (fixes1[i].lon - x.lon) + w * f.dLon; }
    const k = M_PER_GRAAD * Math.cos((x.lat * Math.PI) / 180);
    const m = Math.hypot(dLat * M_PER_GRAAD, dLon * k);
    return { lat: x.lat + dLat, lon: x.lon + dLon, accuracy: n.gemeld({ soort: f.soort, m }), ts: fixes1[i].ts + TS_VERSCHUIVING(), rcv: run.rcv[i] };
  });
}
const TS_VERSCHUIVING = () => TWEE.TS_VERSCHUIVING_MS;

/** 'samen': beide sporen op tijd samengevoegd (één patrouille stuurt beide). Deterministisch: bij gelijke ts eerst telefoon 1. */
export function samen(f1, f2) {
  return [...f1.map((f, i) => ({ f, o: 0, i })), ...f2.map((f, i) => ({ f, o: 1, i }))]
    .sort((a, b) => a.f.ts - b.f.ts || a.o - b.o || a.i - b.i).map((x) => x.f);
}

/**
 * 'liegt' (liegende telefoon herkennen): per meetmoment (zelfde index). Eens (afstand ≤ X): beide fixes blijven (zoals samen).
 * Oneens (> X): de fix met de slechtste gemelde nauwkeurigheid valt weg. → { fixes, oneens }
 */
export function liegt(f1, f2, X = TWEE.ONENIG_M) {
  let oneens = 0; const uit = [];
  f1.forEach((a, i) => {
    const b = f2[i]; if (!b) { uit.push(a); return; }
    if (afstM(a, b) > X) { oneens++; uit.push(b.accuracy < a.accuracy ? b : a); } else uit.push(a, b);
  });
  return { fixes: uit, oneens };
}

/**
 * De gefuseerde accuracy neemt onafhankelijke fouten aan; bij gedeelde fout (ρ > 0) is die te zeker.
 * 'gem': eens (≤ X) → gewogen gemiddelde (gewicht 1/accuracy²), accuracy = 1/√(1/a1² + 1/a2²);
 * oneens (> X) → de liegt-regel: de fix met de slechtste gemelde nauwkeurigheid valt weg. ts en rcv van telefoon 1.
 */
export function gemiddeld(f1, f2, X = TWEE.ONENIG_M) {
  let oneens = 0;
  const fixes = f1.map((a, i) => {
    const b = f2[i]; if (!b) return a;
    if (afstM(a, b) > X) { oneens++; const beste = b.accuracy < a.accuracy ? b : a; return { ...beste, ts: a.ts, rcv: a.rcv }; }
    const wa = 1 / Math.max(a.accuracy, 0.1) ** 2, wb = 1 / Math.max(b.accuracy, 0.1) ** 2;
    return { lat: (a.lat * wa + b.lat * wb) / (wa + wb), lon: (a.lon * wa + b.lon * wb) / (wa + wb),
      accuracy: Math.round(10 / Math.sqrt(wa + wb)) / 10, ts: a.ts, rcv: a.rcv };
  });
  return { fixes, oneens };
}
