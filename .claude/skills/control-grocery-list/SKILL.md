---
name: control-grocery-list
description:
  Run and check the real grocery-list app (Expo web) with the control CLI. Use
  for every check of the running app and for the Testing proof in a PR.
---

# control-grocery-list

Use the CLI for every check of the running app. Local first; production only
for `health`. Add `--json` to any command for machine-readable output.

```sh
npm run control -- doctor                       # env check, prints the fix for each failure
npm run control -- dev                          # start or reuse this checkout's Expo web server, 8081 unless another server holds it; prints the origin
npm run control -- browse --anonymous --contains "Sign In"     # signed-out proof
npm run control -- login                        # test-account session (needs env, below)
npm run control -- browse --path / --click settings-button --contains "Section Order" --record
npm run control -- execute --code-file .control/fixtures/add-item.mjs --record
npm run control -- map store                    # how to seed and reach a screen
npm run control -- map --check                  # feature map vs src/ui (in verify)
npm run control -- health --sha <merge-sha>     # production serves that commit
npm run control -- dev --stop
```

`dev` records the commit it started the server at. After a branch switch it
restarts that server, and `doctor`, `browse` and `execute` warn while the
running server was started at another commit: a server left running can keep
serving the old bundle (#103). An edit to the working tree needs no restart:
the server watches the source files, so the next `browse` or `execute` loads the
edited code (#135). That holds for a server `dev` started; one started another
way with `CI` set does not watch.

Each checkout has its own server (#137). `dev` reuses only a server this
checkout's control started. When another server holds the port, say the main
checkout's on 8081 while you work in a worktree, `dev` starts this checkout's
server on the next free port, prints that origin, and records the port in
`.control/dev.port`. `browse`, `execute`, `login` and `doctor` then use the
recorded port, so pass no `--port`; an explicit `--port` or `--origin` still
wins. A checkout runs one server: to move it, `dev --stop` then `dev --port N`. Sessions are per origin, so a new port needs its own `login`. Until `dev`
has run in a checkout, `doctor` does not pass "dev server built from this
checkout", and `browse` and `execute` warn that the page may come from another
checkout's code. `dev --stop` stops this checkout's server only and forgets the
port.

Artifacts (screenshots, `--record` videos, sessions, `dev.log`) go to
`.control/`, which git ignores.

## Browser

`browse`, `execute` and `login` use the Chromium build Playwright expects. When
that build is missing (cloud containers often ship another one), the CLI falls
back to the newest `chromium-*` build in the same Playwright browsers directory
and says which one it used; `doctor` shows it too. Set `CONTROL_CHROMIUM_PATH`
to a Chromium binary to skip the search. Use the CLI, not a scratch Playwright
script, so the proof is the same everywhere.

## Seed user

There is no emulator or staging project: the app talks to production Firebase.
Sign in **only** the dedicated test account the maintainer provides through
`CONTROL_EMAIL` and `CONTROL_PASSWORD` in your environment (or in a gitignored
`.env` at the repo root, which `npm run control` loads). A git worktree with
no `.env` of its own picks the two up from the main checkout's `.env`;
`doctor` names the source. Never create
accounts, never touch another account's data, never use the Firebase CLI or
console (ADR-011). Without those variables, prove signed-out flows and rely on
jest for the rest; say so under **Evidence**.

Cloud sessions use the same account: the maintainer sets `CONTROL_EMAIL` and
`CONTROL_PASSWORD` in the cloud environment and allows
`identitytoolkit.googleapis.com`, `securetoken.googleapis.com`,
`firestore.googleapis.com` (sign-in and data) and `grocery-list-cad.web.app`
(`health --sha`). If `login` or `health` cannot reach a host there, that is
friction to file, not a reason for a scratch script.

## Fixtures for `execute`

The app has no HTTP API of its own, so `execute` drives the UI. A fixture
default-exports an async function that gets Playwright's `page` and the
`origin`, and throws to fail:

```js
// .control/fixtures/add-item.mjs (scratch; commit only reusable fixtures)
export default async ({ page }) => {
  const home = page.getByTestId('home-scroll');
  await home.waitFor();
  // ...interact via home.getByTestId / home.getByText, assert, return a summary
  return { ok: true };
};
```

React Native `testID`s render as `data-testid` on web. Screen test IDs are in
[docs/feature-map.md](../../../docs/feature-map.md).

Scope every trip item row locator to one view. Home and Store are both mounted
at all times (the inactive one is only hidden), and a row uses the same test
ids in each (`checked-<name>`, `edit-button-<name>`), as does its name text. An
unscoped `page.getByTestId('checked-Milk')` matches two elements whenever both
views show the item, and then fails with a Playwright strict mode violation,
possibly after the fixture has already changed the test account's trip (#130).
Start from the view's scroll container, `home-scroll` or `store-scroll`:

```js
await page.getByText('Store', { exact: true }).first().click(); // app opens on Home
const store = page.getByTestId('store-scroll');
await store.waitFor();
await store.getByTestId('checked-Milk').waitFor();
```

`browse --click <testID>` cannot be scoped, so use `execute` to click a row.

## Proof

1. Add or update the jest test that covers the change; `npm run verify`.
2. `doctor`, then `dev`.
3. UI change: `browse ... --contains <text> --record` (or `execute` for a
   multi-step flow) with the data this change needs.
4. Native-only change (iOS/Android): the web build cannot prove it; say so and
   rely on jest + manual check by the maintainer.
5. After merge: `health --sha <merge-sha>` (the ship loop's deploy check runs
   it).

Cite the exact commands and results under **Evidence** in the PR.

### Screenshots in the PR

A PR with `Touches: Screens` fails `check-pr-body` without an image or video in
**Evidence**. Take the before shot on `origin/main` (`git switch --detach`),
the after shot on the branch, then commit both to the `pr-assets` orphan
branch under `pr-<N>/` without leaving your branch:

```bash
export GIT_INDEX_FILE=$(mktemp -u) && git fetch -q origin pr-assets && git read-tree origin/pr-assets
for f in before after; do git update-index --add --cacheinfo 100644,$(git hash-object -w .control/$f.png),pr-<N>/store-$f.png; done
c=$(git commit-tree $(git write-tree) -p origin/pr-assets -m "pr-<N>: screenshots") && unset GIT_INDEX_FILE
git push -q origin "${c}:refs/heads/pr-assets"
```

Embed with `https://github.com/cadolphs/grocery-list/blob/pr-assets/pr-<N>/store-after.png?raw=true`.
`raw.githubusercontent.com` 404s for a minute after the push; the `blob`
link with `?raw=true` works sooner.
