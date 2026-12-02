# Local Docker setup

Run these commands from the project root with Docker Desktop's Linux engine running.
This is a local test setup, not a public GCP deployment configuration.

## Prepare

```powershell
Copy-Item deploy/.env.example deploy/.env
```

Edit `deploy/.env`. Use a different random value for the database password,
session secret, and transcript token. This prints one fresh hexadecimal value:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Run it three times. Use hexadecimal secrets so the database password is URL-safe.
Add your Google keys to enable address verification, search, and extraction.
Langfuse is optional. Keep calling disabled. Never commit `deploy/.env`.
The root `.env` and existing local PostgreSQL database are not used by Compose.

## Start and check

```powershell
docker compose --env-file deploy/.env config --quiet
docker compose --env-file deploy/.env up -d --build
docker compose --env-file deploy/.env ps -a
node tests/docker-smoke.mjs
```

Open http://localhost:8080 (or the configured `WEB_PORT`). The smoke test creates
a test account, checks cookie login/logout, and verifies the private endpoints
are blocked by Nginx. It does not call Google or place phone calls.
`migrate` should exit with code 0; the other default services stay running.

## Files and services

| File/service | Purpose |
| --- | --- |
| `.dockerignore` | Excludes credentials and local artifacts from build contexts |
| `deploy/node.Dockerfile` | Shared API, worker, and migration image |
| `deploy/ui.Dockerfile`, `deploy/nginx.conf` | Built React UI and API proxy |
| `deploy/python.Dockerfile` | Shared voice-agent and dispatcher image |
| `compose.yaml` | Private networking, health checks, and migration-first startup |
| `db` | Separate PostgreSQL 18 database with a persistent named volume |
| `migrate` | Applies migrations after PostgreSQL is healthy |
| `api`, `worker`, `web` | Backend, background jobs, and browser entry point |
| `voice-agent`, `dispatcher` | Optional `voice` profile; absent from normal startup |

## Logs, updates, and shutdown

```powershell
docker compose --env-file deploy/.env logs --tail 100 api worker
docker compose --env-file deploy/.env up -d --build
docker compose --env-file deploy/.env down
```

`down` preserves the database volume. Avoid `down -v`, which deletes that data.
Before schema changes, back up the database; code rollback does not undo migrations.
This setup runs as a single instance and is not a zero-downtime deployment.

## Phone services: deliberate opt-in only

Add LiveKit credentials, the existing outbound trunk ID, caller ID, and your test
number to `deploy/.env`. Stop any local agent/dispatcher using the same project.
Only when ready for billable test calls, set `DOCKER_TEST_CALLS_ENABLED=true` and run:

```powershell
docker compose --env-file deploy/.env --profile voice up -d --build
```

This can immediately dispatch queued calls to `TEST_PHONE_NUMBER`. The agent uses
`start` mode. Stop the dispatcher and let active calls finish before agent updates.
The dispatcher restarts after a crash and retries temporary API connection failures.
The voice agent does not restart automatically; check its health before dispatching
more calls. A claimed call can remain `calling` after a crash and needs manual
review before retrying to avoid a duplicate dial.

Before GCP exposure, configure HTTPS and restricted access, set
`SESSION_COOKIE_SECURE=true`, and review database privileges and backups.
Only the web port is bound to localhost; API, PostgreSQL, and callbacks are private.

## Developer diagnostics (separate URL)

Set `DIAGNOSTICS_USER` and a random `DIAGNOSTICS_PASSWORD` (24+ characters) in
`deploy/.env`, then start the optional page:

```powershell
docker compose --env-file deploy/.env --profile diagnostics up -d diagnostics
```

Open http://localhost:8082 and use those developer credentials. This page is
separate from the customer UI and only bound to the local computer. Use an SSH
tunnel or an authenticated HTTPS entry point for remote access; do not expose
this HTTP endpoint publicly. It shows saved call events and service health, not
raw Docker logs or conversation text. It has no call or retry controls.

The worker and dispatcher report heartbeats; a heartbeat older than 30 seconds
is marked stale, which can mean stopped or unreachable. LiveKit's HTTP readiness
probe checks agent registration. A healthy agent does not prove Vobiz accepts calls.
Room, dispatch, and SIP identifiers appear when the provider/SDK supplies them.
