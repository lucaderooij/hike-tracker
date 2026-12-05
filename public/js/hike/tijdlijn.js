// Ronde 2 Taak 7: pure hulpfuncties voor de tijdlijn van het archief (geen DOM; getest met node --test).

/** Afspeelsnelheden; 1× = de oorspronkelijke snelheid (hele hike in ca. 60 s). */
export const SNELHEDEN = [1, 2, 5, 10, 30];

/**
 * Alle punten [lat, lon, ts] met ts ≤ t, plus een tussengelegen punt op t.
 * Vóór het eerste punt: leeg. Op of na het laatste punt: alle punten (zonder extra punt).
 */
export function spoorTot(punten, t) {
  if (!punten.length || t < punten[0][2]) return [];
  if (t >= punten[punten.length - 1][2]) return punten;
  let lo = 0; let hi = punten.length - 1; // punten[lo].ts ≤ t < punten[hi].ts
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (punten[mid][2] <= t) lo = mid; else hi = mid; }
  const uit = punten.slice(0, lo + 1);
  const a = punten[lo]; const b = punten[hi];
  if (a[2] === t) return uit;
  const f = (t - a[2]) / Math.max(1, b[2] - a[2]);
  uit.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, t]);
  return uit;
}

/** Stapgrootte van de schuifbalk in ms: lineair met de snelheid (basis = stap bij 1×). */
export function stapVoor(snelheid, basisMs = 1000) {
  return basisMs * snelheid;
}

/** Afstand in meters (vlakke benadering, ruim genoeg voor een hike). */
const afstandM = (a, b) => {
  const dy = (a[0] - b[0]) * 111320; const dx = (a[1] - b[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180);
  return Math.hypot(dx, dy);
};
const MARGE_M = 50; // extra ruimte bovenop snelheid × tijd
const OP_WEG_M = 50; // een fix binnen deze afstand van zijn padpunt telt als "op het pad" (zoals lastMatchTs op de server)
const VOORUIT_STRAF = 0.1; // m afstand-tot-de-fix per m vooruit langs het pad: bij twijfel de dichtstbijzijnde plek vóóraan

/**
 * Geeft elk punt van het spoor over de weg (zonder tijden) een tijd. Elk GPS-punt [lat, lon, ts] wordt vastgezet op een
 * wegpunt verderop (nooit terug), maar niet verder dan maxSpeedMps × Δt + 50 m langs het pad, met Δt sinds het laatste
 * GPS-punt dat óp het pad lag (≤ 50 m; zoals de server met lastMatchTs). Afsteken door een veld terwijl het pad omloopt
 * laat het bereik dus groeien, zodat het spoor daarna weer inhaalt;
 * binnen die grens wint de kleinste (afstand tot de fix + 0,1 × afstand vooruit), zodat een afwijkende fix niet naar
 * een parallelle terugweg of een latere lus springt. Daartussen wordt de tijd naar afstand verdeeld.
 * @returns {[number, number, number][]}
 */
export function padMetTijden(pad, fixes, { maxSpeedMps = 3 } = {}) {
  if (!pad.length) return [];
  if (!fixes.length) return pad.map((p) => [p[0], p[1], 0]);
  const cum = [0];
  for (let j = 1; j < pad.length; j++) cum.push(cum[j - 1] + afstandM(pad[j - 1], pad[j]));
  const anker = new Array(pad.length).fill(null);
  let j0 = 0; let opPadTs = null;
  for (const f of fixes) {
    // Eerste fix: overal mag (het pad kan later beginnen dan de eerste fix).
    const bereik = opPadTs == null ? Infinity : maxSpeedMps * Math.max(0, f[2] - opPadTs) / 1000 + MARGE_M;
    let best = j0; let bs = Infinity;
    for (let j = j0; j < pad.length && cum[j] - cum[j0] <= bereik; j++) {
      const sc = afstandM(pad[j], f) + VOORUIT_STRAF * (cum[j] - cum[j0]);
      if (sc < bs) { bs = sc; best = j; }
    }
    if (anker[best] == null || f[2] > anker[best]) anker[best] = f[2];
    j0 = best;
    if (opPadTs == null || afstandM(pad[best], f) <= OP_WEG_M) opPadTs = f[2];
  }
  anker[0] ??= fixes[0][2];
  anker[pad.length - 1] = Math.max(anker[pad.length - 1] ?? 0, fixes[fixes.length - 1][2]);
  const uit = pad.map((p) => [p[0], p[1], 0]);
  let vorige = 0;
  for (let j = 1; j < pad.length; j++) {
    if (anker[j] == null) continue;
    const t0 = anker[vorige]; const t1 = Math.max(t0, anker[j]); anker[j] = t1;
    const len = cum[j] - cum[vorige];
    for (let k = vorige; k <= j; k++) uit[k][2] = len > 0 ? Math.round(t0 + ((t1 - t0) * (cum[k] - cum[vorige])) / len) : t0;
    vorige = j;
  }
  uit[0][2] = anker[0];
  return uit;
}

/**
 * Tijden voor een brug (punten zonder tijd) op basis van de plek langs het getimede pad: de brug wordt als geheel
 * uitgelijnd op het pad (kleinste som van afstanden, in dezelfde richting), zodat een brug op de terugweg de tijden van
 * de terugweg krijgt. Daarna krijgt elk brugpunt de tijd van het dichtstbijzijnde padpunt verderop (oplopend).
 */
export function brugMetTijden(brug, padT) {
  if (!brug.length) return [];
  if (!padT.length) return brug.map((q) => [q[0], q[1], 0]);
  const P = padT.length; const n = brug.length;
  const stappen = Math.min(n, 12); // steekproef langs de brug voor de uitlijning
  let k0 = 0; let bs = Infinity;
  for (let k = 0; k < P; k++) {
    let som = 0;
    for (let s = 0; s < stappen; s++) {
      const i = Math.round((s * (n - 1)) / Math.max(1, stappen - 1));
      som += afstandM(brug[i], padT[Math.min(P - 1, k + i)]);
      if (som >= bs) break;
    }
    if (som < bs) { bs = som; k0 = k; }
  }
  const uit = []; let j = k0;
  for (const q of brug) {
    let best = j; let bd = Infinity;
    for (let jj = j; jj < Math.min(P, j + n + 20); jj++) { const d = afstandM(q, padT[jj]); if (d < bd) { bd = d; best = jj; } }
    j = best; uit.push([q[0], q[1], padT[best][2]]);
  }
  return uit;
}
