# Update Log

## 2026-10-27

- Added `e2e/` — the cross-version theme sweep used during the Redmine 7 work, plus its
  README. Not a bundle document, but recorded here because `runbooks/redmine-version-matrix.md`
  now sends operators to it.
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
