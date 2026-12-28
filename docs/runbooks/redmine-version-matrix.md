---
type: "runbook"
title: "Run the Redmine version matrix (production 7.0 + 6.1 compatibility)"
description: "Run the production Redmine version and a 6.1 backward-compatibility stack side by side against one plugin worktree tree, to prove a change works on both before release."
status: "draft"
sources: []
tags:
  - "runbook"
  - "version-matrix"
generated:
  by: "agent:claude-code/claude-opus-5"
  at: "2026-12-29T09:00:00Z"
stale_after: "2027-06-27"
---

# Run the Redmine version matrix (production 7.0 + 6.1 compatibility)

## Purpose

Production runs Redmine 7.0.2, so the default stack (`.env`) is 7.0.2 on PostgreSQL 17. The
matrix adds a second stack on 6.1.x as the backward-compatibility check, sharing a single
`plugins/` worktree tree, so a plugin or theme change is exercised on both releases from one
edit. Come here when preparing a plugin release that must support both versions, when
reproducing a version-specific bug, or when a plugin is deployed to 6.1 before 7.0.

The point of the shared tree is that "works on both" stops being an assertion. There is no
second checkout to drift from the first.

## Preconditions

- `docker compose` v2 and `make` available; the Docker daemon running.
- **New setup:** `.env` on `REDMINE_VERSION=7.0.2` (the default in `.env.example`) and an
  optional `.env.v6` on `REDMINE_VERSION=6.1.x` (for example `6.1.5`), both gitignored.
  **Existing setup:** `.env` on 6.1 and `.env.v7` on 7.0 still work unchanged, because the
  `v7-%` shorthand is kept; keep their data. Whatever the files hold, `make matrix-status`
  reports the real versions.
- Each file sets a **distinct** `COMPOSE_PROJECT_NAME`, `REDMINE_PORT` and `TEST_REDMINE_PORT`,
  or the stacks collide on containers, volumes and ports.
- `POSTGRES_VERSION` follows the volume: `17` for a new stack; a volume initialised by an older
  major (for example 14) keeps `POSTGRES_VERSION=14`, or is dumped and restored. PostgreSQL does
  not start a new major on an old data directory.
- Plugins attached as git worktrees under `plugins/` — see `attach-a-plugin.md`. Plain copies
  are a trap: edits made in them never reach the plugin's repository.
- `redmine-theme-prism` is the exception. It is one repo shipping a plugin **and** a theme, so
  its worktree lives at `worktrees/redmine-theme-prism` and the compose files mount each half
  separately. It must stay outside `plugins/`: a source tree inside the scanned plugins
  directory becomes a second autoload path and the plugin's constants are initialised twice.
- Roughly 4 GB free RAM and 3 GB disk for the second stack's image and database.

## Procedure

Targets act on `.env` by default. `make v6-<target>` acts on `.env.v6` and `make v7-<target>`
on `.env.v7`; both are shorthands for `ENVF=<file>`. The examples use `v6-`; substitute `v7-`
on an existing setup where `.env.v7` is the 7.0 stack.

1. Confirm the stacks resolve to different projects, versions and ports before starting
   anything.

   ```bash
   make matrix-status
   ```

   Expect: one row per existing env file (`.env`, `.env.v6`, `.env.v7`), with different
   `PROJECT` values and the real `VERSION` of each.

2. Build both images. The 6.1 build is a different Ruby base (Ruby 3.x against Ruby 4), so
   nothing is cached from the 7.0 one.

   ```bash
   make build          # production version (.env)
   make v6-build       # 6.1.x (.env.v6)
   ```

   Expect: `naming to docker.io/library/redmine-dev:<version>` for each, and
   `Bundle complete!` with a similar gem count on both. A gem count that differs by more than
   the Rails/Ruby-version-bound gems means a plugin Gemfile resolved differently — investigate
   before going on.

3. Start both stacks.

   ```bash
   make start
   make v6-start
   ```

4. Run migrations on each. **A plugin added since the database was created will not have its
   tables until this runs**, and the symptom is severe: `redmine_oauth` without its migration
   makes `/login` return 500.

   ```bash
   make migrate
   make v6-migrate
   ```

5. Eager-load each stack. This is the check that matters — development mode lazy-loads, so a
   plugin can register cleanly and still have a broken patch.

   ```bash
   docker compose -p "$(grep -h '^COMPOSE_PROJECT_NAME=' .env | cut -d= -f2)" \
     exec redmine bundle exec rails runner 'Rails.application.eager_load!; puts "OK"'
   ```

   Repeat with `.env.v6`. Expect `OK` from both.

## Verification

Both stacks serve, report the versions you expect, and register the same plugin set:

```bash
for e in .env .env.v6; do   # or .env.v7 on an existing setup
  port=$(grep -h '^REDMINE_PORT=' "$e" | cut -d= -f2)
  echo "--- $e (port $port) http=$(curl -s -o /dev/null -w '%{http_code}' http://localhost:$port/login)"
  bash scripts/compose.sh "$e" -f docker-compose.yml -f docker-compose.local.yml exec -T redmine \
    bundle exec rails runner 'printf("%s / Rails %s / Ruby %s — plugins=%d themes=%s\n", Redmine::VERSION, Rails::VERSION::STRING, RUBY_VERSION, Redmine::Plugin.all.size, Redmine::Themes.themes.map(&:name).inspect)'
done
```

Expect `http=200` from both, the two different Redmine/Rails/Ruby triples, an **identical**
plugin count, and the theme present in both lists. A plugin count that differs between the
versions is the finding the matrix exists to surface.

For theme work, run the sweep in `e2e/` rather than clicking through by hand. It drives both
stacks across the page inventory in light and dark, and reports console errors, structural
drift between the versions, and any element rendering a light surface while dark mode is
active:

```bash
cd e2e && npm install
printf 'admin:PASSWORD' > .creds   # gitignored; most of the inventory needs a login
npm run sweep && npm run report
```

Known-good baseline as of 2026-10-27 (6.1.5 against 7.0.2): 756 page-loads across three
viewports, zero on every counter. See
`e2e/README.md` for how to read the report.

## Failure modes

| Symptom | Cause | Recovery |
| --- | --- | --- |
| Both stacks use the same containers, or one replaces the other | `COMPOSE_PROJECT_NAME` identical in two env files | Give each a distinct name; `docker compose -p <name> down` the duplicate and start again |
| `make v6-*` / `make v7-*` act on the `.env` stack | `--env-file` alone loses: the Makefile exports `.env` into the environment and docker compose gives shell variables precedence | Go through `scripts/compose.sh`, which re-sources the chosen file. Do not call `docker compose --env-file` directly |
| `warning: already initialized constant …` for a plugin | Its source tree is reachable from two paths under `plugins/` — typically a combined plugin+theme repo checked out inside it | Move the worktree out of `plugins/` and bind-mount each half at its own destination |
| `/login` returns 500, `PG::UndefinedTable` in the log | Plugin migrations have not run for a newly attached plugin | `make migrate` (and `make v6-migrate`) |
| Migration aborts with `PG::DuplicateTable` after restoring a database | The target database had already been migrated to the newer version, and `pg_dump --clean` only drops objects present in the dump | Drop and recreate the database empty, then restore, then migrate |
| PostgreSQL exits with `database files are incompatible with server` | The data volume was initialised by an older major (for example 14) and `POSTGRES_VERSION` now resolves to 17 | Set `POSTGRES_VERSION=14` in that env file to keep the volume, or `pg_dump`, `docker compose down -v`, start on 17 and restore |
| Empty root-owned `plugins/redmine_prism` on the host | Docker creates the mount point for the nested bind mount | Expected and inert; leave it. It is recreated on every `up` |
