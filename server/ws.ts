import type { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { loadAuthUserByProfileId, verifyAuthToken } from './auth.ts';
import type { UserRole } from '../src/types.ts';

interface ClientMeta {
  profileId: string;
  role: UserRole;
}

const clients = new Map<WebSocket, ClientMeta>();

export function setupWebSocketServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    const token = reqUrl.searchParams.get('token') || '';
    const payload = verifyAuthToken(token);
    if (!payload) {
      ws.close(1008, 'Unauthorized');
      return;
    }
    const user = loadAuthUserByProfileId(payload.sub);
    if (!user) {
      ws.close(1008, 'Account inactive');
      return;
    }

    clients.set(ws, { profileId: user.id, role: user.role });

    ws.on('close', () => {
      clients.delete(ws);
    });

    ws.on('error', () => {
      clients.delete(ws);
    });
  });
}

export function broadcastToProfile(profileId: string, event: string, data: unknown): void {
  const payload = JSON.stringify({ event, data });
  for (const [ws, meta] of clients.entries()) {
    if (meta.profileId === profileId && ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

export function broadcastToRoles(roles: UserRole[], event: string, data: unknown): void {
  const payload = JSON.stringify({ event, data });
  for (const [ws, meta] of clients.entries()) {
    if (roles.includes(meta.role) && ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}
