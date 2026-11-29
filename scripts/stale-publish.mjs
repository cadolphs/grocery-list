#!/usr/bin/env node
// Before an over-the-air update is published: is this commit older than the
// one the phone already gets? (ADR-018.)
//
// Publish runs execute in the order CI finishes, and an old run can be
// re-run, so an older commit can come after a newer one. Publishing it would
// put the phone back on older code. `eas update` is given the full commit
// SHA as the update message (.github/workflows/publish-update.yml), so the
// newest update on the channel says which commit is out.
//
// The publish is skipped only when that commit is a strict descendant of
// this run's commit. Whenever that cannot be shown (channel unreadable, no
// SHA in the message, SHA unknown to git, git error), it publishes.
//
// Zero npm dependencies; Node built-ins only. Needs `eas` and `git` on PATH
// and a checkout with full history.
//
// Usage (CI): SHA=<commit of this run> node scripts/stale-publish.mjs
// Writes `publish=true|false` to $GITHUB_OUTPUT and, on a skip, one line to
// the step summary.
//
// Exit codes: 0 decided (either way), 2 no SHA given.

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const CHANNEL = 'main';
const FULL_SHA = /^[0-9a-f]{40}$/;

const short = (sha) => sha.slice(0, 7);

// channelView: the parsed output of `eas channel:view <channel> --json`:
// { currentPage: { updateBranches: [{ updateGroups: [[update, ...], ...] }] } }
// where an update has `message` and `createdAt`. Returns the commit SHA in
// the newest update's message, or null.
export const newestPublishedSha = (channelView) => {
  const branches = channelView?.currentPage?.updateBranches;
  if (!Array.isArray(branches)) return null;
  const [newest] = branches
    .flatMap((branch) => branch?.updateGroups ?? [])
    .flat()
    .filter((update) => typeof update?.createdAt === 'string')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const message = newest?.message?.trim() ?? '';
  return FULL_SHA.test(message) ? message : null;
};

// git: { knows(sha), isAncestor(ancestor, descendant) }.
// Returns { publish: boolean, compared: boolean, reason }. `compared` is false
// when the order of the two commits could not be established, so the publish
// went ahead unchecked; the caller warns, because a check that never compares
// (say, after a change in the `eas` output) would otherwise stay green and
// silent.
export const decide = ({ sha, publishedSha, git }) => {
  if (!sha) {
    throw new Error('No commit SHA given for this run.');
  }
  const publish = (reason) => ({ publish: true, compared: true, reason });
  const publishUnchecked = (reason) => ({
    publish: true,
    compared: false,
    reason,
  });

  if (!publishedSha) {
    return publishUnchecked(
      `The newest update on channel ${CHANNEL} names no commit, or could not be read.`,
    );
  }
  if (publishedSha === sha) {
    return publish(
      `Channel ${CHANNEL} already has ${short(sha)}; publishing it again.`,
    );
  }
  if (!git.knows(publishedSha)) {
    return publishUnchecked(
      `Channel ${CHANNEL} has ${short(publishedSha)}, a commit git does not know.`,
    );
  }
  if (git.isAncestor(sha, publishedSha)) {
    return {
      publish: false,
      compared: true,
      reason: `Channel ${CHANNEL} already has ${short(publishedSha)}, a newer commit than ${short(sha)}.`,
    };
  }
  return publish(
    `Channel ${CHANNEL} has ${short(publishedSha)}, which is not newer than ${short(sha)}.`,
  );
};

// Any failure to read or compare means: publish.
export const run = ({ sha, readChannel, git }) => {
  if (!sha) return decide({ sha });
  try {
    return decide({
      sha,
      publishedSha: newestPublishedSha(readChannel()),
      git,
    });
  } catch (error) {
    return {
      publish: true,
      compared: false,
      reason: `Could not compare with channel ${CHANNEL}: ${error instanceof Error ? error.message : error}`,
    };
  }
};

const succeeds = (command, args) => {
  try {
    execFileSync(command, args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

const effects = {
  readChannel: () =>
    JSON.parse(
      execFileSync(
        'eas',
        ['channel:view', CHANNEL, '--json', '--non-interactive'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
      ),
    ),
  git: {
    knows: (sha) => succeeds('git', ['cat-file', '-e', `${sha}^{commit}`]),
    // Exit 0: is an ancestor. 1: is not. Anything else is an error.
    isAncestor: (ancestor, descendant) => {
      try {
        execFileSync(
          'git',
          ['merge-base', '--is-ancestor', ancestor, descendant],
          { stdio: 'ignore' },
        );
        return true;
      } catch (error) {
        if (error.status === 1) return false;
        throw error;
      }
    },
  },
};

const main = () => {
  const sha = process.env.SHA ?? '';
  const result = run({ sha, ...effects });
  console.log(
    `${result.publish ? 'Publishing' : 'Not publishing'} ${short(sha)}. ${result.reason}`,
  );
  // Expected once, before the first update exists; repeated, it means the
  // check has stopped working (docs/deploy.md).
  if (!result.compared) {
    console.log(
      `::warning title=Stale-publish check did not compare::${result.reason}`,
    );
  }
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `publish=${result.publish}\n`);
  }
  if (!result.publish && process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `**Over-the-air update** not published for \`${short(sha)}\`: ${result.reason} Nothing to do.\n`,
    );
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  }
}
