# Deploy runbook — grocery-list

Operational runbook for the public web build and for the over-the-air updates
that reach the maintainer's Android phone. Scope: single-user, solo-dev
project. The goal is that a cold operator (future-me after six months) can
deploy, verify, and roll back without reading source code.

## Production URL

- https://grocery-list-cad.web.app

That is the only public endpoint for the web build. The Android phone gets its
code over the air: see [Phone: over-the-air updates](#phone-over-the-air-updates).

## Deploy trigger (happy path)

Deploys are automatic. A **push to main** runs
[`.github/workflows/ci.yml`](../.github/workflows/ci.yml); on green, GitHub
Actions chains [`.github/workflows/deploy-web.yml`](../.github/workflows/deploy-web.yml)
via `workflow_run` and publishes to Firebase Hosting.

Flow:

```
git push origin main
      ->  ci.yml           (tsc, eslint, jest --ci, npm audit)
      ->  deploy-web.yml   (npm ci, web build, firebase deploy --only hosting)
      ->  https://grocery-list-cad.web.app
```

Nothing else triggers a deploy. There is no manual "deploy" button in the repo
by design — the CI pipeline is the only sanctioned path while it is green.

### Health check

```bash
curl -I https://grocery-list-cad.web.app
# expect: HTTP/2 200
```

Quick look at the last 10 deploy runs:

```bash
gh run list --workflow=deploy-web.yml --limit 10
```

## Rollback

If a bad version is live, roll back to the previous Firebase Hosting release.
Target recovery time: **<= 2 minutes** from decision to green curl.

```bash
firebase hosting:rollback
```

This restores the previously deployed version from Firebase's release history.
No repo commit or CI run is required — the rollback is entirely on the hosting
side. Re-run the health check above to confirm.

After rollback, open a follow-up commit to fix the regression on `main`; the
next push will redeploy through the normal pipeline.

### K5 rollback drill (stopwatch)

Quarterly: time a dry-run rollback end-to-end.

1. Start stopwatch.
2. `firebase hosting:rollback`
3. `curl -I https://grocery-list-cad.web.app` until 200.
4. Stop stopwatch. Target: under 2 minutes.

## Manual fallback (CI down)

When GitHub Actions is unavailable, or `deploy-web.yml` is broken and the fix
is urgent, deploy from a laptop:

```bash
cd web
npm ci
npm run build
firebase deploy --only hosting
```

Prerequisites:

- `firebase-tools` installed (`npm i -g firebase-tools`) and authenticated
  (`firebase login`) against an account with Firebase Hosting Admin on the
  `grocery-list-cad` project.
- `web/dist/` freshly built from the commit that is currently on `main`.

This path deliberately bypasses the CI quality gate. Use it sparingly and
open a follow-up issue to restore the CI pipeline.

### K3 deploy-lead-time drill (stopwatch)

Quarterly, from a clean `main`:

1. Make a trivial commit (bump a version string in `web/package.json`).
2. Start stopwatch on `git push`.
3. Stop when `curl -I https://grocery-list-cad.web.app` reflects the change
   (or when the `deploy-web.yml` run shows success).
4. Target p95: under 5 minutes (see `devops/kpi-instrumentation.md`).

## Phone: over-the-air updates

The maintainer's Android phone runs the `phone` build (`eas.json`, channel
`main`). Its JavaScript is replaced over the air; nothing is installed
(ADR-018-over-the-air-updates-for-the-phone).

### Publish trigger

Publishing is automatic. A green run of `ci.yml` for a **push to main** chains
[`.github/workflows/publish-update.yml`](../.github/workflows/publish-update.yml)
via `workflow_run`. It checks out the commit CI ran on and publishes it with
`eas update` to channel `main`, stamped with that commit's SHA.

```
git push origin main
      ->  ci.yml               (npm run verify)
      ->  publish-update.yml   (npm ci, stale check, eas update --channel main)
            ->  job "Phone build on a native change": usually does nothing
      ->  phone: downloads at the next launch or return to the app, runs it
          at the next cold start or return after 30+ minutes away
```

- No label, approval or command. Nothing else publishes an update, and nobody
  runs `eas update` by hand (ADR-011-no-agent-prod-data-access).
- It is separate from `deploy-web.yml`: neither waits for the other, and a
  failure in one does not stop the other.
- A red CI run publishes nothing. The weekly scheduled CI run publishes
  nothing either: its commit is already out.
- **An older commit is never published over a newer one.** Runs publish in
  the order CI finishes, and an old run can be re-run. Before `eas update`,
  `scripts/stale-publish.mjs` reads the newest update on channel `main`; its
  message is the full SHA of the commit it was made from. If that commit is a
  descendant of the run's commit, the run publishes nothing, stays green and
  says so in its summary ("not published ... already has ... a newer
  commit"), and the phone-build job is skipped. Nothing to do. In every other
  case it publishes: same commit (a re-run), channel unreadable or empty, a
  message that is not a SHA (an update published by hand), a commit git does
  not know, or the check itself crashing. When it publishes without having
  compared, the run carries a warning, "Stale-publish check did not compare".
  That is expected once, before the first update exists. On every run it
  means the check has stopped working (most likely the `eas channel:view`
  output changed) and the guard is off until the script is fixed.
- The phone checks at launch and each time the app returns to the
  foreground, and downloads in the background. Launch never waits for the
  network. A downloaded update starts running at one of two moments:
  - the next **cold start** (the app was closed, not just left), or
  - **reload on resume**: a return to the app after more than 30 minutes in
    the background, if the update was already downloaded by then.

  The app never reloads while in use. An update that finishes downloading
  during a session waits for the next return after 30+ minutes away, or the
  next cold start. A reload loses nothing: trip, staples, areas and section
  order are in storage. To get a merge onto the phone right now: open the
  app, close it, open it again.
- An update only reaches a build with the same runtime version (a fingerprint
  of the native layer). A merge that changes the native layer publishes an
  update the installed build ignores until a new `phone` build is installed.
  The run summary of `publish-update.yml` shows the runtime version it
  published for. CI starts that build and tells you: see
  [Install issue](#install-issue-a-native-change-needs-a-new-phone-build).

### Install issue: a native change needs a new phone build

An open issue titled **Install new phone build (runtime ...)** with the
`ready-for-human` and `P2` labels means: a merge changed the native layer, CI started a
new `phone` build, and the phone will not get any newer code until that build
is installed. The phone keeps working on the code it has. At most one such
issue is open: a newer one closes the older one.

What to do:

1. Open the build link in the issue. Wait until the build has finished.
2. On the phone, open the same link, download the APK and install it over the
   existing app (Android asks to confirm; data is kept).
3. Open the app, close it, open it again, and check the version line
   ([Health check](#health-check-what-is-running)).
4. Close the issue.

If the build failed, or its download link expired (EAS keeps the APK about two
weeks): start a new one yourself with
`eas build --profile phone --platform android`, install it, and close the
issue. After a failed build you can also wait: the next merge to `main` sees
that no working build has the current runtime version and starts a build and
a fresh issue. An expired link is not noticed; that build still counts.

How CI decides (`scripts/phone-build.mjs`, the second job of
`publish-update.yml`, after the update is published):

- It takes the runtime version of the update it just published and compares
  it with the runtime version EAS recorded for the newest `phone` build.
  Builds that are queued or running count; failed and canceled ones do not.
- The newest build is queued or running and EAS has not recorded its runtime
  version yet: a build is already on its way, so nothing happens and the job
  stays green. If this merge is a second native change, that build does not
  contain it and this run does not notice; the next merge, or a re-run of the
  job once the build has its runtime version, does.
- Same: nothing happens. This is every JavaScript-only merge.
- Different: it starts a `phone` build, opens the install issue, then closes
  older install issues as superseded. This also happens when a native change
  is reverted: the phone may already run the newer build.
- **No finished `phone` build at all: nothing happens**, and the job stays
  green. The first `phone` build is made and installed by hand
  (`eas build --profile phone --platform android`, maintainer only); CI takes
  over from the second native change on.
- Different, but 2 `phone` builds were already started in the last 24 hours:
  nothing is started and the job fails. See [Build brake](#build-brake).
- The job cannot stop the publish: it runs after it. A red job without "build
  brake" in its summary means the update is out but the check did not
  complete (Expo or GitHub error, a build that could not be started, an issue
  that could not be opened, no `phone` build with a runtime version). Re-run the
  failed job: if the build was already started, the re-run sees it and starts
  no second one. In that one case no issue exists for it; find the build with
  `eas build:list --platform android --build-profile phone`.
- Preview a decision without starting anything:
  `RUNTIME_VERSION=<from the run summary> node scripts/phone-build.mjs --dry-run`.

#### Build brake

CI starts at most **2 `phone` builds in any 24 hours**
(`MAX_BUILDS_PER_DAY` in `scripts/phone-build.mjs`). It counts every `phone`
build in the EAS build list created in the last 24 hours, whatever its status
and whoever started it. When a merge needs a build past that limit, the job
"Phone build on a native change" goes **red** with "needed but not started
(build brake)" in its summary: no build, no issue, older install issues stay
open. The update itself is published.

Two real native changes in a day pass. A third build in a day almost always
means one of:

- **The runtime version computed in CI never equals the one EAS records for
  the build**, so every merge looks like a native change. Compare the runtime
  version in the publish run's summary with the newest build's
  (`eas build:list --platform android --build-profile phone`), and two
  fingerprints with `eas fingerprint:compare`. Check that `app.json` reads no
  environment variables and that `fingerprint.config.js` still skips npm
  scripts and `.gitignore`.
- **The builds keep failing**, so each merge retries. Open the newest build's
  page and fix the cause.

Re-running the job does not help while the limit holds. The brake lifts by
itself once fewer than 2 builds are younger than 24 hours; the next merge to
`main` (or a re-run of the job then) decides again. If the phone needs the
build sooner, the maintainer starts it by hand
(`eas build --profile phone --platform android`).

### Health check: what is running

On the phone: Home -> settings menu. It shows a line `Version <sha>`: the
first 7 characters of the commit the running code was made from. Compare with
`main`:

```bash
git fetch origin && git rev-parse --short=7 origin/main
gh run list --workflow=publish-update.yml --limit 10
```

- Same SHA: the phone runs `main`.
- Older SHA: the update is not applied yet. Close and reopen the app, up to
  twice. Still old: check that the publish run for that commit is green (a
  green run that says "not published" was skipped for a newer commit; look at
  that commit's run), then
  compare the runtime version in its summary with the installed build
  (`eas build:list --platform android --build-profile phone`).
- `Version embedded`: the code inside the installed build is running; no
  update has been applied since the install.

### Rollback

Two layers, no staged rollout and no second channel.

1. **Built in.** An update that crashes while it starts, before the first
   screen appears, is marked failed on the phone and the last working code
   runs instead. Nothing to do.
2. **`git revert` on `main`.** Revert the bad commit through a PR like any
   other change. Green CI republishes the reverted code the same way, and the
   phone picks it up as a normal update (open, close, open).

Limits of the built-in layer:

- **Render errors are not covered.** The app wraps its screens in an error
  boundary (`src/ui/ErrorBoundary.tsx`). An update that throws while rendering
  shows the fallback screen instead of crashing, so the library sees a
  successful launch and does not roll back. Recover with `git revert`: the
  check for a newer update runs at launch before any screen renders, so the
  phone still downloads the fix.
- An update that already started and then breaks is only fixed forward, by
  the next update.
- Rolling back code does not undo data the bad code wrote.

If CI is down and the phone is unusable, the **maintainer** can roll the
channel back from a laptop with `eas update:rollback`. Agents never do
(ADR-011-no-agent-prod-data-access).

### Secret: `EXPO_TOKEN`

`publish-update.yml` and `eas-preview.yml` authenticate to Expo with the
repository secret **`EXPO_TOKEN`** (an expo.dev access token). The update
bundle needs no other secret. Install issues are opened with the workflow's
own `GITHUB_TOKEN`; only the `phone-build` job has `issues: write`. A publish run that fails at the Expo setup or
`eas update` step with an authentication error means the token expired or was
revoked: create a new one on expo.dev and update the secret.

## Secrets — `FIREBASE_SERVICE_ACCOUNT`

The deploy workflow authenticates to Firebase using a service-account JSON key
stored in the GitHub Actions secret **`FIREBASE_SERVICE_ACCOUNT`** on this
repository.

- Service account:
  `github-actions-deploy@grocery-list-cad.iam.gserviceaccount.com`
- Granted role: `Firebase Hosting Admin` (and only that).
- Consumed by `.github/workflows/deploy-web.yml`.

### Key rotation procedure

Rotate the key annually, and immediately on any suspected compromise (e.g. the
JSON ever appears in a log, screenshot, or paste).

1. **Firebase / GCP console** -> project `grocery-list-cad` -> **IAM &
   Admin** -> **Service Accounts** -> select
   `github-actions-deploy@...`.
2. **Keys** tab -> **Add Key** -> **Create new key** -> JSON -> download.
3. GitHub -> repo **Settings** -> **Secrets and variables** -> **Actions** ->
   **`FIREBASE_SERVICE_ACCOUNT`** -> **Update** -> paste the full JSON.
4. Trigger a test run: `gh workflow run deploy-web.yml` (or push a trivial
   commit) and confirm success.
5. Back in the console, **revoke / delete the old key** from the same Keys
   tab. Do this last so a failed rotation does not lock out deploys.

If you need to **replace** the service account entirely (not just rotate its
key) — for example because its permissions drifted — create a new account,
grant it Firebase Hosting Admin, then follow the same rotation steps with the
new account's JSON, and finally disable the old account.

## Known operational risks

- **CI workflow rename.** `deploy-web.yml`, `deploy-rules.yml` and
  `publish-update.yml` trigger off `workflow_run` with `workflows: ["CI"]`
  (the `name:` of `ci.yml`). If someone renames `ci.yml`'s `name:` field,
  deploys and update publishing will silently stop firing. If you rename the
  CI workflow, also update each workflow's `workflow_run.workflows` list in
  the same commit.
- **Phone on an old runtime.** After a merge that changes the native layer,
  updates are published for a runtime version the installed build does not
  have, and the phone stays on its current code without any error. CI opens
  an install issue for it (see
  [Install issue](#install-issue-a-native-change-needs-a-new-phone-build));
  until the first `phone` build exists, and when the `phone-build` job is
  red, nothing does.
- **Firebase free-tier quota.** The site is hosted on Firebase Hosting's
  Spark (free) plan. Hitting the egress quota returns 429 and there is no
  paging; configure a Firebase console email alert as a one-time setup.
- **Stale laptop Firebase CLI.** The manual fallback depends on
  `firebase-tools` being current enough to speak the server's API. If it
  fails in an emergency, `npm i -g firebase-tools@latest` first.
