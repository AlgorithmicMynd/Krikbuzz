import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import type { Ball } from "@krikbuzz/shared";
import { database } from "../database.js";
import { presentBall } from "../cricket/presenter.js";

type Client = {
  socket: WebSocket;
  matchId: string;
  lastSentSeq: number;
  ready: boolean;
  buffer: Ball[];
  alive: boolean;
};

const rooms = new Map<string, Set<Client>>();
const heartbeatMs = 30_000;

function addClient(client: Client) {
  let room = rooms.get(client.matchId);
  if (!room) {
    room = new Set();
    rooms.set(client.matchId, room);
  }
  room.add(client);
}

function removeClient(client: Client) {
  const room = rooms.get(client.matchId);
  if (!room) return;
  room.delete(client);
  if (room.size === 0) rooms.delete(client.matchId);
}

function sendBall(client: Client, ball: Ball) {
  if (ball.seq <= client.lastSentSeq) return;
  if (client.socket.readyState !== WebSocket.OPEN) return;
  client.socket.send(JSON.stringify(ball));
  client.lastSentSeq = ball.seq;
}

/**
 * Broadcasts a committed delivery to every connected fan of its match.
 * Clients still replaying historical balls buffer live events until catch-up finishes.
 */
export function publishBall(ball: Ball) {
  const room = rooms.get(ball.matchId);
  if (!room) return;
  const payload = JSON.stringify(ball);
  for (const client of room) {
    if (!client.ready) {
      client.buffer.push(ball);
      continue;
    }
    if (ball.seq <= client.lastSentSeq) continue;
    if (client.socket.readyState !== WebSocket.OPEN) continue;
    client.socket.send(payload);
    client.lastSentSeq = ball.seq;
  }
}

async function catchUp(client: Client, since: number) {
  try {
    const match = await database.match.findUnique({
      where: { id: client.matchId },
      select: { id: true },
    });
    if (!match) {
      removeClient(client);
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.close(1008, "Match not found.");
      }
      return;
    }

    const missed = await database.ball.findMany({
      where: { matchId: client.matchId, seq: { gt: since } },
      orderBy: { seq: "asc" },
      include: { batter: true, bowler: true },
    });

    if (client.socket.readyState !== WebSocket.OPEN) {
      removeClient(client);
      return;
    }

    for (const row of missed) {
      sendBall(client, presentBall(row));
    }

    // Drain any deliveries committed while PostgreSQL was queried, deduplicating by seq.
    client.buffer.sort((a, b) => a.seq - b.seq);
    for (const ball of client.buffer) {
      sendBall(client, ball);
    }
    client.buffer = [];
    client.ready = true;
  } catch (error) {
    console.error("WebSocket catch-up failed", error instanceof Error ? error.name : "unknown");
    removeClient(client);
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.close(1011, "Could not replay match deliveries.");
    }
  }
}

/**
 * Attaches the /ws WebSocket endpoint to an existing HTTP server.
 */
export function attachWebSocketHub(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws" });
  const localClients = new Set<Client>();

  const heartbeat = setInterval(() => {
    for (const client of localClients) {
      if (!client.alive) {
        removeClient(client);
        localClients.delete(client);
        client.socket.terminate();
        continue;
      }
      client.alive = false;
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.ping();
      }
    }
  }, heartbeatMs);
  heartbeat.unref();

  wss.on("connection", (socket, request) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const matchId = url.searchParams.get("matchId")?.trim() ?? "";
    const rawSince = url.searchParams.get("since") ?? "0";
    if (!matchId || !/^\d+$/.test(rawSince) || !Number.isSafeInteger(Number(rawSince))) {
      socket.close(1008, "matchId and a non-negative integer since are required.");
      return;
    }

    const since = Number(rawSince);
    const client: Client = {
      socket,
      matchId,
      lastSentSeq: since,
      ready: false,
      buffer: [],
      alive: true,
    };

    // Register before awaiting PostgreSQL so concurrent commits land in client.buffer.
    addClient(client);
    localClients.add(client);

    const cleanup = () => {
      removeClient(client);
      localClients.delete(client);
    };

    socket.on("pong", () => {
      client.alive = true;
    });
    socket.on("close", cleanup);
    socket.on("error", cleanup);

    void catchUp(client, since);
  });

  wss.on("close", () => {
    clearInterval(heartbeat);
    for (const client of localClients) {
      removeClient(client);
      client.socket.terminate();
    }
    localClients.clear();
  });

  return wss;
}
