// Unit tests for the pure helpers in control.mjs. Runs under `node --test`
// (npm run test:scripts), no Jest transform involved.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkFeatureMap,
  credentialsCheck,
  devServerCheck,
  devServerEnv,
  devServerStaleness,
  firstFreePort,
  isScreenFile,
  localPort,
  mainCheckoutEnvPath,
  parseArgs,
  parseFeatureMap,
  parsePort,
  pickFallbackBuilds,
  preCommitHookPath,
  resolveCredentials,
} from './control.mjs';

describe('parseArgs', () => {
  it('splits positionals from flags', () => {
    assert.deepEqual(parseArgs(['settings', '--json']), {
      positional: ['settings'],
      flags: { json: true },
      skip: false,
    });
  });

  it('takes the next token as a flag value unless it is another flag', () => {
    const { flags, positional } = parseArgs([
      '--path',
      '/',
      '--record',
      '--contains',
      'Section Order',
    ]);
    assert.deepEqual(flags, {
      path: '/',
      record: true,
      contains: 'Section Order',
    });
    assert.deepEqual(positional, []);
  });

  it('treats a trailing flag as boolean', () => {
    assert.deepEqual(parseArgs(['--stop']).flags, { stop: true });
  });

  it('lets a later repeat of a flag win', () => {
    assert.equal(parseArgs(['--port', '1', '--port', '2']).flags.port, '2');
  });

  it('returns empty collections for no arguments', () => {
    assert.deepEqual(parseArgs([]), { positional: [], flags: {}, skip: false });
  });
});

describe('pickFallbackBuilds', () => {
  it('returns other chromium builds, newest first', () => {
    assert.deepEqual(
      pickFallbackBuilds('chromium-1200', [
        'chromium-1100',
        'ffmpeg-1011',
        'chromium-1300',
        'chromium-1200',
        'chromium_headless_shell-1300',
        'not-a-build',
      ]),
      ['chromium-1300', 'chromium-1100'],
    );
  });

  it('returns nothing when only the expected build exists', () => {
    assert.deepEqual(
      pickFallbackBuilds('chromium-1200', ['chromium-1200']),
      [],
    );
  });
});

describe('isScreenFile', () => {
  it('accepts Screen and View components', () => {
    assert.equal(isScreenFile('HomeScreen.tsx'), true);
    assert.equal(isScreenFile('StoreView.tsx'), true);
  });

  it('rejects tests and other components', () => {
    assert.equal(isScreenFile('StoreView.test.tsx'), false);
    assert.equal(isScreenFile('ItemRow.tsx'), false);
    assert.equal(isScreenFile('theme.ts'), false);
  });
});

const featureMap = [
  '# Feature map',
  '',
  'Intro text that is not a section.',
  '',
  '## Home sweep',
  'File: `src/ui/HomeScreen.tsx`',
  'Walk the house, mark what is needed.',
  '',
  '## Store',
  '',
  'File: `src/ui/StoreView.tsx`',
  '',
  '## Orphan',
  'No file line here.',
  '',
].join('\n');

describe('parseFeatureMap', () => {
  it('reads one entry per level-two heading with its File line', () => {
    const entries = parseFeatureMap(featureMap);
    assert.deepEqual(
      entries.map(({ name, file }) => ({ name, file })),
      [
        { name: 'Home sweep', file: 'src/ui/HomeScreen.tsx' },
        { name: 'Store', file: 'src/ui/StoreView.tsx' },
        { name: 'Orphan', file: null },
      ],
    );
  });

  it('keeps the trimmed body of each section', () => {
    const [home] = parseFeatureMap(featureMap);
    assert.equal(
      home.body,
      'File: `src/ui/HomeScreen.tsx`\nWalk the house, mark what is needed.',
    );
  });

  it('returns no entries for a document without sections', () => {
    assert.deepEqual(parseFeatureMap('# Only a title\n\nText.\n'), []);
  });
});

describe('checkFeatureMap', () => {
  const entries = [
    { name: 'Home sweep', file: 'src/ui/HomeScreen.tsx' },
    { name: 'Store', file: 'src/ui/StoreView.tsx' },
  ];

  it('passes when every screen is mapped to an existing file', () => {
    const problems = checkFeatureMap(
      entries,
      ['src/ui/HomeScreen.tsx', 'src/ui/StoreView.tsx'],
      () => true,
    );
    assert.deepEqual(problems, []);
  });

  it('reports entries without a File line', () => {
    const problems = checkFeatureMap(
      [{ name: 'Orphan', file: null }],
      [],
      () => true,
    );
    assert.deepEqual(problems, ['"Orphan" has no File: line']);
  });

  it('reports entries pointing at missing files', () => {
    const problems = checkFeatureMap(
      entries,
      ['src/ui/HomeScreen.tsx'],
      (file) => file === 'src/ui/HomeScreen.tsx',
    );
    assert.deepEqual(problems, [
      '"Store" points at missing src/ui/StoreView.tsx',
    ]);
  });

  it('reports screens with no feature-map entry', () => {
    const problems = checkFeatureMap(
      entries,
      ['src/ui/HomeScreen.tsx', 'src/ui/StoreView.tsx', 'src/ui/NewView.tsx'],
      () => true,
    );
    assert.deepEqual(problems, ['src/ui/NewView.tsx has no feature-map entry']);
  });
});

// #103: a dev server started at another commit can serve a stale bundle.
describe('devServerStaleness', () => {
  const OLD = '591c8e1340ed3d4d46fc8eceb6ba5268d99d19ab';
  const NEW = '76a50d5aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

  it('is null when the server started at the checkout HEAD', () => {
    assert.equal(
      devServerStaleness({ startedHead: NEW, currentHead: NEW }),
      null,
    );
  });

  it('is null when control did not record where the server started', () => {
    assert.equal(
      devServerStaleness({ startedHead: null, currentHead: NEW }),
      null,
    );
  });

  it('names both commits and the restart command when HEAD moved', () => {
    assert.equal(
      devServerStaleness({ startedHead: OLD, currentHead: NEW }),
      'dev server started at 591c8e1, checkout is at 76a50d5: ' +
        'restart with `npm run control -- dev --stop` then `npm run control -- dev`',
    );
  });
});

// #135: under CI Metro stops watching files, so an edit never reaches a
// bundle it has already built.
describe('devServerEnv', () => {
  it('drops CI, even one inherited from the caller', () => {
    assert.equal('CI' in devServerEnv({ CI: '1', PATH: '/bin' }), false);
  });

  it('keeps the rest of the environment and never opens a browser', () => {
    assert.deepEqual(devServerEnv({ PATH: '/bin', BROWSER: 'firefox' }), {
      PATH: '/bin',
      BROWSER: 'none',
    });
  });
});

// #137: each checkout keeps its own dev server, so a worktree never proves
// against the code of the checkout that holds the default port.
describe('localPort', () => {
  it('uses --port over the port dev recorded', () => {
    assert.equal(localPort({ flagPort: '9000', recordedPort: 8082 }), 9000);
  });

  it('uses the port dev recorded when no --port is given', () => {
    assert.equal(localPort({ recordedPort: 8082 }), 8082);
  });

  it('falls back to 8081 when dev recorded nothing', () => {
    assert.equal(localPort({ recordedPort: null }), 8081);
  });
});

describe('parsePort', () => {
  it('reads the port dev wrote', () => {
    assert.equal(parsePort('8082\n'), 8082);
  });

  it('is null for an empty or half-written file', () => {
    assert.equal(parsePort(''), null);
    assert.equal(parsePort('80a'), null);
  });
});

describe('devServerCheck', () => {
  const STALE =
    'dev server started at 591c8e1, checkout is at 76a50d5: restart with ...';

  it('passes for a server this checkout started at its HEAD', () => {
    assert.deepEqual(devServerCheck({ owned: true, stale: null }), {
      ok: true,
    });
  });

  it('fails with the restart fix for its own server at another commit', () => {
    assert.deepEqual(devServerCheck({ owned: true, stale: STALE }), {
      ok: false,
      fix: 'npm run control -- dev --stop && npm run control -- dev',
    });
  });

  it('fails with the start fix when this checkout started no server', () => {
    assert.deepEqual(devServerCheck({ owned: false, stale: null }), {
      ok: false,
      fix: 'npm run control -- dev',
    });
  });
});

describe('firstFreePort', () => {
  const freeExcept =
    (...taken) =>
    async (port) =>
      !taken.includes(port);

  it('keeps the wanted port when it is free', async () => {
    assert.equal(await firstFreePort(8081, freeExcept()), 8081);
  });

  it('moves up to the next port nothing holds', async () => {
    assert.equal(await firstFreePort(8081, freeExcept(8081, 8082)), 8083);
  });

  it('gives up with null when every port it tries is held', async () => {
    assert.equal(await firstFreePort(8081, async () => false), null);
  });
});

describe('mainCheckoutEnvPath', () => {
  it("points at the main checkout's .env from a linked worktree", () => {
    assert.equal(
      mainCheckoutEnvPath({
        gitDir: '/repo/.git/worktrees/x',
        commonDir: '/repo/.git',
      }),
      '/repo/.env',
    );
  });

  it('is null in the main checkout, where git dir and common dir match', () => {
    assert.equal(
      mainCheckoutEnvPath({ gitDir: '/repo/.git', commonDir: '/repo/.git' }),
      null,
    );
  });

  it('is null outside a git repository', () => {
    assert.equal(mainCheckoutEnvPath({ gitDir: '', commonDir: '' }), null);
  });

  it('is null when the common dir is a bare repository with no checkout', () => {
    assert.equal(
      mainCheckoutEnvPath({
        gitDir: '/srv/repo.git/worktrees/x',
        commonDir: '/srv/repo.git',
      }),
      null,
    );
  });
});

// #147: git runs hooks from the common dir, which a linked worktree shares
// with the main checkout; its own `.git` is a file.
describe('preCommitHookPath', () => {
  it("points at the main checkout's hooks from a linked worktree", () => {
    assert.equal(
      preCommitHookPath({
        root: '/repo/.claude/worktrees/x',
        commonDir: '/repo/.git',
      }),
      '/repo/.git/hooks/pre-commit',
    );
  });

  it("points at the checkout's own hooks in the main checkout", () => {
    assert.equal(
      preCommitHookPath({ root: '/repo', commonDir: '/repo/.git' }),
      '/repo/.git/hooks/pre-commit',
    );
  });

  it('falls back to the checkout when git reports no common dir', () => {
    assert.equal(
      preCommitHookPath({ root: '/repo', commonDir: '' }),
      '/repo/.git/hooks/pre-commit',
    );
  });
});

describe('resolveCredentials', () => {
  const main = { CONTROL_EMAIL: 'main@x', CONTROL_PASSWORD: 'main-pw' };
  const local = { CONTROL_EMAIL: 'local@x', CONTROL_PASSWORD: 'local-pw' };

  it("falls back to the main checkout's .env when nothing else sets them", () => {
    assert.deepEqual(
      resolveCredentials({ env: {}, localEnv: {}, mainEnv: main }),
      { email: 'main@x', password: 'main-pw', source: "main checkout's .env" },
    );
  });

  it("names this checkout's .env when node loaded the pair from it", () => {
    assert.deepEqual(
      resolveCredentials({ env: { ...local }, localEnv: local, mainEnv: main }),
      {
        email: 'local@x',
        password: 'local-pw',
        source: "this checkout's .env",
      },
    );
  });

  it('lets exported variables win over both files', () => {
    assert.deepEqual(
      resolveCredentials({
        env: { CONTROL_EMAIL: 'env@x', CONTROL_PASSWORD: 'env-pw' },
        localEnv: local,
        mainEnv: main,
      }),
      { email: 'env@x', password: 'env-pw', source: 'environment' },
    );
  });

  it('names the environment when only one variable matches the local file', () => {
    assert.equal(
      resolveCredentials({
        env: { CONTROL_EMAIL: 'local@x', CONTROL_PASSWORD: 'env-pw' },
        localEnv: local,
        mainEnv: {},
      }).source,
      'environment',
    );
  });

  it('never mixes a half-set environment with the main checkout pair', () => {
    assert.deepEqual(
      resolveCredentials({
        env: { CONTROL_EMAIL: 'env@x', CONTROL_PASSWORD: '' },
        localEnv: {},
        mainEnv: main,
      }),
      { email: 'main@x', password: 'main-pw', source: "main checkout's .env" },
    );
  });

  it('has no source when no place holds both variables', () => {
    assert.deepEqual(
      resolveCredentials({
        env: { CONTROL_EMAIL: 'env@x' },
        localEnv: {},
        mainEnv: { CONTROL_PASSWORD: 'main-pw' },
      }),
      { email: undefined, password: undefined, source: null },
    );
  });
});

describe('credentialsCheck', () => {
  const none = { email: undefined, password: undefined, source: null };

  it('passes with the source, never the values', () => {
    assert.deepEqual(
      credentialsCheck({
        credentials: {
          email: 'main@x',
          password: 'main-pw',
          source: "main checkout's .env",
        },
        mainEnvPath: '/repo/.env',
      }),
      { ok: true, source: "main checkout's .env" },
    );
  });

  it('prints the main checkout .env path it read when a worktree has none', () => {
    const check = credentialsCheck({
      credentials: none,
      mainEnvPath: '/repo/.env',
    });
    assert.equal(check.ok, false);
    assert.match(check.fix, /^Set CONTROL_EMAIL and CONTROL_PASSWORD/);
    assert.match(check.fix, /main checkout's \/repo\/\.env/);
  });

  it("keeps login's original message in the main checkout", () => {
    assert.deepEqual(
      credentialsCheck({ credentials: none, mainEnvPath: null }),
      {
        ok: false,
        fix: 'Set CONTROL_EMAIL and CONTROL_PASSWORD (dedicated test account only, see ADR-011).',
      },
    );
  });
});
