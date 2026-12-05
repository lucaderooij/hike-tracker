// Ronde 2 Taak 13 (F16, K8): chat. Leiding: POST/GET /api/hikes/:id/messages (+ /ontvangers); team: GET /api/patrol/messages.
import { Router } from 'express';
import { requireRole, requireActiveTeam } from '../auth.js';
import { createChatService } from '../services/chatService.js';
import { handle } from './hikes.js';

export function chatRouter(deps) {
  deps.chatService ??= createChatService(deps);
  const svc = deps.chatService;
  const r = Router();
  r.post('/hikes/:id/messages', requireRole('leiding'), handle((req) => svc.send(req.params.id, req.user, req.body)));
  r.get('/hikes/:id/messages', requireRole('leiding'), handle((req) => ({ berichten: svc.listVoorLeiding(req.params.id, req.user) })));
  r.get('/hikes/:id/messages/ontvangers', requireRole('leiding'), handle((req) => svc.ontvangers(req.params.id, req.user)));
  r.get('/patrol/messages', requireRole('team'), requireActiveTeam, handle((req) => ({ berichten: svc.listVoorTeam(req.team) })));
  return r;
}
