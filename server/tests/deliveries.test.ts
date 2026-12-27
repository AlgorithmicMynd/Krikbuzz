import { randomUUID } from "node:crypto";
import request from "supertest";
import { app } from "../src/app.js";
import { afterEach, beforeEach, expect, test } from "vitest";
import { database } from "../src/database.js";
import { ensureMatch } from "../src/cricket/fixture.js";
import { recordDelivery } from "../src/cricket/deliveries.js";

const id = randomUUID();

beforeEach(async () => {
  await ensureMatch(id);
});

afterEach(async () => {
  await database.ball.deleteMany({ where: { matchId: id } });
  await database.match.delete({ where: { id } });
});

test("only one scheduler claims a tick and simultaneous manual deliveries get unique sequences", async () => {
  const scheduled = await Promise.all([recordDelivery(id, 1, true), recordDelivery(id, 1, true)]);
  expect(scheduled.filter(Boolean)).toHaveLength(1);
  await Promise.all([recordDelivery(id, 4), recordDelivery(id, 4)]);
  await ensureMatch(id);
  const balls = await database.ball.findMany({ where: { matchId: id }, orderBy: { seq: "asc" } });
  expect(balls.map(ball => [ball.seq, ball.score])).toEqual([[1, 1], [2, 5], [3, 9]]);
  expect(balls[1].batterId).not.toBe(balls[0].batterId);
});

test("a failed delivery insert rolls back the innings and timer claim", async () => {
  await recordDelivery(id, 1);
  // Force a duplicate key on the final INSERT in this disposable fixture.
  const before = await database.match.update({ where: { id }, data: { lastSeq: 0 } });
  await expect(recordDelivery(id, 6, true)).rejects.toMatchObject({ code: "P2002" });
  expect(await database.match.findUnique({ where: { id } })).toEqual(before);
  const innings = await database.innings.findFirstOrThrow({ where: { matchId: id } });
  expect(innings).toMatchObject({ runs: 1, legalBalls: 1 });
});

test("a chase and a new cycle keep previous scores and continue the sequence", async () => {
  for (let legal = 0; legal < 30; legal++) await recordDelivery(id, 0);
  const last = await recordDelivery(id, "wide");
  expect(last).toMatchObject({ seq: 31, innings: 2, legalBalls: 0, score: 1 });
  const next = await recordDelivery(id, 6);
  expect(next).toMatchObject({ seq: 32, cycle: 2, innings: 1, legalBalls: 1, score: 6 });
  const first = await database.matchRun.findUniqueOrThrow({
    where: { matchId_cycle: { matchId: id, cycle: 1 } },
    include: { innings: { orderBy: { number: "asc" } } },
  });
  expect(first.result).toBe("Delhi Kites won by 10 wickets");
  expect(first.innings.map(period => period.runs)).toEqual([0, 1]);
  const history = await request(app).get(`/api/matches/${id}/balls?since=29`).expect(200);
  expect(history.body.balls.map((ball: { seq: number }) => ball.seq)).toEqual([30, 31, 32]);
  await request(app).get(`/api/matches/${id}/balls?since=32`).expect(200, { balls: [] });
});

test("scoreboard and ordered replay agree after extras, wickets and an over change", async () => {
  for (const outcome of [4, "wide", { noBall: 2 }, 0, 1, 0, 0, "bowled", "wide"] as const) {
    await recordDelivery(id, outcome);
  }
  const list = await request(app).get("/api/matches").expect(200);
  const match = list.body.matches.find((row: { id: string }) => row.id === id);
  expect(match).toMatchObject({ seq: 9, runs: 10, overs: "1.0", wickets: 1, runRate: 10 });
  const replay = await request(app).get(`/api/matches/${id}/balls?since=3`).expect(200);
  expect(match.recentBalls).toEqual(replay.body.balls);
  expect(match.recentBalls.at(-1)).toMatchObject({ seq: 9, ball: 1, over: 2, isLegal: false });
  await request(app).get(`/api/matches/${id}/balls?since=1.5`).expect(400);
  await request(app).get("/api/matches/missing/balls").expect(404);
});
