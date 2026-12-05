// Ronde 2 Taak 8 (F19, K8): persoonsgegevens van een hike wissen zodra hij gearchiveerd (afgerond) is.
// Eén plek, gebruikt door "afronden" (repo.wisPersoonsgegevens) en door de opstartmigratie (al afgeronde hikes).
// Taak 13: ook de chatberichten (`messages`) van de hike worden hier gewist.

/**
 * Wist chatberichten en contacten (namen + telefoonnummers) van teams en leiding van deze hike en haalt de leidingnaam
 * van de leidinglocaties weg (de locaties zelf blijven: aantallen fixes ongewijzigd).
 * `metLosseLeiding`: ook leidingcontacten zonder hike (ingelogd vóór het activeren) — alleen bij afronden,
 * want er is maar één actieve hike; de opstartmigratie laat die staan (ze kunnen bij de lopende hike horen).
 */
export function wisPersoonsgegevens(db, hikeId, { metLosseLeiding = false } = {}) {
  db.prepare('DELETE FROM messages WHERE hike_id = ?').run(hikeId);
  db.prepare(`DELETE FROM contacts WHERE hike_id = ? OR team_id IN (SELECT id FROM teams WHERE hike_id = ?)`).run(hikeId, hikeId);
  if (metLosseLeiding) db.prepare('DELETE FROM contacts WHERE team_id IS NULL AND hike_id IS NULL').run();
  db.prepare('UPDATE fixes SET leiding_name = NULL WHERE hike_id = ? AND team_id IS NULL AND leiding_name IS NOT NULL').run(hikeId);
}

/** Migratiestap: persoonsgegevens van alle al afgeronde hikes wissen (idempotent). */
export function wisPersoonsgegevensAfgerond(db) {
  for (const { id } of db.prepare("SELECT id FROM hikes WHERE status = 'finished'").all()) wisPersoonsgegevens(db, id);
}
