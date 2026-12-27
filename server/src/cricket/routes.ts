import { Router } from "express";
import type { MatchScore } from "@krikbuzz/shared";
import { database } from "../database.js";
import { authenticate, requireAdmin } from "../auth/permissions.js";
import { recordDelivery } from "./deliveries.js";
import { presentBall } from "./presenter.js";
import { randomOutcome } from "./simulator.js";
import { oversPerInnings, scoreboard } from "./scoring.js";

export { presentBall };

export const matchRoutes = Router();

matchRoutes.get("/", async (_request, response) => {
  // Read the sequence and nested scores from the same database snapshot.
  const [rows] = await database.$transaction([
    database.match.findMany({
      orderBy: { id: "asc" },
      include: {
        teams: { orderBy: { batOrder: "asc" } },
        cycles: {
          orderBy: { cycle: "desc" }, take: 1,
          include: {
            innings: {
              orderBy: { number: "desc" }, take: 1,
              include: {
                balls: {
                  orderBy: { seq: "desc" }, take: 6,
                  include: { batter: true, bowler: true },
                },
              },
            },
          },
        },
      },
    }),
  ], { isolationLevel: "RepeatableRead" });

  const matches = rows.map(({ id, lastSeq, teams, cycles }): MatchScore => {
    const game = cycles[0];
    const current = game.innings[0];
    return {
      id, seq: lastSeq, cycle: game.cycle, innings: current.number,
      battingTeam: teams[current.number - 1].name,
      bowlingTeam: teams[2 - current.number].name,
      runs: current.runs, wickets: current.wickets, legalBalls: current.legalBalls,
      ...scoreboard(current.runs, current.legalBalls),
      oversLimit: oversPerInnings,
      target: current.target, complete: current.complete, result: game.result,
      recentBalls: current.balls.reverse().map(presentBall),
    };
  });
  response.json({ matches });
});

matchRoutes.get("/:id/balls", async (request, response) => {
  const raw = request.query.since ?? "0";
  if (typeof raw !== "string" || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    response.status(400).json({ error: "since must be a non-negative integer." });
    return;
  }
  const matchId = request.params.id;
  const match = await database.match.findUnique({ where: { id: matchId } });
  if (!match) {
    response.status(404).json({ error: "Match not found." });
    return;
  }
  const since = Number(raw);
  const balls = since >= match.lastSeq ? [] : await database.ball.findMany({
    where: { matchId, seq: { gt: since, lte: match.lastSeq } },
    orderBy: { seq: "asc" },
    include: { batter: true, bowler: true },
  });
  response.json({ balls: balls.map(presentBall) });
});

matchRoutes.post<{ id: string }>("/:id/simulate", authenticate, requireAdmin, async (request, response) => {
  const ball = await recordDelivery(request.params.id, randomOutcome());
  if (!ball) {
    response.status(404).json({ error: "Match not found." });
    return;
  }
  response.json({ ball: presentBall(ball) });
});
