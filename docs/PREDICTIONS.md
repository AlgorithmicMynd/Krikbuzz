# Over predictions and leaderboard · Phase 4

## 1. Data model and uniqueness

`server/prisma/schema.prisma` adds a `PredictionBucket` enum (`"0-5"`, `"6-10"`,
`"11+"` via `@map`) and a `Prediction` table (`20261227181507_predictions`).

| Field / Index | Why it is designed this way |
| --- | --- |
| `(matchId, cycle)` FK to `MatchRun` | Links predictions to a specific game cycle without requiring `Innings 2` to exist yet when a fan predicts ahead during Innings 1 or the innings break. |
| `@@unique([matchId, cycle, innings, over, userId])` | Enforces at most one prediction per fan per over in PostgreSQL, even under concurrent requests (`P2002` → HTTP `409`). |
| `points Int?` (`null` until scored) | Distinguishes unscored predictions (`null`) from a scored `0` (miss by two buckets), so scoring updates `where: { points: null }` at most once. |

## 2. Serializing locking with deliveries

A fan may predict an over only **before** its first delivery is bowled—including
an illegal delivery such as a wide or no-ball (`M4`).

To eliminate race conditions between `POST /api/matches/:id/predictions` and
`recordDelivery`:

- `createPrediction` (`server/src/cricket/predictions.ts`) starts a PostgreSQL
  transaction with `SELECT "id" FROM "Match" WHERE "id" = $1 FOR UPDATE`.
- `recordDelivery` (`server/src/cricket/deliveries.ts`) starts its transaction
  with `UPDATE "Match" ...`, which takes an exclusive row lock on the same
  `Match` row.
- PostgreSQL serializes both transactions on that single row. If a delivery
  commits first—even a wide with `legalBalls` unchanged—it inserts a `Ball` row
  for that `(matchId, cycle, innings, over)`. When `createPrediction` acquires
  the lock next, `ball.count > 0` rejects the prediction with HTTP `409`.

## 3. Exact-once scoring and live leaderboard

- Inside `recordDelivery`'s transaction, right after inserting a `Ball`, we check
  `(ball.isLegal && ball.legalBalls % 6 === 0) || next.complete` (covering both
  6-ball overs and mid-over innings ends like a chase or all-out).
- `scoreOverPredictions` sums `Ball.runs` (bat runs + extras) for that over,
  maps the total to `"0-5"`, `"6-10"`, or `"11+"`, and scores all `points: null`
  predictions in that over atomically: **10** points for exact, **3** for
  adjacent (`distance === 1`), **0** otherwise.
- `GET /api/matches/:id/leaderboard` aggregates scored predictions across the
  match ordered by total `points DESC`, `exactCount DESC`, `adjacentCount DESC`,
  and `name ASC`, assigning shared competition ranks on tied point totals.
- On the client, `client/src/Predictions.tsx` watches `match` from
  `useLiveMatch` and refreshes `/api/matches/demo/leaderboard` and
  `/api/matches/demo/predictions` immediately whenever an over-ending `Ball`
  arrives over WebSocket. Because scoring commits in the same transaction
  before `publishBall`, the updated leaderboard is already ready to read while
  keeping `/ws` strictly `"type": "ball"`.
