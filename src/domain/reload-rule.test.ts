// Tests for the reload rule: when a resume may restart the app into a
// downloaded update (ADR-018). Pure unit tests, no mocks.

import {
  RELOAD_AFTER_BACKGROUND_MS,
  shouldReloadOnResume,
} from './reload-rule';

const MINUTE = 60_000;

describe('shouldReloadOnResume', () => {
  test('the threshold is 30 minutes', () => {
    expect(RELOAD_AFTER_BACKGROUND_MS).toBe(1_800_000);
  });

  test('does not reload when no update is ready, however long the break', () => {
    expect(shouldReloadOnResume(false, 3 * 24 * 60 * MINUTE)).toBe(false);
  });

  test('does not reload a ready update after a short break', () => {
    expect(shouldReloadOnResume(true, 29 * MINUTE)).toBe(false);
  });

  test('does not reload a ready update at exactly 30 minutes', () => {
    expect(shouldReloadOnResume(true, 30 * MINUTE)).toBe(false);
  });

  test('reloads a ready update one millisecond past 30 minutes', () => {
    expect(shouldReloadOnResume(true, 30 * MINUTE + 1)).toBe(true);
  });

  test('reloads a ready update after a long break', () => {
    expect(shouldReloadOnResume(true, 8 * 60 * MINUTE)).toBe(true);
  });

  test('does not reload a ready update with zero background time', () => {
    expect(shouldReloadOnResume(true, 0)).toBe(false);
  });

  test('does not reload when the clock went backwards', () => {
    expect(shouldReloadOnResume(true, -45 * MINUTE)).toBe(false);
  });
});
