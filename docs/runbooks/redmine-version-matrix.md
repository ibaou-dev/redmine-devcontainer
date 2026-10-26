---
type: "runbook"
title: "Run the Redmine 6.x / 7.x version matrix"
description: "Start both Redmine versions side by side against one plugin worktree tree, to prove a change works on each before it is released."
status: "draft"
sources: []
tags:
  - "runbook"
  - "version-matrix"
generated:
  by: "agent:claude-code/claude-opus-5"
  at: "2026-10-26T18:27:11Z"
stale_after: "2027-04-24"
---

# Run the Redmine 6.x / 7.x version matrix

## Purpose

Bring up two Redmine stacks — one 6.x, one 7.x — sharing a single `plugins/` worktree tree,
so a plugin or theme change is exercised on both releases from one edit. Come here when
preparing a plugin release that must support both versions, when reproducing a version-specific
bug, or before promoting anything toward the Redmine 7 upgrade.

The point of the shared tree is that "works on both" stops being an assertion. There is no
second checkout to drift from the first.

## Preconditions

- `docker compose` v2 and `make` available; the Docker daemon running.
- `.env` exists (the 6.x stack) and `.env.v7` exists (the 7.x stack). Both are gitignored.
  Each must set a **distinct** `COMPOSE_PROJECT_NAME` and `REDMINE_PORT`, or the two stacks
  collide on containers, volumes and ports.
- Plugins attached as git worktrees under `plugins/` — see `attach-a-plugin.md`. Plain copies
  are a trap: edits made in them never reach the plugin's repository.
- `redmine-theme-prism` is the exception. It is one repo shipping a plugin **and** a theme, so
  its worktree lives at `worktrees/redmine-theme-prism` and the compose files mount each half
  separately. It must stay outside `plugins/`: a source tree inside the scanned plugins
  directory becomes a second autoload path and the plugin's constants are initialised twice.
- Roughly 4 GB free RAM and 3 GB disk for the second stack's image and database.

## Procedure

1. Confirm both stacks resolve to different projects, images and ports before starting
   anything.

   ```bash
   make matrix-status
   ```

   Expect: two rows, different `PROJECT` values and different `VERSION` values.

2. Build both images. The 7.x build is slower — it is a different Ruby base, so nothing is
   cached from the 6.x one.

   ```bash
   make build          # 6.x
   make v7-build       # 7.x
   ```

   Expect: `naming to docker.io/library/redmine-dev:<version>` for each, and
   `Bundle complete!` with the same gem count on both. A gem count that differs between the
   versions means a plugin Gemfile resolved differently — investigate before going on.

3. Start both stacks.

   ```bash
   make start
   make v7-start
   ```

4. Run migrations on each. **A plugin added since the database was created will not have its
   tables until this runs**, and the symptom is severe: `redmine_oauth` without its migration
   makes `/login` return 500.

   ```bash
   make migrate
   make v7-migrate
   ```

5. Eager-load each stack. This is the check that matters — development mode lazy-loads, so a
   plugin can register cleanly and still have a broken patch.

   ```bash
   docker compose -p "$(grep -h '^COMPOSE_PROJECT_NAME=' .env | cut -d= -f2)" \
     exec redmine bundle exec rails runner 'Rails.application.eager_load!; puts "OK"'
   ```

   Repeat with `.env.v7`. Expect `OK` from both.

## Verification

Both stacks serve, report the versions you expect, and register the same plugin set:

```bash
for e in .env .env.v7; do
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

Known-good baseline as of 2026-10-27: 756 page-loads across three viewports, zero on
every counter. See
`e2e/README.md` for how to read the report.

## Failure modes

| Symptom | Cause | Recovery |
| --- | --- | --- |
| Both stacks use the same containers, or one replaces the other | `COMPOSE_PROJECT_NAME` identical in `.env` and `.env.v7` | Give each a distinct name; `docker compose -p <name> down` the duplicate and start again |
| `make v7-*` acts on the 6.x stack | `--env-file` alone loses: the Makefile exports `.env` into the environment and docker compose gives shell variables precedence | Go through `scripts/compose.sh`, which re-sources the chosen file. Do not call `docker compose --env-file` directly |
| `warning: already initialized constant …` for a plugin | Its source tree is reachable from two paths under `plugins/` — typically a combined plugin+theme repo checked out inside it | Move the worktree out of `plugins/` and bind-mount each half at its own destination |
| `/login` returns 500, `PG::UndefinedTable` in the log | Plugin migrations have not run for a newly attached plugin | `make migrate` (and `make v7-migrate`) |
| Migration aborts with `PG::DuplicateTable` after restoring a database | The target database had already been migrated to the newer version, and `pg_dump --clean` only drops objects present in the dump | Drop and recreate the database empty, then restore, then migrate |
| 7.x admin pages re-prompt for a password that is never accepted | Redmine 7.0 defaults `sudo_mode` to true; `check_password?` compares the local hash, which an OAuth-provisioned user has never seen | `sudo_mode: false` in `config/configuration.yml`, and/or `redmine_oauth >= 4.2.1` |
| Empty root-owned `plugins/redmine_prism` on the host | Docker creates the mount point for the nested bind mount | Expected and inert; leave it. It is recreated on every `up` |
