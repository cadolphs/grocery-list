// Jest resolves `.native` files, and jest.setup.js maps this module back to
// its web twin. So these tests cover the web composition, and they fail if a
// test run ever reaches the expo-updates adapter (its import throws in Jest).

import { createPlatformAppUpdater } from './platform-app-updater';

describe('platform app updater on web and in tests', () => {
  test('never has an update ready', async () => {
    const appUpdater = createPlatformAppUpdater('3e8d470a1b2c3d4e5f607182');

    await expect(appUpdater.checkAndFetch()).resolves.toBe(false);
  });

  test('reload does nothing', async () => {
    const appUpdater = createPlatformAppUpdater('3e8d470a1b2c3d4e5f607182');

    await expect(appUpdater.reload()).resolves.toBeUndefined();
  });

  test('reports the short SHA the bundle was stamped with', () => {
    const appUpdater = createPlatformAppUpdater('3e8d470a1b2c3d4e5f607182');

    expect(appUpdater.runningVersion()).toBe('3e8d470');
  });

  test('an unstamped bundle reports "dev"', () => {
    const appUpdater = createPlatformAppUpdater(undefined);

    expect(appUpdater.runningVersion()).toBe('dev');
  });

  test('the native module cannot be loaded in a test', () => {
    expect(() => require('expo-updates')).toThrow(/loaded in a test/);
  });
});
