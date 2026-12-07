// Patrouilleklok (pure logica): not_started → running ⇄ paused → finished.
// elapsed = som van de lopende intervallen.
//
// Hervat na Stop: een 'resume' vanuit finished draait de stop terug. De klok loopt
// daarna verder alsof de stop nooit gebeurd is: de tijd tussen stop en resume telt
// WEL mee als lopende tijd (bevestigd door de gebruiker) — mits de stop vanuit running
// werd gegeven. R8: een stop die vanuit paused werd gegeven gedraagt zich bij Hervat
// "alsof nooit gestopt": de hele pauze inclusief het gat stop..resume telt als pauze.
//
// Foutteksten: 'Klok is al gestart' voor start in elke andere toestand dan not_started
// (ook running), 'Klok loopt al' voor resume terwijl de klok loopt.

const ERR_NOT_STARTED = 'Klok is nog niet gestart';

function sorted(events) {
  return events.map((e, i) => [e, i]).sort((a, b) => a[0].at - b[0].at || a[1] - b[1]).map(([e]) => e);
}

function transitionError(status, type) {
  switch (type) {
    case 'start':
      return status === 'not_started' ? null : 'Klok is al gestart';
    case 'pause':
      if (status === 'running') return null;
      return status === 'not_started' ? ERR_NOT_STARTED : status === 'paused' ? 'Klok is al gepauzeerd' : 'Klok is al gestopt';
    case 'resume':
      if (status === 'paused' || status === 'finished') return null;
      return status === 'not_started' ? ERR_NOT_STARTED : 'Klok loopt al';
    case 'stop':
      if (status === 'running' || status === 'paused') return null;
      return status === 'not_started' ? ERR_NOT_STARTED : 'Klok is al gestopt';
    default:
      return 'Onbekende klokactie';
  }
}

// Loopt de events af (gesorteerd, ongeldige overgangen genegeerd) en levert
// lopende- en pauze-intervallen; een open interval heeft end = null.
function replay(events) {
  let status = 'not_started', startedAt = null, finishedAt = null, mark = null, stopFrom = null, startedBy = null, stoppedBy = null;
  const running = [], paused = [];
  for (const e of sorted(events)) {
    if (transitionError(status, e.type)) continue;
    if (e.type === 'start') { startedAt = e.at; startedBy = e.by ?? null; mark = e.at; status = 'running'; }
    else if (e.type === 'pause') { running.push([mark, e.at]); mark = e.at; status = 'paused'; }
    else if (e.type === 'stop') {
      (status === 'running' ? running : paused).push([mark, e.at]);
      stopFrom = status; finishedAt = e.at; stoppedBy = e.by ?? null; status = 'finished';
    } else if (e.type === 'resume') {
      if (status === 'paused') paused.push([mark, e.at]);
      // Hervat na Stop vanuit running: lopen vanaf het stopmoment (gat telt mee).
      // Hervat na Stop vanuit paused (R8): het gat stop..resume telt als pauze.
      if (status === 'finished' && stopFrom === 'paused') paused.push([finishedAt, e.at]);
      mark = status === 'finished' && stopFrom === 'running' ? finishedAt : e.at;
      finishedAt = null; stoppedBy = null; status = 'running';
    }
  }
  if (status === 'running') running.push([mark, null]);
  if (status === 'paused') paused.push([mark, null]);
  return { status, startedAt, finishedAt, running, paused, startedBy, stoppedBy };
}

const sum = (ivs, now) => ivs.reduce((t, [a, b]) => t + Math.max(0, (b ?? now) - a), 0);

export function clockState(events, now) {
  const r = replay(events);
  return { status: r.status, elapsedMs: sum(r.running, now), pausedMs: sum(r.paused, now), startedAt: r.startedAt, finishedAt: r.finishedAt,
    // Ronde 5 Taak 3: klokbron voor de leiding ('auto' = GPS, 'qr' = QR-scan, anders de naam van de leiding).
    startedBy: r.startedBy, stoppedBy: r.stoppedBy };
}

export function canApply(events, type) {
  const error = transitionError(replay(events).status, type);
  return error ? { ok: false, error } : { ok: true };
}

export function runningMsBetween(events, from, to) {
  return replay(events).running.reduce((t, [a, b]) => t + Math.max(0, Math.min(b ?? to, to) - Math.max(a, from)), 0);
}

export function totalWithCorrections(elapsedMs, corrections) {
  return elapsedMs + corrections.reduce((t, c) => t + c.deltaMs, 0);
}

/**
 * Ronde 3 Taak 9 (G11, L9): is de klok op moment `at` gestopt door leiding (stop met by ≠ 'auto', ook "Stop alle")?
 * Dan telt er niets meer (geen afstrepen, geen automatische start/finish) en krijgt de patrouille een route naar de finish.
 * Events zonder `by` (oud) tellen als handmatig. Alleen events tot en met `at` tellen mee.
 */
export function stoppedByLeiding(events, at) {
  let status = 'not_started', by = null;
  for (const e of sorted(events)) {
    if (e.at > at) break;
    if (transitionError(status, e.type)) continue;
    if (e.type === 'stop') { status = 'finished'; by = e.by ?? null; }
    else if (e.type === 'start' || e.type === 'resume') status = 'running';
    else if (e.type === 'pause') status = 'paused';
  }
  return status === 'finished' && by !== 'auto';
}
