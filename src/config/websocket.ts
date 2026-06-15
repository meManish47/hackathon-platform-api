import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage, Server } from 'http';
import { createSubscriber, publisherClient } from '@/config/redis';

// ─────────────────────────────────────────────────────────────────────────────
// Room registry: eventId → Set<RoomClient>
// ─────────────────────────────────────────────────────────────────────────────
interface RoomClient {
  ws: WebSocket;
  role: string;
  eventId: string;
}

const rooms = new Map<string, Set<RoomClient>>();

const addToRoom = (eventId: string, client: RoomClient) => {
  if (!rooms.has(eventId)) rooms.set(eventId, new Set());
  rooms.get(eventId)!.add(client);
};

const removeFromRoom = (client: RoomClient) => {
  const set = rooms.get(client.eventId);
  if (!set) return;
  set.delete(client);
  if (set.size === 0) rooms.delete(client.eventId);
};

// ─────────────────────────────────────────────────────────────────────────────
// Redis Pub/Sub subscriber — single shared connection for leaderboard events.
// Subscribes to "leaderboard:*" wildcard pattern.
// When a score changes, the judging controller publishes to leaderboard:{event_id};
// this subscriber receives it and fans out to all WS clients in that room.
// ─────────────────────────────────────────────────────────────────────────────
const leaderboardSubscriber = createSubscriber();

leaderboardSubscriber.on('ready', () => {
  leaderboardSubscriber.psubscribe('leaderboard:*', (err) => {
    if (err) console.error('[WS] psubscribe error:', err.message);
    else console.log('[WS] Subscribed to leaderboard:* pub/sub');
  });
});

leaderboardSubscriber.on('pmessage', (_pattern: string, channel: string, _message: string) => {
  // channel = "leaderboard:{event_id}"
  const event_id = channel.replace('leaderboard:', '');
  broadcastToRoom(event_id, { type: 'leaderboard_update', eventId: event_id });
});

leaderboardSubscriber.on('error', (err) =>
  console.error('[WS] leaderboard subscriber error:', err.message)
);

// ─────────────────────────────────────────────────────────────────────────────
// Init
// ─────────────────────────────────────────────────────────────────────────────
export const initWebSocket = (server: Server) => {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket, _req: IncomingMessage) => {
    let client: RoomClient | null = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        // Clients must send { type: "join", eventId: "...", role: "..." } to enter a room
        if (msg.type === 'join') {
          const { eventId, role } = msg as { eventId: string; role?: string };

          if (!eventId) {
            ws.send(JSON.stringify({ type: 'error', message: 'eventId required' }));
            return;
          }

          // If already in a room, leave it first
          if (client) removeFromRoom(client);

          client = { ws, role: role ?? 'participant', eventId };
          addToRoom(eventId, client);
          ws.send(JSON.stringify({ type: 'joined', eventId }));
        }
      } catch {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid message format' }));
      }
    });

    ws.on('close', () => {
      if (client) removeFromRoom(client);
    });

    ws.on('error', (err) => {
      console.error('[WS] socket error:', err.message);
      if (client) removeFromRoom(client);
    });
  });

  return wss;
};

// ─────────────────────────────────────────────────────────────────────────────
// Broadcast helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Broadcast to every open socket in a room. */
const broadcastToRoom = (eventId: string, payload: object) => {
  const clients = rooms.get(eventId);
  if (!clients) return;
  const message = JSON.stringify(payload);
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(message);
  }
};

/**
 * Broadcast an announcement, filtering by target audience.
 * target = 'all' | 'participants' | 'judges' | 'organizers'
 */
export const broadcastAnnouncement = (event_id: string, payload: object, target: string) => {
  const clients = rooms.get(event_id);
  if (!clients) return;

  const roleMap: Record<string, string[]> = {
    all: ['participant', 'judge', 'organizer', 'admin'],
    participants: ['participant'],
    judges: ['judge'],
    organizers: ['organizer', 'admin'],
  };

  const allowed = roleMap[target] ?? roleMap['all'];
  const message = JSON.stringify({ type: 'announcement', data: payload });

  for (const c of clients) {
    if (allowed.includes(c.role) && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(message);
    }
  }
};

/**
 * Publish score change to Redis pub/sub channel.
 * The shared leaderboard subscriber picks it up and broadcasts to all WS rooms.
 * Also directly broadcasts over WS for low-latency in-process delivery.
 */
export const broadcastScoreUpdate = (event_id: string, payload: object) => {
  // Redis pub/sub (for SSE + cross-process)
  publisherClient
    .publish(`leaderboard:${event_id}`, JSON.stringify(payload))
    .catch((err) => console.error('[Redis] publish error:', err.message));

  // Direct WS broadcast for in-process rooms (low-latency)
  broadcastToRoom(event_id, { type: 'score_update', data: payload });
};
