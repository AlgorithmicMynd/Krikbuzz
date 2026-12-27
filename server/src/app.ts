import express, { type ErrorRequestHandler } from "express";
import type { HealthResponse } from "@krikbuzz/shared";
import { authRoutes } from "./auth/routes.js";
import { matchRoutes } from "./cricket/routes.js";

export const app = express();

app.get("/api/health", (_request, response) => {
  const health: HealthResponse = { status: "ok" };
  response.json(health);
});

app.use(express.json({ limit: "16kb" }));
app.use("/api/auth", authRoutes);

app.use("/api/matches", matchRoutes);

const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error.type === "entity.parse.failed") {
    response.status(400).json({ error: "Invalid JSON." });
    return;
  }
  if (error.type === "entity.too.large") {
    response.status(413).json({ error: "Request too large." });
    return;
  }
  console.error("Request failed", error.name, error.code);
  response.status(500).json({ error: "Could not complete the request." });
};

app.use(handleError);
