import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import type { PublicUser } from "@krikbuzz/shared";

const secret = z.string().min(32).parse(process.env.JWT_SECRET);
const issuer = "krikbuzz";
const identity = z.object({
  sub: z.uuid(),
  exp: z.number(),
});
const claims = identity.extend({
  role: z.enum(["fan", "admin"]),
  sid: z.uuid(),
});
// Previously issued tokens have neither role nor session ID.
const legacy = identity.extend({ role: z.never().optional(), sid: z.never().optional() });
const accessToken = claims.or(legacy);

export function issueToken(user: PublicUser, sessionId: string) {
  return jwt.sign({ role: user.role, sid: sessionId }, secret, {
    subject: user.id,
    jwtid: randomUUID(),
    issuer,
    algorithm: "HS256",
    expiresIn: "15m",
  });
}

export function verifyToken(token: string) {
  try {
    const payload = jwt.verify(token, secret, { issuer, algorithms: ["HS256"] });
    return accessToken.safeParse(payload).data;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return undefined;
    throw error;
  }
}
