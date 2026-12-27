export const oversPerInnings = 5;

export type State = {
  runs: number;
  wickets: number;
  legalBalls: number;
  striker: number;
  partner: number;
  freeHit: boolean;
  target: number | null;
  complete: boolean;
};

type BatRuns = 0 | 1 | 2 | 3 | 4 | 6;
export type Outcome = BatRuns | "wide" | "bowled" | { noBall: BatRuns };

export function scoreboard(runs: number, legalBalls: number) {
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls === 0 ? 0 : Number((runs * 6 / legalBalls).toFixed(2));
  return { overs, runRate };
}

export function scoreDelivery(before: State, outcome: Outcome) {
  if (before.complete) throw new Error("Cannot add a delivery to a completed innings");

  const noBall = typeof outcome === "object";
  let extra: "noBall" | "wide" | null = null;
  if (noBall) extra = "noBall";
  if (outcome === "wide") extra = "wide";
  const isLegal = extra === null;
  const isWicket = outcome === "bowled" && !before.freeHit;
  let batRuns: number = typeof outcome === "number" ? outcome : 0;
  if (noBall) batRuns = outcome.noBall;
  const penalty = isLegal ? 0 : 1;

  // A winning penalty ends play before the shot. Boundaries otherwise count in full.
  if (before.target !== null) {
    const needed = before.target - before.runs - penalty;
    if (needed <= 0) batRuns = 0;
    else if (batRuns < 4) batRuns = Math.min(needed, batRuns);
  }

  const runs = batRuns + penalty;
  const score = before.runs + runs;
  const wickets = before.wickets + Number(isWicket);
  const legalBalls = before.legalBalls + Number(isLegal);
  const complete = wickets === 10 || legalBalls === oversPerInnings * 6
    || (before.target !== null && score >= before.target);

  let { striker, partner } = before;
  if (isWicket && !complete) striker = wickets + 1;
  if (batRuns % 2 === 1) [striker, partner] = [partner, striker];
  if (isLegal && legalBalls % 6 === 0) [striker, partner] = [partner, striker];

  return {
    ball: {
      over: Math.floor(before.legalBalls / 6) + 1,
      ball: before.legalBalls % 6 + 1,
      freeHit: before.freeHit,
      runs, batRuns, extra, isLegal, isWicket, score, wickets, legalBalls,
    },
    next: {
      target: before.target,
      runs: score, wickets, legalBalls, striker, partner, complete,
      freeHit: noBall || (before.freeHit && !isLegal),
    },
  };
}

export function matchResult(first: string, second: string, chase: State) {
  if (!chase.complete || chase.target === null) throw new Error("Chase still pending");
  const margin = chase.target - 1 - chase.runs;
  if (margin === 0) return "Match tied";
  if (margin > 0) return `${first} won by ${margin} run${margin === 1 ? "" : "s"}`;
  const left = 10 - chase.wickets;
  return `${second} won by ${left} wicket${left === 1 ? "" : "s"}`;
}
