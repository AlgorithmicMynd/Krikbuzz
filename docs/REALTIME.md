# Real-time updates walkthrough · Phase 3

## 1. Why WebSockets instead of HTTP polling

HTTP polling opens a fresh request every second even when nothing happened.
A WebSocket starts as one HTTP request with an `Upgrade: websocket` header,
then keeps a single full-duplex TCP connection open so the server can push each
committed delivery immediately.

Android analogy: think of `GET /api/matches` as a one-shot Retrofit call to
load the initial screen state, and `WS /ws` as a long-lived `Flow` or OkHttp
`WebSocket` pushing incremental `Ball` events into a `StateFlow` reducer.

## 2. Server hub and match rooms

`server/src/index.ts` wraps the Express `app` in Node's `http.createServer(app)`
and attaches `attachWebSocketHub(server)` from `server/src/realtime/hub.ts`.
Both HTTP routes and WebSocket upgrades share port `3000`.

- `WebSocketServer({ server, path: "/ws" })` accepts upgrades on `/ws` and
  validates `matchId` and `since` (default `"0"`). Invalid parameters or an
  unknown `matchId` close the socket with code `1008` (Policy Violation).
- Subscribers are grouped in `rooms: Map<string, Set<Client>>` keyed by
  `matchId`. `publishBall(ball)` serializes the JSON payload once and sends it
  only to clients in `rooms.get(ball.matchId)`. Fans watching one match never
  receive events from another match.
- Every 30 seconds the server sends WebSocket protocol `ping` frames and expects
  `pong` responses. Protocol control frames keep connections healthy without
  emitting JSON `message` events to clients.

## 3. Publish only after transaction commit

`server/src/cricket/presenter.ts` holds `presentBall`, shared by HTTP routes,
the delivery writer and the WebSocket hub so every `Ball` payload has the same
shape (`"type": "ball"` and integer `"seq"`).

`server/src/cricket/deliveries.ts` runs `recordDelivery` inside
`database.$transaction(...)` and calls `publishBall(presentBall(ball))` only
**after** `$transaction` resolves. If PostgreSQL rolls back (such as a `P2002`
conflict) or a scheduled tick is already claimed (`null`), nothing is
broadcast. Both the automatic 2.5-second simulator and manual admin
`POST /api/matches/:id/simulate` go through `recordDelivery`, so both push to
fans immediately.

## 4. Ordered catch-up without race conditions

A naive implementation that queries PostgreSQL for missed deliveries first and
subscribes to live broadcasts afterwards can **drop** any ball committed during
the database query. Subscribing first and broadcasting immediately can deliver
the same ball **twice** or **out of order**.

`server/src/realtime/hub.ts` prevents both bugs with a per-client buffer:

1. Synchronously register the client in `rooms` with `ready = false`,
   `lastSentSeq = since` and `buffer = []` **before** awaiting PostgreSQL.
2. Query `Ball` rows where `seq > since`, ordered by `seq ASC`.
3. Send every replayed row (`sendBall` advances `lastSentSeq`).
4. Sort `client.buffer` by `seq` ascending and drain it through `sendBall`.
   Because `sendBall` skips any `ball.seq <= client.lastSentSeq`, a ball that
   appeared in both the database query and the buffer is sent only once.
5. Set `client.ready = true` synchronously right after draining the buffer. From
   this point on, `publishBall` sends live deliveries directly.

## 5. Browser hook, state reducer and Vite proxy

- `client/vite.config.ts` proxies `/ws` with `ws: true` to `http://127.0.0.1:3000`,
  keeping Vite HMR working on its own socket while forwarding `/ws?matchId=...`.
- `client/src/matchUpdate.ts` exports `applyBallToMatch(prev, ball)`, a pure
  reducer (similar to a Jetpack Compose/MVI state reducer) that updates runs,
  wickets, overs, run rate, recent deliveries, innings transitions (swapping
  teams and setting `target`), match results and cycle rollovers.
- `client/src/useLiveMatch.ts` fetches the initial `MatchScore` snapshot from
  `/api/matches`, opens `/ws?matchId=<id>&since=<seq>` and updates `MatchScore`
  as `Ball` events arrive. It tracks `lastSeqRef` to ignore duplicate or older
  sequences, shows connection status (`connecting`, `live`, `reconnecting`)
  while preserving the last known score, and reconnects with exponential
  backoff (`500 ms` up to `10 s`).
- `client/src/Scoreboard.tsx` consumes `useLiveMatch("demo")` and displays a
  reconnection banner without clearing the score when the socket drops.

## 6. Verification

`server/tests/realtime.test.ts` starts an ephemeral HTTP + WebSocket server
against local PostgreSQL and verifies:

- Rejection (`1008`) of missing `matchId`, malformed `since` and unknown matches.
- Sub-second live fan-out to multiple clients (`< 1000 ms`) and match isolation.
- Ordered replay from `since` while concurrent deliveries commit mid-catch-up,
  plus duplicate suppression.
- No broadcast when a delivery transaction rolls back.
- Exact parity between `applyBallToMatch` and `GET /api/matches` across two
  innings and a cycle transition.
