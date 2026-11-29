# ADR-018: App code reaches the phone over the air

Status: accepted Date: 2026-11-29

## Decision

New JavaScript reaches the maintainer's Android phone as an over-the-air update
(EAS Update through `expo-updates`), on one channel, `main`.

- **Build**: the phone runs the `phone` profile in `eas.json` (Android APK,
  internal distribution, channel `main`). `preview` and `production` have no
  channel and never receive `main` updates.
- **Runtime version**: the `fingerprint` policy in `app.json`. An update only
  reaches a build with the same fingerprint, so a change to the native layer
  needs a new `phone` build. `fingerprint.config.js` keeps npm scripts and
  `.gitignore` out of the fingerprint; everything else follows the library's
  default preset.
- **Native change**: after each publish, CI compares the update's runtime
  version with the one EAS recorded for the newest `phone` build
  (`scripts/phone-build.mjs`). If they differ it starts a `phone` build and
  opens an "Install new phone build" issue (`ready-for-human`, `P2`), closing
  older ones. A queued or running build with no runtime version recorded yet
  counts as on its way: nothing is started. At most 2 `phone` builds are
  started in any 24 hours; past that CI starts nothing and the job fails
  (the build brake). The maintainer sideloads the APK; the first `phone`
  build is made by hand (`docs/deploy.md`).
- **Publish order**: an update's message is the full SHA of its commit. A run
  publishes nothing when the newest update on the channel was made from a
  descendant of its commit (`scripts/stale-publish.mjs`), so an older commit
  never replaces a newer one. When that cannot be read or compared, it
  publishes.
- **When an update applies**: the library checks at launch, downloads in the
  background and runs the newest downloaded update on the next cold start.
  Launch never waits for the network. The app also checks each time it
  returns to the foreground, and reloads on resume when an update is already
  downloaded and the app was in the background for more than 30 minutes
  (`shouldReloadOnResume` in `src/domain/reload-rule.ts`). It never reloads
  while in use: the decision is made at the moment of resume, so an update
  that finishes downloading after it waits for a later long break or a cold
  start.
- **Code shape**: the mechanism sits behind the `AppUpdater` port
  (`src/ports/app-updater.ts`): check and fetch, reload, running version. The
  `expo-updates` adapter serves iOS and Android. The null adapter serves web
  and tests; Jest makes any import of `expo-updates` throw.
- **Errors**: `useAppUpdater` swallows every updater error. An update failure
  is never shown and never stops the app.
- **Running version**: the bundle is stamped with its commit through the
  `EXPO_PUBLIC_GIT_SHA` environment variable when it is made. The settings
  menu shows the short SHA. A bundle without the stamp shows `embedded` (the
  bundle inside the build), `update` or `dev`.

Agents do not run `eas build`, `eas update` or `eas submit`
(ADR-011-no-agent-prod-data-access).

## Why

Nearly every change is JavaScript only: Firebase is the JS SDK and native
dependencies are few. Over the air is the only path with zero taps on the
phone; an APK install per merge was the friction that kept the phone behind
the web app. A Play Store internal track was rejected: an account, signing
setup and a processing delay for a few installs a year.

The fingerprint policy means nobody has to remember a version bump, and a
bundle never lands on a build with a different native layer. A dedicated
`phone` profile keeps PR preview builds on the code of their PR.

The SHA is not put in the app config's `extra`: the fingerprint hashes the app
config, so a per-commit value there would give every commit a new runtime
version and no update would ever match the installed build.

Web gets the null adapter by platform file, not by asking the library: on web
`expo-updates` reports itself enabled and its reload reloads the page. The web
app is deployed by Firebase Hosting (`docs/deploy.md`).

Publish runs execute in the order CI finishes, not the order of the commits,
and any old run can be re-run; without the order check either would put the
phone back on older code. The check fails open, because a missed publish is
worse than a repeated one. The build brake is there because a runtime version
that never matches would otherwise start a build and open an issue on every
merge, unattended; two real native changes in one day still pass.

A blocking fetch at launch was rejected: a store with weak signal is the worst
place for one.

Android can keep the app in memory for days, so a cold start alone would leave
the phone on old code. The 30-minute threshold keeps a quick switch to another
app and back from reloading in the middle of a trip. Trip, staples, areas and
section order live in storage, so a reload loses nothing.

## Revisit if

A second user or a second phone needs the app (then a store track or staged
rollout), iOS is wanted, native changes become frequent enough that sideloading
an APK is a routine chore, or usage exceeds the EAS free tier.
