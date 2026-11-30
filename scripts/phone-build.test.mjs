import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_BUILDS_PER_DAY,
  buildUrl,
  decide as decideAt,
  installIssue,
  run,
} from './phone-build.mjs';

const NOW = new Date('2026-11-29T12:00:00.000Z');
const decide = (input) => decideAt({ now: NOW, ...input });

const build = (runtimeVersion, createdAt, status = 'FINISHED') => ({
  id: `build-${createdAt}`,
  status,
  createdAt,
  runtime: { version: runtimeVersion },
});

describe('decide', () => {
  it('starts nothing when the newest phone build has this runtime version', () => {
    const decision = decide({
      runtimeVersion: 'aaa',
      builds: [build('aaa', '2026-11-29T10:00:00.000Z')],
      openIssues: [],
    });

    assert.equal(decision.action, 'none');
    assert.deepEqual(decision.supersedes, []);
  });

  it('starts a build when the newest phone build has another runtime version', () => {
    const decision = decide({
      runtimeVersion: 'bbb',
      builds: [build('aaa', '2026-11-29T10:00:00.000Z')],
      openIssues: [],
    });

    assert.equal(decision.action, 'build');
  });

  it('compares with the newest build, whatever order the list is in', () => {
    const builds = [
      build('aaa', '2026-11-20T10:00:00.000Z'),
      build('bbb', '2026-11-29T10:00:00.000Z'),
    ];

    assert.equal(
      decide({ runtimeVersion: 'bbb', builds, openIssues: [] }).action,
      'none',
    );
    // A revert to an older native layer: a build for it exists, but the
    // phone may already run the newer one.
    assert.equal(
      decide({ runtimeVersion: 'aaa', builds, openIssues: [] }).action,
      'build',
    );
  });

  it('starts no second build while one for this runtime version is queued or running', () => {
    for (const status of ['NEW', 'IN_QUEUE', 'IN_PROGRESS']) {
      const decision = decide({
        runtimeVersion: 'bbb',
        builds: [
          build('aaa', '2026-11-20T10:00:00.000Z'),
          build('bbb', '2026-11-29T10:00:00.000Z', status),
        ],
        openIssues: [],
      });

      assert.equal(decision.action, 'none', status);
    }
  });

  it('ignores failed and canceled builds, so a failed build is retried', () => {
    for (const status of ['ERRORED', 'CANCELED', 'PENDING_CANCEL']) {
      const decision = decide({
        runtimeVersion: 'bbb',
        builds: [
          build('aaa', '2026-11-20T10:00:00.000Z'),
          build('bbb', '2026-11-29T10:00:00.000Z', status),
        ],
        openIssues: [],
      });

      assert.equal(decision.action, 'build', status);
    }
  });

  it('starts nothing before the first phone build has finished: that one is made by hand', () => {
    for (const builds of [
      [],
      [build('aaa', '2026-11-29T10:00:00.000Z', 'IN_PROGRESS')],
      [build('aaa', '2026-11-29T10:00:00.000Z', 'ERRORED')],
    ]) {
      const decision = decide({
        runtimeVersion: 'bbb',
        builds,
        openIssues: [],
      });

      assert.equal(decision.action, 'none');
      assert.match(decision.reason, /first phone build/);
    }
  });

  it('supersedes every open install issue when it starts a build', () => {
    const openIssues = [
      { number: 7, title: 'Install new phone build (runtime aaaaaaa)' },
      { number: 9, title: 'Some other thing for the maintainer' },
      { number: 12, title: 'Install new phone build (runtime ccccccc)' },
    ];
    const builds = [build('aaa', '2026-11-29T10:00:00.000Z')];

    assert.deepEqual(
      decide({ runtimeVersion: 'bbb', builds, openIssues }).supersedes,
      [7, 12],
    );
    // No build, no new issue: the pending install stays open.
    assert.deepEqual(
      decide({ runtimeVersion: 'aaa', builds, openIssues }).supersedes,
      [],
    );
  });

  it('refuses to decide when no phone build records a runtime version', () => {
    // Guessing "different" here would start a build on every merge.
    const builds = [
      { id: 'b', status: 'FINISHED', createdAt: '2026-11-29T10:00:00.000Z' },
    ];

    assert.throws(
      () => decide({ runtimeVersion: 'bbb', builds, openIssues: [] }),
      /runtime version/,
    );
  });

  it('starts nothing while the newest phone build is on its way and has no runtime version yet', () => {
    for (const status of ['NEW', 'IN_QUEUE', 'IN_PROGRESS']) {
      const decision = decide({
        runtimeVersion: 'bbb',
        builds: [
          build('aaa', '2026-11-20T10:00:00.000Z'),
          { id: 'b', status, createdAt: '2026-11-29T10:00:00.000Z' },
        ],
        openIssues: [{ number: 7, title: 'Install new phone build (old)' }],
      });

      assert.equal(decision.action, 'none', status);
      assert.match(decision.reason, /already on its way/);
      assert.deepEqual(decision.supersedes, []);
    }
  });

  it('compares with the newest build that records a runtime version when a finished one records none', () => {
    const builds = [
      build('aaa', '2026-11-20T10:00:00.000Z'),
      { id: 'b', status: 'FINISHED', createdAt: '2026-11-29T10:00:00.000Z' },
    ];

    assert.equal(
      decide({ runtimeVersion: 'aaa', builds, openIssues: [] }).action,
      'none',
    );
    assert.equal(
      decide({ runtimeVersion: 'bbb', builds, openIssues: [] }).action,
      'build',
    );
  });

  describe('build brake', () => {
    const installed = build('aaa', '2026-11-10T10:00:00.000Z');
    const openIssues = [{ number: 7, title: 'Install new phone build (old)' }];

    it('allows two phone builds in 24 hours', () => {
      assert.equal(MAX_BUILDS_PER_DAY, 2);
    });

    it('starts nothing more once two phone builds were started in the last 24 hours', () => {
      const decision = decide({
        runtimeVersion: 'ddd',
        builds: [
          installed,
          build('bbb', '2026-11-28T12:00:01.000Z'),
          build('ccc', '2026-11-29T11:00:00.000Z'),
        ],
        openIssues,
      });

      assert.equal(decision.action, 'blocked');
      assert.deepEqual(decision.supersedes, []);
    });

    it('counts failed and canceled builds too: they were started', () => {
      const decision = decide({
        runtimeVersion: 'ddd',
        builds: [
          installed,
          build('ddd', '2026-11-29T09:00:00.000Z', 'ERRORED'),
          build('ddd', '2026-11-29T11:00:00.000Z', 'CANCELED'),
        ],
        openIssues,
      });

      assert.equal(decision.action, 'blocked');
    });

    it('names the likely cause and the runbook section', () => {
      const { reason } = decide({
        runtimeVersion: 'ddd',
        builds: [
          installed,
          build('bbb', '2026-11-29T09:00:00.000Z'),
          build('ccc', '2026-11-29T11:00:00.000Z'),
        ],
        openIssues,
      });

      assert.match(reason, /2 phone builds .*24 hours/);
      assert.match(reason, /runtime version/);
      assert.match(reason, /docs\/deploy\.md.*Build brake/);
    });

    it('still starts a build after one build in the last 24 hours', () => {
      const decision = decide({
        runtimeVersion: 'ddd',
        builds: [
          installed,
          build('bbb', '2026-11-28T12:00:00.000Z'),
          build('ccc', '2026-11-29T11:00:00.000Z'),
        ],
        openIssues,
      });

      assert.equal(decision.action, 'build');
      assert.deepEqual(decision.supersedes, [7]);
    });

    it('does not block a run that needs no build', () => {
      const decision = decide({
        runtimeVersion: 'ccc',
        builds: [
          installed,
          build('bbb', '2026-11-29T09:00:00.000Z'),
          build('ccc', '2026-11-29T11:00:00.000Z'),
        ],
        openIssues,
      });

      assert.equal(decision.action, 'none');
    });
  });

  it('refuses to decide without a runtime version for this commit', () => {
    const builds = [build('aaa', '2026-11-29T10:00:00.000Z')];

    assert.throws(
      () => decide({ runtimeVersion: '', builds, openIssues: [] }),
      /runtime version/,
    );
  });

  it('says why', () => {
    const builds = [build('aaa', '2026-11-29T10:00:00.000Z')];

    assert.match(
      decide({ runtimeVersion: 'aaa', builds, openIssues: [] }).reason,
      /same runtime version/,
    );
    assert.match(
      decide({ runtimeVersion: 'bbb', builds, openIssues: [] }).reason,
      /aaa.*bbb/,
    );
  });
});

describe('buildUrl', () => {
  it('is the build page on expo.dev', () => {
    assert.equal(
      buildUrl({
        id: 'abc-123',
        app: { slug: 'grocery-list', ownerAccount: { name: 'cadolphs' } },
      }),
      'https://expo.dev/accounts/cadolphs/projects/grocery-list/builds/abc-123',
    );
  });
});

describe('installIssue', () => {
  const issue = installIssue({
    runtimeVersion: 'bbbbbbbbbbbbbbbb',
    sha: '0123456789abcdef',
    url: 'https://expo.dev/accounts/cadolphs/projects/grocery-list/builds/abc-123',
  });

  it('has a title the next run recognises as an install issue', () => {
    const decision = decide({
      runtimeVersion: 'ccc',
      builds: [build('bbbbbbbbbbbbbbbb', '2026-11-29T10:00:00.000Z')],
      openIssues: [{ number: 31, title: issue.title }],
    });

    assert.deepEqual(decision.supersedes, [31]);
  });

  it('carries the build link, the commit and the runtime version', () => {
    assert.ok(issue.body.includes('/builds/abc-123'));
    assert.ok(issue.body.includes('0123456'));
    assert.ok(issue.body.includes('bbbbbbbbbbbbbbbb'));
  });

  it('is for the maintainer and carries a priority, like every agent-filed issue', () => {
    assert.deepEqual(issue.labels, ['ready-for-human', 'P2']);
  });

  it('points at the runbook', () => {
    assert.ok(issue.body.includes('docs/deploy.md'));
  });
});

describe('run', () => {
  const startedBuild = {
    id: 'new-build',
    app: { slug: 'grocery-list', ownerAccount: { name: 'cadolphs' } },
  };

  const world = ({ builds, openIssues = [], fail = {} }) => {
    const calls = [];
    const step = (name, result) => (arg) => {
      calls.push(arg === undefined ? [name] : [name, arg]);
      if (fail[name]) throw new Error(`${name} failed`);
      return result;
    };
    return {
      calls,
      effects: {
        now: NOW,
        listPhoneBuilds: () => builds,
        listOpenIssues: () => openIssues,
        startPhoneBuild: step('startPhoneBuild', startedBuild),
        openIssue: step('openIssue', 40),
        closeIssue: step('closeIssue'),
      },
    };
  };

  const finished = [build('aaa', '2026-11-29T10:00:00.000Z')];
  const pending = [{ number: 7, title: 'Install new phone build (old)' }];

  it('touches nothing when the runtime version is unchanged', () => {
    const { calls, effects } = world({ builds: finished, openIssues: pending });

    const result = run({ runtimeVersion: 'aaa', sha: 'abc', ...effects });

    assert.equal(result.action, 'none');
    assert.deepEqual(calls, []);
  });

  it('touches nothing on the first run, when no phone build exists', () => {
    const { calls, effects } = world({ builds: [] });

    run({ runtimeVersion: 'aaa', sha: 'abc', ...effects });

    assert.deepEqual(calls, []);
  });

  it('starts one build, opens one issue with its link, then closes the older issue', () => {
    const { calls, effects } = world({ builds: finished, openIssues: pending });

    const result = run({ runtimeVersion: 'bbb', sha: 'abc', ...effects });

    assert.deepEqual(
      calls.map(([name]) => name),
      ['startPhoneBuild', 'openIssue', 'closeIssue'],
    );
    const opened = calls[1][1];
    assert.ok(opened.body.includes('/builds/new-build'));
    assert.deepEqual(calls[2][1], { number: 7, supersededBy: 40 });
    assert.equal(result.issue, 40);
    assert.equal(
      result.url,
      'https://expo.dev/accounts/cadolphs/projects/grocery-list/builds/new-build',
    );
  });

  it('opens no issue and closes none when the build cannot be started', () => {
    const { calls, effects } = world({
      builds: finished,
      openIssues: pending,
      fail: { startPhoneBuild: true },
    });

    assert.throws(
      () => run({ runtimeVersion: 'bbb', sha: 'abc', ...effects }),
      /startPhoneBuild failed/,
    );
    assert.deepEqual(calls, [['startPhoneBuild']]);
  });

  it('keeps the older issue open when the new one cannot be opened', () => {
    const { calls, effects } = world({
      builds: finished,
      openIssues: pending,
      fail: { openIssue: true },
    });

    assert.throws(() => run({ runtimeVersion: 'bbb', sha: 'abc', ...effects }));
    assert.equal(calls.filter(([name]) => name === 'closeIssue').length, 0);
  });

  it('starts nothing, opens nothing and closes nothing when the brake is on', () => {
    const { calls, effects } = world({
      builds: [
        ...finished,
        build('bbb', '2026-11-29T09:00:00.000Z', 'ERRORED'),
        build('ccc', '2026-11-29T11:00:00.000Z'),
      ],
      openIssues: pending,
    });

    const result = run({ runtimeVersion: 'ddd', sha: 'abc', ...effects });

    assert.equal(result.action, 'blocked');
    assert.deepEqual(calls, []);
  });

  it('only reports on a dry run', () => {
    const { calls, effects } = world({ builds: finished, openIssues: pending });

    const result = run({
      runtimeVersion: 'bbb',
      sha: 'abc',
      dryRun: true,
      ...effects,
    });

    assert.equal(result.action, 'build');
    assert.deepEqual(result.supersedes, [7]);
    assert.deepEqual(calls, []);
  });
});
