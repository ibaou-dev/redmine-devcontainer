# Update Log

## 2026-12-29

- Moved the workspace default to the production stack: Redmine 7.0.2 (Rails 8.1, Ruby 4.0) on
  PostgreSQL 17. Added `POSTGRES_VERSION` to `references/configuration.md`, including how to keep
  an older dev volume.
- Updated `runbooks/redmine-version-matrix.md`: default stack on 7.0.2, optional `.env.v6`
  backward-compatibility stack, `v6-%` shorthand, existing `.env`(6.1)/`.env.v7` setups still
  supported. Removed the false claim that Redmine 7.0 enables sudo mode by default.
- Updated `runbooks/plugin-cicd.md`: CI on 7.0.2, the Bundler 4 `pg` resolution failure,
  webhook plus multibranch build strategies, `redmine_cicd` as reference implementation.
- Updated `concepts/workspace-model.md`, `runbooks/first-run-setup.md`, `references/make-targets.md`
  and `index.md` for the new default.

## 2026-10-27

- Added `e2e/` — the cross-version theme sweep, covering three viewport regimes. Recorded
  here because `runbooks/redmine-version-matrix.md` now sends operators to it.
- Updated `runbooks/redmine-version-matrix.md` with the sweep and its known-good baseline.

## 2026-10-26

- Created `runbooks/redmine-version-matrix.md` — how to run the 6.x and 7.x stacks side by
  side against one plugin worktree tree, added while preparing the Redmine 7.0 upgrade.

## 2026-10-25

- Created `concepts/workspace-model.md` explaining why plugins attach to this workspace
  rather than living in it.
- Created `runbooks/first-run-setup.md`, `runbooks/attach-a-plugin.md` and
  `runbooks/parallel-worktrees.md` from procedures previously duplicated across the README
  and AGENTS.md.
- Moved `CICD.md` to `runbooks/plugin-cicd.md`, retyped from `guide` to `runbook` so it
  carries verification and failure modes.
- Created `references/configuration.md`, `references/make-targets.md` and
  `references/agent-skills.md` as the single source for tables repeated elsewhere.
- Replaced `index.md` with a real manifest of the three directories.

## 2026-10-08

- Migrated the bundle to OKF v0.2 — frontmatter contract, one H1 per document, relative
  links — and compacted this log. Root manifest is `index.md`; prior dated history remains
  in git.
