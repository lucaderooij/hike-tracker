# Beslissingenlog

Beslissingen die Claude zelfstandig nam tijdens de development (de gebruiker was niet bereikbaar).
Per beslissing: datum/tijd · taak · beslissing · reden · verworpen alternatief · terugdraaien.

| Datum/tijd | Taak | Beslissing | Reden | Verworpen alternatief | Terugdraaien |
|---|---|---|---|---|---|
| 2026-12-02 | alle | Werk direct op `main`, commit + push na elke taak | Expliciete werkafspraak in CLAUDE.md/HANDOVER | Feature-branch + PR | n.v.t. (geschiedenis blijft lineair) |
| 2026-12-02 | 1, 9 | Task 1 start de app zonder database (`db: null`); Task 9 past `server/index.js` aan om `openDb(DATA_DIR/hike-tracker.db)` te openen | Database bestaat pas vanaf Task 9 | Database al in Task 1 | n.v.t. |
| 2026-12-02 | 4, 12 | `fetchOverpass` wordt in `index.js` gebonden aan `OVERPASS_URL` met automatische terugval op `overpass.kumi.systems` | HANDOVER noemt die endpoint als alternatief bij storingen | Alleen één endpoint | terugval-regel in `server/index.js` weghalen |
| 2026-12-02 | 8, 15 | Meldingen stoppen ook zodra het team het laatste checkpoint gehaald heeft (niet alleen bij gefinishte klok) | Spec §6: "Stopt als team het laatste checkpoint heeft gehaald" | Alleen klokstatus gebruiken | voorwaarde in alertLoop weghalen |
| 2026-12-02 | 11 | Instellingen worden gevalideerd: afstreepstraal 5–50 m, meldingsdrempel 1–60 min, vooruitkijkvenster 1–50, samenvoegafstand 0–50 m | Spec noemt alleen 5–50 m; ontwikkeltest gebruikt `alertMinutes: 1` | Alleen straal valideren | grenzen in hikeService aanpassen |
| 2026-12-02 | 17, 20 | Simulator-optie `--skip` heeft altijd de vorm `team:a-b` (ook in Task 20) | Plan gebruikte beide vormen | Beide vormen ondersteunen | n.v.t. |
| 2026-12-02 | 18 | Lokale browservalidatie op poort 3001 i.p.v. 3000 | Global Constraints: 3000 is de productiestack | Poort 3000 | n.v.t. |
| 2026-12-02 | 2 | Haversine-test Amsterdam CS→Dam gebruikt referentie ≈ 847 m (onafhankelijk berekend, tolerantie 0,5%) i.p.v. 830 m ±10 | Coördinaten liggen 667 m (N-Z) en 522 m (O-W) uit elkaar → 847 m; 830 m is onjuist | Test op 830 m laten falen of tolerantie oprekken | testwaarde aanpassen |
| 2026-12-02 | 5 | Armtolerantie voor doorgang 30° i.p.v. 35° | Met 35° en meetpunten op 15 m wordt een knoop op een parallel pad 10 m naast de route als doorgang gezien (atan(10/15) = 33,7°); test `parallel_pad` faalt aantoonbaar. 30° scheidt 10 m (33,7°) van 6 m GPS-afwijking (21,8°) | 35° houden en fixture aanpassen | `ARM_TOL_DEG` in junctions.js |
| 2026-12-02 | 5 | Samenvoegen (mergeM) alleen als checkpoints ook < 30 m langs de route uit elkaar liggen | Anders worden twee passages van dezelfde knoop (spec §5.4: elke passage apart) samengevoegd | Alleen afstand in meters | voorwaarde in stap 6 weghalen |
| 2026-12-02 | 5 | Kruising (stap 5) telt niet als de route alleen het eindpunt van een doodlopende weg raakt, en een snijpunt precies op een routepunt telt één keer | Route die bij een wegeinde keert gaf onterechte 'crossing'-checkpoints | Elk snijpunt tellen | twee `continue`-regels in stap 5 |
| 2026-12-02 | 4 | Overpass-query eindigt op `out geom;` (niet `out geom ids tags;`); `foot=yes\|designated\|permissive` gaat voor `access` bij uncountable; fetch stuurt eigen User-Agent | Alleen de laatste outputmodus telt: `tags` liet `nodes`/`members` weg → lege graaf; overpass-api.de geeft 406 op Node-UA; OSM-toegangshiërarchie: specifieke tag wint | Plantekst letterlijk volgen | query/classifyWay/headers in osm.js |
