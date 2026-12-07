// Ronde 4 Taak 2 (H2, H12, M2): telefooncheck voor patrouille én leiding.
// Batterijbesparing rechtstreeks uitlezen kan niet vanuit een webapp (zie DECISIONS.md); we gebruiken aanwijzingen:
// batterijniveau (Battery API, alleen Android/Chrome), ± 30 beelden/s op een iPhone, en trage GPS-updates.
// De pure functies zijn DOM-loos (test/telefoonCheck.test.js); startTelefoonCheck is de enige browserkoppeling.

export const TRAAG_VENSTER_MS = 3 * 60000;
const TRAAG_AFSTAND_M = 100;
const TRAAG_MAX_ACC_M = 50; // fixes die zelf onnauwkeuriger zijn tellen niet mee
const TRAAG_MEDIAAN_MS = 15000;
const FPS_VENSTER_MS = 2000;
const FPS_STEEKPROEF_MS = 45000; // één venster van 2 s per 45 s (geen doorlopende rAF-lus: scheelt batterij)
const CONTROLE_MS = 5000;

/** true als het niveau ≤ 20 % is en de telefoon niet aan het laden is. */
export function batterijLaag(b) {
  return typeof b?.level === 'number' && b.level <= 0.2 && !b.charging;
}

/** Vermoeden pas na twee vensters op rij met 25–35 beelden/s (een drukke kaart zakt soms even naar ± 30). */
export function energieUitVensters(vensters, isIos) {
  const [a, b] = (vensters ?? []).slice(-2);
  return (vensters ?? []).length >= 2 && vermoedEnergieModus({ fps: a, isIos }) && vermoedEnergieModus({ fps: b, isIos });
}

/** iPhone en 25–35 beelden/s (energiebesparingsmodus beperkt Safari tot ± 30). Alleen een vermoeden. */
export function vermoedEnergieModus({ fps, isIos } = {}) {
  return !!isIos && typeof fps === 'number' && fps >= 25 && fps <= 35;
}

function afstandM(a, b) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const SPRONG_M = 50;
/**
 * Losse uitschieters weghalen. Een punt is een uitschieter als het > 50 m van beide buren ligt terwijl die buren dichter
 * bij elkaar liggen dan de helft daarvan (heen-en-terug-sprong). Oudste en nieuwste punt gaan op snelheid (afstand ÷ tijd),
 * zodat onregelmatige gaten geen echt looppunt weggooien: het oudste punt is een uitschieter als het > 50 m van de twee
 * volgende ligt en de gemiddelde snelheid van punt 2 tot het nieuwste punt < de helft is van de snelheid van punt 1 naar 2.
 * Het nieuwste punt wacht op het volgende als zijn stap > 50 m is en sneller dan 2× de gemiddelde snelheid ervoor + 0,5 m/s.
 */
function zonderUitschieters(p) {
  const uit = new Set();
  const spike = (i, a, b) => {
    const da = afstandM(p[i], p[a]), db = afstandM(p[i], p[b]);
    return da > SPRONG_M && db > SPRONG_M && afstandM(p[a], p[b]) < Math.min(da, db) / 2;
  };
  // Oudste punt: op snelheid (niet op afstand), zodat een lang gat gevolgd door een kort gat geen loopt-punt weggooit.
  const v = (a, b) => afstandM(p[a], p[b]) / Math.max(1, (p[b].ts - p[a].ts) / 1000);
  if (p.length >= 3 && afstandM(p[0], p[1]) > SPRONG_M && afstandM(p[0], p[2]) > SPRONG_M && v(1, p.length - 1) < v(0, 1) / 2) uit.add(0);
  for (let i = 1; i < p.length - 1; i++) if (spike(i, i - 1, i + 1)) uit.add(i);
  const rest = p.filter((_, i) => !uit.has(i));
  // Nieuwste punt: ook op snelheid. Weg als de stap > 50 m is en sneller dan 2× de gemiddelde snelheid ervoor + 0,5 m/s.
  if (rest.length >= 2) {
    const vr = (a, b) => afstandM(a, b) / Math.max(1, (b.ts - a.ts) / 1000);
    const [n, vor] = [rest.at(-1), rest.at(-2)];
    const vGem = rest.length >= 3 ? vr(rest[0], vor) : 0;
    if (afstandM(vor, n) > SPRONG_M && vr(vor, n) > 2 * vGem + 0.5) rest.pop();
  }
  return rest;
}

/**
 * GPS komt traag binnen: pagina zichtbaar, in de laatste 3 minuten > 100 m verplaatst (verste punt vanaf het eerste,
 * zodat ruis bij stilstaan niet optelt) en de mediaan tussen updates > 15 s. Stilstaan geeft dus nooit "traag".
 * Eindreview: fixes met accuracy > 50 m tellen niet mee en losse uitschieters gaan eruit (zie zonderUitschieters); daarna
 * telt het verste punt vanaf het eerste overgebleven punt. Eén uitschieter, waar ook in het venster (ook als oudste of
 * nieuwste punt), geeft dus geen melding; twee uitschieters vlak na elkaar kunnen dat wel.
 */
export function gpsTraag(updates, { zichtbaar } = {}) {
  if (!zichtbaar || !updates?.length) return false;
  const laatste = updates.at(-1).ts;
  const venster = updates.filter((u) => u.ts >= laatste - TRAAG_VENSTER_MS);
  if (venster.length < 3) return false;
  const goed = venster.filter((u) => !(u.accuracy > TRAAG_MAX_ACC_M));
  if (goed.length < 3) return false;
  const schoon = zonderUitschieters(goed);
  if (schoon.length < 2) return false;
  const verst = Math.max(...schoon.map((u) => afstandM(schoon[0], u)));
  if (verst <= TRAAG_AFSTAND_M) return false;
  const gaten = venster.slice(1).map((u, i) => u.ts - venster[i].ts).sort((a, b) => a - b);
  const m = gaten.length % 2 ? gaten[(gaten.length - 1) / 2] : (gaten[gaten.length / 2 - 1] + gaten[gaten.length / 2]) / 2;
  return m > TRAAG_MEDIAAN_MS;
}

/** Meldingteksten (B1) voor het eigen scherm; '' = oorzaak weg (melding sluiten). Zelfde tekst voor patrouille en leiding. */
export function meldingTeksten(s = {}) {
  const pct = Math.max(5, Math.round((s.batterijNiveau ?? 0) * 20) * 5); // stappen van 5 % (geen melding per procent), nooit "0 %"
  return {
    batterij: s.batterijLaag ? `Je batterij is bijna leeg (${pct} %). De telefoon gebruikt de GPS dan minder vaak. Laad hem op of zet batterijbesparing uit.` : '',
    energie: s.energieModus ? 'Batterijbesparing staat misschien aan. Dat kan de GPS minder nauwkeurig maken. Zet hem uit als dat kan.' : '',
    traag: s.gpsTraag ? 'Je locatie komt traag binnen. Zet batterijbesparing uit en houd deze pagina open.' : '',
  };
}

/** Telefoonstand van de server (met resterendMs) omzetten naar een lokale vervaltijd (geen klokverschil). */
export function telefoonOntvangen(tel, nu = Date.now()) {
  if (!tel) return null;
  return { batterijLaag: !!tel.batterijLaag, energieModus: !!tel.energieModus, gpsTraag: !!tel.gpsTraag, totMs: nu + (tel.resterendMs ?? 0) };
}

/** Reden voor "Telefoon: let op" bij leiding (B1), of '' als er niets (meer) geldt. */
export function letOpReden(tel, nu = Date.now()) {
  if (!tel || nu >= tel.totMs) return '';
  return [tel.batterijLaag && 'batterij bijna leeg', tel.energieModus && 'batterijbesparing staat misschien aan',
    tel.gpsTraag && 'locatie komt traag binnen'].filter(Boolean).join(', ');
}

/** Checklist vóór "Start tracking" / bij "Deel mijn locatie". */
export const CHECKLIST = ['Zet batterijbesparing uit.', 'Zet locatie op nauwkeurig.', 'Houd deze pagina open en het scherm aan.'];

const isIosApparaat = () => {
  if (globalThis.__fakeIos != null) return !!globalThis.__fakeIos; // testhulp (browsercontrole)
  const n = globalThis.navigator ?? {};
  return /iPad|iPhone|iPod/.test(n.userAgent ?? '') || (n.platform === 'MacIntel' && n.maxTouchPoints > 1);
};
const zichtbaarNu = () => globalThis.document?.visibilityState !== 'hidden';

/**
 * Gedeelde browserkoppeling. Leest de Battery API (als die er is), meet de fps alleen terwijl de pagina zichtbaar is,
 * en krijgt GPS-updates via bijUpdate(pos) met pos = { lat, lon, ts?, accuracy? }. onWijziging(stand) bij elke verandering.
 */
export function startTelefoonCheck({ onWijziging = () => {} } = {}) {
  const isIos = isIosApparaat();
  let batterij = null, vensters = [], updates = [], gestopt = false, raf = null, frames = 0, vensterStart = 0;
  let vorige = '';
  const stand = () => ({
    batterijLaag: batterijLaag(batterij),
    batterijNiveau: batterij?.level ?? null,
    energieModus: energieUitVensters(vensters, isIos),
    gpsTraag: gpsTraag(updates, { zichtbaar: zichtbaarNu() }),
  });
  const controleer = () => {
    if (gestopt) return;
    const s = stand();
    const k = JSON.stringify(s);
    if (k === vorige) return;
    vorige = k;
    try { onWijziging(s); } catch { /* negeren */ }
  };

  // Battery API: alleen Chrome/Android; zonder API (iPhone) gewoon overslaan.
  const leesBatterij = (b) => { batterij = { level: b.level, charging: b.charging }; controleer(); };
  let batObj = null;
  const opBatterij = () => batObj && leesBatterij(batObj);
  try {
    const p = globalThis.navigator?.getBattery?.();
    p?.then?.((b) => {
      if (gestopt || !b) return;
      batObj = b; leesBatterij(b);
      b.addEventListener?.('levelchange', opBatterij); b.addEventListener?.('chargingchange', opBatterij);
    }).catch?.(() => {});
  } catch { /* geen Battery API */ }

  // fps: alleen op een iPhone, als korte steekproef (één venster van 2 s per 45 s en direct na zichtbaar worden),
  // alleen terwijl de pagina zichtbaar is. Op andere telefoons loopt er nooit een rAF-lus.
  let steekTimer = null;
  const meetVenster = () => {
    if (gestopt || raf != null || !globalThis.requestAnimationFrame || !zichtbaarNu()) return;
    let frames = 0, begin = 0;
    const tel = (t) => {
      if (gestopt) return;
      if (!begin) begin = t;
      frames++;
      if (t - begin >= FPS_VENSTER_MS) {
        raf = null;
        const fps = globalThis.__fakeFps ?? (frames - 1) * 1000 / (t - begin); // testhulp __fakeFps (browsercontrole)
        vensters = [...vensters, fps].slice(-2);
        controleer(); return;
      }
      raf = requestAnimationFrame(tel);
    };
    raf = requestAnimationFrame(tel);
  };
  const stopFps = () => { if (raf != null) cancelAnimationFrame(raf); raf = null; };
  // Achtergrond: fps-meting stoppen en de GPS-geschiedenis wissen, zodat gaten van de achtergrond niet als "traag" tellen.
  const opZichtbaar = () => {
    if (zichtbaarNu()) { if (isIos) meetVenster(); } else { stopFps(); vensters = []; updates = []; }
    controleer();
  };
  globalThis.document?.addEventListener('visibilitychange', opZichtbaar);
  if (isIos) { meetVenster(); steekTimer = setInterval(meetVenster, FPS_STEEKPROEF_MS); }
  const timer = setInterval(controleer, CONTROLE_MS);

  return {
    bijUpdate(pos) {
      if (gestopt || pos?.lat == null || !zichtbaarNu()) return;
      const ts = pos.ts ?? Date.now();
      if (updates.length && ts <= updates.at(-1).ts) return;
      updates.push({ ts, lat: pos.lat, lon: pos.lon, accuracy: pos.accuracy });
      updates = updates.filter((u) => u.ts >= ts - TRAAG_VENSTER_MS);
      controleer();
    },
    stand,
    stop() {
      gestopt = true; stopFps(); clearInterval(timer); clearInterval(steekTimer);
      globalThis.document?.removeEventListener('visibilitychange', opZichtbaar);
      batObj?.removeEventListener?.('levelchange', opBatterij); batObj?.removeEventListener?.('chargingchange', opBatterij);
    },
  };
}

/** Korte checklist (patrouille vóór "Start tracking", leiding bij "Deel mijn locatie"); onDicht na tik op Sluiten. */
export function bouwChecklist({ onDicht } = {}) {
  const box = document.createElement('section');
  box.className = 'ht-kaart telefoon-checklist';
  box.setAttribute('aria-labelledby', 'telefoon-checklist-titel');
  const h = document.createElement('h2'); h.id = 'telefoon-checklist-titel'; h.className = 'telefoon-checklist__titel';
  h.textContent = 'Voor een goede GPS';
  const ul = document.createElement('ul'); ul.className = 'telefoon-checklist__lijst';
  for (const r of CHECKLIST) { const li = document.createElement('li'); li.textContent = r; ul.append(li); }
  const dicht = document.createElement('button'); dicht.type = 'button'; dicht.className = 'ht-btn ht-btn--secundair telefoon-checklist__dicht';
  dicht.textContent = 'Sluiten';
  dicht.addEventListener('click', () => { box.remove(); onDicht?.(); });
  box.append(h, ul, dicht);
  return box;
}
