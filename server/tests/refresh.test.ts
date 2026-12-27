import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, expect, test } from "vitest";
import { app } from "../src/app.js";
import { database } from "../src/database.js";

const account = { email: `${randomUUID()}@example.test`, password: "local-test-password", name: "Tester" };
const refresh = (cookie: string) => request(app).post("/api/auth/refresh").set("Cookie", cookie);

afterAll(async () => {
  await database.user.deleteMany({ where: { email: account.email } });
  await database.$disconnect();
});

test("rotation has one winner, reloads the role and preserves the original deadline", async () => {
  const signup = await request(app).post("/api/auth/signup").send(account).expect(201);
  const cookie = signup.get("Set-Cookie")![0];
  expect(cookie.includes("HttpOnly") && cookie.includes("SameSite=Strict")).toBe(true);
  const original = cookie.split(";")[0];
  const claims = jwt.decode(signup.body.token) as jwt.JwtPayload;
  expect(claims.exp! - claims.iat!).toBe(900);
  expect(claims.role).toBe("fan");
  const where = { id: claims.sid };
  const stored = await database.refreshSession.findUniqueOrThrow({ where });
  expect(stored.tokenHash === original.split("=")[1]).toBe(false);
  expect(Math.round((stored.expiresAt.getTime() - Date.now()) / 86400000)).toBe(7);
  await database.user.update({ where: { email: account.email }, data: { role: "admin" } });
  await refresh(original).set("Sec-Fetch-Site", "cross-site").expect(403);
  const results = await Promise.all([refresh(original), refresh(original)]);
  expect(results.map(result => result.status).sort()).toEqual([200, 401]);
  const winner = results.find(result => result.status === 200)!;
  const rotated = winner.get("Set-Cookie")![0].split(";")[0];
  expect(rotated === original).toBe(false);
  expect((jwt.decode(winner.body.token) as jwt.JwtPayload).role).toBe("admin");
  expect((await database.refreshSession.findUniqueOrThrow({ where })).expiresAt).toEqual(stored.expiresAt);
  await refresh(original).expect(401);
  const header = `Bearer ${winner.body.token}`;
  await database.user.update({ where: { email: account.email }, data: { role: "fan" } });
  await request(app).post("/api/matches/demo/simulate").set("Authorization", header).expect(403);
  await request(app).post("/api/auth/logout").set("Cookie", rotated).expect(204);
  await refresh(rotated).expect(401);
  await request(app).get("/api/auth/me").set("Authorization", header).expect(401);
  const login = await request(app).post("/api/auth/login").send(account).expect(200);
  await database.refreshSession.updateMany({
    where: { userId: signup.body.user.id }, data: { expiresAt: new Date(0) },
  });
  await refresh(login.get("Set-Cookie")![0].split(";")[0]).expect(401);
  await request(app).post("/api/auth/refresh").expect(401);
});
