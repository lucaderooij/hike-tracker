// Rustige teller "Nog te versturen" (ronde 6, J17/Q11). Pure functie zonder timers: `vorige` is de vorige uitkomst
// (of null). Online blijft het "Alles verstuurd" zolang er hoogstens 2 wachten en de laatste verzending < 30 s oud is;
// pas als er 15 s aan één stuk meer dan 2 wachten, komt het aantal in beeld. De tekst wisselt hoogstens één keer
// per 5 s, behalve bij de overgang van en naar offline.
const MEER_NA = 15000;
const RUST = 5000;
const OUD = 30000;
const FOUT = 180000;

const aantal = (n, opVerbinding) =>
  `${n} ${n === 1 ? 'locatie wacht' : 'locaties wachten'}${opVerbinding ? ' op verbinding' : ''}`;

export function wachtrijStand({ queued = 0, online = true, lastSentAt = null, tracking = true }, nu, vorige) {
  const age = lastSentAt ? nu - lastSentAt : Infinity;
  const meerSinds = online && queued > 2 ? (vorige?.meerSinds ?? nu) : null;
  let kandidaat;
  if (!online) {
    kandidaat = queued > 0 ? { tekst: aantal(queued, true), toestand: 'let-op', getal: true }
      : { tekst: 'Alles verstuurd', toestand: 'goed', getal: false };
  } else if (tracking && (lastSentAt || queued) && age > FOUT) {
    kandidaat = queued > 0 ? { tekst: aantal(queued, false), toestand: 'fout', getal: true }
      : { tekst: 'Al 3 minuten niets verstuurd', toestand: 'fout', getal: false };
  } else if ((meerSinds != null && nu - meerSinds >= MEER_NA) || (queued > 0 && age >= OUD)) {
    kandidaat = { tekst: aantal(queued, false), toestand: 'let-op', getal: true };
  } else {
    kandidaat = { tekst: 'Alles verstuurd', toestand: 'goed', getal: false };
  }
  const offlineWissel = vorige && !!vorige.offline !== !online;
  if (vorige && !offlineWissel && kandidaat.tekst !== vorige.tekst && nu - vorige.sinds < RUST) {
    return { ...vorige, meerSinds };
  }
  const sinds = vorige && kandidaat.tekst === vorige.tekst && kandidaat.toestand === vorige.toestand ? vorige.sinds : nu;
  return { ...kandidaat, sinds, meerSinds, offline: !online };
}
