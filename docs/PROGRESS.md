# Progress log

## 01 · Assessment and handoff

Created AGENTS.md, REQUIREMENTS.md and PLAN.md from the supplied SRS. Verified
that main has no commits and the project folder initially contained only .git.
Phase 0 is in progress. Next inspect installed tools before choosing versions.

## 02 · Mac inventory

Verified Apple Silicon, macOS 27.2.1, Git 2.54.0, Node 26.13.1, npm 11.20.0,
Homebrew 7.0.15, Docker CLI 29.6.2 and Compose 5.3.1. VS Code CLI is present.
No listeners found on 3000, 5173, 5432 or 6379. No global PostgreSQL, Redis or
TypeScript executables found on PATH. npm ping passed with network access.
Docker was stopped. Requested startup and will verify against the engine.
Next create the workspace and configure a project-specific database.

## 03 · Workspace and local services

Docker engine 29.6.2 responded. Created npm workspace manifests, the shared
health response type, Compose configuration and local environment template.
Verified `docker compose config -q` and `git check-ignore .env`. Dependency and
image downloads started. Next verify the installs and connect Prisma.

## 04 · Express and Prisma source

Added the health endpoint, separate HTTP startup, Prisma configuration and
read-only connection probe. Reviewed file paths and imports. Runtime checks
are pending installation. Next add a browser client to exercise the API.

## 05 · Browser and database container

Added the React status screen, Tailwind and Vite development proxy.
Compose reported healthy. A read-only psql query inside the container
confirmed PostgreSQL 17.12, database krikbuzz and role krikbuzz.
npm is still downloading dependencies. Next verify the host connection,
build, HTTP contract and browser interaction.

## 06 · Integration checks

Installed workspace packages and added README.md. Prisma generated its client,
the host query connected to krikbuzz, and both builds passed. GET /api/health
returned HTTP 200 with the exact body. The React page displayed API connected
on first load and again after Check again. Online npm audit reported four high
findings through Prisma CLI dependencies effect and mysql2. Next apply targeted
overrides and repeat the checks.

## 07 · Phase 0 complete

Updated the Prisma 7.10.1 dependency tree to effect 3.22.6 and mysql2 3.27.0
using scoped overrides. Verified both with npm ls. Online npm audit returned
zero vulnerabilities. npm ci dry run passed. npm 11 also prints informational
install-script review warnings for Prisma, its engines, esbuild and fsevents.

Repeated Prisma generation, schema validation, the host database query and
the full build successfully. The Vite proxy returned HTTP 200 and the exact
JSON body. Local ports are 5173 for React, 3000 for Express and 5432 for
PostgreSQL. See README.md for restart instructions.

Next start Phase 1 with the User model, roles and first migration. The schema
currently defines only the generator and datasource. The health screen is
temporary. No match or authentication behaviour has been implemented yet.

## 08 · Phase 1 storage

Confirmed the Phase 0 connection. Validated User and Role, reviewed and applied
20261227155915_create_users, generated the client and checked migration status.
PostgreSQL is up to date. See AUTH.md for the SQL walkthrough. Next configure
password hashing, a server-only signing key and an administrator seed.

## 09 · Credentials and admin bootstrap

Installed server dependencies and updated Zod after the initial audit finding.
npm reported zero vulnerabilities. Repeated env:init with a byte-for-byte check
of the ignored .env. Server build passed. db:seed created the local administrator
and the second run reported an existing account. Next implement auth routes.

## 10 · Signup and login

Connected Express JSON parsing and the auth router. Added shared public types,
input validation, bcrypt, JWT issuance and errors. TypeScript passed and a real
admin login through Vite returned only the four expected user fields and a
token. Next enforce Bearer authentication and exercise duplicate signups.

## 11 · Permission checks

Added Bearer authentication, GET /api/auth/me and the admin guard on
POST /api/matches/:id/simulate. The authorized handler intentionally responds
501 until Phase 2. npm test passed three integration tests, including concurrent
signup, role changes and deleted accounts. The server build passed. Next connect
the React page and verify end to end.

## 12 · Browser verification

Created the React account form. Verified signup, fan role, session verification,
sign out, login and reload in the running browser. Removed the single temporary
browser account. Both builds passed and npm audit reported zero vulnerabilities.
Next recheck the seeded administrator and publish the startup steps locally.

## 13 · Phase 1 complete

Verified the seeded admin through the live Vite proxy, including /me and
the protected 501 response. All three integration tests passed again.
Migration status is current, .env remains ignored and the npm ci dry run passed.
README.md contains startup commands. See AUTH.md for code and trade-offs.

Next design match cycles, innings, delivery sequencing and legal-ball scoring.
Replace the final simulation handler and its 501 assertion in Phase 2. Keep the
401 and 403 checks. The local browser session lasts until refresh or sign out.

## 14 · Match storage

Created the Phase 2 walkthrough. Reviewed and applied match_history, regenerated
Prisma and verified both migrations are current. Chose five overs per side,
one-based public overs and a permanent demo sequence across cycles. Next build
the scoring function and test the innings boundaries.

## 15 · Scoring engine

Four scoring tests passed. The first tsc check caught Math.min returning a
number outside the inferred literal type. Explicitly typed the calculated bat
runs, then reran the tests and server build successfully. Next persist a single
delivery transaction and exercise competing writers.

## 16 · Transactional delivery writer

Server build and two database integration tests passed. Two scheduled
attempts claimed one tick. Two manual writes produced distinct consecutive
sequences. A 30-ball innings, a chase won on a wide and cycle 2 preserved all
scores. Next wire the startup timer, public API and admin command.

## 17 · Live demo API

Wired the timer into server startup. All ten tests passed, including the real
admin operation on an isolated fixture. The first full type check inferred an
array-capable route parameter through Express middleware. Declared the scalar
id on that route and the server build passed. Local demo produced a no-ball,
a free-hit dot and a single with consecutive seq values. Next add the Phase 2
scoreboard preview and check cadence and persistence.

## 18 · Scoreboard preview

Built the client and server. Ten tests passed. Independently recalculated
the first 42 stored balls through Vite, including extras, wickets and the
innings change. The largest gap was 2,604 ms. Next verify the browser,
a real cycle rollover and admin access through the running server.

## 19 · End-to-end demo

Verified the browser at desktop and 375 px. Game 2 began at sequence 67.
The local administrator added sequence 75, confirmed through the history API.
The timer continued. Independent replay through sequence 78 matched every
score with no gap over 3 seconds. Next check process restart and rollback.

## 20 · Phase 2 complete

Forced a final insert conflict in a disposable fixture and verified rollback.
Triggered a development server restart and confirmed that the new process
continued the stored sequence. Prisma validation caught duplicated Phase 1
declarations after a file reorder. Removed the duplicate block, verified zero
schema drift, regenerated Prisma, and passed both builds and all 11 tests.
Recomputed all 104 live deliveries through game 2, innings 2. The maximum
observed gap was 2,604 ms. Browser refresh currently uses HTTP polling.

Next implement Phase 3 WebSockets. Publish timer and admin events after commit,
replay seq strictly above the cursor before live events, and verify latency.

## 21 · Refresh session storage

Reviewed and applied 20261227164637_refresh_sessions. Schema validation
and client generation passed. One row per login, with a unique digest and
fixed seven-day expiry. Deleting a user cascades to sessions. Next wire tokens.

## 22 · Hybrid API

Server build and all 11 existing tests passed. Added JWT role and session
claims, atomic cookie rotation and logout. Authentication verifies locally,
while /me and the admin guard read current account and session state.
Next test renewal races and implement React session restoration.

## 23 · Session regression tests

All 12 tests passed. Verified expiry, cookie flags, concurrent rotation,
rejection of a spent token, role reload, demotion and logout. Next add browser
recovery and a single retry on authentication failure.

## 24 · Browser session client

Both builds passed. A Node harness using client/src/session.ts through Vite
with a temporary account and cookie jar passed restore, one retry after 401,
no retry after 403 and logout. First harness run omitted .env, corrected
before test account creation. Next verify transition from Phase 1 tokens.

## 25 · Phase 2.5 complete

Fixed the compatibility validator to accept missing legacy claims only when
both fields are absent. Rebuilt the server and passed all 12 tests, including
legacy bearer use. Client build passed. Prisma diff found no drift. Updated
AUTH.md, SETUP.md, README.md and PLAN.md. Next implement Phase 3 WebSockets.

## 26 · Phase 3 complete

Added `ws` and `@types/ws` to `@krikbuzz/server` with zero audit findings.
Extracted `presentBall` to `server/src/cricket/presenter.ts` and built the
`/ws?matchId=<id>&since=<seq>` WebSocket hub in `server/src/realtime/hub.ts`,
attached to the HTTP server in `server/src/index.ts`. `recordDelivery` now
publishes committed deliveries after `database.$transaction` resolves, and the
hub buffers concurrent commits during PostgreSQL catch-up before transitioning
each client to live delivery.

Added Vite's `/ws` proxy in `client/vite.config.ts`, the pure `applyBallToMatch`
reducer in `client/src/matchUpdate.ts`, and `useLiveMatch` in
`client/src/useLiveMatch.ts` with exponential backoff and duplicate suppression,
replacing HTTP polling in `client/src/Scoreboard.tsx`.

Ran `npm test` (5 files, 17 tests passed, including `realtime.test.ts`),
`npm run build` (server `tsc` and client `tsc --noEmit && vite build` passed),
Prisma schema validation and `migrate diff` (no drift), and a live end-to-end
check through `127.0.0.1:5173/ws` replaying `seq` 1605–1606 before live `seq`
1607 with 8 ms observed delivery latency. Created `docs/REALTIME.md` and updated
`PLAN.md`, `README.md`, `SETUP.md` and `CRICKET.md`. Next start Phase 4
predictions, locking and leaderboard scoring.

## 27 · Phase 4 complete

Added `PredictionBucket` (`0-5`, `6-10`, `11+`) and `Prediction` to
`server/prisma/schema.prisma`, reviewed and applied migration
`20261227181507_predictions`, and regenerated the Prisma client.

Implemented `server/src/cricket/predictions.ts` with `Match` `FOR UPDATE` row
locking serialized with `recordDelivery`, unique constraint enforcement per
`(matchId, cycle, innings, over, userId)`, atomic over-end scoring (`10` exact,
`3` adjacent, `0` miss) inside `deliveries.ts` (including mid-over innings
completions), and routes `POST /api/matches/:id/predictions`,
`GET /api/matches/:id/predictions` and `GET /api/matches/:id/leaderboard` in
`server/src/cricket/routes.ts`. Added shared types in `shared/src/index.ts`.

Built `client/src/Predictions.tsx` and updated `client/src/App.tsx`,
`client/src/Account.tsx`, `client/src/Scoreboard.tsx` and `client/src/session.ts`
to lift shared session and live match state, display open/locked overs, submit
predictions with automatic token refresh, and update the leaderboard live when
overs finish over WebSocket.

Ran `npm test` (6 files, 21 tests passed, including 4 integration tests in
`server/tests/predictions.test.ts`), `npm run build` (server `tsc` and client
`tsc --noEmit && vite build` passed), and `prisma validate` / `migrate diff`
(no drift). Created `docs/PREDICTIONS.md` and updated `PLAN.md` and
`README.md`. Next start Phase 5 real-time fan chat with rate limits and AI
moderation.
