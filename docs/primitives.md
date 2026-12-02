# Primitives

The building blocks to compose before adding new ones. Each entry: what it is,
its code root, and `adrs` (current records that shape it, `[]` when none). A PR
that adds or reshapes a primitive, or writes or supersedes an ADR, updates the
matching `adrs` lists in the same PR. Paths in `adrs` are relative to
`docs/`.

Layering (ADR-001-architecture-style-and-paradigm): `domain` is pure and
depends only on `ports`; `adapters` implement `ports`; `hooks` and `ui` compose
services from `ServiceProvider`. No classes (ADR-009).

## Domain (`src/domain/`)

- **Types** (`types.ts`): `LibraryItem`, `TripItem` (its `decision` is a
  `SweepDecision`: Undecided, Needed or Not needed; `inCart` / `inCartAt`
  say whether and when it went in the cart), `Trip`, `HouseArea`,
  `StoreLocation`. adrs: [adrs/ADR-005-house-area-type-migration.md,
  adrs/ADR-013-tri-state-sweep-decision.md]
- **Trip service** (`trip.ts`: `createTrip`): the current trip, sweep
  progress derived from decisions (`getSweepProgress`: area complete when it
  holds no Undecided staple), carryover on completion
  (`initializeFromStorage`, `complete`), a sweep row's decision
  (`stepTowardNeeded`, `stepTowardNotNeeded`, `setDecision`, each by trip
  item id, as are `putInCart` / `takeOutOfCart` and `moveToStoreSection`,
  which reaches a one-off that has no staple id), and an area's
  Done / Undo (`markAreaDone`: Undecided staples become Not needed;
  `undoArea`: Not needed staples become Undecided; Needed is never touched).
  Staples start Undecided (an `addItem` request may pass `decision`; it
  defaults to Needed), one-offs are always Needed, and `complete` carries
  over exactly the Needed items not in the cart. Staple identity
  (`matchesStapleIdentity`: staple id, else name + area for staple items) is
  how a staple finds its own trip item; `neededStapleIds` gives the staples
  whose own item is Needed (the Home checklist's ticked rows).
  adrs: [product/architecture/adr-002-firestore-trip-storage.md,
  adrs/ADR-013-tri-state-sweep-decision.md]
- **Staple library** (`staple-library.ts`: `createStapleLibrary`): recurring
  items and their metadata. `updateStaple` edits a one-off too (store section
  only matters there: a one-off has no house area). adrs: []
- **Area management** (`area-management.ts`: `createAreaManagement`): add,
  rename, reorder, delete-and-move house areas; add and rename reject empty
  and case-insensitive duplicate names. adrs:
  [adrs/ADR-005-house-area-type-migration.md]
- **Stored trip read and write** (`stored-trip.ts`: `readStoredTrip`,
  `readStoredCarryover`, `toStoredTrip`, `toStoredCarryover`): the one read
  and write rule both trip adapters use. A legacy item with only `needed`
  reads as Needed / Not needed, a legacy completed-areas set is dropped, and
  writes carry only `decision`. In cart (#112): writes carry only `inCart` /
  `inCartAt`; a stored legacy `checked` / `checkedAt` pair is read, never
  written, and wins on read, since only a build older than #118 changes it
  alone. adrs: [adrs/ADR-013-tri-state-sweep-decision.md]
- **Item grouping** (`item-grouping.ts`: `groupByArea`, `groupBySection`,
  `partitionSectionByAisle`): pure view grouping. adrs:
  [product/architecture/adr-005-aisle-subgrouping-domain-helper.md]
- **Section ordering** (`section-ordering.ts`: `sortByCustomOrder`,
  `appendNewSections`). adrs:
  [adrs/ADR-006-section-order-storage-and-sort-override.md,
  product/architecture/adr-004-legacy-section-order-wipe-migration.md]
- **Running version** (`running-version.ts`: `runningVersionLabel`): the
  short commit SHA a bundle is stamped with, or the given marker when it has
  none. adrs: [adrs/ADR-018-over-the-air-updates-for-the-phone.md]
- **Reload rule** (`reload-rule.ts`: `shouldReloadOnResume`,
  `RELOAD_AFTER_BACKGROUND_MS`): a resume reloads into a downloaded update
  only when one is ready and the app was in the background for more than 30
  minutes. adrs: [adrs/ADR-018-over-the-air-updates-for-the-phone.md]

## Ports (`src/ports/`)

- **Storage ports**: `LibraryStorage`, `TripStorage` (trip and carryover
  documents; check-offs live on the trip items), `AreaStorage`,
  `SectionOrderStorage`. adrs: [adrs/ADR-003-async-sync-port-bridge.md,
  adrs/ADR-002-local-storage-strategy.md]
- **App updater port** (`AppUpdater` in `app-updater.ts`): `checkAndFetch()`
  resolves true when a new update is downloaded and ready, `reload()` restarts
  into it, `runningVersion()` is the label of the running code. Callers
  swallow its errors. adrs:
  [adrs/ADR-018-over-the-air-updates-for-the-phone.md]

## Adapters (`src/adapters/`)

- **Firestore adapters** (`firestore/firestore-*-storage.ts`): synced storage
  with a local mirror and real-time listeners. adrs:
  [adrs/ADR-015-firestore-cloud-backend.md,
  product/architecture/adr-001-realtime-listener-integration.md,
  product/architecture/adr-002-firestore-trip-storage.md,
  adrs/ADR-008-signout-listener-lifecycle.md]
- **Local-write watermark** (`firestore/local-write-watermark.ts`): decides
  whether to adopt a server snapshot over a newer local write; v2 mirror
  envelope. adrs: []
- **Firebase config** (`firestore/firebase-config.ts`): app, auth, Firestore
  singletons; production project only (ADR-011). adrs:
  [adrs/ADR-015-firestore-cloud-backend.md]
- **Migration** (`firestore/migration.ts`): local → Firestore one-time move.
  adrs: [adrs/ADR-015-firestore-cloud-backend.md]
- **AsyncStorage adapters** (`async-storage/`): device-local storage. adrs:
  [adrs/ADR-002-local-storage-strategy.md]
- **Null adapters** (`null/`): in-memory test doubles for every port; use them
  in tests instead of mocks. adrs: []
- **App updater adapters** (`platform-app-updater.ts` and its `.native` twin;
  `expo-updates/expo-updates-app-updater.ts`, `null/null-app-updater.ts`):
  `createPlatformAppUpdater(commitSha)` gives the `expo-updates` adapter on
  iOS / Android and the null adapter on web. Only the `.native` twin may
  import the `expo-updates` adapter; in Jest that import throws
  (`jest.setup.js`), so tests use `createNullAppUpdater`. adrs:
  [adrs/ADR-018-over-the-air-updates-for-the-phone.md]

## Auth (`src/auth/AuthService.ts`)

- **Auth service** (`createAuthService`, `createNullAuthService`):
  email/password sign-in, sign-up, sign-out. adrs:
  [adrs/ADR-007-email-password-auth-migration.md,
  adrs/ADR-008-signout-listener-lifecycle.md]

## Hooks and UI (`src/hooks/`, `src/ui/`)

- **App initialization** (`hooks/useAppInitialization.ts`): builds services
  for the signed-in user. adrs: [adrs/ADR-008-signout-listener-lifecycle.md]
- **App updater hook** (`hooks/useAppUpdater.ts`): checks for an update on
  launch and on each return to the foreground without blocking rendering,
  reloads on resume when the reload rule allows it (decided at the moment of
  resume, never while the app is in use), swallows updater errors, returns
  `runningVersion`. Its second parameter, an `AppLifecycle` (clock and
  foreground/background transitions), defaults to React Native's `AppState`;
  tests pass a fake. Called in `App.tsx` before the auth branches. adrs:
  [adrs/ADR-018-over-the-air-updates-for-the-phone.md]
- **State hooks** (`useTrip`, `useAreas`, `useSectionOrder`, `useAuth`,
  `useViewMode`, `useIsWeb`). adrs: []
- **ServiceProvider** (`ui/ServiceProvider.tsx`): dependency injection for
  hooks. adrs: []
- **Sweep row swipe** (`ui/SweepRowSwipe.native.tsx`, root in
  `ui/GestureRoot.native.tsx`): on iOS / Android a pan steps a sweep row's
  decision; the plain `.tsx` twins keep gesture-handler out of web, which
  uses the row's ✓ / ✗ buttons (✓ sets Needed, ✗ sets Not needed). Jest renders everything inside a gesture root
  (`jest.setup.js`). adrs: [adrs/ADR-014-swipe-via-gesture-handler.md]
- **Screens**: see [feature-map.md](feature-map.md). On Home's sweep each
  staple row shows its decision (Undecided, Needed, Not needed); an area's
  Done / Undo moves the whole area and the progress line counts areas
  complete. The Store view lists Needed items and one-offs; checking one into
  the cart leaves its decision alone. adrs:
  [adrs/ADR-004-bottom-sheet-implementation.md,
  adrs/ADR-014-swipe-via-gesture-handler.md]
