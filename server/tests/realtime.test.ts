import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { WebSocket } from "ws";
import type { Ball, MatchScore } from "@krikbuzz/shared";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { app } from "../src/app.js";
import { database } from "../src/database.js";
import { ensureMatch } from "../src/cricket/fixture.js";
import { recordDelivery } from "../src/cricket/deliveries.js";
import { attachWebSocketHub, publishBall } from "../src/realtime/hub.js";
import { applyBallToMatch } from "../../client/src/matchUpdate.js";

let httpServer: Server;
let wsBaseUrl: string;
const openSockets = new Set<WebSocket>();

const matchA = `ws-a-${randomUUID()}`;
const matchB = `ws-b-${randomUUID()}`;

function connectWs(query: string) {
  const socket = new WebSocket(`${wsBaseUrl}/ws?${query}`);
  openSockets.add(socket);
  const messages: Ball[] = [];
  const waiters: Array<() => void> = [];

  socket.on("message", raw => {
    messages.push(JSON.parse(raw.toString()) as Ball);
    while (waiters.length) waiters.shift()!();
  });
  socket.on("close", () => {
    openSockets.delete(socket);
  });

  const opened = new Promise<void>((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });

  const closed = new Promise<{ code: number; reason: string }>(resolve => {
    socket.once("close", (code, reason) => resolve({ code, reason: reason.toString() }));
  });

  async function waitForCount(target: number, timeoutMs = 3000) {
    const deadline = Date.now() + timeoutMs;
    while (messages.length < target) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(`Timed out waiting for ${target} messages (got ${messages.length})`);
      }
      await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, Math.min(remaining, 100));
        waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    return messages.slice(0, target);
  }

  return { socket, messages, opened, closed, waitForCount };
}

beforeAll(async () => {
  httpServer = createServer(app);
  attachWebSocketHub(httpServer);
  await new Promise<void>(resolve => {
    httpServer.listen(0, "127.0.0.1", resolve);
  });
  const { port } = httpServer.address() as AddressInfo;
  wsBaseUrl = `ws://127.0.0.1:${port}`;
});

afterAll(async () => {
  for (const socket of openSockets) socket.terminate();
  openSockets.clear();
  await new Promise<void>(resolve => httpServer.close(() => resolve()));
  await database.$disconnect();
});

beforeEach(async () => {
  await ensureMatch(matchA);
  await ensureMatch(matchB);
});

afterEach(async () => {
  for (const socket of openSockets) socket.terminate();
  openSockets.clear();
  await database.ball.deleteMany({ where: { matchId: { in: [matchA, matchB] } } });
  await database.match.deleteMany({ where: { id: { in: [matchA, matchB] } } });
});

test("rejects missing parameters, malformed since and unknown matches", async () => {
  const missingMatch = connectWs("since=0");
  await expect(missingMatch.closed).resolves.toMatchObject({ code: 1008 });

  const badSince = connectWs(`matchId=${matchA}&since=1.5`);
  await expect(badSince.closed).resolves.toMatchObject({ code: 1008 });

  const missingTarget = connectWs("matchId=does-not-exist&since=0");
  await expect(missingTarget.closed).resolves.toMatchObject({ code: 1008 });
});

test("broadcasts to multiple clients under 1s and isolates matches", async () => {
  const fanA1 = connectWs(`matchId=${matchA}&since=0`);
  const fanA2 = connectWs(`matchId=${matchA}&since=0`);
  const fanB = connectWs(`matchId=${matchB}&since=0`);
  await Promise.all([fanA1.opened, fanA2.opened, fanB.opened]);
  // Give catch-up a tick to mark empty rooms ready before measuring live latency.
  await new Promise(resolve => setTimeout(resolve, 40));

  const started = Date.now();
  await recordDelivery(matchA, 4);
  const [[ball1], [ball2]] = await Promise.all([
    fanA1.waitForCount(1),
    fanA2.waitForCount(1),
  ]);
  const latencyMs = Date.now() - started;

  expect(latencyMs).toBeLessThan(1000);
  expect(ball1).toMatchObject({ type: "ball", matchId: matchA, seq: 1, runs: 4 });
  expect(ball2).toEqual(ball1);

  await recordDelivery(matchB, 6);
  const [ballB] = await fanB.waitForCount(1);
  expect(ballB).toMatchObject({ type: "ball", matchId: matchB, seq: 1, runs: 6 });

  await new Promise(resolve => setTimeout(resolve, 50));
  expect(fanA1.messages).toHaveLength(1);
  expect(fanA2.messages).toHaveLength(1);
  expect(fanB.messages).toHaveLength(1);
});

test("replays missed balls in order before live events during concurrent writes and suppresses duplicates", async () => {
  for (let i = 0; i < 15; i++) {
    await recordDelivery(matchA, 1);
  }

  // Connect from seq 5 while simultaneously writing 3 concurrent deliveries during catch-up.
  const reconnecting = connectWs(`matchId=${matchA}&since=5`);
  const writes = Promise.all([
    recordDelivery(matchA, 2),
    recordDelivery(matchA, 4),
    recordDelivery(matchA, 6),
  ]);

  const [received] = await Promise.all([reconnecting.waitForCount(13), writes]);
  expect(received.map(ball => ball.seq)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);

  // Duplicate publication of an already-sent ball must not reach the client.
  publishBall(received[0]);
  await recordDelivery(matchA, 0);
  const updated = await reconnecting.waitForCount(14);
  expect(updated.map(ball => ball.seq)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
});

test("does not broadcast when a delivery transaction rolls back", async () => {
  const fan = connectWs(`matchId=${matchA}&since=0`);
  await fan.opened;
  await recordDelivery(matchA, 1);
  await fan.waitForCount(1);

  await database.match.update({ where: { id: matchA }, data: { lastSeq: 0 } });
  await expect(recordDelivery(matchA, 6, true)).rejects.toMatchObject({ code: "P2002" });

  await new Promise(resolve => setTimeout(resolve, 60));
  expect(fan.messages.map(ball => ball.seq)).toEqual([1]);
});

test("client state reducer stays synchronized with server MatchScore across innings and cycles", async () => {
  const initialRes = await request(app).get("/api/matches").expect(200);
  let clientMatch = (initialRes.body.matches as MatchScore[]).find(m => m.id === matchA)!;

  const fan = connectWs(`matchId=${matchA}&since=0`);
  await fan.opened;

  // Complete innings 1 (30 balls), chase in 1 wide ball (seq 31), and start cycle 2 (seq 32).
  for (let legal = 0; legal < 30; legal++) await recordDelivery(matchA, 0);
  await recordDelivery(matchA, "wide");
  await recordDelivery(matchA, 6);

  const balls = await fan.waitForCount(32);
  for (const ball of balls) {
    clientMatch = applyBallToMatch(clientMatch, ball);
  }

  const finalRes = await request(app).get("/api/matches").expect(200);
  const serverMatch = (finalRes.body.matches as MatchScore[]).find(m => m.id === matchA)!;
  expect(clientMatch).toEqual(serverMatch);
});
