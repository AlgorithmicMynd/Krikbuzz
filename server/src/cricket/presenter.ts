import type { Ball } from "@krikbuzz/shared";
import type { Prisma } from "../generated/prisma/client.js";
import { scoreboard } from "./scoring.js";

export type StoredBall = Prisma.BallGetPayload<{ include: { batter: true; bowler: true } }>;

/**
 * Formats a persisted Prisma Ball row (with batter/bowler names) into the
 * public WebSocket and HTTP Ball payload.
 */
export function presentBall({ batter, bowler, createdAt, ...row }: StoredBall): Ball {
  return {
    ...row,
    type: "ball",
    batter: batter.name,
    bowler: bowler.name,
    createdAt: createdAt.toISOString(),
    ...scoreboard(row.score, row.legalBalls),
  };
}
