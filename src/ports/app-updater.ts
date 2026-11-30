// Driven port: AppUpdater
// Pure interface - no implementation details
// How new app code reaches a running install (ADR-018).

export type AppUpdater = {
  // Asks for a newer update and downloads it. Resolves true when a new update
  // is downloaded and ready to run, false otherwise. May reject; callers
  // swallow the error (an update failure is never shown).
  readonly checkAndFetch: () => Promise<boolean>;
  // Restarts the app into the newest downloaded update.
  readonly reload: () => Promise<void>;
  // Label for the running code: a short commit SHA, or a marker such as
  // "embedded" or "dev" when the bundle carries no SHA.
  readonly runningVersion: () => string;
};
