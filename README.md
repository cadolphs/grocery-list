# grocery-list

A React Native / Expo app for managing grocery lists across iOS, Android, and
the web. Solo-dev project; functional-programming paradigm with a ports-and-
adapters architecture.

## Development

```bash
npm start       # Expo dev server (QR code for Expo Go)
npm run ios     # iOS simulator
npm run android # Android emulator
npm run web     # Web browser
```

## Testing

```bash
npm test              # run all tests
npm run test:watch    # watch mode
npm test -- path/to/file.test.ts   # single test file
```

Acceptance tests live in `tests/acceptance/`. Mutation testing (Stryker) is
scoped to `src/domain/**` and `src/ports/**` and runs locally, not in CI:
`npm run mutation` mutates the files changed versus `origin/main`, and
`npm run mutation -- <file>...` mutates only the files you name; see
`stryker.config.mjs`.

## Deployment

The web build deploys automatically to
[https://grocery-list-cad.web.app](https://grocery-list-cad.web.app) on every
push to `main` via `.github/workflows/deploy-web.yml`. For the full runbook —
rollback, manual fallback, and service-account rotation — see
[docs/deploy.md](docs/deploy.md).

The maintainer's Android phone runs the `phone` EAS build and gets new
JavaScript over the air: every green `main` publishes an update via
`.github/workflows/publish-update.yml` (same runbook). A PR that
touches a native input (or carries the `eas-preview` label) gets an EAS
Android preview build started from `.github/workflows/eas-preview.yml`; the
build link lands in a PR comment.

## Architecture

Ports-and-adapters (hexagonal) with functional TypeScript. Factory functions,
pure domain functions, hooks — no classes. See `CLAUDE.md` for the full
project conventions.
