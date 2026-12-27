import { expect, test } from "vitest";
import { matchResult, scoreboard, scoreDelivery, type State } from "../src/cricket/scoring.js";

const start: State = {
  runs: 0, wickets: 0, legalBalls: 0, striker: 0, partner: 1,
  freeHit: false, target: null, complete: false,
};

test("extras can repeat the sixth slot and carry a free hit to the next legal ball", () => {
  const fifth = { ...start, legalBalls: 5, runs: 6 };
  const noBall = scoreDelivery(fifth, { noBall: 1 });
  expect(noBall.ball).toMatchObject({ runs: 2, batRuns: 1, ball: 6, isLegal: false });
  const wide = scoreDelivery({ ...fifth, ...noBall.next }, "wide");
  expect(wide.next).toMatchObject({ legalBalls: 5, runs: 9, striker: 1, freeHit: true });
  const sixth = scoreDelivery({ ...fifth, ...wide.next }, "bowled");
  expect(sixth.next).toMatchObject({ wickets: 0, legalBalls: 6, striker: 0, freeHit: false });
  expect(sixth.ball).toMatchObject({ over: 1, ball: 6, score: 9 });
  expect(scoreboard(9, 6)).toEqual({ overs: "1.0", runRate: 9 });
  expect(scoreboard(9, 7)).toEqual({ overs: "1.1", runRate: 7.71 });
  expect(scoreboard(2, 0).runRate).toBe(0);
});

test("rotate after odd runs and again on over completion", () => {
  expect(scoreDelivery(start, 3).next.striker).toBe(1);
  expect(scoreDelivery(start, 4).next.striker).toBe(0);
  expect(scoreDelivery({ ...start, legalBalls: 5 }, 1).next.striker).toBe(0);
  expect(scoreDelivery({ ...start, legalBalls: 6 }, "wide").next.striker).toBe(0);
  expect(scoreDelivery({ ...start, legalBalls: 5 }, "bowled").next)
    .toMatchObject({ striker: 1, partner: 2, wickets: 1 });
});

test("ten wickets or thirty legal balls end an innings", () => {
  const allOut = scoreDelivery({ ...start, wickets: 9 }, "bowled");
  expect(allOut.next.complete).toBe(true);
  expect(() => scoreDelivery({ ...start, ...allOut.next }, 1)).toThrow();
  const last = { ...start, legalBalls: 29 };
  expect(scoreDelivery(last, "wide").next.complete).toBe(false);
  expect(scoreDelivery(last, 0).next.complete).toBe(true);
});

test("chase ends on winning run or penalty and credits full winning boundaries", () => {
  const chase = { ...start, runs: 30, target: 31 };
  expect(scoreDelivery(chase, { noBall: 6 }).ball).toMatchObject({ runs: 1, batRuns: 0 });
  expect(scoreDelivery(chase, "wide").next.complete).toBe(true);
  expect(scoreDelivery(chase, 3).ball.runs).toBe(1);
  expect(scoreDelivery(chase, 6).next).toMatchObject({ runs: 36, complete: true });
  const finished = { ...chase, complete: true };
  expect(matchResult("A", "B", finished)).toBe("Match tied");
  expect(matchResult("A", "B", { ...finished, runs: 29 })).toBe("A won by 1 run");
  expect(matchResult("A", "B", { ...finished, runs: 31 })).toBe("B won by 10 wickets");
});
