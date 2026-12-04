// Uitbreiding Taak 12: routetechniek afgerond (puur, geen DB). Doel: nooit per ongeluk.
// Een checkpoint E met techniqueLabel telt als afgerond als het team E automatisch haalde én vlak daarvóór
// aantoonbaar op de goede lijn zat: de aaneengesloten reeks automatische hits direct vóór de hit op E
// (in tijdsvolgorde, zonder hit op een ander deel van de route ertussen) ligt binnen het venster van de
// laatste `window` kruispunten van die techniek, loopt strikt op in seq en telt minstens `minHits`
// (of alle kruispunten als de techniek korter is dan het venster). Geen tijdslimiet.
// Een handmatige 'hit'-override op E telt altijd (bewuste keuze van leiding).

const byTime = (a, b) => a.at - b.at || (a.id ?? 0) - (b.id ?? 0);

/** @returns {{ seq: number, label: string, at: number }[]} gesorteerd op seq */
export function techniqueCompletions({ hits = [], overrides = [], checkpoints = [], window = 3, minHits = 2 }) {
  const sorted = [...hits].sort(byTime);
  const cps = [...checkpoints].sort((a, b) => a.seq - b.seq);
  const out = [];
  let segStart = cps[0]?.seq ?? 0;
  for (const cp of cps) {
    const E = cp.seq;
    const label = typeof cp.techniqueLabel === 'string' ? cp.techniqueLabel.trim() : '';
    if (!label) continue;
    const segment = cps.filter((c) => c.seq >= segStart && c.seq < E).map((c) => c.seq);
    segStart = E + 1;
    let at = null;
    // Bewust oordeel van leiding: 'missed' op E onderdrukt de markering; 'missed' op een vensterkruispunt telt niet mee.
    const missed = new Set(overrides.filter((o) => o.status === 'missed').map((o) => o.checkpointSeq));
    if (missed.has(E)) continue;
    if (segment.length) {
      const win = new Set(segment.slice(-window).filter((s) => !missed.has(s)));
      const need = segment.length < window ? segment.length : Math.min(minHits, window);
      for (let i = 0; i < sorted.length && at == null; i++) {
        if (sorted[i].checkpointSeq !== E) continue;
        // Aaneengesloten reeks vensterhits direct vóór deze hit op E (achteruit tot de eerste hit buiten het venster).
        const runHits = [];
        for (let j = i - 1; j >= 0 && win.has(sorted[j].checkpointSeq); j--) runHits.unshift(sorted[j]);
        const run = runHits.map((h) => h.checkpointSeq);
        const increasing = run.every((s, k) => k === 0 || s > run[k - 1]);
        // Meerdere hits uit één fix (zelfde at, bv. clusters binnen radiusM) bewijzen geen gelopen lijn.
        const fixes = new Set(runHits.map((h) => h.at)).size;
        if (run.length && increasing && new Set(run).size >= need && fixes >= Math.min(need, 2)) at = sorted[i].at;
      }
    }
    const ov = overrides.find((o) => o.checkpointSeq === E && o.status === 'hit');
    if (at == null && ov) at = ov.at;
    if (at != null) out.push({ seq: E, label, at });
  }
  return out;
}
