// Ronde 3 Taak 11 (G13.5): leesbare Nederlandse tekst per actielog-regel voor het archief.
// Puur (geen DOM): gebruikt door hike.js en getest met node --test (test/logTekst.test.js).
import { formatDuration } from '../shared/format.js';

export const CP_LABELS = {
  hit: 'Gehaald', skipped_approved: 'Overgeslagen (goedgekeurd)', skipped_open: 'Overgeslagen (open)',
  rejected: 'Afgekeurd', pending: 'Gemist',
};
export const CLOCK = { start: 'gestart', pause: 'gepauzeerd', resume: 'hervat', stop: 'gestopt', undo_stop: 'stop teruggedraaid' };
export const signed = (ms) => (ms >= 1000 ? '+' : '') + formatDuration(ms);
const patrouilles = (n) => (n === 1 ? '1 patrouille' : `${n ?? '?'} patrouilles`);

/** Leesbare Nederlandse omschrijving van een actielog-regel; teamName(id) geeft de weergavenaam of null. */
export function describeAction(entry, teamName) {
  const d = entry.detail ?? {};
  const tn = () => teamName(d.teamId) ?? 'onbekend team';
  const a = entry.action;
  if (a.startsWith('clock.all.')) return CLOCK[a.slice(10)] ? `Klok alle teams ${CLOCK[a.slice(10)]}` : a;
  if (a.startsWith('clock.')) return CLOCK[a.slice(6)] ? `Klok ${tn()} ${CLOCK[a.slice(6)]}${d.fallback ? ' (geschat)' : ''}` : a;
  switch (a) {
    case 'hike.create': return `Hike aangemaakt${d.copyFrom ? ' (kopie)' : ''}`;
    case 'hike.update': return 'Hike-gegevens gewijzigd';
    case 'activate': return `Hike geactiveerd${d.disabledTeams ? ` (${patrouilles(d.disabledTeams)} niet aangemeld, uitgezet)` : ''}`;
    case 'finish': return 'Hike afgerond';
    case 'reopen': return 'Hike heropend';
    case 'route.upload': return 'Route geüpload';
    case 'checkpoints.compute': return `Checkpoints berekend (${d.count ?? '?'})`;
    case 'checkpoint.add': return 'Checkpoint toegevoegd';
    case 'checkpoint.move': return 'Checkpoint verplaatst';
    case 'checkpoint.delete': return `Checkpoint ${d.seq != null ? `${d.seq + 1} ` : ''}verwijderd`;
    case 'checkpoint.technique': return `Routetechniek bij checkpoint ${(d.seq ?? 0) + 1} ${d.label ? `gezet: ${d.label}` : 'weggehaald'}`;
    case 'team.create': return `Team ${d.name ?? ''} aangemaakt`;
    case 'team.bulk': return `${patrouilles(d.aantal)} toegevoegd${d.vanNummer != null ? ` vanaf nummer ${d.vanNummer}` : ''}`;
    case 'team.update': return `Team hernoemd naar ${d.name ?? ''}`;
    case 'team.delete': return `Team ${d.name ?? ''} verwijderd`;
    case 'team.delete-all': return `Alle patrouilles verwijderd (${d.aantal ?? '?'}) bij omzetten van de wedstrijdmodus`;
    // Uitgezette teams staan niet in de archieflijst: dan zonder naam.
    case 'team.enable': return `${teamName(d.teamId) ?? 'Een team'} aangezet`;
    case 'team.disable': return `${teamName(d.teamId) ?? 'Een team'} uitgezet`;
    case 'team.enable-all': return `Alle patrouilles aangezet (${d.teamIds?.length ?? '?'})`;
    case 'team.new-code': return `Nieuwe code voor ${tn()}`;
    case 'correction.add': return `Correctie ${signed(d.deltaMs ?? 0)} voor ${tn()}${d.reason ? `: ${d.reason}` : ''}`;
    case 'correction.delete': return `Correctie ${signed(d.deltaMs ?? 0)} voor ${tn()} verwijderd`;
    case 'override.set': return `Checkpoint ${(d.seq ?? 0) + 1} voor ${tn()}: ${d.status ? CP_LABELS[d.status] ?? d.status : 'automatisch (override verwijderd)'}`;
    case 'alert.dismiss': return `Melding van ${tn()} afgehandeld`;
    default: return a;
  }
}
