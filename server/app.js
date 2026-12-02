import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createRepo } from './db/repo.js';
import { authRouter } from './routes/auth.js';
import { hikesRouter } from './routes/hikes.js';
import { teamsRouter } from './routes/teams.js';
import { checkpointsRouter } from './routes/checkpoints.js';

export function createApp({ db, config, fetchOverpass, now = Date.now } = {}) {
  const app = express();
  app.set('trust proxy', true); // Tailscale Funnel: X-Forwarded-Proto
  app.use(express.json());
  const repo = db ? createRepo(db) : null;
  app.locals.deps = { db, repo, config, fetchOverpass, now };

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter(app.locals.deps));
  if (repo) {
    app.use('/api/hikes', hikesRouter(app.locals.deps));
    app.use('/api/teams', teamsRouter(app.locals.deps));
    app.use('/api/checkpoints', checkpointsRouter(app.locals.deps.checkpointService));
  }

  const httpServer = createServer(app);
  const io = new Server(httpServer);
  return { app, httpServer, io };
}
