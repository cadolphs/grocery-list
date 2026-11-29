// Null adapter for AppUpdater - serves web and tests.
// Never has an update, reload does nothing, the running version is fixed.

import { AppUpdater } from '../../ports/app-updater';

export const createNullAppUpdater = (runningVersion = 'dev'): AppUpdater => ({
  checkAndFetch: async () => false,
  reload: async () => {},
  runningVersion: () => runningVersion,
});
