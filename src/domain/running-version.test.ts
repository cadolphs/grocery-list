import { runningVersionLabel } from './running-version';

describe('runningVersionLabel', () => {
  test('a full commit SHA is shown as its first seven characters', () => {
    expect(
      runningVersionLabel('3e8d470a1b2c3d4e5f60718293a4b5c6d7e8f901', 'dev'),
    ).toBe('3e8d470');
  });

  test('a SHA that is already short is shown as it is', () => {
    expect(runningVersionLabel('3e8d4', 'dev')).toBe('3e8d4');
  });

  test('surrounding whitespace is not part of the SHA', () => {
    expect(runningVersionLabel('  3e8d470a1b2c\n', 'dev')).toBe('3e8d470');
  });

  test('a bundle without a SHA shows the marker', () => {
    expect(runningVersionLabel(undefined, 'embedded')).toBe('embedded');
  });

  test('an empty or blank SHA shows the marker', () => {
    expect(runningVersionLabel('', 'embedded')).toBe('embedded');
    expect(runningVersionLabel('   ', 'dev')).toBe('dev');
  });
});
