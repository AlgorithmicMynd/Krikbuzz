import type { RequestHandler } from "express";
import { database } from "../database.js";
import { verifyToken } from "./token.js";

declare global {
  namespace Express {
    interface Locals {
      access: NonNullable<ReturnType<typeof verifyToken>>;
    }
  }
}

// Ordinary fan actions only need these signed claims.
export const authenticate: RequestHandler = (request, response, next) => {
  const bearer = /^Bearer +([^\s]+)$/i.exec(request.get("Authorization") ?? "");
  const access = bearer && verifyToken(bearer[1]);
  if (!access) {
    response.set("WWW-Authenticate", "Bearer");
    response.status(401).json({ error: "Sign in with a valid token." });
    return;
  }
  response.locals.access = access;
  next();
};

// Only the account screen and privileged actions need the latest profile.
export async function currentUser(access: Express.Locals["access"]) {
  return database.user.findFirst({
    where: {
      id: access.sub,
      sessions: access.sid
        ? { some: { id: access.sid, expiresAt: { gt: new Date() } } }
        : undefined,
    },
    select: { id: true, name: true, email: true, role: true },
  });
}

export const requireAdmin: RequestHandler = async (_request, response, next) => {
  const user = await currentUser(response.locals.access);
  if (!user) {
    response.status(401).json({ error: "Session ended." });
    return;
  }
  if (user.role !== "admin") {
    response.status(403).json({ error: "Admin access required." });
    return;
  }
  next();
};
