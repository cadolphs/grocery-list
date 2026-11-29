// Reload rule: whether a return to the foreground may restart the app into a
// downloaded update (ADR-018). Pure.
// The app never reloads while in use, so the only moment this is asked is a
// resume, and a quick switch to another app and back must not reload.

// How long the app must have been in the background before a resume reloads.
export const RELOAD_AFTER_BACKGROUND_MS = 30 * 60 * 1000;

export const shouldReloadOnResume = (
  updateReady: boolean,
  backgroundMs: number,
): boolean => updateReady && backgroundMs > RELOAD_AFTER_BACKGROUND_MS;
