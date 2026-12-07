// Rustige teller "Versturen" (ronde 6, J17/Q11). Pure functie zonder timers: `vorige` is de vorige uitkomst (of null).
// Alle tijdregels kijken naar hoe lang er al iets wacht zonder voortgang (sinds de wachtrij van 0 naar > 0 ging of, als dat later
// is, sinds de laatste geslaagde verzending), niet alleen naar de laatste verzending: een fix die meteen verstuurd wordt, mag nooit oranje of rood geven.
// Online blijft het "Alles verstuurd" zolang er hoogstens 2 wachten en niets ≥ 30 s wacht; pas als er 15 s aan één stuk meer
// dan 2 wachten, komt het aantal in beeld. Wacht er iets > 3 min terwijl er getrackt wordt: rood (ook offline; de tekst blijft
// dan "… op verbinding"). De tekst wisselt hoogstens één keer per 5 s, behalve bij de overgang van en naar offline.
const MEER_NA = 15000;
const RUST = 5000;
const OUD = 30000;
const FOUT = 180000;

const aantal = (n, opVerbinding) =>
  `${n} ${n === 1 ? 'locatie wacht' : 'locaties wachten'}${opVerbinding ? ' op verbinding' : ''}`;

export function wachtrijStand({ queued = 0, online = true, lastSentAt = null, tracking = true }, nu, vorige) {
  if (vorige && nu < vorige.sinds) vorige = null; // klok teruggezet: oude stand vervalt
  const wachtSinds = queued > 0 ? (vorige?.wachtSinds ?? nu) : null;
  // Een geslaagde verzending telt als voortgang: wacht = tijd sinds max(begin van het wachten, laatste verzending).
  const wacht = wachtSinds == null ? 0 : nu - Math.max(wachtSinds, lastSentAt ?? -Infinity);
  const meerSinds = online && queued > 2 ? (vorige?.meerSinds ?? nu) : null;
  const fout = tracking && wacht > FOUT;
  let kandidaat;
  if (queued === 0) {
    kandidaat = { tekst: 'Alles verstuurd', toestand: 'goed', getal: false };
  } else if (!online) {
    kandidaat = { tekst: aantal(queued, true), toestand: fout ? 'fout' : 'let-op', getal: true };
  } else if (fout) {
    kandidaat = { tekst: aantal(queued, false), toestand: 'fout', getal: true };
  } else if ((meerSinds != null && nu - meerSinds >= MEER_NA) || wacht >= OUD) {
    kandidaat = { tekst: aantal(queued, false), toestand: 'let-op', getal: true };
  } else {
    kandidaat = { tekst: 'Alles verstuurd', toestand: 'goed', getal: false };
  }
  const offlineWissel = vorige && !!vorige.offline !== !online;
  const extra = { meerSinds, wachtSinds, offline: !online };
  if (vorige && !offlineWissel && kandidaat.tekst !== vorige.tekst && nu - vorige.sinds < RUST) {
    return { ...vorige, ...extra };
  }
  const zelfde = vorige && kandidaat.tekst === vorige.tekst && kandidaat.toestand === vorige.toestand;
  return { ...kandidaat, sinds: zelfde ? vorige.sinds : nu, ...extra };
}
