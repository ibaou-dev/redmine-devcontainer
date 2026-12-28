# Makefile — Redmine Development Environment
# Requires: docker compose v2, make, bash
#
# Quick start:
#   make setup        # Full onboarding (first time only)
#   make start        # Start local dev environment
#   make help         # Show all commands

# Which env file (and therefore which Redmine version) this invocation targets.
# Default .env is the production stack (Redmine 7.0.2); .env.v6 is the optional
# backward-compatibility stack on 6.1.x. Every target below works against any env
# file, so there is exactly one set of targets to maintain:
#   make start              # .env     (production version)
#   make start ENVF=.env.v6 # .env.v6  (or the v6-% shorthand: make v6-start)
# Setups that predate the switch keep working: .env on 6.1, .env.v7 on 7.0 (make v7-start).
ENVF ?= .env

# Load the selected env file if it exists (REDMINE_PORT, COMPOSE_PROJECT_NAME, ...)
-include $(ENVF)
export

COMPOSE         := bash scripts/compose.sh $(ENVF)
COMPOSE_LOCAL   := $(COMPOSE) -f docker-compose.yml -f docker-compose.local.yml
COMPOSE_TEST    := $(COMPOSE) -f docker-compose.test.yml
COMPOSE_TRAEFIK := $(COMPOSE) -f docker-compose.yml

.PHONY: help setup start start-local stop stop-local restart logs shell \
        migrate seed test start-test stop-test start-traefik stop-traefik \
        references worktree worktree-remove build lint scaffold-plugin scaffold-theme \
        attach-plugin detach-plugin matrix-status

help: ## Show available commands
	@printf '\nRedmine Development Environment\n\n'
	@grep -hE '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
	  awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'
	@printf '\n'

# ── Version matrix ────────────────────────────────────────────────────────────
# Shorthand: run ANY target above against a second stack by prefixing v6- or v7-.
#   make v6-build   make v6-start   make v6-migrate   make v6-logs   make v6-shell
# v6-% targets .env.v6 (the 6.1.x backward-compatibility stack); v7-% targets .env.v7
# (kept for setups where .env is 6.1 and .env.v7 is 7.0). All stacks share the same
# plugins/ worktrees, so a change is exercised on every Redmine version without
# copying code between checkouts.
v6-%:
	@$(MAKE) --no-print-directory $* ENVF=.env.v6

v7-%:
	@$(MAKE) --no-print-directory $* ENVF=.env.v7

matrix-status: ## Show every stack (.env, .env.v6, .env.v7) with version, project and status
	@printf '\n%-10s %-12s %-22s %s\n' ENV VERSION PROJECT STATUS
	@for f in .env .env.v6 .env.v7; do \
	  [ -f "$$f" ] || continue; \
	  proj=$$(grep -hE '^COMPOSE_PROJECT_NAME=' "$$f" | cut -d= -f2); \
	  ver=$$(grep -hE '^REDMINE_VERSION=' "$$f" | cut -d= -f2); \
	  st=$$(docker ps --filter "name=$$proj-redmine" --format '{{.Status}}' 2>/dev/null | head -1); \
	  printf '%-10s %-12s %-22s %s\n' "$$f" "$${ver:-7.0.2}" "$$proj" "$${st:-stopped}"; \
	done
	@printf '\n'

# ── First-time setup ──────────────────────────────────────────────────────────

setup: ## Full developer onboarding: check deps, .env, references, start, migrate, seed
	@bash scripts/setup.sh

# ── Local development (no Traefik required) ───────────────────────────────────

start: start-local ## Alias for start-local

start-local: ## Start local environment (no Traefik required)
	$(COMPOSE_LOCAL) up -d

stop: stop-local ## Alias for stop-local

stop-local: ## Stop local environment
	$(COMPOSE_LOCAL) down

restart: ## Restart redmine service only
	$(COMPOSE_LOCAL) restart redmine

build: ## Rebuild the redmine image
	$(COMPOSE_LOCAL) build redmine

logs: ## Tail redmine service logs
	$(COMPOSE_LOCAL) logs -f redmine

shell: ## Open a bash shell in the running redmine container
	$(COMPOSE_LOCAL) exec redmine bash

migrate: ## Run Redmine DB + plugin migrations
	$(COMPOSE_LOCAL) exec redmine bundle exec rake db:migrate RAILS_ENV=development
	$(COMPOSE_LOCAL) exec redmine bundle exec rake redmine:plugins:migrate RAILS_ENV=development

seed: ## Seed database with default Redmine data
	$(COMPOSE_LOCAL) exec redmine bundle exec rake db:seed RAILS_ENV=development

# ── Test / CI / DevContainer environment ─────────────────────────────────────

start-test: ## Start ephemeral test environment (port TEST_REDMINE_PORT, tmpfs postgres)
	$(COMPOSE_TEST) up -d

stop-test: ## Stop and remove ephemeral test environment
	$(COMPOSE_TEST) down

test: ## Run Playwright e2e tests (starts test env, waits, then runs tests)
	@test -d e2e || (echo "No e2e/ directory found. Create one with Playwright tests first. See CONTRIBUTING.md." && exit 1)
	$(COMPOSE_TEST) up -d
	@bash scripts/wait-healthy.sh redmine $${TEST_REDMINE_PORT:-4001}
	cd e2e && npx playwright test

# ── Traefik environment (requires external devlocal-net and proxy networks) ───

start-traefik: ## Start with Traefik routing (requires devlocal-net + proxy external networks)
	$(COMPOSE_TRAEFIK) up -d

stop-traefik: ## Stop Traefik environment
	$(COMPOSE_TRAEFIK) down

# ── Development utilities ─────────────────────────────────────────────────────

references: ## Initialize .references/redmine from GitHub (one-time, uses REDMINE_VERSION from .env)
	@bash scripts/init-references.sh

worktree: ## Create a git worktree with isolated compose: make worktree BRANCH=feature/foo PORT=4010
	@test -n "$(BRANCH)" || (echo "Usage: make worktree BRANCH=<branch-name> [PORT=<port>]" && exit 1)
	@bash scripts/new-worktree.sh "$(BRANCH)" "$(PORT)"

worktree-remove: ## Remove a git worktree and delete its branch: make worktree-remove BRANCH=feature/foo
	@test -n "$(BRANCH)" || (echo "Usage: make worktree-remove BRANCH=<branch-name>" && exit 1)
	$(eval SLUG := $(shell echo "$(BRANCH)" | tr '/' '-' | tr '_' '-' | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9-]//g'))
	$(eval DIR  := $(shell pwd)/../redmine-$(SLUG))
	@git worktree remove "$(DIR)" && git branch -d "$(BRANCH)" && echo "Removed worktree $(DIR) and branch $(BRANCH)."

lint: ## Run RuboCop on plugin code
	bundle exec rubocop plugins/

# ── Scaffolding ───────────────────────────────────────────────────────────────

scaffold-plugin: ## Scaffold a new Redmine plugin interactively (or: make scaffold-plugin NAME=redmine_foo)
	@bash scripts/scaffold-plugin.sh "$(NAME)"

scaffold-theme: ## Scaffold a new Redmine theme interactively (or: make scaffold-theme NAME=my-theme)
	@bash scripts/scaffold-theme.sh "$(NAME)"

# ── Attach / detach external plugins (the devcontainer + ANY plugin) ──────────

attach-plugin: ## Attach a plugin repo into plugins/, build, migrate: make attach-plugin SRC=<path|url> [NAME=] [REF=]
	@test -n "$(SRC)" || (echo "Usage: make attach-plugin SRC=<local-path|git-url> [NAME=<dir>] [REF=<branch>]" && exit 1)
	@bash scripts/attach-plugin.sh "$(SRC)" "$(NAME)" "$(REF)"
	$(COMPOSE_LOCAL) up -d --build
	@bash scripts/wait-healthy.sh redmine $${REDMINE_PORT:-4000}
	$(COMPOSE_LOCAL) exec -T redmine bundle exec rake redmine:plugins:migrate RAILS_ENV=development

detach-plugin: ## Remove an attached plugin: make detach-plugin NAME=<dir>
	@test -n "$(NAME)" || (echo "Usage: make detach-plugin NAME=<dir>" && exit 1)
	@bash scripts/detach-plugin.sh "$(NAME)"
