import type { Ball, MatchScore } from "@krikbuzz/shared";

/**
 * Applies a single committed Ball event onto the client's MatchScore snapshot,
 * handling innings transitions, cycle rollovers and match results cleanly.
 */
export function applyBallToMatch(prev: MatchScore, ball: Ball): MatchScore {
  if (ball.seq <= prev.seq) return prev;

  let battingTeam = prev.battingTeam;
  let bowlingTeam = prev.bowlingTeam;
  let target = prev.target;
  let result = prev.result;
  let recentBalls: Ball[];

  if (ball.cycle !== prev.cycle) {
    if (prev.innings === 2) {
      [battingTeam, bowlingTeam] = [prev.bowlingTeam, prev.battingTeam];
    }
    target = null;
    result = null;
    recentBalls = [ball];
  } else if (ball.innings !== prev.innings) {
    [battingTeam, bowlingTeam] = [prev.bowlingTeam, prev.battingTeam];
    target = prev.runs + 1;
    result = null;
    recentBalls = [ball];
  } else {
    recentBalls = [...prev.recentBalls, ball].slice(-6);
  }

  const complete =
    ball.wickets === 10 ||
    ball.legalBalls === prev.oversLimit * 6 ||
    (target !== null && ball.score >= target);

  if (ball.innings === 2 && complete && target !== null) {
    const margin = target - 1 - ball.score;
    if (margin === 0) result = "Match tied";
    else if (margin > 0) result = `${bowlingTeam} won by ${margin} run${margin === 1 ? "" : "s"}`;
    else {
      const left = 10 - ball.wickets;
      result = `${battingTeam} won by ${left} wicket${left === 1 ? "" : "s"}`;
    }
  }

  return {
    ...prev,
    seq: ball.seq,
    cycle: ball.cycle,
    innings: ball.innings,
    battingTeam,
    bowlingTeam,
    runs: ball.score,
    wickets: ball.wickets,
    legalBalls: ball.legalBalls,
    overs: ball.overs,
    runRate: ball.runRate,
    target,
    complete,
    result,
    recentBalls,
  };
}
