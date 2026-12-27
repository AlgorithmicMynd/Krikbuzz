import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, expect, test } from "vitest";
import { app } from "../src/app.js";
import { database } from "../src/database.js";
import { ensureMatch } from "../src/cricket/fixture.js";

const email = `phase1-${randomUUID()}@example.test`;
const account = { email, password: "test password", name: "Test Fan" };
const matchId = randomUUID();
const simulate = `/api/matches/${matchId}/simulate`;

afterAll(async () => {
  try {
    await database.user.deleteMany({ where: { email } });
    await database.ball.deleteMany({ where: { matchId } });
    await database.match.deleteMany({ where: { id: matchId } });
  } finally {
    await database.$disconnect();
  }
});

test("health stays public, malformed input is rejected", async () => {
  await request(app).get("/api/health").expect(200, { status: "ok" });
  await request(app).post("/api/auth/signup").type("json").send("{").expect(400);
  for (const invalid of [
    { name: "  " }, { email: "invalid" }, { password: "short" },
    { password: "🏏".repeat(19) }, { password: 12345678 },
  ]) {
    await request(app).post("/api/auth/signup").send({ ...account, ...invalid }).expect(400);
  }
});

test("one concurrent signup wins, credentials stay private and roles are checked on each request", async () => {
  const signup = () => request(app).post("/api/auth/signup").send({
    ...account, email: `  ${email.toUpperCase()}  `, name: " Test Fan ", role: "admin",
  });
  const responses = await Promise.all([signup(), signup()]);
  expect(responses.map(result => result.status).sort()).toEqual([201, 409]);
  const created = responses.find(result => result.status === 201)!;
  const stored = await database.user.findUniqueOrThrow({ where: { email } });
  expect(await bcrypt.compare(account.password, stored.passwordHash)).toBe(true);
  const user = { id: stored.id, name: account.name, email, role: "fan" };
  expect(created.body).toEqual({ user, token: expect.any(String) });
  await request(app).post("/api/auth/signup").send(account).expect(409);

  const login = await request(app).post("/api/auth/login")
    .send({ email, password: account.password }).expect(200);
  expect(login.body).toEqual({ user, token: expect.any(String) });
  const header = `Bearer ${login.body.token}`;
  const legacy = jwt.sign({}, process.env.JWT_SECRET!, {
    subject: user.id, issuer: "krikbuzz", expiresIn: "1h",
  });
  await request(app).get("/api/auth/me").set("Authorization", `Bearer ${legacy}`).expect(200, { user });
  await request(app).get("/api/auth/me").set("Authorization", header).expect(200, { user });
  await request(app).post(simulate).set("Authorization", header).send({ role: "admin" }).expect(403);

  await database.user.update({ where: { email }, data: { role: "admin" } });
  await ensureMatch(matchId);
  const simulated = await request(app).post(simulate).set("Authorization", header).expect(200);
  expect(simulated.body.ball).toMatchObject({ type: "ball", matchId, seq: 1 });
  await database.user.update({ where: { email }, data: { role: "fan" } });
  await request(app).post(simulate).set("Authorization", header).expect(403);

  for (const address of [email, `missing-${email}`]) {
    await request(app).post("/api/auth/login")
      .send({ email: address, password: "incorrect" })
      .expect(401, { error: "Incorrect email or password." });
  }

  const expired = jwt.sign({}, process.env.JWT_SECRET!, {
    subject: user.id, issuer: "krikbuzz", expiresIn: -1,
  });
  await request(app).post(simulate).set("Authorization", `Bearer ${expired}`).expect(401);
  await database.user.delete({ where: { email } });
  await request(app).get("/api/auth/me").set("Authorization", header).expect(401);
});

test("the simulator rejects missing and invalid credentials", async () => {
  await request(app).post(simulate).expect(401);
  for (const header of ["Basic invalid", "Bearer invalid", "Bearer"]) {
    await request(app).post(simulate).set("Authorization", header).expect(401);
  }
});
