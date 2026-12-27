import bcrypt from "bcrypt";
import { Router } from "express";
import { database } from "../database.js";
import { Prisma } from "../generated/prisma/client.js";
import { credentials, hashPassword, registration } from "./credentials.js";
import { logout, refresh, sendSession, startSession } from "./sessions.js";
import { authenticate, currentUser } from "./permissions.js";

export const authRoutes = Router();

authRoutes.use((request, response, next) => {
  response.set("Cache-Control", "no-store");
  const site = request.get("Sec-Fetch-Site");
  if (request.method === "POST" && site && site !== "same-origin" && site !== "none") {
    response.status(403).json({ error: "Use the same origin for authentication." });
    return;
  }
  next();
});

authRoutes.post("/refresh", refresh);
authRoutes.post("/logout", logout);
authRoutes.get("/me", authenticate, async (_request, response) => {
  const user = await currentUser(response.locals.access);
  if (!user) {
    response.status(401).json({ error: "Session ended." });
    return;
  }
  response.json({ user });
});

authRoutes.post("/signup", async (request, response) => {
  const input = registration.safeParse(request.body);
  if (!input.success) {
    response.status(400).json({
      error: "Enter a name (1–80 characters), a valid email and a password of at least 8 characters and at most 72 bytes.",
    });
    return;
  }

  const { email, name, password } = input.data;
  const passwordHash = await hashPassword(password);
  try {
    const grant = await database.$transaction(async tx => {
      const user = await tx.user.create({ data: { email, name, passwordHash } });
      return startSession(tx, user);
    });
    sendSession(response.status(201), grant);
  } catch (error) {
    // PostgreSQL decides the winner even if two signups arrive together.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      response.status(409).json({ error: "An account already uses this email." });
      return;
    }
    throw error;
  }
});

authRoutes.post("/login", async (request, response) => {
  const input = credentials.safeParse(request.body);
  if (!input.success) {
    response.status(400).json({ error: "Enter a valid email and password." });
    return;
  }

  const { email, password } = input.data;
  const user = await database.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    response.status(401).json({ error: "Incorrect email or password." });
    return;
  }

  const grant = await database.$transaction(tx => startSession(tx, user));
  sendSession(response, grant);
});
