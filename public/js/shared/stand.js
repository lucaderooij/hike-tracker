// Ronde 2 Taak 16 (F18): wedstrijdmodus — checkpointstand "x van y" en zoeken op nummer.
// Puur (geen DOM): gebruikt door de live kaart (leiding/map.js) en het archief (hike.js), getest met node --test.

/** Wedstrijdmodus staat alleen aan bij settings.wedstrijd === true (er is geen hike.mode). */
export const isWedstrijd = (hike) => hike?.settings?.wedstrijd === true;
/** Eindreview: naam van een patrouille in leidingteksten. Wedstrijdmodus: "Patrouille 12"; anders de naam zelf. */
export const weergaveNaam = (team, hike) => (isWedstrijd(hike) ? `Patrouille ${team?.name ?? '?'}` : (team?.name ?? ''));

/**
 * Stand van één checkpoint: y = aantal meedoende (aangezette) teams, x = aantal daarvan met status 'hit'
 * (automatisch of handmatig op gehaald gezet). Overgeslagen (ook goedgekeurd), afgekeurd en open tellen niet.
 * @param teams [{id}] — alleen de aangezette teams (actieveTeams op de server)
 * @param statusOf (teamId) => status van dit checkpoint voor dat team (undefined = nog niet)
 * @returns {{x: number, y: number}}
 */
export function checkpointStand(teams, statusOf) {
  const lijst = teams ?? [];
  let x = 0;
  for (const t of lijst) if (statusOf(t.id) === 'hit') x++;
  return { x, y: lijst.length };
}

/** "12 van 32" */
export const standTekst = ({ x, y }) => `${x} van ${y}`;

/** Zoekterm op wedstrijdnummer: lege term past altijd; anders moet het nummer met de term beginnen ("1" → 1, 10–19, 100…). */
export function pastBijNummer(naam, term) {
  const q = String(term ?? '').trim();
  if (!q) return true;
  return String(naam ?? '').startsWith(q);
}

/** Zoomniveau vanaf waar het volle label "12 van 32" staat; daaronder de compacte vorm "12/32". */
export const VOL_VANAF_ZOOM = 17;
/** Geschatte labelmaat in px (Atkinson Hyperlegible Mono, bospad .ht-cp-stand). */
export function labelMaat(vorm, seq, stand) {
  const nr = String(seq + 1).length;
  if (vorm === 'vol') return { w: 3 + Math.max(24, 8 * nr + 10) + 6 + 8 * standTekst(stand).length + 10, h: 30 };
  return { w: 2 + Math.max(22, 7 * nr + 10) + 4 + 7.5 * `${stand.x}/${stand.y}`.length + 10, h: 28 };
}
/**
 * Ronde 2 Taak 16 (fix 1): vorm per checkpointlabel zodat zichtbare labels nooit over elkaar liggen.
 * items in volgorde van checkpointnummer [{seq, stand, px, py}] (schermpositie). Lagere nummers gaan voor:
 * een label dat een al geplaatst label raakt, wordt een kleine stip ('stip'). Op zoom ≥ VOL_VANAF_ZOOM 'vol', anders 'compact'.
 * @returns string[] ('vol' | 'compact' | 'stip') in dezelfde volgorde
 */
export function kiesVormen(items, zoom, marge = 2) {
  const basis = zoom >= VOL_VANAF_ZOOM ? 'vol' : 'compact';
  const geplaatst = [];
  return items.map((it) => {
    const { w, h } = labelMaat(basis, it.seq, it.stand);
    const b = { l: it.px - w / 2 - marge, r: it.px + w / 2 + marge, t: it.py - h / 2 - marge, o: it.py + h / 2 + marge };
    if (geplaatst.some((g) => b.l < g.r && b.r > g.l && b.t < g.o && b.o > g.t)) return 'stip';
    geplaatst.push(b);
    return basis;
  });
}
