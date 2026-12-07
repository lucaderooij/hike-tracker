// Ronde 3 Taak 11 (G13.5): leesbare Nederlandse tekst per actielog-regel voor het archief.
// Puur (geen DOM): gebruikt door hike.js en getest met node --test (test/logTekst.test.js).
import { formatDuration } from '../shared/format.js';

export const CP_LABELS = {
  hit: 'Gehaald', skipped_approved: 'Overgeslagen (goedgekeurd)', skipped_open: 'Overgeslagen (open)',
  rejected: 'Afgekeurd', pending: 'Gemist',
  wacht_op_post: 'Wacht op post', // Ronde 6 Taak 8: telt niet als gehaald tot de verplichte post bezocht is
};
export const CLOCK = { start: 'gestart', pause: 'gepauzeerd', resume: 'hervat', stop: 'gestopt', undo_stop: 'stop teruggedraaid' };
export const signed = (ms) => (ms >= 1000 ? '+' : '') + formatDuration(ms);
const SCAN = { gestart: 'gestart', gefinisht: 'gefinisht', al_gestart: 'liep al', te_vroeg: 'finish te vroeg', niet_gestart: 'nog niet gestart',
  al_gefinisht: 'al gefinisht', finish_via_leiding: 'deze code finisht niet',
  post_pauze: 'pauze bij de post', post_al_pauze: 'stond al op pauze', post_bezocht: 'post gescand', post_niet_gestart: 'post gescand, klok nog niet gestart' };
// Ronde 6 Taak 5/7: redenen van een postpauze en van aan- en afmelden bij een post; leiding met naam ("leiding: Anna").
const POST_REDEN = { gps: 'GPS', qr: 'QR', leiding: 'leiding', weg: 'weggelopen', max: 'maximale tijd', klok: 'klok gestopt' };
export const postReden = (reden, door) => (reden === 'leiding' && door && !/^(post:|gps$|max$|klok$)/.test(door)
  ? `leiding: ${door}` : POST_REDEN[reden] ?? reden ?? '?');
/** Fixronde 1 (J12): "Pauze bij posten: 7 min" (hele minuten, afgerond zoals de CSV); leeg zonder pauze. */
export const pauzeBijPostenTekst = (ms) => (ms > 0 ? `Pauze bij posten: ${Math.round(ms / 60_000)} min` : '');
/** Ronde 6 Taak 7 (J16): regel in het postlogboek, bv. "14:02 Patrouille Uil aangemeld (GPS)". tijd(at) → "14:02". */
// Eindreview I3: een QR-scan duidelijk buiten de post → "(QR, op afstand, ± 400 m)".
export const postBezoekRegel = (b, naam, tijd) =>
  `${tijd(b.at)} ${naam} ${b.soort === 'aan' ? 'aangemeld' : 'afgemeld'} (${postReden(b.reden, b.by)}${b.opAfstandM != null ? `, op afstand, ± ${b.opAfstandM} m` : ''})`;
const patrouilles = (n) => (n === 1 ? '1 patrouille' : `${n ?? '?'} patrouilles`);

/** Leesbare Nederlandse omschrijving van een actielog-regel; teamName(id) geeft de weergavenaam of null. */
export function describeAction(entry, teamName) {
  const d = entry.detail ?? {};
  const tn = () => teamName(d.teamId) ?? 'onbekend team';
  const a = entry.action;
  if (a.startsWith('clock.all.')) return CLOCK[a.slice(10)] ? `Klok alle teams ${CLOCK[a.slice(10)]}` : a;
  if (a.startsWith('clock.')) return CLOCK[a.slice(6)] ? `Klok ${tn()} ${CLOCK[a.slice(6)]}${d.fallback ? ' (geschat)' : ''}${d.via === 'qr' ? ' (QR-scan)' : ''}` : a;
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
    case 'checkpoint.post': return `Checkpoint ${(d.seq ?? 0) + 1} ${d.post ? `is een post${d.instellingen?.naam ? `: ${d.instellingen.naam}` : ''}` : 'is geen post meer'}`;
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
    // Ronde 5 Taak 2: QR-scans.
    case 'scan': return `QR-scan ${d.soort ?? ''} van ${tn()}: ${SCAN[d.resultaat] ?? d.resultaat ?? '?'}${d.melding === 'afstand' ? ' (op afstand)' : ''}`;
    case 'post.pauze': return `${tn()}: Pauze bij post ${d.postNaam ?? '?'} (${postReden(d.reden, entry.actor)})`;
    case 'post.verplicht': return `${tn()}: nog niet bij post ${d.postNaam ?? '?'} gezien (verplichte post)`;
    case 'post.einde': return `${tn()}: Pauze bij post ${d.postNaam ?? '?'} voorbij (${postReden(d.reden, entry.actor)})`;
    case 'qr.nieuw': return 'Nieuwe QR-codes gemaakt (oude codes werken niet meer)';
    // Ronde 5 Taak 6 (P10): voorstellen na de hike.
    // Ronde 5 Taak 8 (I16): "via voorstel goedgekeurd door Naam".
    case 'voorstel.besluit': {
      const door = entry.actor ? ` door ${entry.actor}` : '';
      if (d.besluit === 'akkoord') return `Checkpoint ${(d.seq ?? 0) + 1} voor ${tn()} via voorstel goedgekeurd${door}`;
      return `Voorstel checkpoint ${(d.seq ?? 0) + 1} voor ${tn()} ${d.besluit === 'open' ? 'teruggedraaid' : 'geweigerd'}${door}`;
    }
    case 'voorstel.alles': return `${d.aantal ?? '?'} checkpoints via voorstel goedgekeurd${entry.actor ? ` door ${entry.actor}` : ''} (alles met kans ≥ ${d.drempel ?? 90} %)`;
    case 'voorstel.drempel': return `Drempel voor overnemen op ${d.drempel} % gezet${entry.actor ? ` door ${entry.actor}` : ''}`;
    case 'alert.dismiss': return `Melding van ${tn()} afgehandeld`;
    default: return a;
  }
}
