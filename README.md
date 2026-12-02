# Omni-BugTracker

A developer-first, self-hosted issue & bug tracker for the Omni ecosystem.
Git-native, API-first, automatable — not a Jira clone.

> **Status:** actively developed; runs as a self-hosted deployment. Architecture is in
> [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). `make generate` output is kept out of git — and is
> currently imported by nothing; see "A note on code generation" in the architecture doc.

## Stack

- **Backend:** Go (version per `go.mod`), chi, pgx, River (Postgres job queue), koanf, slog, Prometheus, OpenAPI 3.1.
- **Frontend:** React 18, TypeScript, Vite, TailwindCSS, TanStack Query, hand-written typed API client. Light + dark themes.
- **Design system:** [Omni UI](https://github.com/pod32g/omni-ui) 0.4.0, cobalt tint. `web/public/omni-ui.css` and `omni-ui.js` are copied unedited from the release tag (`git -C <omni-ui> show 0.4.0:dist/omni-ui.css > web/public/omni-ui.css`, likewise the JS) and loaded outside the bundler. The Tailwind theme resolves to its `--omni-*` tokens (`web/tailwind.config.ts`), and `o-*` classes are used where a component exists. System fonts only.
- **Infra:** PostgreSQL 16, Redis 7, Docker.

## Quickstart (self-hosted)

```bash
cp .env.example .env          # edit for your Omni-Identity + service URLs
make up                       # postgres + redis + api + worker + web via docker compose
```

## Local development

```bash
make tools        # install sqlc / oapi-codegen / goose / river CLIs + npm deps
make generate     # regenerate SQL, HTTP, and TS-client code
docker compose -f deploy/docker-compose.yml up postgres redis -d
make migrate      # goose schema + River queue tables
make dev          # API on :8080
make worker       # background workers (another terminal)
make web          # frontend dev server (another terminal)
```

## Layout

```
api/            OpenAPI 3.1 spec + codegen config (source of truth for the HTTP contract)
cmd/            server · worker · migrate · obt (CLI) entrypoints
internal/       config · platform · httpapi · domain · service · repo · events · worker
                · integrations · auth · search
db/             goose migrations + sqlc query files
web/            React + Vite + Tailwind SPA
deploy/         docker-compose · Dockerfiles · Helm chart
docs/           ARCHITECTURE.md
```

## `obt` — the terminal client

```
make obt                                # builds ./bin/obt
obt ls "is:open assignee:@me"           # any filter the UI understands
obt show BUG-42                         # or just `obt show` on a bug-42-… branch
obt new -t bug -T "Sign-in 500s"        # $EDITOR for the body
obt mv in_progress                      # key inferred from the branch
obt comment "fixed by the retry change"
obt spend 90m -m "chasing the retry loop"
obt --json ls "is:open sla:breached" | jq -r '.items[].key'
```

The issue key defaults to the one named by the current branch (`bug-42-fix-paging` →
`BUG-42`), and the project to `-p`, then the config, then the git remote. Every command
takes `--json`. Exit codes are distinct so CI can gate on them: `2` usage, `4` not found,
`5` forbidden, `6` rejected, `7` server or transport.

Config lives at `~/.config/obt/config.toml` (or `$OBT_CONFIG`); `$OBT_SERVER` and
`$OBT_TOKEN` override it, which is how it should be used in CI.

```toml
default = "prod"

[hosts.prod]
server  = "http://tracker.example:8092"
token   = "obt_…"
project = "BUG"
```

## API docs

Interactive **Swagger UI** is served by the API at [`/docs`](http://localhost:8080/docs)
(the raw OpenAPI 3.1 spec is at `/openapi.yaml`). Click **Authorize**, paste a personal
`obt_` token, and "Try it out" issues live calls against `/api/v1`. The spec is embedded
in the server binary, so it's always in sync with the deployed build.

## Deploying to Kubernetes

The Helm chart in [`deploy/helm`](deploy/helm) runs the API and worker, with the schema
migration as a `pre-install,pre-upgrade` hook Job — neither binary migrates at startup,
and `/readyz` only pings the connection, so a pod on an unmigrated database reports
itself healthy and then fails every request.

**The API is pinned to one replica, and the autoscaler is off.** Attachment bytes are
written to a local filesystem (`storage.attachments_dir`), so a second replica serves
downloads for files it does not have, and scale-down destroys bytes the database still
points at. Raising `api.replicas` is safe only once attachment storage moves behind a
shared blob store. The worker scales freely — River hands out jobs with `SKIP LOCKED`.

`attachments.persistence` is on by default and claims a ReadWriteOnce volume marked
`helm.sh/resource-policy: keep`. **That volume is not covered by any database backup**
— `pg_dump` holds the metadata rows, not the files — so back it up separately.

## Design choices

Single-tenant · River for durable jobs (Postgres-only; Redis is cache/rate-limit only) ·
one unified `issues` table · Omni-Identity is the only IdP · search is native Postgres FTS
(generated `tsvector` columns; there is no external index to keep in step).
Rationale in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
