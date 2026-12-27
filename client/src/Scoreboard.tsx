import type { Ball, MatchScore } from "@krikbuzz/shared";
import type { LiveConnectionStatus } from "./useLiveMatch";

function outcome(ball: Ball) {
  if (ball.isWicket) return "Bowled";
  if (ball.extra === "wide") return "Wide";
  if (ball.extra === "noBall") return ball.batRuns ? `No-ball + ${ball.batRuns}` : "No-ball";
  if (!ball.runs) return "Dot ball";
  return ball.runs === 1 ? "1 run" : `${ball.runs} runs`;
}

function matchStatus(match: MatchScore) {
  if (match.result) return match.result;
  if (match.complete) return `${match.bowlingTeam} need ${match.runs + 1} to win`;
  if (!match.target) return "First innings";
  const left = match.oversLimit * 6 - match.legalBalls;
  return `Need ${match.target - match.runs} from ${left} ${left === 1 ? "ball" : "balls"}`;
}

const badgeLabel: Record<LiveConnectionStatus, string> = {
  live: "● Live",
  connecting: "Connecting",
  reconnecting: "Last score · Reconnecting",
};

type ScoreboardProps = {
  match: MatchScore | undefined;
  status: LiveConnectionStatus;
  error: string;
};

export function Scoreboard({ match, status, error }: ScoreboardProps) {
  if (!match) return <p role="status">{error || "Loading match…"}</p>;

  return (
    <section aria-label="Demo match" className="min-w-0 space-y-5 tabular-nums">
      {error && <p role="status" className="rounded-xl bg-amber-100 p-3">{error}</p>}
      <div className="score-panel rounded-3xl p-6 text-white sm:p-8">
        <div className="flex items-center justify-between text-xs font-semibold tracking-widest uppercase">
          <span className="text-lime-300">{badgeLabel[status]} · Demo {match.cycle}</span>
          <span>{match.oversLimit} overs per side</span>
        </div>
        <h2 className="mt-7 text-2xl font-bold tracking-tight sm:text-3xl">
          {match.battingTeam}
          <span className="block text-base font-normal tracking-normal text-emerald-100">vs {match.bowlingTeam}</span>
        </h2>
        <div aria-live="polite" aria-atomic="true" className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-2">
          <strong className="text-6xl tracking-tighter sm:text-7xl">
            {match.runs}<span className="text-lime-300">/{match.wickets}</span>
          </strong>
          <span className="pb-1 text-lg">{match.overs} overs</span>
        </div>
        <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-white/20 pt-4 text-sm font-semibold">
          <span className="text-lime-300">{matchStatus(match)}</span>
          <span>Run rate {match.runRate.toFixed(2)}</span>
        </div>
      </div>
      <div className="rounded-3xl bg-white px-5 py-2 sm:px-8">
        <h2 className="py-4 text-xl font-bold">Recent deliveries</h2>
        {!match.recentBalls.length && <p className="pb-5">Waiting for the first ball…</p>}
        <ol className="divide-y divide-slate-100">
          {match.recentBalls.slice().reverse().map(ball => (
            <li key={ball.seq} className="flex items-center gap-3 py-3 text-sm">
              <span className="w-7 text-slate-600" title={`Sequence ${ball.seq}`}>
                {ball.over - 1}.{ball.ball}
              </span>
              <span className={`delivery ${ball.isWicket ? "wicket" : ""}`}>
                {ball.isWicket ? "W" : ball.runs}
              </span>
              <div className="flex-1">
                <p className="font-semibold">{ball.bowler} <span className="font-normal text-slate-500">to</span> {ball.batter}</p>
                <p className="text-slate-600">{ball.freeHit && "Free hit · "}{outcome(ball)}</p>
              </div>
              <span className="font-semibold">{ball.score}/{ball.wickets}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
