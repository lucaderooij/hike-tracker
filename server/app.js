import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createRepo } from './db/repo.js';
import { authRouter } from './routes/auth.js';

export function createApp({ db, config, fetchOverpass, now = Date.now } = {}) {
  const app = express();
  app.use(express.json());
  const repo = db ? createRepo(db) : null;
  app.locals.deps = { db, repo, config, fetchOverpass, now };

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter(app.locals.deps));

  const httpServer = createServer(app);
  const io = new Server(httpServer);
  return { app, httpServer, io };
}
