import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';

export function createApp({ db, config, fetchOverpass, now = Date.now } = {}) {
  const app = express();
  app.use(express.json());
  app.locals.deps = { db, config, fetchOverpass, now };

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  const httpServer = createServer(app);
  const io = new Server(httpServer);
  return { app, httpServer, io };
}
