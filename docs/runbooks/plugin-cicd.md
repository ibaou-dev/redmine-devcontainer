---
type: "runbook"
title: "Plugin CI/CD"
description: "A self-contained pipeline that lives in the plugin's own repository, and the traps that cost the most time."
status: "draft"
tags:
  - "cicd"
  - "sonarqube"
  - "release"
generated:
  by: "agent:claude-code/claude-opus-5"
  at: "2026-12-29T09:00:00Z"
---

# Plugin CI/CD

## Purpose

Give a Redmine plugin a pipeline that runs anywhere: build a test image, test it, analyse
it, gate it, and publish a release on tag.

CI runs against the **production Redmine version (7.0.2)**. To check backward compatibility,
build the same pipeline with `REDMINE_VERSION=6.1.x` (a build argument and an environment
variable in the reference files); it is optional, not the default.

The configuration lives **in the plugin's repository**, not here. A plugin whose build
depends on this workspace cannot be built by CI or by anyone else — the reasoning is in
[workspace-model](../concepts/workspace-model.md).

This runbook is infrastructure-agnostic. Substitute your own `<ci-server>`,
`<sonar-server-name>`, `<sonar-scanner-tool>`, `<git-host>`, `<owner>/<repo>` and
`<git-token-credential>`.

## Preconditions

- A CI server whose agents have Docker and Compose v2.
- A SonarQube server registered in CI, plus a scanner tool. Branch and PR analysis on
  Community Edition additionally needs the community branch plugin, loaded into **both**
  the web and CE JVMs.
- A git credential with write access, for publishing releases.
- The plugin repository itself — attached for local work via
  [attach-a-plugin](attach-a-plugin.md).

## Procedure

The shape:

```
push branch → build image → test → rubocop → SonarQube branch/PR analysis → quality gate
            → PR (gated) → merge to main → package tarball → tag → publish release
```

### 1. Add the CI files to the plugin repo

```
<plugin>/
├── Jenkinsfile                 # or your CI's pipeline definition
├── docker-compose.ci.yml       # ephemeral test stack (tmpfs postgres + built image)
├── sonar-project.properties    # projectKey, sources, coverage path
└── ci/
    ├── Dockerfile              # official redmine: base + plugin + FULL bundle incl. test group
    ├── run-tests.sh            # write test db config, migrate, boot-check, run tests + coverage
    ├── coverage_boot.rb        # start SimpleCov before boot via RUBYOPT (optional)
    ├── package.sh              # build <plugin_id>-vX.Y.Z.tar.gz, top dir = plugin id
    └── release.sh              # publish the tarball on tag builds
```

A worked reference implementation is the `redmine_cicd` plugin (`ibaou/redmine-cicd`), green on
Redmine 7.0.2 with a SonarQube quality gate. Copy its `ci/`,
`Jenkinsfile`, `docker-compose.ci.yml` and `sonar-project.properties`, then substitute your
plugin id, repository and SonarQube `projectKey`.

### 2. Wire it up

1. Set `sonar.projectKey`, the plugin id in the Dockerfile `COPY` and the test `NAME=`,
   and the repository in `release.sh`.
2. Create a multibranch pipeline against the plugin repo with **branch, PR and tag**
   discovery enabled, **and** build strategies for each (see *Triggering builds* below).
3. Assign a realistic quality gate (below).
4. On a tag build, `package.sh` builds the tarball and `release.sh` publishes it.

#### Triggering builds

Discovery and building are separate settings. Two pieces are needed, and without both,
branches and PRs show up in the job list but are never built:

1. **A webhook from the git host to CI**, on push, branch/tag create and delete, and
   pull-request events. Gitea to Jenkins, for example: payload URL
   `https://<jenkins>/gitea-webhook/post`, content type JSON, events *Push*, *Create*,
   *Delete* and *Pull Request*. Other hosts have an equivalent endpoint.
2. **Build strategies on the multibranch source** for regular branches, change requests
   (PRs) and tags. The tag strategy builds only tags newer than its maximum age (3 days in
   the reference setup), so a freshly pushed release tag is built and old tags are not
   rebuilt on every scan.

### 3. Choose a quality gate you can actually pass

The default Sonar way `new_coverage >= 80%` is usually impractical here: plugin service
code is thread-, git- and cron-heavy, and new-code coverage is unreliable until the main
branch has been analysed at least once. Keep the strict quality conditions
(`new_violations = 0`, `new_duplicated_lines_density <= 3`, hotspots reviewed) and pick:

- **Well-tested plugin** — gate on **overall** `coverage >= <floor>`, which is stable per
  PR, or keep new-code coverage if it genuinely clears it.
- **Few or no tests** (a theme companion, say) — drop both coverage conditions, then
  tighten as tests arrive.

## Verification

- A branch build appears in SonarQube under its own branch name, not merged into `main`.
- The coverage report is `coverage/coverage.json` and SonarQube maps it to real source
  files rather than showing 0%.
- The boot check runs and is visible in the log:
  `bundle exec rails runner "Rails.application.eager_load!"`.
- A tag build produces `<plugin_id>-vX.Y.Z.tar.gz` whose top-level directory is the plugin
  id, and publishes it as a release.
- Installing that tarball into a clean Redmine boots without error.

## Failure modes

**Tests fail with missing gems in the dev image.** The workspace dev image omits the Ruby
`test` bundle group. The CI image must do a full `bundle install` from the official
`redmine:` base. Never reuse the dev image for tests.

**Eager-load crashes pass CI and then crash-loop production.** The test environment does
not eager-load, so an `l()`/`I18n.t` call or a database query in a module or class body is
invisible until production. Add the boot check above, and never translate at load time —
defer into a method.

**Bind mounts silently resolve to nothing on a remote or DinD daemon.** A host bind mount
(`.:/usr/src/...`) does not exist on a remote daemon and shadows the baked-in image
content. Bake the plugin in with `COPY .` and rebuild each run; extract artifacts such as
coverage with `docker cp`, not a bind mount.

**SonarQube shows no Ruby coverage.** It wants `simplecov_json_formatter` output
(`coverage/coverage.json`), not SimpleCov's native `.resultset.json`. Start SimpleCov
before boot via `RUBYOPT` so files loaded at boot are tracked, and rewrite the report's
container paths to the CI workspace. Exclude `db/migrate/**` and `config/**`.

**`Could not find gems matching 'pg (~> 1.6.2)' valid for all resolution platforms`.** On
Redmine 7 (Ruby 4 / Bundler 4) the test run fails when `ci/run-tests.sh` writes a
postgresql `config/database.yml` after the image was built without one: Redmine's Gemfile
picks the database gem from `database.yml`, its `Gemfile.lock` lists no plain `x86_64-linux`
platform, and Bundler 4 refuses to re-resolve. Declare the adapter **before** `bundle install`
in `ci/Dockerfile`, so `pg` resolves at build time, and copy the plugin **after** the bundle
layer so the slow layer stays cached:

```dockerfile
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential libpq-dev git \
    && printf 'test:\n  adapter: postgresql\n' > config/database.yml \
    && bundle config unset --local without \
    && bundle config unset --global without \
    && bundle install \
    && rm -rf /var/lib/apt/lists/*

COPY . /usr/src/redmine/plugins/<plugin_id>/
```

`run-tests.sh` rewrites `database.yml` with the same adapter, so the bundle stays valid
with no network at test time.

**Helper scripts fail on an agent with no python3.** Keep them pure shell; parse JSON with
`grep` and `sed`.

**`COMPOSE_PROJECT_NAME` collides across jobs.** Build numbers restart per branch and PR
job, so `ci-${BUILD_NUMBER}` is not unique. Derive it from the job name too, e.g.
`${JOB_NAME//[^a-z0-9]/-}-${BUILD_NUMBER}`.

**Branches, PRs or tags are discovered but never built.** Discovery is not a build trigger.
Add the git-host webhook and the multibranch build strategies for branches, change requests
and tags (*Triggering builds* above). A tag is built only if it is newer than the tag
strategy's maximum age; an older tag needs a manual build.

**A release re-ships old bugs.** `main` had drifted from the release tags. Keep `main` the
source of truth and tag from it.

**Functional tests cannot find `log_user`.** They must subclass
`Redmine::IntegrationTest`, not plain `ActionDispatch::IntegrationTest`.
