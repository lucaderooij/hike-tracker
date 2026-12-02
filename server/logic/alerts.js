// 5-minutenmelding (pure logica). Referentie = laatste checkpoint-hit, anders klokstart.
// Alleen lopende kloktijd telt (pauzes niet); tijdens pauze geen melding (R9). n = aantal verstreken alert-intervallen
// sinds de referentie; due zodra n groter is dan het al verstuurde aantal.
// De aanroeper geeft finished = klok gestopt || laatste checkpoint gehaald (R4).
import { clockState, runningMsBetween } from './clock.js';

export function alertDue({ clockEvents, lastHitAt, alreadySentForSinceRef = 0, now, alertMinutes, finished }) {
  const { status, startedAt } = clockState(clockEvents, now);
  const refAt = lastHitAt ?? startedAt;
  if (refAt == null) return { due: false, n: 0, refAt: null };
  const n = Math.floor(runningMsBetween(clockEvents, refAt, now) / (alertMinutes * 60000));
  const due = !finished && status === 'running' && n > alreadySentForSinceRef;
  return { due, n, refAt };
}
