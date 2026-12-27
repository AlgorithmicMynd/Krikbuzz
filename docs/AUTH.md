# Authentication walkthrough · Phases 1 and 2.5

## 1. Design one account table

Start with server/prisma/schema.prisma. Think of User as a Room entity.
One row represents one account. Both roles log in the same way. A single
table also prevents an email being registered independently in each role.

| Field | Design choice |
| --- | --- |
| id | Prisma generates a UUID. PostgreSQL stores it as the primary key. Future predictions and chat will reference this stable identifier. |
| email | Trim and lowercase before reading or writing. A unique index enforces one account per canonical address, including simultaneous requests. |
| name | A display name up to 80 characters. Different fans can use the same name. |
| passwordHash | Stores the bcrypt result, which includes its salt and cost. Excluded from API responses. |
| role | A PostgreSQL enum restricts values to fan and admin. The database defaults to fan. |
| createdAt | PostgreSQL supplies the insertion time, stored as a timezone-aware timestamp. |

## 2. Translate the design into PostgreSQL

From the repository root, these were the authoring steps for the first migration.

1. `npm exec -w server -- prisma validate` checked the schema. The -- passes the remaining arguments to the workspace's Prisma CLI.
2. `npm exec -w server -- prisma migrate dev --name create_users --create-only` wrote the migration for review. Run this step for a **new** schema change with its own descriptive name.
3. Read [the SQL](../server/prisma/migrations/20261227155915_create_users/migration.sql). CREATE TYPE defines the allowed roles, CREATE TABLE sets columns and the primary key, and CREATE UNIQUE INDEX rejects duplicate addresses. We wrapped these statements in BEGIN and COMMIT so PostgreSQL applies them together. migration_lock.toml records the database provider. Keep both files in Git.
4. `npm run db:migrate` runs Prisma migrate deploy. It applies pending SQL and records the migration in _prisma_migrations. A new checkout starts here after starting PostgreSQL.
5. `npm run db:generate` regenerates the typed query client from the schema. It writes files under server/src/generated. Migration and generation are separate operations.
6. `npm exec -w server -- prisma migrate status` compares migration history with the files in the repository. Make subsequent changes in new migrations.

[Prisma migration workflow](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production)

## 3. Configure credentials and seed the admin

- Root package.json forwards commands to server/package.json. The lockfile records the dependency tree. We ran `npm install --prefer-offline --no-fund` and `npm install -w server 'zod@^4.6.6' --no-fund` to pick up the patched validator. Use npm ci on a new checkout.
- `npm run env:init` runs scripts/init-env.mjs. Node generates independent random database, signing and administrator values. It appends missing auth keys on an existing Phase 0 installation. Only .env.example belongs in version control.
- server/src/database.ts creates one Prisma client per process. The connection check, seed and API share that definition. The long-running API reuses the pool across requests.
- server/src/auth/credentials.ts uses Zod to validate untrusted JSON at runtime. We chose an eight-character minimum and a 72-byte UTF-8 maximum because bcrypt ignores later bytes. Keep password whitespace intact. bcrypt.hash generates a salt for each password. Cost 12 controls the amount of hashing work. [bcrypt documentation](https://github.com/kelektiv/node.bcrypt.js)
- `npm run db:seed` uses server/prisma.config.ts to run server/src/seed.ts. It reads ADMIN_EMAIL and ADMIN_PASSWORD from the private environment. The script creates a privileged account only if the address is unused. It stops on a fan collision and preserves an existing admin. Editing the environment later does not reset the stored password.
- For local admin login use the two ADMIN values in your root .env. Keep JWT_SECRET private on the server. It signs tokens and is independent of the admin password.

## 4. Trace signup and login

Read these files in request order. A Kotlin data class can describe a response
in Android. Here shared/src/index.ts describes the public TypeScript response.
A type alone cannot strip fields at runtime, so the session function explicitly
builds the outgoing object.

1. server/src/app.ts parses JSON with a 16 KB limit, mounts the router at /api/auth and ends with Express error middleware. Invalid JSON returns 400, oversized requests 413 and unexpected failures a generic 500. The fourth argument identifies an Express error handler.
2. server/src/auth/routes.ts handles POST /signup. registration.safeParse validates the fields. Only email, name and passwordHash reach Prisma. A submitted role has no effect. The database sets fan. A successful insert returns 201. PostgreSQL detects concurrent duplicates and Prisma reports P2002, which becomes HTTP 409.
3. POST /login looks up the canonical email. bcrypt.compare checks the supplied password using the salt and cost encoded in the saved hash. An unknown email and an incorrect password share one 401 message. Structurally invalid input gets 400.
4. Both handlers call startSession in a transaction and then sendSession after commit. They return {token,user} with only id, email, name and role in user. server/src/auth/token.ts signs a 15-minute HS256 JWT with the account ID (sub), role, session ID (sid), unique token ID (jti), issuer krikbuzz and expiry (exp). Anyone holding a token can read its payload, so keep credentials out of the claims. [JWT library reference](https://github.com/auth0/node-jsonwebtoken)

## 4a. Follow one refresh session

1. server/prisma/schema.prisma adds a one-to-many relation. Each login creates one RefreshSession, allowing independent devices. The [migration](../server/prisma/migrations/20261227164637_refresh_sessions/migration.sql) adds a unique digest index for token lookup and a user/expiry index for cleanup. Apply with npm run db:migrate and regenerate with npm run db:generate.
2. server/src/auth/sessions.ts generates 32 random bytes. Only their SHA-256 digest goes into PostgreSQL. The browser gets the original random string in an HttpOnly, SameSite=Strict cookie scoped to /api/auth. Production sets Secure and requires HTTPS. The access JWT travels in JSON and lives in memory.
3. Example: log in Monday at 10 am. The access token expires at 10:15 am. A protected action at 10:16 gets 401. The client sends POST /api/auth/refresh with the cookie, then retries once using the replacement JWT. The session still ends the following Monday at 10 am.
4. The update matches both the old digest and a future expiry. A single transaction replaces that digest and fetches the current account. Two simultaneous uses have one winner. A spent cookie receives 401 without clearing the winner's cookie. The server keeps only the active digest. Reuse rejection leaves the replacement session active. A lost successful rotation response can require signing in again.
5. POST /api/auth/logout deletes the current cookie's session and expires the cookie. The client clears its in-memory copy. Other devices keep their sessions. Expired rows are removed at the next login for that account. Deleting an account removes its sessions.

## 5. Authentication and authorization

Authentication answers “Which account is this?” Authorization answers “May
that account perform the requested action?” Express middleware runs in order.
See server/src/auth/permissions.ts and server/src/app.ts.

1. A request supplies `Authorization: Bearer <token>`. authenticate extracts the token. verifyToken checks its signature, HS256 algorithm, issuer, expiry and UUID subject.
2. authenticate verifies locally and saves the claims in response.locals.access. Missing, expired or invalid JWTs get 401. Future fan actions can use access.sub without an authorization query. JWT-only routes can accept a copied token until its expiry even after logout. Previously issued JWTs without both role and sid work through their original expiry and require a new login for refresh support.
3. GET /api/auth/me explicitly reads the current profile and checks the active session. The admin guard uses the same currentUser lookup. Deleted accounts and revoked sessions receive 401 here. Public match reads skip authentication entirely.
4. POST /api/matches/:id/simulate runs requireAdmin after authenticate. A fan gets 403. The role comes from the database on each request, so demotion takes effect immediately at the cost of a lookup. An admin adds one ball to an existing match and receives HTTP 200.

## 6. Run the tests

`npm test` runs Vitest in the server workspace. server/vitest.config.ts
loads local settings and limits integration tests to loopback database hosts.
server/tests/auth.test.ts uses Supertest to send HTTP requests directly to the
Express app. It uses a random test email in the configured local database
and cleans up that specific account in afterAll. It never changes the seeded admin.

The concurrency check submits two registrations at once. Exactly one should
succeed. The role test promotes and demotes that temporary account in PostgreSQL,
reusing the same JWT. Check why the status goes from 403 to 200 to 403.

## 7. Try the account screen

Open [the local app](http://127.0.0.1:5173/). Select **New here? Create an account**,
enter a display name, email and password, and select **Create account**. The
server assigns fan. Select **Verify session**, then **Sign out** and log in again.

- client/index.html provides the browser title. client/src/App.tsx renders the account area and keeps the Phase 0 health check in the footer. The footer checks availability independently of who is signed in.
- client/src/Account.tsx holds the form mode, current session, pending state, verification and errors in React state. Like a Compose screen, it redraws when state changes. The form key resets fields when switching modes. The submit handler prevents browser navigation, reads FormData and posts JSON to signup or login.
- client/src/session.ts plays a role similar to an OkHttp Authenticator. Reload calls restoreSession. An absent cookie means guest mode. Web Locks serialize cookie changes across tabs when supported. Verify session calls /me. Only 401 triggers one renewal and retry for the same account. A 403 or a network failure never replays an admin action.
- Sign out waits for server confirmation before clearing React state. To try the flow, log in, reload, select Verify session, sign out and reload again.
- client/src/index.css defines shared input, focus and button styles using Tailwind. Form labels, a disabled submit button during requests and status messages support keyboard and screen-reader use.

## 8. Explain the design in an interview

- **Why enforce uniqueness twice?** The API normalizes addresses. PostgreSQL protects the unique stored value even when simultaneous requests race.
- **Why keep a database lookup with JWT?** The token proves which account made the request. The database supplies its current authority and lets account deletion take effect immediately.
- **What survives a restart?** PostgreSQL keeps users and session digests. The .env file keeps the signing key. Reload uses the browser cookie to restore the session.
- **Where does simulation start?** server/src/cricket/routes.ts guards the manual action. See [the simulation walkthrough](CRICKET.md) for automatic delivery and persistence.
