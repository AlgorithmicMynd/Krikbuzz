# Local setup

For the User and RefreshSession tables, migrations and authentication see [Phases 1 and 2.5](AUTH.md). Serve browser and API on the same origin. Use HTTPS with NODE_ENV=production for secure cookies.
For the match schema, scoring and looping demo see [Phase 2](CRICKET.md).
For WebSocket broadcasting, replay and reconnect recovery see [Phase 3](REALTIME.md).

Run commands from the Krikbuzz repository root. On the original Mac this is
`/Users/hrs978/Documents/ChatGPT/Krikbuzz`.

## 1. Check the workspace

`pwd -P` prints the physical path, `ls -la` includes hidden files, and
`git status --short --branch` identifies the branch and any existing edits.
The existing .git directory already holds Git metadata, so no git init is needed.

AGENTS.md guides future coding assistants. docs/REQUIREMENTS.md records the
contract, docs/PLAN.md orders the work and docs/PROGRESS.md records verified results.

## 2. Inspect the Mac

- `sw_vers` and `uname -m` identify macOS and CPU architecture.
- `which -a node npm brew docker docker-compose psql postgres pg_isready redis-server redis-cli tsc code podman colima` finds executables on the shell search path. Missing entries are fine for tools supplied by the project or containers.
- `node -v`, `npm -v`, `git --version`, `brew --version`, `docker --version` and `docker compose version` show installed versions. Node runs JavaScript, npm manages packages and Git tracks source changes.
- `lsof -nP -iTCP:5173 -iTCP:3000 -iTCP:5432 -iTCP:6379 -sTCP:LISTEN` checks port conflicts before startup.
- `npm ping` checks access to the package registry. `npm cache ls prisma` checks for cached Prisma downloads.
- `docker desktop status` checks Docker Desktop. If stopped, `docker desktop start --timeout 90` starts it. `docker info --format '{{.ServerVersion}}'` confirms the engine can actually run containers.

## 3. Understand the workspace

The three packages share one installation, similar to modules under a Gradle root.
All manifests are private to prevent accidental npm publication.

| File | Responsibility |
| --- | --- |
| package.json | Lists workspaces and scripts. TypeScript checks types. concurrently runs the API and website together. |
| client/package.json | React describes the UI, React DOM renders it, Vite serves and builds it, Tailwind provides CSS utilities. The two Vite plugins integrate React and Tailwind. |
| server/package.json | Express handles HTTP. Prisma Client and the pg adapter talk to PostgreSQL through pg. The Prisma CLI generates code, dotenv reads settings for the CLI and tsx runs TypeScript during development. |
| shared/package.json | Exposes local TypeScript definitions to both workspaces. The matching workspace name resolves locally. |
| shared/src/index.ts | HealthResponse restricts the status to the literal "ok". Type-only imports disappear at build time. They do not validate network data at runtime. |
| package-lock.json | npm records exact dependencies, including indirect ones. Commit it so npm ci can reproduce the installation. |
| .gitignore | Excludes local credentials, downloaded packages, generated Prisma code, build products, logs and Finder metadata. |

`npm install --no-fund --fetch-retries=2` resolves the versions, links workspaces
and creates the lockfile. The flags hide funding notices and retry failed downloads.
Use `npm ci` on subsequent fresh checkouts. `@types` packages describe JavaScript
APIs to TypeScript. `-w server` and `-w client` select a workspace.

## 4. Start local PostgreSQL

Run `npm run env:init` at the root. scripts/init-env.mjs uses .env.example
to generate matching database credentials and separate auth secrets for local use.
On a Phase 0 checkout it appends missing auth settings and preserves the database
password. The wx flag prevents overwriting an existing file during creation.

- `git check-ignore .env` should print .env. Keep its contents private.
- docker-compose.yml binds PostgreSQL 17 to the Mac's loopback interface on port 5432. pgdata persists after the container stops. pg_isready probes database startup.
- `docker compose config -q` validates configuration without printing credentials.
- `npm run db:up` runs `docker compose up -d --wait`. Docker gets the image if needed, runs PostgreSQL in the background and waits for readiness.
- `npm run db:down` runs `docker compose down` to stop and remove the container while retaining pgdata. Keep the original .env for that volume.

## 5. Follow the backend

1. server/tsconfig.json selects modern Node modules, strict checking and output in server/dist. Relative imports end in .js because Node runs the compiled files.
2. server/src/app.ts defines an Express application. A GET request to /api/health runs a function that sends the shared response as JSON. The leading underscore marks an unused request parameter.
3. server/src/index.ts wraps app.ts in an HTTP server, attaches the `/ws` WebSocket hub, prepares the demo and starts listening on this Mac. Start PostgreSQL and apply migrations before launching the API. Importing app.ts alone in tests avoids starting the timer or opening a fixed port.
4. server/prisma.config.ts loads the root .env for the Prisma CLI. npm runs the workspace scripts from server/, so ../.env points one level up.
5. server/prisma/schema.prisma selects PostgreSQL and defines the data model. Run `npm run db:migrate` to apply pending migrations to your configured database.
6. `npm run db:generate` invokes `prisma generate`. The resulting server/src/generated/prisma directory is replaceable machine-generated code. Regenerate after schema changes.
7. `npm run db:check` runs server/src/check-db.ts using tsx. server/src/database.ts connects Prisma to PostgreSQL. A read-only SQL query asks the database for its name. The finally block disconnects even if the query fails. Run `npm run db:seed` once to create the local administrator.
8. `npm run dev -w server` watches TypeScript files and restarts on changes. The --env-file option provides local configuration. `npm run build -w server` compiles to JavaScript with tsc. `npm start -w server` runs that output.

## 6. Follow the browser request

| File | What happens |
| --- | --- |
| client/index.html | Sets the mobile viewport, supplies a root element and loads the TypeScript entry point. |
| client/src/main.tsx | Finds that element, loads the stylesheet and mounts the App component. |
| client/src/App.tsx | Renders the status screen. useState holds the current message key. useEffect triggers the first check after mount. A button lets you try again. |
| client/src/index.css | Imports Tailwind and draws a small decorative cricket ball. Utility classes on the elements handle spacing, layout and focus. |
| client/vite.config.ts | Enables React and Tailwind and proxies `/api` and `/ws` to Express during development. A fixed port makes a conflict visible. |
| client/tsconfig.json | Enables strict checking, JSX markup and module resolution for a bundler. |

Think of App as a small Compose screen. State changes trigger a new render.
The effect runs when the screen first appears. fetch calls the relative URL
/api/health. Vite accepts the request on 5173 and forwards it to Express on
3000. The component checks both HTTP success and the JSON status. Failures
and a five-second timeout show Retry. The status region announces changes
to screen readers. The footer checks HTTP connectivity. Account actions use
the authentication routes described in [the Phase 1 walkthrough](AUTH.md).

`npm run dev` starts both development processes. Ctrl+C stops them.
`npm run build` compiles the server, checks frontend types without writing
extra JavaScript and asks Vite to bundle the browser code into client/dist.
Vite's development proxy requires equivalent routing in a future deployment.

## 7. Verify the setup

The README is the short startup guide. These commands help isolate failures.

| Command | What it verifies |
| --- | --- |
| `docker compose exec -T postgres psql -U krikbuzz -d krikbuzz -c 'SELECT current_database(), current_user, version()'` | Runs the SQL client inside the container to confirm database name, user and PostgreSQL version. |
| `npm exec -w server -- prisma validate` | Checks the Prisma schema using the local CLI. |
| `npm run db:check` | Verifies the connection from Node on the Mac, including the password. |
| `curl -fsSi http://127.0.0.1:3000/api/health` | Calls Express directly. Look for HTTP 200 and the exact status JSON. The flags fail on HTTP errors, suppress progress, show errors and include headers. |
| `curl -fsSi http://127.0.0.1:5173/api/health` | Exercises Vite's proxy. Expect the same response. |
| `npm ls --depth=0` | Lists direct dependencies and workspace links. |
| `npm ci --dry-run --no-audit --no-fund --offline` | Checks the proposed install from the lockfile without replacing packages. |
| `npm audit` | Checks the dependencies against the online npm advisory database. |

### Why package.json has overrides

The initial audit flagged two indirect dependencies bundled with the Prisma
7.10.1 CLI. `npm ls effect mysql2` traced the dependency chain. We used
`npm view effect@3 version` and `npm view mysql2@3 version` to identify available
versions. The overrides apply only to this Prisma CLI version. mysql2 comes
from Prisma's support for multiple databases. Krikbuzz uses PostgreSQL.

`npm install --prefer-offline --no-fund` reused cached packages but kept the
old lock entries. `npm update effect mysql2 --prefer-offline --no-fund` refreshed
those entries. Recheck the overrides when upgrading Prisma.

## 8. Track each change

Review `git status --short --untracked-files=all` before staging. Include the
source and lockfile in the same checkpoint. Use small commits with a descriptive
prefix such as `chore:` for setup, `feat:` for behaviour and `fix:` for corrections.
Record what passed, what is pending and where to resume in docs/PROGRESS.md.
