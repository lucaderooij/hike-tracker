import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createRepo } from './db/repo.js';
import { authRouter } from './routes/auth.js';
import { hikesRouter } from './routes/hikes.js';
import { teamsRouter } from './routes/teams.js';
import { checkpointsRouter } from './routes/checkpoints.js';
import { locationsRouter } from './routes/locations.js';
import { correctionsRouter } from './routes/corrections.js';
import { exportRouter } from './routes/export.js';
import { alertsRouter } from './routes/alerts.js';
import { createRealtime } from './realtime.js';
import { createTracking } from './services/tracking.js';
import { createPostPauze } from './services/postPauze.js';
import { createWalkGraph } from './services/walkGraph.js';
import { createOsmData } from './services/osmData.js';
import { navigateRouter } from './routes/navigate.js';
import { osmRouter } from './routes/osm.js';
import { powerupsRouter } from './routes/powerups.js';
import { chatRouter } from './routes/chat.js';
import { scanRouter } from './routes/scan.js';
import { nauwkeurigheidRouter } from './routes/nauwkeurigheid.js';
import { createNauwkeurigheidKaart } from './services/nauwkeurigheidKaart.js';
import { createRisico } from './services/risico.js';
import { createVoorstelService } from './services/voorstelService.js';
import { voorstellenRouter } from './routes/voorstellen.js';
import { verifyToken } from './auth.js';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));
const leafletDir = fileURLToPath(new URL('../node_modules/leaflet/dist', import.meta.url));

export function createApp({ db, config, fetchOverpass, osmLocal = null, now = Date.now } = {}) {
  const app = express();
  app.set('trust proxy', true); // Cloudflare Tunnel en Tailscale Funnel: X-Forwarded-Proto
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    // strict-origin-when-cross-origin: OSM-tegelservers eisen een Referer (anders 403 "Access blocked");
    // cross-origin gaat alleen de origin mee, nooit pad of query (zoals ?code=).
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    next();
  });
  app.use(express.json());
  // API-antwoorden (ook QR-svg's per team) nooit in een gedeelde cache, ook niet als er later een cacheregel op de zone komt.
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const repo = db ? createRepo(db) : null;
  const httpServer = createServer(app);
  const io = new Server(httpServer);
  const realtime = createRealtime(io, { verifyToken, secret: config?.tokenSecret, repo });
  const osmData = repo && fetchOverpass ? createOsmData({ repo, fetchOverpass, local: osmLocal, now }) : null;
  const walkGraph = repo ? createWalkGraph({ repo, fetchOverpass, osmData, now }) : null;
  const postPauze = repo ? createPostPauze({ repo, realtime, now }) : null; // Ronde 6 Taak 5
  const tracking = repo ? createTracking({ repo, realtime, now, walkGraph, postPauze }) : null;
  const nauwkeurigheidKaart = repo ? createNauwkeurigheidKaart({ repo, now }) : null;
  const risico = repo ? createRisico({ repo, osmLocal }) : null; // Ronde 5 Taak 5
  const voorstelService = repo ? createVoorstelService({ repo, realtime, now }) : null; // Ronde 5 Taak 6
  app.locals.deps = { db, repo, config, fetchOverpass, osmData, osmLocal, now, realtime, tracking, walkGraph, nauwkeurigheidKaart, risico, voorstelService, postPauze };

  // Ronde 2 Taak 3: "Geschiedenis" heet nu "Archief"; oude links en bladwijzers blijven werken.
  app.get('/geschiedenis.html', (req, res) => res.redirect(301, '/archief.html'));
  // Ronde 5 Taak 3: scanlinks van de QR-codes (/scan?h=…&s=…&k=…) openen de scanpagina.
  app.get('/scan', (req, res) => res.sendFile('scan.html', { root: publicDir }));
  app.use(express.static(publicDir));
  app.use('/vendor/leaflet', express.static(leafletDir));
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter(app.locals.deps));
  if (osmLocal) app.use('/api/osm', osmRouter(app.locals.deps));
  if (repo) {
    app.use('/api/hikes', navigateRouter(app.locals.deps));
    app.use('/api/hikes', hikesRouter(app.locals.deps));
    app.use('/api/teams', teamsRouter(app.locals.deps));
    app.use('/api/checkpoints', checkpointsRouter(app.locals.deps.checkpointService));
    app.use('/api/alerts', alertsRouter(app.locals.deps));
    app.use('/api/corrections', correctionsRouter(app.locals.deps));
    app.use('/api', locationsRouter(app.locals.deps));
    app.use('/api/patrol/powerups', powerupsRouter(app.locals.deps));
    app.use('/api', chatRouter(app.locals.deps));
    app.use('/api', scanRouter(app.locals.deps));
    app.use('/api', exportRouter(app.locals.deps));
    app.use('/api', voorstellenRouter(app.locals.deps));
    app.use('/api/nauwkeurigheid', nauwkeurigheidRouter(app.locals.deps));
  }

  // JSON-foutafhandeling (laatste middleware).
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err?.type === 'entity.parse.failed' || (err?.status === 400 && err instanceof SyntaxError)) {
      return res.status(400).json({ error: 'Ongeldige invoer' });
    }
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Te veel gegevens' });
    console.error(err);
    res.status(500).json({ error: 'Er ging iets mis' });
  });
  return { app, httpServer, io };
}
