import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeEach, expect, test } from "vitest";
import { app } from "../src/app.js";
import { database } from "../src/database.js";
import { ensureMatch } from "../src/cricket/fixture.js";
import { recordDelivery } from "../src/cricket/deliveries.js";

const matchId = `pred-${randomUUID()}`;
const createdEmails: string[] = [];

async function signupFan(name: string) {
  const email = `pred-${randomUUID()}@example.test`;
  createdEmails.push(email);
  const res = await request(app)
    .post("/api/auth/signup")
    .send({ email, password: "test password", name })
    .expect(201);
  return {
    token: res.body.token as string,
    user: res.body.user as { id: string; name: string },
  };
}

beforeEach(async () => {
  await ensureMatch(matchId);
});

afterEach(async () => {
  await database.prediction.deleteMany({ where: { matchId } });
  await database.ball.deleteMany({ where: { matchId } });
  await database.match.deleteMany({ where: { id: matchId } });
});

afterAll(async () => {
  try {
    if (createdEmails.length > 0) {
      await database.user.deleteMany({ where: { email: { in: createdEmails } } });
    }
  } finally {
    await database.$disconnect();
  }
});

test("requires auth, validates input and returns 404 for missing matches", async () => {
  await request(app)
    .post(`/api/matches/${matchId}/predictions`)
    .send({ innings: 1, over: 1, bucket: "0-5" })
    .expect(401);

  await request(app).get(`/api/matches/${matchId}/predictions`).expect(401);
  await request(app).get("/api/matches/missing-match/leaderboard").expect(404);

  const fan = await signupFan("Valid Fan");
  await request(app)
    .post("/api/matches/missing-match/predictions")
    .set("Authorization", `Bearer ${fan.token}`)
    .send({ innings: 1, over: 1, bucket: "0-5" })
    .expect(404);

  for (const invalid of [
    { innings: 3, over: 1, bucket: "0-5" },
    { innings: 1, over: 0, bucket: "0-5" },
    { innings: 1, over: 6, bucket: "0-5" },
    { innings: 1, over: 1.5, bucket: "0-5" },
    { innings: 1, over: 1, bucket: "12+" },
  ]) {
    await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set("Authorization", `Bearer ${fan.token}`)
      .send(invalid)
      .expect(400);
  }
});

test("enforces one prediction per fan per over and locks on first delivery including wide", async () => {
  const [fanA, fanB, fanC] = await Promise.all([
    signupFan("Fan A"),
    signupFan("Fan B"),
    signupFan("Fan C"),
  ]);

  // Concurrent identical submissions from Fan A: exactly one wins.
  const submitA = () =>
    request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set("Authorization", `Bearer ${fanA.token}`)
      .send({ innings: 1, over: 1, bucket: "0-5" });
  const results = await Promise.all([submitA(), submitA()]);
  expect(results.map(r => r.status).sort()).toEqual([201, 409]);

  // Another fan can predict the same over before it starts.
  await request(app)
    .post(`/api/matches/${matchId}/predictions`)
    .set("Authorization", `Bearer ${fanB.token}`)
    .send({ innings: 1, over: 1, bucket: "6-10" })
    .expect(201);

  // Even a wide (0 legal balls!) locks Over 1 immediately.
  await recordDelivery(matchId, "wide");
  await request(app)
    .post(`/api/matches/${matchId}/predictions`)
    .set("Authorization", `Bearer ${fanC.token}`)
    .send({ innings: 1, over: 1, bucket: "11+" })
    .expect(409);

  // Over 2 is still open; racing a prediction with Over 1's rest leaves Over 2 valid,
  // while racing Over 2's first ball and a prediction for Over 2 never allows post-start insert.
  for (let i = 0; i < 6; i++) await recordDelivery(matchId, 0);
  const race = await Promise.all([
    recordDelivery(matchId, "wide"),
    request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set("Authorization", `Bearer ${fanC.token}`)
      .send({ innings: 1, over: 2, bucket: "6-10" }),
  ]);
  const predStatus = race[1].status;
  expect([201, 409]).toContain(predStatus);
  const ballsInOver2 = await database.ball.count({
    where: { matchId, cycle: 1, innings: 1, over: 2 },
  });
  expect(ballsInOver2).toBe(1);
});

test("scores exact (10), adjacent (3) and distant (0) buckets once at over end and ranks leaderboard", async () => {
  const [alice, bob, carol] = await Promise.all([
    signupFan("Alice"),
    signupFan("Bob"),
    signupFan("Carol"),
  ]);

  // Over 1 predictions: Alice 0-5, Bob 6-10, Carol 11+
  for (const [fan, bucket] of [
    [alice, "0-5"],
    [bob, "6-10"],
    [carol, "11+"],
  ] as const) {
    await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set("Authorization", `Bearer ${fan.token}`)
      .send({ innings: 1, over: 1, bucket })
      .expect(201);
  }

  // Over 2 predictions before Over 2 starts: Bob 11+, Carol 11+
  for (const fan of [bob, carol]) {
    await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set("Authorization", `Bearer ${fan.token}`)
      .send({ innings: 1, over: 2, bucket: "11+" })
      .expect(201);
  }

  // Bowl 5 legal deliveries + 1 wide = 2 runs so far in Over 1 (not finished yet).
  await recordDelivery(matchId, "wide");
  for (let i = 0; i < 4; i++) await recordDelivery(matchId, 0);
  await recordDelivery(matchId, 1);

  await request(app)
    .get(`/api/matches/${matchId}/leaderboard`)
    .expect(200, { leaderboard: [] });

  // 6th legal ball completes Over 1 with 2 total runs -> actual bucket "0-5".
  await recordDelivery(matchId, 0);

  const afterOver1 = await request(app)
    .get(`/api/matches/${matchId}/leaderboard`)
    .expect(200);
  expect(afterOver1.body.leaderboard).toEqual([
    { rank: 1, userId: alice.user.id, name: "Alice", points: 10, exactCount: 1, adjacentCount: 0, scoredCount: 1 },
    { rank: 2, userId: bob.user.id, name: "Bob", points: 3, exactCount: 0, adjacentCount: 1, scoredCount: 1 },
    { rank: 3, userId: carol.user.id, name: "Carol", points: 0, exactCount: 0, adjacentCount: 0, scoredCount: 1 },
  ]);

  // Complete Over 2 with 12 runs (two sixes + four dots) -> actual bucket "11+".
  await recordDelivery(matchId, 6);
  await recordDelivery(matchId, 6);
  for (let i = 0; i < 4; i++) await recordDelivery(matchId, 0);

  const afterOver2 = await request(app)
    .get(`/api/matches/${matchId}/leaderboard`)
    .expect(200);
  expect(afterOver2.body.leaderboard).toEqual([
    { rank: 1, userId: bob.user.id, name: "Bob", points: 13, exactCount: 1, adjacentCount: 1, scoredCount: 2 },
    { rank: 2, userId: alice.user.id, name: "Alice", points: 10, exactCount: 1, adjacentCount: 0, scoredCount: 1 },
    { rank: 2, userId: carol.user.id, name: "Carol", points: 10, exactCount: 1, adjacentCount: 0, scoredCount: 2 },
  ]);

  const aliceMine = await request(app)
    .get(`/api/matches/${matchId}/predictions`)
    .set("Authorization", `Bearer ${alice.token}`)
    .expect(200);
  expect(aliceMine.body.predictions[0]).toMatchObject({
    cycle: 1, innings: 1, over: 1, bucket: "0-5", points: 10,
  });
});

test("scores mid-over chase completion and separates predictions across cycles", async () => {
  const fan = await signupFan("Cycle Fan");

  // Finish innings 1 with 0 runs in 30 legal balls.
  for (let i = 0; i < 30; i++) await recordDelivery(matchId, 0);

  // Innings 1 is finished so predicting Innings 1 is locked, while Innings 2 Over 1 is open.
  await request(app)
    .post(`/api/matches/${matchId}/predictions`)
    .set("Authorization", `Bearer ${fan.token}`)
    .send({ innings: 1, over: 5, bucket: "0-5" })
    .expect(409);

  await request(app)
    .post(`/api/matches/${matchId}/predictions`)
    .set("Authorization", `Bearer ${fan.token}`)
    .send({ innings: 2, over: 1, bucket: "0-5" })
    .expect(201);

  // Winning on a single wide ends Innings 2 Over 1 immediately with 1 run ("0-5").
  await recordDelivery(matchId, "wide");

  const board1 = await request(app)
    .get(`/api/matches/${matchId}/leaderboard`)
    .expect(200);
  expect(board1.body.leaderboard[0]).toMatchObject({
    userId: fan.user.id,
    points: 10,
    exactCount: 1,
    scoredCount: 1,
  });

  // While Cycle 1 is complete (before Cycle 2's first ball), predictions wait for Cycle 2.
  await request(app)
    .post(`/api/matches/${matchId}/predictions`)
    .set("Authorization", `Bearer ${fan.token}`)
    .send({ innings: 1, over: 2, bucket: "6-10" })
    .expect(409);

  // First ball of Cycle 2 opens Cycle 2 Overs 2-5 without colliding with Cycle 1.
  await recordDelivery(matchId, 0);
  const cycle2Pred = await request(app)
    .post(`/api/matches/${matchId}/predictions`)
    .set("Authorization", `Bearer ${fan.token}`)
    .send({ innings: 1, over: 2, bucket: "6-10" })
    .expect(201);
  expect(cycle2Pred.body.prediction).toMatchObject({
    cycle: 2,
    innings: 1,
    over: 2,
    bucket: "6-10",
    points: null,
  });
});
