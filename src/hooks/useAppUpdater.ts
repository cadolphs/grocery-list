// useAppUpdater - asks the AppUpdater port for an update once on launch and
// reports the running version (ADR-018).
// The check never blocks rendering and its errors are swallowed: an update
// failure is never shown and never stops the app.

import { useEffect } from 'react';
import { AppUpdater } from '../ports/app-updater';

export type UseAppUpdaterResult = {
  readonly runningVersion: string;
};

const checkSilently = (appUpdater: AppUpdater): void => {
  try {
    appUpdater.checkAndFetch().catch(() => {});
  } catch {
    // Swallowed on purpose, like a rejected check.
  }
};

export const useAppUpdater = (appUpdater: AppUpdater): UseAppUpdaterResult => {
  useEffect(() => {
    checkSilently(appUpdater);
  }, [appUpdater]);

  return { runningVersion: appUpdater.runningVersion() };
};
