// Ronde 2 Taak 13 (F16, K8): chat van leiding naar leiding en patrouilles. Alleen leiding stuurt; patrouilles lezen.
// Rooms: team:<id> (patrouille), hike:<id> (alle leiding van de actieve hike), leiding:<contactId> (één leiding).
import { HttpError, ARCHIVED_MSG } from './hikeService.js';

export const MAX_TEKST = 500;
export const SOORTEN = ['alle-leiding', 'alle-patrouilles', 'iedereen', 'patrouille', 'leiding'];
const fail = (status, message) => { throw new HttpError(status, message); };

export function createChatService({ repo, realtime, now = Date.now }) {
  /** Eigen leidingcontact uit het token (claim `cid`), alleen als het nog bestaat. */
  const eigenContact = (user) => repo.leidingContactVoor(user);

  const hikeOf = (hikeId) => {
    const hike = repo.getHike(Number(hikeId));
    if (!hike) fail(404, 'Hike niet gevonden');
    return hike;
  };

  return {
    eigenContact,
    send(hikeId, user, body) {
      const hike = hikeOf(hikeId);
      if (hike.status === 'finished') fail(409, ARCHIVED_MSG);
      if (typeof body?.tekst !== 'string' || !body.tekst.trim()) fail(400, 'Schrijf eerst een bericht.');
      const tekst = body.tekst.trim();
      if (tekst.length > MAX_TEKST) fail(400, `Je bericht is te lang. Gebruik maximaal ${MAX_TEKST} tekens.`);
      const soort = body?.aan?.soort;
      if (!SOORTEN.includes(soort)) fail(400, 'Kies naar wie het bericht gaat.');
      const actief = repo.actieveTeams(hike.id);
      let aanId = null, aanNaam = null;
      if (soort === 'patrouille') {
        const team = actief.find((t) => t.id === Number(body.aan.id));
        if (!team) fail(400, 'Deze patrouille bestaat niet of doet niet mee.');
        aanId = team.id; aanNaam = team.name;
      } else if (soort === 'leiding') {
        const c = repo.leidingContacten(hike.id).find((x) => x.id === Number(body.aan.id));
        if (!c) fail(400, 'Deze leiding is niet (meer) ingelogd.');
        aanId = c.id; aanNaam = c.naam;
      }
      const van = eigenContact(user);
      const vanContactId = van && (van.hikeId == null || van.hikeId === hike.id) ? van.id : null;
      const id = repo.insertMessage({ hikeId: hike.id, vanNaam: user.name ?? van?.naam ?? 'Leiding', vanContactId,
        aanSoort: soort, aanId, aanNaam, tekst, at: now() });
      const msg = repo.getMessage(id);

      // Precies de juiste rooms; de afzender (eigen room) krijgt het ook, voor zijn andere schermen.
      const rooms = new Set();
      if (vanContactId != null) rooms.add(`leiding:${vanContactId}`);
      if (soort === 'alle-leiding' || soort === 'iedereen') rooms.add(`hike:${hike.id}`);
      if (soort === 'alle-patrouilles' || soort === 'iedereen') for (const t of actief) rooms.add(`team:${t.id}`);
      if (soort === 'patrouille') rooms.add(`team:${aanId}`);
      if (soort === 'leiding') rooms.add(`leiding:${aanId}`);
      realtime?.emitBericht?.([...rooms], msg);
      return msg;
    },
    listVoorLeiding(hikeId, user) {
      const hike = hikeOf(hikeId);
      const c = eigenContact(user);
      return repo.messagesVoorLeiding(hike.id, { contactId: c?.id ?? null, naam: user.name ?? '' });
    },
    listVoorTeam: (team) => repo.messagesVoorTeam(team.hikeId, team.id),
    ontvangers(hikeId, user) {
      const hike = hikeOf(hikeId);
      const eigen = eigenContact(user)?.id;
      return {
        patrouilles: repo.actieveTeams(hike.id).map((t) => ({ id: t.id, name: t.name, color: t.color })),
        leiding: repo.leidingContacten(hike.id).filter((c) => c.id !== eigen),
      };
    },
  };
}
