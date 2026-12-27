import { database } from "../database.js";
import { publishBall } from "../realtime/hub.js";
import { scoreOverPredictions } from "./predictions.js";
import { presentBall } from "./presenter.js";
import { matchResult, scoreDelivery, type Outcome } from "./scoring.js";

export const tickMs = 2500;

export async function recordDelivery(matchId: string, outcome: Outcome, scheduled = false) {
  const ball = await database.$transaction(async (tx) => {
    // Incrementing first locks this match until the transaction commits.
    const now = Date.now();
    const claim = await tx.match.updateMany({
      where: { id: matchId, nextTickAt: scheduled ? { lte: new Date(now) } : undefined },
      data: {
        lastSeq: { increment: 1 },
        nextTickAt: scheduled ? new Date(now + tickMs) : undefined,
      },
    });
    if (!claim.count) return null;

    const match = await tx.match.findUniqueOrThrow({
      where: { id: matchId },
      include: {
        teams: {
          orderBy: { batOrder: "asc" },
          include: { players: { orderBy: { position: "asc" } } },
        },
      },
    });
    let innings = await tx.innings.findFirstOrThrow({
      where: { matchId },
      orderBy: [{ cycle: "desc" }, { number: "desc" }],
    });

    // Keep the final score visible until the very next delivery.
    if (innings.complete && innings.number === 1) {
      innings = await tx.innings.create({
        data: { matchId, cycle: innings.cycle, number: 2, target: innings.runs + 1 },
      });
    } else if (innings.complete) {
      const cycle = innings.cycle + 1;
      await tx.matchRun.create({ data: { matchId, cycle } });
      innings = await tx.innings.create({ data: { matchId, cycle, number: 1 } });
    }

    const { cycle, number } = innings;
    const { ball, next } = scoreDelivery(innings, outcome);
    const batter = match.teams[number - 1].players[innings.striker];
    const bowlingTeam = match.teams[2 - number];
    const bowler = bowlingTeam.players[bowlingTeam.players.length - ball.over];

    await tx.innings.update({
      where: { matchId_cycle_number: { matchId, cycle, number } },
      data: next,
    });
    if (number === 2 && next.complete) {
      const [first, second] = match.teams;
      await tx.matchRun.update({
        where: { matchId_cycle: { matchId, cycle } },
        data: { result: matchResult(first.name, second.name, next) },
      });
    }

    const created = await tx.ball.create({
      data: {
        matchId, seq: match.lastSeq, cycle, innings: number,
        batterId: batter.id, bowlerId: bowler.id, ...ball,
      },
      include: { batter: true, bowler: true },
    });

    if ((ball.isLegal && ball.legalBalls % 6 === 0) || next.complete) {
      await scoreOverPredictions(tx, matchId, cycle, number, ball.over);
    }

    return created;
  });

  if (ball) publishBall(presentBall(ball));
  return ball;
}
