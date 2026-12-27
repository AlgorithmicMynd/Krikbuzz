# Krikbuzz Live

A mobile-first cricket match centre in development. The server runs a looping
five-over demo with scoring, persistent history, accounts, role checks and
real-time WebSocket updates with ordered reconnection recovery.

## Start on the configured Mac

From the project root with Docker Desktop running, apply any pending migrations,
regenerate Prisma and start the development processes.

```sh
npm run db:up
npm run db:migrate
npm run db:generate
npm run dev
```

Open [the web client](http://127.0.0.1:5173) to watch Mumbai Waves play Delhi Kites.
The server starts the demo automatically. Inspect [the current score](http://127.0.0.1:3000/api/matches)
or [deliveries after sequence 10](http://127.0.0.1:3000/api/matches/demo/balls?since=10).
Create a fan account to try authentication.
Select **Verify session** to exercise the protected account route. Reloading
restores a valid session. Access tokens last 15 minutes. Rotating refresh
cookies expire seven days after login. Local admin credentials are in the private
root .env under ADMIN_EMAIL and ADMIN_PASSWORD.
The [health route](http://127.0.0.1:3000/api/health) should return `{"status":"ok"}`.
Use Ctrl+C in the development terminal to stop the web and API processes.
`npm run db:down` stops the database and keeps the local volume.

## First run on a fresh checkout

The development environment uses Node 26, npm 11 and Docker Compose.
With Docker Desktop running, execute these commands from the root.

```sh
npm ci
npm run env:init
npm run db:up
npm run db:migrate
npm run db:generate
npm run db:check
npm run db:seed
npm test
npm run build
npm run dev
```

Earlier checkouts can use the same sequence with the development processes stopped.
env:init preserves existing secrets. An admin can select **Add a delivery** to
send POST /api/matches/demo/simulate. Each successful request adds one ball.

## Follow the work

- [File and command walkthrough](docs/SETUP.md)
- [User model, authentication and permission checks](docs/AUTH.md)
- [Cricket scoring, storage and simulator](docs/CRICKET.md)
- [WebSocket hub, replay and browser updates](docs/REALTIME.md)
- [Over predictions, locking and leaderboard](docs/PREDICTIONS.md)
- [Assessment contract and acceptance checks](docs/REQUIREMENTS.md)
- [Implementation roadmap](docs/PLAN.md)
- [Progress, checks and next steps](docs/PROGRESS.md)
- [Instructions for AI assistants](AGENTS.md)
