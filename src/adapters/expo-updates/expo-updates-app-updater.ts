// expo-updates adapter for AppUpdater - iOS and Android only (ADR-018).
// Import this file only from a `.native` module: on web `expo-updates` reports
// itself enabled and its reload would reload the page, and Jest must never
// load the native module (jest.setup.js makes that import throw).
//
// In Expo Go, `npm start` and development builds the three library calls
// reject (ERR_UPDATES_DISABLED); callers swallow that, per the port.

import * as Updates from 'expo-updates';
import { runningVersionLabel } from '../../domain/running-version';
import { AppUpdater } from '../../ports/app-updater';

// What a bundle without a commit SHA shows instead: a dev server bundle, the
// bundle shipped inside the build, or an update published without the stamp.
const unstampedMarker = (): string => {
  if (__DEV__) return 'dev';
  return Updates.isEmbeddedLaunch ? 'embedded' : 'update';
};

export const createExpoUpdatesAppUpdater = (
  commitSha: string | undefined,
): AppUpdater => ({
  checkAndFetch: async () => {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return false;
    const fetched = await Updates.fetchUpdateAsync();
    return fetched.isNew;
  },
  reload: () => Updates.reloadAsync(),
  runningVersion: () => runningVersionLabel(commitSha, unstampedMarker()),
});
