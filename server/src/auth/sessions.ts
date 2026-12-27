import { createHash, randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import type { AuthResponse, PublicUser } from "@krikbuzz/shared";
import type { Prisma, RefreshSession } from "../generated/prisma/client.js";
import { database } from "../database.js";
import { issueToken } from "./token.js";

const cookieName = "krikbuzz_refresh";
const options = {
  path: "/api/auth",
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
};

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function cookieHash(request: Request) {
  const cookie = request.headers.cookie?.split(";").map(part => part.trim())
    .find(part => part.startsWith(cookieName + "="));
  return cookie ? digest(cookie.slice(cookieName.length + 1)) : undefined;
}

export async function startSession(tx: Prisma.TransactionClient, user: PublicUser) {
  const token = randomBytes(32).toString("hex");
  await tx.refreshSession.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date() } } });
  const session = await tx.refreshSession.create({
    data: { userId: user.id, tokenHash: digest(token), expiresAt: new Date(Date.now() + 7 * 86400000) },
  });
  return { user, session, token };
}

export function sendSession(response: Response, grant: {
  user: PublicUser;
  session: RefreshSession;
  token: string;
}) {
  const { id, name, email, role } = grant.user;
  const body: AuthResponse = {
    token: issueToken(grant.user, grant.session.id),
    user: { id, name, email, role },
  };
  response.cookie(cookieName, grant.token, { ...options, expires: grant.session.expiresAt });
  response.json(body);
}

export async function refresh(request: Request, response: Response) {
  const tokenHash = cookieHash(request);
  const token = randomBytes(32).toString("hex");
  const grant = tokenHash && await database.$transaction(async tx => {
    // Only the first request can replace the currently stored digest.
    const updated = await tx.refreshSession.updateMany({
      where: { tokenHash, expiresAt: { gt: new Date() } },
      data: { tokenHash: digest(token) },
    });
    if (!updated.count) return null;
    const session = await tx.refreshSession.findUniqueOrThrow({
      where: { tokenHash: digest(token) },
      include: { user: true },
    });
    return { session, user: session.user, token };
  });
  if (!grant) {
    // A concurrent winner may already have set a newer cookie.
    response.status(401).json({ error: "Please log in again." });
    return;
  }
  sendSession(response, grant);
}

export async function logout(request: Request, response: Response) {
  const tokenHash = cookieHash(request);
  if (tokenHash) await database.refreshSession.deleteMany({ where: { tokenHash } });
  response.clearCookie(cookieName, options);
  response.sendStatus(204);
}
