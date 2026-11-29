import { renderHook, waitFor } from '@testing-library/react-native/pure';
import {
  AppState,
  AppStateStatus,
  NativeEventSubscription,
} from 'react-native';
import { createNullAppUpdater } from '../adapters/null/null-app-updater';
import { AppUpdater } from '../ports/app-updater';
import { AppLifecycle, AppPhase, useAppUpdater } from './useAppUpdater';

// A fake port that counts checks and reloads and lets a test decide how each ends.
const createFakeAppUpdater = (
  checkAndFetch: () => Promise<boolean>,
  reload: () => Promise<void> = async () => {},
): AppUpdater & {
  readonly checkCount: () => number;
  readonly reloadCount: () => number;
} => {
  let checks = 0;
  let reloads = 0;
  return {
    checkAndFetch: () => {
      checks += 1;
      return checkAndFetch();
    },
    reload: () => {
      reloads += 1;
      return reload();
    },
    runningVersion: () => 'abc1234',
    checkCount: () => checks,
    reloadCount: () => reloads,
  };
};

const MINUTE = 60_000;

// A controlled clock and hand-driven foreground/background transitions.
const createFakeAppLifecycle = (): AppLifecycle & {
  readonly background: () => void;
  readonly foregroundAfter: (elapsedMs: number) => void;
  readonly listenerCount: () => number;
} => {
  let time = 1_000_000;
  let listeners: ReadonlyArray<(phase: AppPhase) => void> = [];
  const emit = (phase: AppPhase) => listeners.forEach((l) => l(phase));
  return {
    now: () => time,
    subscribe: (listener) => {
      listeners = [...listeners, listener];
      return () => {
        listeners = listeners.filter((l) => l !== listener);
      };
    },
    background: () => emit('background'),
    foregroundAfter: (elapsedMs) => {
      time += elapsedMs;
      emit('foreground');
    },
    listenerCount: () => listeners.length,
  };
};

// Lets pending check promises settle.
const settle = () => new Promise((resolve) => setImmediate(resolve));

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

describe('useAppUpdater on resume', () => {
  test('reloads on resume after more than 30 minutes with an update ready', async () => {
    const appUpdater = createFakeAppUpdater(async () => true);
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));
    await settle();

    lifecycle.background();
    lifecycle.foregroundAfter(31 * MINUTE);

    expect(appUpdater.reloadCount()).toBe(1);
  });

  test('does not reload after a short background, and checks again', async () => {
    const appUpdater = createFakeAppUpdater(async () => true);
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));
    await settle();

    lifecycle.background();
    lifecycle.foregroundAfter(5 * MINUTE);

    expect(appUpdater.reloadCount()).toBe(0);
    expect(appUpdater.checkCount()).toBe(2);
  });

  test('does not reload with no update ready, and checks again', async () => {
    const appUpdater = createFakeAppUpdater(async () => false);
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));
    await settle();

    lifecycle.background();
    lifecycle.foregroundAfter(8 * 60 * MINUTE);
    await settle();

    expect(appUpdater.reloadCount()).toBe(0);
    expect(appUpdater.checkCount()).toBe(2);
  });

  test('checks on each return to the foreground', async () => {
    const appUpdater = createFakeAppUpdater(async () => false);
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));

    lifecycle.background();
    lifecycle.foregroundAfter(MINUTE);
    lifecycle.background();
    lifecycle.foregroundAfter(MINUTE);
    lifecycle.background();
    lifecycle.foregroundAfter(MINUTE);

    expect(appUpdater.checkCount()).toBe(4);
  });

  test('an update that finishes downloading after the resume waits for a later long break', async () => {
    const downloads: Array<(ready: boolean) => void> = [];
    const appUpdater = createFakeAppUpdater(
      () => new Promise<boolean>((resolve) => downloads.push(resolve)),
    );
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));
    downloads[0]?.(false);
    await settle();

    // Back after a long break; the resume check is still downloading.
    lifecycle.background();
    lifecycle.foregroundAfter(45 * MINUTE);
    expect(appUpdater.reloadCount()).toBe(0);

    // The download finishes while the app is in use: no reload.
    downloads[1]?.(true);
    await settle();
    expect(appUpdater.reloadCount()).toBe(0);

    // A quick switch away and back: still no reload.
    lifecycle.background();
    lifecycle.foregroundAfter(2 * MINUTE);
    downloads[2]?.(false);
    await settle();
    expect(appUpdater.reloadCount()).toBe(0);

    // The next long break applies it.
    lifecycle.background();
    lifecycle.foregroundAfter(31 * MINUTE);
    expect(appUpdater.reloadCount()).toBe(1);
  });

  test('background time is counted from the latest move to the background', async () => {
    const appUpdater = createFakeAppUpdater(async () => true);
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));
    await settle();

    lifecycle.background();
    lifecycle.foregroundAfter(20 * MINUTE);
    lifecycle.background();
    lifecycle.foregroundAfter(20 * MINUTE);

    expect(appUpdater.reloadCount()).toBe(0);
  });

  test('a foreground event with no background before it neither reloads nor checks', async () => {
    const appUpdater = createFakeAppUpdater(async () => true);
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));
    await settle();

    lifecycle.foregroundAfter(45 * MINUTE);

    expect(appUpdater.reloadCount()).toBe(0);
    expect(appUpdater.checkCount()).toBe(1);
  });

  test('a background spell is counted once, not again on a later foreground event', async () => {
    const appUpdater = createFakeAppUpdater(async () => true);
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));
    await settle();

    lifecycle.background();
    lifecycle.foregroundAfter(MINUTE);
    lifecycle.foregroundAfter(45 * MINUTE);

    expect(appUpdater.reloadCount()).toBe(0);
    expect(appUpdater.checkCount()).toBe(2);
  });

  test('a failing check on resume is silent and later resumes still work', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    const results: Array<() => Promise<boolean>> = [
      async () => true,
      () => Promise.reject(new Error('offline')),
      () => {
        throw new Error('updates disabled');
      },
    ];
    const appUpdater = createFakeAppUpdater(
      () => results.shift()?.() ?? Promise.resolve(false),
    );
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));
    await settle();

    lifecycle.background();
    lifecycle.foregroundAfter(MINUTE);
    await settle();
    lifecycle.background();
    expect(() => lifecycle.foregroundAfter(MINUTE)).not.toThrow();
    await settle();
    lifecycle.background();
    lifecycle.foregroundAfter(31 * MINUTE);
    process.off('unhandledRejection', unhandled);

    expect(unhandled).not.toHaveBeenCalled();
    expect(appUpdater.reloadCount()).toBe(1);
  });

  test('a failing reload is silent', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    const appUpdater = createFakeAppUpdater(
      async () => true,
      () => Promise.reject(new Error('reload failed')),
    );
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));
    await settle();

    lifecycle.background();
    lifecycle.foregroundAfter(31 * MINUTE);
    await settle();
    process.off('unhandledRejection', unhandled);

    expect(unhandled).not.toHaveBeenCalled();
    expect(appUpdater.reloadCount()).toBe(1);
  });

  test('a reload that throws synchronously does not break the resume', async () => {
    const appUpdater = createFakeAppUpdater(
      async () => true,
      () => {
        throw new Error('updates disabled');
      },
    );
    const lifecycle = createFakeAppLifecycle();
    renderHook(() => useAppUpdater(appUpdater, lifecycle));
    await settle();

    lifecycle.background();

    expect(() => lifecycle.foregroundAfter(31 * MINUTE)).not.toThrow();
  });

  test('stops listening when unmounted', () => {
    const appUpdater = createFakeAppUpdater(async () => false);
    const lifecycle = createFakeAppLifecycle();

    const { unmount } = renderHook(() => useAppUpdater(appUpdater, lifecycle));
    expect(lifecycle.listenerCount()).toBe(1);
    unmount();

    expect(lifecycle.listenerCount()).toBe(0);
  });
});

describe('useAppUpdater on the device', () => {
  // Without a lifecycle parameter the hook follows React Native's AppState
  // and the system clock.
  const captureAppStateListener = () => {
    const remove = jest.fn();
    const spy = jest
      .spyOn(AppState, 'addEventListener')
      .mockReturnValue({ remove } as unknown as NativeEventSubscription);
    return {
      remove,
      emit: (state: AppStateStatus) =>
        spy.mock.calls.forEach(([, listener]) => listener(state)),
    };
  };

  afterEach(() => jest.restoreAllMocks());

  test('reloads when the device comes back active after a long background', async () => {
    const appState = captureAppStateListener();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const appUpdater = createFakeAppUpdater(async () => true);
    renderHook(() => useAppUpdater(appUpdater));
    await settle();

    appState.emit('background');
    clock.mockReturnValue(1_000_000 + 31 * MINUTE);
    appState.emit('active');

    expect(appUpdater.reloadCount()).toBe(1);
  });

  test('an inactive spell is not background time', async () => {
    const appState = captureAppStateListener();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const appUpdater = createFakeAppUpdater(async () => true);
    renderHook(() => useAppUpdater(appUpdater));
    await settle();

    appState.emit('inactive');
    clock.mockReturnValue(1_000_000 + 31 * MINUTE);
    appState.emit('active');

    expect(appUpdater.reloadCount()).toBe(0);
    expect(appUpdater.checkCount()).toBe(1);
  });

  test('removes the AppState listener when unmounted', () => {
    const appState = captureAppStateListener();
    const appUpdater = createFakeAppUpdater(async () => false);

    const { unmount } = renderHook(() => useAppUpdater(appUpdater));
    unmount();

    expect(appState.remove).toHaveBeenCalledTimes(1);
  });
});
