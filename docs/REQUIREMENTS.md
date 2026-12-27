# Krikbuzz Live assessment

The supplied SRS specifies these wire formats. The assessment tests depend on them.

| Method and path | Contract |
| --- | --- |
| GET /api/health | `{"status":"ok"}` |
| POST /api/auth/signup | {email,password,name} → {token,user} |
| POST /api/auth/login | {email,password} → {token,user} |
| GET /api/matches | List matches including demo |
| GET /api/matches/:id/balls?since=SEQ | {balls} containing every delivery strictly after SEQ |
| WS /ws?matchId=ID&since=SEQ | Each delivery has type "ball" and increasing integer seq |
| POST /api/matches/:id/predictions | {innings,over,bucket} |
| GET /api/matches/:id/leaderboard | Match rankings |
| POST /api/matches/:id/chat | {text} |
| POST /api/matches/:id/ask | {question} → {answer} |
| POST /api/matches/:id/simulate | Admin only |

## Acceptance checks

- Simulator runs automatically for match `demo`, producing a delivery at least every 3 seconds and looping forever. Persist users, balls, predictions and chat across restarts.
- M1. Sign up and log in with Bearer authentication. Enforce fan and admin permissions on the server.
- M2. Persist every delivery with its sequence. Update runs, wickets, legal-ball overs and run rate after each ball. Include wides and no-balls in tests.
- M3. Broadcast within one second to every connected fan of that match. Replay every missed sequence in order before new live events, including events created during catch-up.
- M4. Allow one prediction per fan per over before it starts. Lock at the first delivery. Buckets are `0-5`, `6-10`, `11+`. Score at over end with 10 for exact, 3 for adjacent. Update the leaderboard live.
- M5. Realtime match chat, 5 messages per 10 seconds. Use AI moderation before broadcasting and reject abuse with HTTP 422.
- M6. Generate one asynchronous AI commentary line per delivery using only its data. Answer questions from stored statistics, never invent numbers and refuse unsupported questions.
- M7. Mobile-first responsive UI. Verify loading, empty and error states, keyboard use and screen-reader basics.

Optional G1 runs two WebSocket instances using Redis Pub/Sub. G2 generates an AI innings summary with three highlights. Bonuses cover wicket push notifications, an offline PWA scorecard and voice questions.
