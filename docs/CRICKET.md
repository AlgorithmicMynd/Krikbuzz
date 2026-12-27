# Phase 2 walkthrough

## 1. Keep three counters separate

We chose a five-over exhibition with two fictional XIs, one innings each.
The SRS leaves the match length open. At 2.5 seconds per delivery a full
60 legal balls takes about 150 seconds plus extras. A chase can finish earlier.

| Counter | What changes it | Example |
| --- | --- | --- |
| seq | Every delivery of a match ID, including extras | demo sequence 81 follows 80 across replays |
| cycle | Starting a fresh game under that same ID | Cycle 2 has its own two innings |
| legalBalls | A legal delivery in the current innings | Seven legal balls display as 1.1 overs |

Read server/prisma/schema.prisma like a set of Room entities. Match is the
stable stream. lastSeq is the most recently committed delivery and nextTickAt
schedules the simulator. Team and Player store ordered lineups for each match.
A player's ID identifies them even if two players share a name.

MatchRun represents a single game and its result. Each Innings stores the
current score, chase target, two zero-based batting positions, free hit and
completion flag. Ball stores who faced whom, the outcome and the score right
afterwards. This lets us resume the next delivery without recounting every
event, and replay older deliveries with the exact score at that time.

The composite primary key (matchId, seq) supports ordered catch-up. The
second Ball index groups deliveries by cycle, innings and over for predictions.
Innings, overs and delivery slots in the API start at 1. Repeated illegal
deliveries occupy the same slot. Always key a feed by seq.

## 2. Apply the model

We ran `npm exec -w server -- prisma format`, then
`npm exec -w server -- prisma migrate dev --name match_history --create-only`.
Review [the SQL](../server/prisma/migrations/20261227162006_match_history/migration.sql).
The transaction adds six tables, an extras enum, keys and indexes together.
On another checkout use `npm run db:migrate` to apply pending SQL, then
`npm run db:generate` to rebuild TypeScript bindings. Check the database with
`npm exec -w server -- prisma migrate status`.

## 3. Follow one delivery

server/src/cricket/scoring.ts is a pure function, similar to a Kotlin reducer
that returns the next screen state. It has no timer, network or database calls.
Outcome describes the demo's supported events. scoreDelivery returns a ball
record for history and a next state for the following delivery.

1. Read the slot and the free-hit flag from the previous state.
2. Credit one penalty for a wide or no-ball. A no-ball may include bat runs.
   Keep batRuns separate so an extra never inflates a batter's statistics.
3. Count a legal ball even on a wicket. The demo models bowled dismissals.
   On a free hit a bowled attempt becomes a dot. Another wide or no-ball keeps
   the free hit pending. The demo omits run-outs, byes and multi-run wides.
4. Replace a dismissed striker with the next unused lineup position. Change
   ends on odd completed runs, then again at the end of each legal over.
5. Stop at ten wickets, 30 legal balls or a successful chase. The target is the
   first score plus one. Stop running once the target is reached. A winning
   boundary counts in full unless the preceding penalty already won the match.
   Equal totals at the end produce a tie.
6. scoreboard formats seven legal balls as 1.1. Run rate uses runs × 6 / legal
   balls. We display 0 before the first legal ball. Nine runs after seven balls
   gives 7.71. Dividing by the display string 1.1 would give the wrong answer.

Trace the first test in server/tests/scoring.test.ts. Starting at 6/0 after
five legal balls, a no-ball plus single gives 8/0, then a wide gives 9/0.
The next legal ball consumes the free hit and completes the over at 9/0.
Run `npm test -w server -- scoring.test.ts` for these rules alone.

Rules consulted for the simulator's subset include [ICC playing conditions](https://images.icc-cricket.com/image/upload/prd/rz8dfczzfiwa0pwzmcs3.pdf#page=36)
and [MCC Law 16](https://www.lords.org/getattachment/MCC/All-Laws/2nd-Edition-of-the-2017-code-2019.pdf?lang=en-US#page=26).

## 4. Store one delivery

- server/src/cricket/fixture.ts creates Mumbai Waves, Delhi Kites, 22 fictional players and the first empty innings in one nested Prisma write. ensureMatch preserves existing games on restart.
- server/src/cricket/deliveries.ts runs recordDelivery inside one database transaction. The first UPDATE takes the match row lock and increments lastSeq. A scheduled request must also find nextTickAt due. PostgreSQL serializes competing writers on that row. A failed transaction rolls back the sequence, deadline, score and ball together.
- The transaction reads the latest innings. If the first is complete it creates the chase. If the second is complete it opens the next cycle. This leaves the result visible until the next delivery. Batting positions use the ordered lineup. The last five players on the other side bowl one over each in reverse order.
- The engine sees the state before the ball. Store the original batter and bowler on the event, then persist the new batting positions for next time. The returned ball becomes available to callers after commit.
- server/src/cricket/simulator.ts weights outcomes by repeating entries. randomOutcome chooses one possible result. startDemo waits for the current write before scheduling the next callback. It subtracts time spent writing from 2,500 ms, checks again after 100 ms when a tick is already claimed and retries write failures after 250 ms. It records no missed wall-clock time while the process is stopped.
- `npm test -w server -- deliveries.test.ts` runs server/tests/deliveries.test.ts against a separate randomly named fixture and removes that fixture afterwards.

## 5. Start and read the match

server/src/index.ts starts the demo before listening. Importing app.ts alone
in Supertest avoids an unwanted background timer. server/src/app.ts mounts
server/src/cricket/routes.ts at /api/matches. shared/src/index.ts describes
the MatchScore and Ball objects consumed by the client.

| Request | Response |
| --- | --- |
| GET /api/matches | {matches} with the latest score, target, result and up to six recent deliveries in the current innings. RepeatableRead keeps the sequence and nested score consistent during a concurrent write. |
| GET /api/matches/demo/balls?since=10 | {balls} ordered by sequence above 10 through the latest committed sequence at the time of the read. Omit since to start at zero. A malformed cursor gets 400 and an unknown match gets 404. |
| POST /api/matches/demo/simulate | Requires an admin Bearer token. Adds one random delivery immediately and returns {ball}. The normal timer keeps its own deadline. |

presentBall adds player names, an ISO date, overs, rate and type "ball".
Ball.runs is the delivery total. Ball.score is the innings total afterwards.
MatchScore.runs is the current innings total. Distinguish ball.freeHit
(the delivery just bowled) from Innings.freeHit (the next delivery).

## 6. Follow the browser

client/index.html sets the page title. client/src/App.tsx places the match
before the account on mobile. client/src/index.css styles the score, delivery
markers and wicket state. The account section keeps the health check.

client/src/Scoreboard.tsx uses `useLiveMatch` (`client/src/useLiveMatch.ts`) to
fetch the initial match snapshot once and then receive live deliveries over
`/ws?matchId=demo&since=<seq>`. On connection drops it preserves the last score,
shows a reconnection banner and replays missed sequences with exponential
backoff. See [the real-time walkthrough](REALTIME.md).

The feed displays the last six events of the current innings, newest first.
A delivery label like 0.6 means the sixth slot of over one. The scoreboard
shows 1.0 once six legal balls are completed. An illegal event can repeat a
slot. Its sequence is unique. The player line identifies the bowler first.

client/src/Account.tsx sends a Bearer token for Verify session and the admin
Add a delivery button. The API repeats the permission check independently.
A manual request adds one delivery without starting another scheduler.

## 7. Check the running application

Use `npm run db:up`, `npm run db:migrate`, `npm run db:generate` and
`npm run dev` on a configured checkout with the old development server stopped.
Open [the scoreboard](http://127.0.0.1:5173/) without signing in. Inspect
[the current match](http://127.0.0.1:3000/api/matches), note seq and pass
it as the cursor in `/api/matches/demo/balls?since=10` in place of 10.

The greatest interval between stored events measures simulator cadence.
End-to-end WebSocket delivery latency and ordered catch-up are verified in
`server/tests/realtime.test.ts` and [the real-time walkthrough](REALTIME.md).

## 8. Review and test

- `npm test` runs scoring, database and auth tests. server/tests/auth.test.ts uses a disposable match to exercise 401, 403 and admin success. The delivery tests also force a sequence conflict on a temporary fixture. If the INSERT fails, the earlier score and timer changes must disappear together.
- `npm run build` checks both TypeScript projects and produces the browser bundle. `npm exec -w server -- prisma validate` checks the schema separately. `npm exec -w server -- prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` compares the actual database with the model.
- To reproduce a restart, note the sequence on the running server, stop the development processes with Ctrl+C and run `npm run dev` again. The existing game resumes. Inspect the history above your saved sequence.
- Interview exercise: start at 0.5 overs and predict what changes on a wide, a no-ball with one bat run and a dot. Expect three new sequences, three team runs, one batter run, a completed over and the same striker after two changes of ends.
