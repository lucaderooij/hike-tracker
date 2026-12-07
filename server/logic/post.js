// Ronde 6 Taak 3 (J1–J4, J11, J15, Q3, Q6): instellingen van een post — standaarden en validatie (pure functies).

export const POST_WAARSCHUWING_VERPLICHT =
  'Bij een verplichte post kan de patrouille alleen via GPS bezocht worden. Zet de QR-code of de postleiding aan.';

export class PostFout extends Error {}
const weiger = (tekst) => { throw new PostFout(tekst); };
const bool = (v, standaard) => (typeof v === 'boolean' ? v : standaard);
const geheel = (v, standaard, min, max, tekst) => {
  if (v === undefined) return standaard;
  if (!Number.isInteger(v) || v < min || v > max) weiger(tekst);
  return v;
};

/**
 * Invoer (deels) → volledige PostInstellingen. Ontbrekende velden krijgen de standaard: pauze uit, alle start- en
 * eind-regels aan, geen maximale pauzetijd, niet verplicht, overal te bedienen. Gooit PostFout met een duidelijke tekst.
 */
export function normaliseerPost(invoer = {}) {
  const i = invoer && typeof invoer === 'object' ? invoer : {};
  let naam = null;
  if (i.naam != null) {
    if (typeof i.naam !== 'string' || i.naam.trim().length > 40) weiger('De naam van de post mag hoogstens 40 tekens zijn');
    naam = i.naam.trim() || null;
  }
  const straalM = geheel(i.straalM, 30, 10, 100, 'De straal van de post moet tussen 10 en 100 meter zijn');
  const maxMin = i.maxMin === null ? null : geheel(i.maxMin, null, 1, 120, 'De maximale pauzetijd moet tussen 1 en 120 minuten zijn');
  const bedienAfstandM = geheel(i.bedienAfstandM, 100, 25, 500, 'De afstand voor bedienen op de post moet tussen 25 en 500 meter zijn');
  const s = i.start ?? {}, e = i.einde ?? {};
  const uit = {
    naam, straalM, pauze: bool(i.pauze, false),
    start: { gps: bool(s.gps, true), qr: bool(s.qr, true), leiding: bool(s.leiding, true) },
    einde: { weglopen: bool(e.weglopen, true), leiding: bool(e.leiding, true) },
    maxMin, verplicht: bool(i.verplicht, false), alleenOpLocatie: bool(i.alleenOpLocatie, false), bedienAfstandM,
  };
  if (uit.pauze && !uit.start.gps && !uit.start.qr && !uit.start.leiding) weiger('Kies minstens één manier waarop de pauze begint');
  return uit;
}

/** Q6 beveiliging 3: waarschuwing (opslaan mag wel) of null. */
export const postWaarschuwing = (p) => (p?.verplicht && !p.start.qr && !p.start.leiding ? POST_WAARSCHUWING_VERPLICHT : null);
