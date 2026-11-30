// useAppUpdater - asks the AppUpdater port for an update on launch and on each
// return to the foreground, reloads into a ready update on resume when the
// reload rule allows it, and reports the running version (ADR-018).
// No check blocks rendering and every updater error is swallowed: an update
// failure is never shown and never stops the app.
//
// The app never reloads while in use. The reload decision is made at the
// moment of resume, from what is already downloaded by then. An update that
// finishes downloading after the resume waits for a later resume or a cold
// start.

import { useEffect } from 'react';
import { AppState } from 'react-native';
import { shouldReloadOnResume } from '../domain/reload-rule';
import { AppUpdater } from '../ports/app-updater';

export type UseAppUpdaterResult = {
  readonly runningVersion: string;
};

export type AppPhase = 'foreground' | 'background';

// The app's foreground/background transitions and the clock that times them.
// A parameter so tests drive both by hand.
export type AppLifecycle = {
  readonly now: () => number;
  // Returns the function that stops listening.
  readonly subscribe: (listener: (phase: AppPhase) => void) => () => void;
};

// `inactive` (iOS: app switcher, a system sheet) is neither: the app was not
// left, so it starts no background time and ends none.
const deviceAppLifecycle: AppLifecycle = {
  now: () => Date.now(),
  subscribe: (listener) => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') listener('foreground');
      if (state === 'background') listener('background');
    });
    return () => subscription.remove();
  },
};

const swallow = (action: () => Promise<unknown>): void => {
  try {
    action().catch(() => {});
  } catch {
    // Swallowed on purpose, like a rejection.
  }
};

export const useAppUpdater = (
  appUpdater: AppUpdater,
  appLifecycle: AppLifecycle = deviceAppLifecycle,
): UseAppUpdaterResult => {
  useEffect(() => {
    // Both live for as long as this updater is in use, across resumes.
    let updateReady = false;
    let backgroundedAt: number | null = null;

    // Once an update is downloaded it stays ready, whatever later checks say.
    const check = (): void =>
      swallow(async () => {
        if (await appUpdater.checkAndFetch()) updateReady = true;
      });

    const resume = (backgroundMs: number): void => {
      if (shouldReloadOnResume(updateReady, backgroundMs)) {
        swallow(() => appUpdater.reload());
        return;
      }
      check();
    };

    check();

    return appLifecycle.subscribe((phase) => {
      if (phase === 'background') {
        backgroundedAt = appLifecycle.now();
        return;
      }
      if (backgroundedAt === null) return;
      const backgroundMs = appLifecycle.now() - backgroundedAt;
      backgroundedAt = null;
      resume(backgroundMs);
    });
  }, [appUpdater, appLifecycle]);

  return { runningVersion: appUpdater.runningVersion() };
};
