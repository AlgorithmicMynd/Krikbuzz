import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AuthResponse,
  LeaderboardEntry,
  MatchScore,
  PredictionBucket,
  PredictionItem,
} from "@krikbuzz/shared";
import { authorizedRequest } from "./session";

const buckets: PredictionBucket[] = ["0-5", "6-10", "11+"];

type StartedOver = { innings: number; over: number };

type PredictionsProps = {
  match: MatchScore | undefined;
  session: AuthResponse | null;
  onSessionChange: (session: AuthResponse | null) => void;
};

function overKey(innings: number, over: number) {
  return `${innings}-${over}`;
}

function pointsLabel(points: number | null) {
  if (points === null) return "Pending";
  if (points === 10) return "+10 pts (Exact)";
  if (points === 3) return "+3 pts (Adjacent)";
  return "0 pts";
}

export function Predictions({ match, session, onSessionChange }: PredictionsProps) {
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardError, setLeaderboardError] = useState("");
  const [predictions, setPredictions] = useState<PredictionItem[]>([]);
  const [startedOvers, setStartedOvers] = useState<StartedOver[]>([]);
  const [selectedInnings, setSelectedInnings] = useState(1);
  const [selectedOver, setSelectedOver] = useState(1);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>("6-10");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const latestBall = match?.recentBalls.at(-1);
  const overBoundaryKey =
    latestBall && match && ((latestBall.isLegal && latestBall.legalBalls % 6 === 0) || match.complete)
      ? latestBall.seq
      : 0;

  const refreshLeaderboard = useCallback(async () => {
    try {
      const response = await fetch("/api/matches/demo/leaderboard", {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error("Leaderboard unavailable");
      const data: { leaderboard: LeaderboardEntry[] } = await response.json();
      setLeaderboard(data.leaderboard);
      setLeaderboardError("");
    } catch {
      setLeaderboardError("Could not refresh leaderboard.");
    }
  }, []);

  const refreshMyPredictions = useCallback(async () => {
    if (!session) {
      setPredictions([]);
      setStartedOvers([]);
      return;
    }
    try {
      const result = await authorizedRequest(session, "/api/matches/demo/predictions", "GET");
      if (!result) {
        onSessionChange(null);
        return;
      }
      onSessionChange(result.session);
      if (!result.response.ok) return;
      const data: {
        predictions: PredictionItem[];
        startedOvers: StartedOver[];
      } = await result.response.json();
      setPredictions(data.predictions);
      setStartedOvers(data.startedOvers);
    } catch {
      // Keep existing state until next refresh or reconnect.
    }
  }, [session, onSessionChange]);

  useEffect(() => {
    void refreshLeaderboard();
  }, [refreshLeaderboard, overBoundaryKey, match?.cycle]);

  useEffect(() => {
    void refreshMyPredictions();
  }, [refreshMyPredictions, overBoundaryKey, match?.cycle]);

  // Immediately reflect newly bowled overs from the WebSocket feed (including wides).
  const startedSet = useMemo(() => {
    const keys = new Set(startedOvers.map(item => overKey(item.innings, item.over)));
    if (match) {
      for (const ball of match.recentBalls) {
        keys.add(overKey(ball.innings, ball.over));
      }
      const completedOvers = Math.floor(match.legalBalls / 6);
      for (let over = 1; over <= completedOvers; over++) {
        keys.add(overKey(match.innings, over));
      }
      if (match.legalBalls > completedOvers * 6) {
        keys.add(overKey(match.innings, completedOvers + 1));
      }
    }
    return keys;
  }, [startedOvers, match]);

  const predictedMap = useMemo(() => {
    const map = new Map<string, PredictionItem>();
    for (const item of predictions) {
      map.set(overKey(item.innings, item.over), item);
    }
    return map;
  }, [predictions]);

  const openSlots = useMemo(() => {
    if (!match) return [];
    if (match.innings === 2 && match.complete) return [];
    const slots: Array<{ innings: number; over: number }> = [];
    const startInnings = match.innings === 1 && match.complete ? 2 : match.innings;
    for (let innings = startInnings; innings <= 2; innings++) {
      for (let over = 1; over <= match.oversLimit; over++) {
        const key = overKey(innings, over);
        if (!startedSet.has(key) && !predictedMap.has(key)) {
          slots.push({ innings, over });
        }
      }
    }
    return slots;
  }, [match, startedSet, predictedMap]);

  useEffect(() => {
    if (!openSlots.length) return;
    const stillOpen = openSlots.some(
      slot => slot.innings === selectedInnings && slot.over === selectedOver,
    );
    if (!stillOpen) {
      setSelectedInnings(openSlots[0].innings);
      setSelectedOver(openSlots[0].over);
    }
  }, [openSlots, selectedInnings, selectedOver]);

  async function submitPrediction() {
    if (!session || !match) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await authorizedRequest(session, "/api/matches/demo/predictions", "POST", {
        innings: selectedInnings,
        over: selectedOver,
        bucket: selectedBucket,
      });
      if (!result) {
        onSessionChange(null);
        setError("Your session ended. Please log in again.");
        return;
      }
      onSessionChange(result.session);
      const data = await result.response.json();
      if (!result.response.ok) {
        setError(data.error ?? "Could not save prediction.");
        void refreshMyPredictions();
        return;
      }
      setNotice(`Locked in ${selectedBucket} for Innings ${selectedInnings}, Over ${selectedOver}.`);
      await refreshMyPredictions();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 tabular-nums">
      <section aria-label="Over predictions" className="rounded-3xl bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold">Over predictions</h2>
          <span className="text-xs font-medium text-slate-600">10 pts exact · 3 pts adjacent</span>
        </div>

        {!session ? (
          <p className="mt-3 text-sm text-slate-600">
            Log in on the right to predict runs before an over starts.
          </p>
        ) : !match ? (
          <p className="mt-3 text-sm text-slate-600">Loading match overs…</p>
        ) : (
          <div className="mt-4 space-y-4">
            {openSlots.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700" role="status">
                {match.innings === 2 && match.complete
                  ? "Cycle complete. New overs open when the next cycle starts."
                  : "All remaining overs in this cycle are locked or predicted."}
              </p>
            ) : (
              <>
                <div>
                  <label htmlFor="prediction-over">Choose an upcoming over</label>
                  <select
                    id="prediction-over"
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base"
                    value={overKey(selectedInnings, selectedOver)}
                    disabled={busy}
                    onChange={event => {
                      const [innings, over] = event.target.value.split("-").map(Number);
                      setSelectedInnings(innings);
                      setSelectedOver(over);
                      setError("");
                      setNotice("");
                    }}
                  >
                    {openSlots.map(slot => (
                      <option key={overKey(slot.innings, slot.over)} value={overKey(slot.innings, slot.over)}>
                        Innings {slot.innings} · Over {slot.over}
                      </option>
                    ))}
                  </select>
                </div>

                <fieldset className="space-y-2">
                  <legend className="text-sm font-semibold">Predicted runs in the over</legend>
                  <div className="grid grid-cols-3 gap-2">
                    {buckets.map(bucket => {
                      const active = selectedBucket === bucket;
                      return (
                        <button
                          key={bucket}
                          type="button"
                          aria-pressed={active}
                          disabled={busy}
                          onClick={() => setSelectedBucket(bucket)}
                          className={`rounded-xl border px-3 py-3 text-sm font-bold transition ${
                            active
                              ? "border-emerald-800 bg-emerald-900 text-white"
                              : "border-slate-300 bg-slate-50 text-emerald-950 hover:bg-slate-100"
                          }`}
                        >
                          {bucket}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => void submitPrediction()}
                >
                  {busy ? "Saving…" : `Predict ${selectedBucket} runs`}
                </button>
              </>
            )}

            {notice && <p role="status" className="text-sm font-medium text-emerald-800">{notice}</p>}
            {error && <p role="alert" className="text-sm text-red-800">{error}</p>}

            {predictions.length > 0 && (
              <div className="border-t border-slate-100 pt-4">
                <h3 className="text-sm font-semibold text-slate-700">Your predictions · Demo {match.cycle}</h3>
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {predictions.map(item => (
                    <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                      <span>
                        Innings {item.innings}, Over {item.over} · <strong>{item.bucket}</strong>
                      </span>
                      <span className={item.points === 10 ? "font-bold text-emerald-800" : "text-slate-600"}>
                        {pointsLabel(item.points)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      <section aria-label="Leaderboard" className="rounded-3xl bg-white p-6 sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold">Leaderboard</h2>
          <span className="text-xs font-medium text-slate-600">Updates at over end</span>
        </div>

        {leaderboardError && <p role="status" className="mt-2 text-sm text-amber-800">{leaderboardError}</p>}

        {leaderboard.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            No scored predictions yet. Predict an upcoming over to appear here once it finishes.
          </p>
        ) : (
          <ol className="mt-3 divide-y divide-slate-100 text-sm">
            {leaderboard.map(entry => {
              const isMe = session?.user.id === entry.userId;
              return (
                <li
                  key={entry.userId}
                  className={`flex items-center justify-between gap-3 py-3 ${isMe ? "font-semibold text-emerald-900" : ""}`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-6 text-slate-500">#{entry.rank}</span>
                    <span className="truncate">{entry.name}{isMe ? " (You)" : ""}</span>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="font-bold">{entry.points} pts</span>
                    <span className="ml-2 text-xs text-slate-500">
                      {entry.exactCount} exact · {entry.scoredCount} overs
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
