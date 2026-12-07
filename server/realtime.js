// Socket.IO: auth alleen via handshake.auth.token (geen cookie: voorkomt cross-site WebSocket-hijacking); leiding -> room hike:<id>, team -> room team:<id>.
import { verifyToken, checkActiveTeam } from './auth.js';

export function createRealtime(io, { verifyToken: verify = verifyToken, secret, repo } = {}) {
  io.use((socket, next) => {
    const hs = socket.handshake;
    const token = hs.auth?.token;
    const user = verify(token, secret);
    if (!user || (user.role !== 'leiding' && user.role !== 'team')) return next(new Error('Niet ingelogd'));
    if (user.role === 'team') {
      const r = repo ? checkActiveTeam(repo, user, secret) : { error: 'Niet ingelogd' };
      if (r.error) return next(new Error(r.error));
    }
    socket.data.user = user;
    next();
  });
  io.on('connection', (socket) => {
    const user = socket.data.user;
    if (user.role === 'team') { socket.join(`team:${user.teamId}`); return; }
    socket.join('leiding');
    // Ronde 2 Taak 13: eigen room voor berichten aan één leiding (contact uit de token-claim `cid`).
    // Na het invullen van het contactformulier verbindt de client opnieuw met het nieuwe token (shared/api.js).
    const contact = repo?.leidingContactVoor?.(user) ?? null;
    if (contact) socket.join(`leiding:${contact.id}`);
    const active = repo?.getActiveHike();
    if (active) socket.join(`hike:${active.id}`);
    socket.on('join', (msg) => {
      const id = Number(msg?.hikeId);
      if (!Number.isInteger(id) || !repo?.getHike(id)) return;
      for (const room of socket.rooms) if (room.startsWith('hike:')) socket.leave(room);
      socket.join(`hike:${id}`);
    });
  });
  const hikeRoom = (id) => io.to(`hike:${id}`);
  let activeId = repo?.getActiveHike()?.id ?? null;
  return {
    /** Verplaatst alle leiding-sockets naar de room van de (nieuwe) actieve hike; null = alleen verlaten. */
    setActiveHike(id) {
      if (activeId != null && activeId !== id) io.in('leiding').socketsLeave(`hike:${activeId}`);
      if (id != null) io.in('leiding').socketsJoin(`hike:${id}`);
      activeId = id ?? null;
    },
    emitLocation: (hikeId, loc) => hikeRoom(hikeId).emit('location', loc),
    /** Contactgegevens (naam/telefoon): alleen naar de leiding-room van de hike, nooit naar team-rooms. */
    emitContact: (hikeId, payload) => hikeRoom(hikeId).emit('contact', payload),
    emitProgress: (hikeId, p) => hikeRoom(hikeId).emit('progress', p),
    // Uitbreiding Taak 14: gelopen afstand { teamId, distanceM }, alleen naar de leiding (hike-room).
    emitDistance: (hikeId, p) => hikeRoom(hikeId).emit('distance', p),
    emitClock: (hikeId, teamId, clock) => io.to([`hike:${hikeId}`, `team:${teamId}`]).emit('clock', { teamId, clock }),
    // Ronde 5 Taak 2: scan (met melding afstand/te_vroeg) naar de leidingkamer van de hike.
    emitScan: (hikeId, payload) => hikeRoom(hikeId).emit('scan', payload),
    // Ronde 6 Taak 5: postpauze { teamId, checkpointId, postNaam, status, reden, eindigtOm, at, bevestigdOp } naar patrouille en leiding.
    emitPostPauze: (hikeId, teamId, p) => io.to([`hike:${hikeId}`, `team:${teamId}`]).emit('postPauze', p),
    emitPostVerplicht: (_hikeId, teamId, p) => io.to(`team:${teamId}`).emit('postVerplicht', p), // Ronde 6 Taak 8: alleen de patrouille
    emitPostBezoek: (hikeId, b) => io.to(`hike:${hikeId}`).emit('postBezoek', b), // Ronde 6 Taak 7: alleen leiding
    emitAlert: (hikeId, alert) => hikeRoom(hikeId).emit('alert', alert),
    emitAlertDismissed: (hikeId, payload) => hikeRoom(hikeId).emit('alertDismissed', payload),
    // Naar alle leiding-sockets (ook als ze nog in geen enkele hike-room zitten).
    emitHike: (_hikeId, hike) => io.to('leiding').emit('hike', hike),
    // Alleen naar de leiding (hike-room): patrouilles zien geen correcties (spec §6b).
    emitTotals: (hikeId, totals) => hikeRoom(hikeId).emit('totals', totals),
    // Uitbreiding Taak 12: afgeronde routetechniek alleen naar het eigen team ({ seq, label, lat, lon, at }).
    // Ronde 2 Taak 1: voortgang "Kruispunten berekenen" ({ hikeId, state, stap, … }); alleen leiding (ook bij concept-hikes).
    emitCompute: (hikeId, job) => io.to('leiding').emit('compute', { hikeId, ...job }),
    // Ronde 5 Taak 6: stand van de voorstellen { hikeId, stand } na een run of een besluit; alle leiding (de hike is afgerond).
    emitVoorstellen: (hikeId, stand) => io.to('leiding').emit('voorstellen', { hikeId, stand }),
    emitTechnique: (teamId, payload) => io.to(`team:${teamId}`).emit('technique', payload),
    // Ronde 2 Taak 11: gekochte power-up { teamId, soort, strafMin, at }, alleen naar de leiding (hike-room).
    emitPowerup: (hikeId, payload) => hikeRoom(hikeId).emit('powerup', payload),
    // Ronde 2 Taak 10: instelling "Live kaart voor patrouilles" naar de team-rooms van de hike (geen teamgegevens).
    // Ronde 2 Taak 13: chatbericht naar precies de rooms die chatService kiest (team:<id>, hike:<id>, leiding:<contactId>).
    emitBericht: (rooms, msg) => { if (rooms.length) io.to(rooms).emit('bericht', msg); },
    emitPatrolMap: (teamIds, on) => { if (teamIds.length) io.to(teamIds.map((id) => `team:${id}`)).emit('patrolMap', { patrolMap: on }); },
  };
}
