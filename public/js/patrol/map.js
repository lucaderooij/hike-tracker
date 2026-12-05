// Uitbreiding Taak 11: patrouillekaart — alleen de eigen stip en het eigen gelopen spoor.
// Geen geplande route, geen checkpoints, geen andere teams. Vereist dat window.L (Leaflet) geladen is.

// Ronde 2 Taak 12: showRoute tekent de route van "Breng mij terug"; spoor: false = alleen eigen stip (kaart staat uit).
// Eindreview: tekst van leiding nooit als HTML in een Leaflet-tooltip; een DOM-node met textContent.
const alsTekst = (t) => { const s = document.createElement('span'); s.textContent = String(t ?? ''); return s; };

/** @param {HTMLElement} container @param {{ color?: string, maxAccuracyM?: number, spoor?: boolean }} [opts] */
export function createPatrolMap(container, { color = '#c8553d', maxAccuracyM = 50, spoor = true } = {}) {
  const L = window.L;
  const map = L.map(container, { zoomControl: true });
  // Zelfde tegellaag als de leidingkaart (OSM, zelfde filterklasse).
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'osm-laag', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers',
  }).addTo(map);
  map.setView([52.24, 4.98], 15);

  const trail = L.polyline([], { color, weight: 5, opacity: 0.85 }).addTo(map);
  const techLayer = L.layerGroup().addTo(map);
  const terugLayer = L.layerGroup().addTo(map);
  const finishLayer = L.layerGroup().addTo(map); // Ronde 3 Taak 9: route naar de finish na een stop door leiding
  let dot = null, circle = null, follow = true, centered = false, lastTs = -Infinity;

  // "Volg mij": de kaart volgt de stip tot de gebruiker zelf schuift.
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ht-btn ht-btn--secundair patrouillekaart__volg';
  btn.textContent = 'Volg mij';
  btn.hidden = true;
  container.parentElement?.append(btn);
  btn.addEventListener('click', () => { follow = true; btn.hidden = true; if (dot) map.setView(dot.getLatLng(), Math.max(map.getZoom(), 16)); });
  map.on('dragstart', () => { follow = false; btn.hidden = false; });

  function showDot(lat, lon, accuracy) {
    const ll = [lat, lon];
    if (!dot) {
      circle = L.circle(ll, { radius: accuracy || 0, color, weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
      dot = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: color, fillOpacity: 1 }).addTo(map);
    } else { dot.setLatLng(ll); circle.setLatLng(ll); circle.setRadius(accuracy || 0); }
    if (follow) {
      if (!centered) { map.setView(ll, 17); centered = true; } else map.panTo(ll, { animate: false });
    }
  }

  return {
    map,
    /** Volledig eigen spoor [[lat, lon, ts], …], oudste eerst. */
    setTrack(fixes) {
      const pts = (fixes || []).map(([lat, lon]) => [lat, lon]);
      trail.setLatLngs(pts);
      lastTs = fixes?.length ? fixes.at(-1)[2] : -Infinity;
      if (!dot && pts.length) { const [lat, lon] = pts.at(-1); showDot(lat, lon, 0); }
    },
    /** Nieuwe eigen fix { lat, lon, accuracy, ts }: stip verplaatsen en aan het spoor toevoegen. */
    addFix(fix) {
      if (!fix || fix.lat == null || fix.lon == null) return;
      // Onnauwkeurige fixes verplaatsen de stip wel, maar komen (net als op de server) niet in het spoor.
      if (spoor && (fix.ts == null || fix.ts > lastTs) && !(fix.accuracy > maxAccuracyM)) {
        trail.addLatLng([fix.lat, fix.lon]);
        if (fix.ts != null) lastTs = fix.ts;
      }
      showDot(fix.lat, fix.lon, fix.accuracy);
    },
    /** Permanente markering (Taak 12): { lat, lon, label }. */
    addTechniqueMarker(m) {
      if (!m || m.lat == null || m.lon == null) return null;
      const mk = L.circleMarker([m.lat, m.lon], { radius: 9, color: '#fff', weight: 2, fillColor: '#2f6b4a', fillOpacity: 1 }).addTo(techLayer);
      if (m.label) mk.bindTooltip(alsTekst(m.label), { permanent: true, direction: 'top', offset: [0, -8] });
      return mk;
    },
    /** Route terug [[lat, lon], …] (van eigen positie naar het doel) met het doel gelabeld; kaart past erop. */
    showRoute(pad, label) {
      terugLayer.clearLayers();
      if (!pad?.length) return;
      L.polyline(pad, { color: '#fff', weight: 9, opacity: 0.9 }).addTo(terugLayer);
      L.polyline(pad, { color: '#1f5fbf', weight: 5, opacity: 1, dashArray: '10 8' }).addTo(terugLayer);
      const doel = L.circleMarker(pad.at(-1), { radius: 10, color: '#fff', weight: 3, fillColor: '#1f5fbf', fillOpacity: 1 }).addTo(terugLayer);
      if (label) doel.bindTooltip(alsTekst(label), { permanent: true, direction: 'top', offset: [0, -10] });
      if (!dot) showDot(pad[0][0], pad[0][1], 0);
      follow = false; btn.hidden = false; centered = true;
      map.invalidateSize();
      map.fitBounds(L.latLngBounds([...pad, dot.getLatLng()]), { padding: [40, 40], maxZoom: 18 });
    },
    /** Ronde 3 Taak 9: route naar de finish (ververst elke 30 s); alleen met fit past de kaart erop (eerste keer). */
    showFinishRoute(pad, { fit = false } = {}) {
      finishLayer.clearLayers();
      if (!pad?.length) return;
      L.polyline(pad, { color: '#fff', weight: 9, opacity: 0.9 }).addTo(finishLayer);
      L.polyline(pad, { color: '#1f5fbf', weight: 5, opacity: 1, dashArray: '10 8' }).addTo(finishLayer);
      L.circleMarker(pad.at(-1), { radius: 10, color: '#fff', weight: 3, fillColor: '#1f5fbf', fillOpacity: 1 }).addTo(finishLayer)
        .bindTooltip(alsTekst('Finish'), { permanent: true, direction: 'top', offset: [0, -10] });
      if (!dot) showDot(pad[0][0], pad[0][1], 0);
      if (fit) {
        follow = false; btn.hidden = false; centered = true;
        map.invalidateSize();
        map.fitBounds(L.latLngBounds([...pad, dot.getLatLng()]), { padding: [40, 40], maxZoom: 18 });
      }
    },
    clearFinishRoute() { finishLayer.clearLayers(); },
    invalidate() { map.invalidateSize(); },
  };
}
