import { renderHook, waitFor } from '@testing-library/react-native/pure';
import { createNullAppUpdater } from '../adapters/null/null-app-updater';
import { AppUpdater } from '../ports/app-updater';
import { useAppUpdater } from './useAppUpdater';

// A fake port that counts launch checks and lets a test decide how the check ends.
const createFakeAppUpdater = (
  checkAndFetch: () => Promise<boolean>,
): AppUpdater & { readonly checkCount: () => number } => {
  let checks = 0;
  return {
    checkAndFetch: () => {
      checks += 1;
      return checkAndFetch();
    },
    reload: async () => {},
    runningVersion: () => 'abc1234',
    checkCount: () => checks,
  };
};

describe('useAppUpdater', () => {
  test('reports the running version from the updater', () => {
    const appUpdater = createNullAppUpdater('abc1234');

    const { result } = renderHook(() => useAppUpdater(appUpdater));

    expect(result.current.runningVersion).toBe('abc1234');
  });

  test('checks for an update once on launch', async () => {
    const appUpdater = createFakeAppUpdater(async () => false);

    const { rerender } = renderHook(() => useAppUpdater(appUpdater));
    rerender({});

    await waitFor(() => expect(appUpdater.checkCount()).toBe(1));
  });

  test('renders without waiting for the launch check to finish', () => {
    const appUpdater = createFakeAppUpdater(() => new Promise(() => {}));

    const { result } = renderHook(() => useAppUpdater(appUpdater));

    expect(result.current.runningVersion).toBe('abc1234');
    expect(appUpdater.checkCount()).toBe(1);
  });

  test('a failing launch check is silent', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    const appUpdater = createFakeAppUpdater(() =>
      Promise.reject(new Error('offline')),
    );

    const { result } = renderHook(() => useAppUpdater(appUpdater));
    await new Promise((resolve) => setImmediate(resolve));
    process.off('unhandledRejection', unhandled);

    expect(unhandled).not.toHaveBeenCalled();
    expect(result.current.runningVersion).toBe('abc1234');
  });

  test('a launch check that throws synchronously does not break rendering', () => {
    const appUpdater = createFakeAppUpdater(() => {
      throw new Error('updates disabled');
    });

    const { result } = renderHook(() => useAppUpdater(appUpdater));

    expect(result.current.runningVersion).toBe('abc1234');
  });
});
