import type { LeaderboardEntry, PredictionBucket, PredictionItem } from "@krikbuzz/shared";
import { z } from "zod";
import { database } from "../database.js";
import { Prisma, type PredictionBucket as DbBucket } from "../generated/prisma/client.js";
import { oversPerInnings } from "./scoring.js";

export const buckets = ["0-5", "6-10", "11+"] as const;

const toDbBucket: Record<PredictionBucket, DbBucket> = {
  "0-5": "b0_5",
  "6-10": "b6_10",
  "11+": "b11_plus",
};

const fromDbBucket: Record<DbBucket, PredictionBucket> = {
  b0_5: "0-5",
  b6_10: "6-10",
  b11_plus: "11+",
};

export const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(oversPerInnings),
  bucket: z.enum(buckets),
});

export type PredictionInput = z.infer<typeof predictionSchema>;

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function scoreBucket(predicted: PredictionBucket, actual: PredictionBucket): number {
  const distance = Math.abs(buckets.indexOf(predicted) - buckets.indexOf(actual));
  if (distance === 0) return 10;
  if (distance === 1) return 3;
  return 0;
}

function presentPrediction(row: {
  id: string;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: DbBucket;
  points: number | null;
  createdAt: Date;
}): PredictionItem {
  return {
    id: row.id,
    matchId: row.matchId,
    cycle: row.cycle,
    innings: row.innings,
    over: row.over,
    bucket: fromDbBucket[row.bucket],
    points: row.points,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Scores all unscored predictions for a completed over inside the same
 * PostgreSQL transaction as the over-ending delivery.
 */
export async function scoreOverPredictions(
  tx: Prisma.TransactionClient,
  matchId: string,
  cycle: number,
  innings: number,
  over: number,
) {
  const pending = await tx.prediction.findMany({
    where: { matchId, cycle, innings, over, points: null },
    select: { bucket: true },
  });
  if (pending.length === 0) return;

  const totals = await tx.ball.aggregate({
    where: { matchId, cycle, innings, over },
    _sum: { runs: true },
  });
  const actual = bucketForRuns(totals._sum.runs ?? 0);
  const scoredAt = new Date();

  const distinctDbBuckets = [...new Set(pending.map(row => row.bucket))];
  for (const dbBucket of distinctDbBuckets) {
    const points = scoreBucket(fromDbBucket[dbBucket], actual);
    await tx.prediction.updateMany({
      where: { matchId, cycle, innings, over, bucket: dbBucket, points: null },
      data: { points, scoredAt },
    });
  }
}

type CreatePredictionResult =
  | { kind: "created"; prediction: PredictionItem }
  | { kind: "not_found" }
  | { kind: "unauthorized" }
  | { kind: "locked"; message: string }
  | { kind: "duplicate"; message: string };

/**
 * Persists one prediction per user/cycle/innings/over before the first delivery
 * of that over. Takes a Match row lock so locking serializes with recordDelivery.
 */
export async function createPrediction(
  matchId: string,
  userId: string,
  input: PredictionInput,
): Promise<CreatePredictionResult> {
  try {
    return await database.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Match" WHERE "id" = ${matchId} FOR UPDATE
      `;
      if (locked.length === 0) return { kind: "not_found" };

      const latest = await tx.innings.findFirstOrThrow({
        where: { matchId },
        orderBy: [{ cycle: "desc" }, { number: "desc" }],
      });

      if (latest.number === 2 && latest.complete) {
        return {
          kind: "locked",
          message: "This match cycle is complete. Wait for the next cycle to begin.",
        };
      }
      if (input.innings < latest.number || (input.innings === latest.number && latest.complete)) {
        return {
          kind: "locked",
          message: `Innings ${input.innings} has already ended.`,
        };
      }

      const ballsInOver = await tx.ball.count({
        where: { matchId, cycle: latest.cycle, innings: input.innings, over: input.over },
      });
      if (ballsInOver > 0) {
        return {
          kind: "locked",
          message: `Over ${input.over} has already started.`,
        };
      }

      const created = await tx.prediction.create({
        data: {
          matchId,
          cycle: latest.cycle,
          innings: input.innings,
          over: input.over,
          userId,
          bucket: toDbBucket[input.bucket],
        },
      });

      return { kind: "created", prediction: presentPrediction(created) };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return { kind: "duplicate", message: "You already predicted this over." };
      }
      if (error.code === "P2003") {
        return { kind: "unauthorized" };
      }
    }
    throw error;
  }
}

export async function getMatchLeaderboard(matchId: string): Promise<LeaderboardEntry[] | null> {
  const match = await database.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });
  if (!match) return null;

  const scored = await database.prediction.findMany({
    where: { matchId, points: { not: null } },
    select: {
      userId: true,
      points: true,
      user: { select: { name: true } },
    },
  });

  const totals = new Map<string, Omit<LeaderboardEntry, "rank">>();
  for (const row of scored) {
    const pts = row.points ?? 0;
    let entry = totals.get(row.userId);
    if (!entry) {
      entry = {
        userId: row.userId,
        name: row.user.name,
        points: 0,
        exactCount: 0,
        adjacentCount: 0,
        scoredCount: 0,
      };
      totals.set(row.userId, entry);
    }
    entry.points += pts;
    entry.scoredCount += 1;
    if (pts === 10) entry.exactCount += 1;
    else if (pts === 3) entry.adjacentCount += 1;
  }

  const sorted = [...totals.values()].sort(
    (a, b) =>
      b.points - a.points ||
      b.exactCount - a.exactCount ||
      b.adjacentCount - a.adjacentCount ||
      a.name.localeCompare(b.name) ||
      a.userId.localeCompare(b.userId),
  );

  let rank = 1;
  return sorted.map((entry, index) => {
    if (index > 0 && entry.points < sorted[index - 1].points) {
      rank = index + 1;
    }
    return { ...entry, rank };
  });
}

export async function getUserMatchPredictions(matchId: string, userId: string) {
  const match = await database.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });
  if (!match) return null;

  const latest = await database.innings.findFirstOrThrow({
    where: { matchId },
    orderBy: [{ cycle: "desc" }, { number: "desc" }],
  });

  const [rows, started] = await Promise.all([
    database.prediction.findMany({
      where: { matchId, cycle: latest.cycle, userId },
      orderBy: [{ innings: "asc" }, { over: "asc" }],
    }),
    database.ball.findMany({
      where: { matchId, cycle: latest.cycle },
      distinct: ["innings", "over"],
      select: { innings: true, over: true },
    }),
  ]);

  return {
    cycle: latest.cycle,
    predictions: rows.map(presentPrediction),
    startedOvers: started,
  };
}
