import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decide, newestPublishedSha, run } from './stale-publish.mjs';

const OLD = '1111111111111111111111111111111111111111';
const NEW = '2222222222222222222222222222222222222222';
const SIDE = '3333333333333333333333333333333333333333';

const update = (message, createdAt = '2026-11-29T10:00:00.000Z') => ({
  id: `update-${createdAt}`,
  group: `group-${createdAt}`,
  message,
  createdAt,
  platform: 'android',
  runtime: { id: 'r', version: 'aaa' },
  branch: { id: 'b', name: 'main' },
});

// The shape `eas channel:view main --json` prints (eas-cli 27.11.0,
// channel/queries.ts renderPageOfBranchesOnChannel): each branch carries its
// newest update group, and a group is a list of updates, one per platform.
const channelView = (...groups) => ({
  currentPage: {
    id: 'channel-id',
    name: 'main',
    isPaused: false,
    updateBranches: [{ id: 'b', name: 'main', updateGroups: groups }],
  },
});

// History: OLD <- NEW on main; SIDE is known but on neither's line.
const git = {
  knows: (sha) => [OLD, NEW, SIDE].includes(sha),
  isAncestor: (ancestor, descendant) => ancestor === OLD && descendant === NEW,
};

describe('newestPublishedSha', () => {
  it('is the message of the newest update on the channel', () => {
    assert.equal(newestPublishedSha(channelView([update(NEW)])), NEW);
  });

  it('takes the newest update when the channel lists several', () => {
    const view = channelView(
      [update(OLD, '2026-11-28T10:00:00.000Z')],
      [update(NEW, '2026-11-29T10:00:00.000Z')],
    );

    assert.equal(newestPublishedSha(view), NEW);
  });

  it('is null when the newest update has no commit SHA as its message', () => {
    for (const message of [undefined, '', 'Roll back to embedded', 'abc1234']) {
      assert.equal(
        newestPublishedSha(
          channelView(
            [update(OLD, '2026-11-28T10:00:00.000Z')],
            [update(message, '2026-11-29T10:00:00.000Z')],
          ),
        ),
        null,
        String(message),
      );
    }
  });

  it('is null when nothing can be read from the channel', () => {
    for (const view of [
      null,
      undefined,
      {},
      { currentPage: {} },
      { currentPage: { updateBranches: [] } },
      channelView(),
      'not json',
    ]) {
      assert.equal(newestPublishedSha(view), null);
    }
  });
});

describe('decide', () => {
  it('skips the publish when the channel already has a newer commit', () => {
    const decision = decide({ sha: OLD, publishedSha: NEW, git });

    assert.equal(decision.publish, false);
    assert.match(decision.reason, /2222222.*newer.*1111111/);
  });

  it('publishes a commit newer than the one on the channel', () => {
    assert.equal(decide({ sha: NEW, publishedSha: OLD, git }).publish, true);
  });

  it('publishes the same commit again: a re-run of the newest run', () => {
    assert.equal(decide({ sha: NEW, publishedSha: NEW, git }).publish, true);
  });

  it('publishes when the channel has a commit on another line of history', () => {
    assert.equal(decide({ sha: OLD, publishedSha: SIDE, git }).publish, true);
  });

  it('publishes when the newest update has no readable commit', () => {
    assert.equal(decide({ sha: OLD, publishedSha: null, git }).publish, true);
  });

  it('publishes when git does not know the commit on the channel', () => {
    const unknown = '4444444444444444444444444444444444444444';
    const asked = [];
    const decision = decide({
      sha: OLD,
      publishedSha: unknown,
      git: {
        knows: () => false,
        isAncestor: (...args) => asked.push(args) && true,
      },
    });

    assert.equal(decision.publish, true);
    assert.deepEqual(asked, []);
  });

  it('refuses to decide without the commit of this run', () => {
    assert.throws(() => decide({ sha: '', publishedSha: NEW, git }), /SHA/);
  });

  it('flags a publish it could not check, and only that', () => {
    const unknown = '4444444444444444444444444444444444444444';
    const notKnown = { knows: () => false, isAncestor: () => true };

    assert.equal(decide({ sha: OLD, publishedSha: null, git }).compared, false);
    assert.equal(
      decide({ sha: OLD, publishedSha: unknown, git: notKnown }).compared,
      false,
    );
    assert.equal(decide({ sha: NEW, publishedSha: OLD, git }).compared, true);
    assert.equal(decide({ sha: OLD, publishedSha: NEW, git }).compared, true);
    assert.equal(decide({ sha: NEW, publishedSha: NEW, git }).compared, true);
  });

  it('says why it publishes', () => {
    assert.match(
      decide({ sha: NEW, publishedSha: OLD, git }).reason,
      /1111111.*not newer/,
    );
    assert.match(
      decide({ sha: OLD, publishedSha: null, git }).reason,
      /no commit/i,
    );
  });
});

describe('run', () => {
  it('reads the channel and decides', () => {
    const readChannel = () => channelView([update(NEW)]);

    assert.equal(run({ sha: OLD, readChannel, git }).publish, false);
    assert.equal(run({ sha: NEW, readChannel, git }).publish, true);
  });

  it('publishes when the channel cannot be read', () => {
    const decision = run({
      sha: OLD,
      readChannel: () => {
        throw new Error('Could not find channel with the name main');
      },
      git,
    });

    assert.equal(decision.publish, true);
  });

  it('publishes when git fails', () => {
    const decision = run({
      sha: OLD,
      readChannel: () => channelView([update(NEW)]),
      git: {
        knows: () => true,
        isAncestor: () => {
          throw new Error('git failed');
        },
      },
    });

    assert.equal(decision.publish, true);
  });
});
