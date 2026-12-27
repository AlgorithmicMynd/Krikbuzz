# Implementation plan

Use one npm workspace repository with a React, Vite and Tailwind client, an Express server and shared TypeScript contracts. PostgreSQL stores durable data through Prisma. Keep each phase runnable and demonstrate the relevant acceptance checks in REQUIREMENTS.md.

- [x] 0. Inventory, workspace setup, local database connection, browser-to-API health check and production build.
- [x] 1. Model users, migrate, seed safely, implement bcrypt, Bearer JWT and server role checks. See [the walkthrough](AUTH.md).
- [x] 2. Model matches, cycles, innings and deliveries. Test scoring, schedule deliveries every 2.5 seconds and persist each update atomically. See [the cricket walkthrough](CRICKET.md).
- [x] 2.5. Issue 15-minute access JWTs, rotate seven-day refresh sessions, recheck admin authority and restore the browser session. See [authentication](AUTH.md).
- [x] 3. Replace the HTTP scoreboard polling with ws. Test multiple clients, reconnect during a delivery, duplicate suppression and latency.
- [x] 4. Enforce unique predictions per user, match cycle, innings and over. Serialize locking with deliveries and score exactly once.
- [ ] 5. Add chat with rate limits, persistence and Gemini moderation. Verify match isolation.
- [ ] 6. Add asynchronous Gemini commentary and grounded Q&A. Calculate numbers in code and test unavailable data and slow model calls.
- [ ] 7. Complete the responsive UI, accessibility and failure states across all features.
- [ ] 8. After mandatory checks pass, evaluate Redis fan-out, innings summaries and bonuses.
- [ ] 9. Repeat the API, recovery, concurrency and UI checks, document deployment and practise the interview walkthrough.

Use Vitest and Supertest for regression coverage. Keep PostgreSQL authoritative for replay. Demo matches use five overs per side and one-based over numbers. Preserve seq across cycles. In Phase 4 key predictions by cycle as well as match, innings, over and user. The first event locks an over even when it is a wide.
