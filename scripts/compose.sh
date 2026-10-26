#!/usr/bin/env bash
# scripts/compose.sh — run docker compose against a specific env file.
#
# Why this exists: the Makefile does `-include .env; export`, which puts the
# default stack's variables into the process environment, and docker compose
# gives shell variables precedence over --env-file. Re-sourcing the requested
# file here makes the chosen stack win. That is what lets two Redmine versions
# (e.g. 6.1.x and 7.0.x) run side by side from one checkout, sharing a single
# plugins/ worktree tree so compatibility is proven rather than asserted.
#
# Usage: scripts/compose.sh <env-file> <docker compose args...>
set -euo pipefail

ENVF="${1:?usage: $0 <env-file> <docker compose args...>}"
shift

if [ ! -f "$ENVF" ]; then
  echo "scripts/compose.sh: env file '$ENVF' not found" >&2
  exit 1
fi

# `.` searches PATH for a bare filename, so force a path-ish argument.
case "$ENVF" in */*) src="$ENVF" ;; *) src="./$ENVF" ;; esac
set -a; . "$src"; set +a

exec docker compose --env-file "$ENVF" "$@"
