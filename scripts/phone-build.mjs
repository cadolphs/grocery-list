#!/usr/bin/env node
// After an over-the-air update is published: does the phone need a new build
// to receive it? (ADR-018, issue #122.)
//
// An update only reaches a build with the same runtime version. This compares
// the runtime version of the update just published with the one EAS recorded
// for the newest `phone` build. On a difference it starts a `phone` build,
// opens an "install" issue with the build link and closes older ones.
//
// Zero npm dependencies; Node built-ins only. Needs `eas` and `gh` on PATH.
//
// Usage (CI, .github/workflows/publish-update.yml):
//   RUNTIME_VERSION=<of the published update> SHA=<commit> \
//     node scripts/phone-build.mjs [--dry-run]
// `--dry-run` only reads (build list, issue list) and prints the decision.
//
// Exit codes: 0 ok (a build was started or none was needed), 1 a build is
// needed but the brake is on (MAX_BUILDS_PER_DAY), 2 unexpected error.

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const IN_FLIGHT = ['NEW', 'IN_QUEUE', 'IN_PROGRESS'];
const IN_FLIGHT_OR_FINISHED = [...IN_FLIGHT, 'FINISHED'];

// The brake: no more than this many phone builds started in any 24 hours,
// whatever their status. A runtime version that never matches the one EAS
// records would otherwise start a build on every merge.
export const MAX_BUILDS_PER_DAY = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

export const ISSUE_TITLE = 'Install new phone build';
// Install issues are found by this label and title. Every agent-filed issue
// also carries a priority (docs/agents/triage-labels.md).
export const ISSUE_LABEL = 'ready-for-human';
const ISSUE_PRIORITY = 'P2';

const newestFirst = (a, b) => b.createdAt.localeCompare(a.createdAt);

const isInstallIssue = (issue) => issue.title.startsWith(ISSUE_TITLE);

// builds: `eas build:list --json` entries for the `phone` profile.
// openIssues: open issues as { number, title }.
// Returns { action: 'none' | 'build' | 'blocked', reason, supersedes: issue
// numbers }. 'blocked': a build is needed but the brake is on.
export const decide = ({
  runtimeVersion,
  builds,
  openIssues,
  now = new Date(),
}) => {
  if (!runtimeVersion) {
    throw new Error('No runtime version given for this commit.');
  }
  const none = (reason) => ({ action: 'none', reason, supersedes: [] });

  if (!builds.some((build) => build.status === 'FINISHED')) {
    return none(
      'No finished phone build yet. The first phone build is made and installed by hand (docs/deploy.md).',
    );
  }

  // Queued and running builds count, so the next merge does not start a
  // second build. Failed and canceled ones do not, so they are retried.
  const candidates = builds
    .filter((build) => IN_FLIGHT_OR_FINISHED.includes(build.status))
    .sort(newestFirst);

  // EAS may record the runtime version only once the build is under way.
  const [newest] = candidates;
  if (IN_FLIGHT.includes(newest.status) && !newest.runtime?.version) {
    return none(
      `A phone build (${newest.id}) is already on its way; it has no runtime version yet.`,
    );
  }

  const compared = candidates.find((build) => build.runtime?.version);
  if (!compared) {
    throw new Error(
      'No phone build records a runtime version; cannot compare.',
    );
  }
  const newestBuildRuntimeVersion = compared.runtime.version;
  if (newestBuildRuntimeVersion === runtimeVersion) {
    return none(
      `The newest phone build (${compared.id}) has the same runtime version, ${newestBuildRuntimeVersion}.`,
    );
  }
  const difference = `The newest phone build (${compared.id}) has runtime version ${newestBuildRuntimeVersion}; this commit has ${runtimeVersion}.`;

  const startedLastDay = builds.filter(
    (build) => now.getTime() - Date.parse(build.createdAt) < DAY_MS,
  ).length;
  if (startedLastDay >= MAX_BUILDS_PER_DAY) {
    return {
      action: 'blocked',
      reason: [
        difference,
        `But ${startedLastDay} phone builds were already started in the last 24 hours (limit ${MAX_BUILDS_PER_DAY}), so no build was started and no issue opened.`,
        'Likely cause: the runtime version computed in CI never equals the one EAS records for a build, or the builds keep failing.',
        'See docs/deploy.md, "Build brake".',
      ].join(' '),
      supersedes: [],
    };
  }
  return {
    action: 'build',
    reason: difference,
    supersedes: openIssues.filter(isInstallIssue).map((issue) => issue.number),
  };
};

export const buildUrl = (build) =>
  `https://expo.dev/accounts/${build.app.ownerAccount.name}/projects/${build.app.slug}/builds/${build.id}`;

export const installIssue = ({ runtimeVersion, sha, url }) => ({
  title: `${ISSUE_TITLE} (runtime ${runtimeVersion.slice(0, 7)})`,
  labels: [ISSUE_LABEL, ISSUE_PRIORITY],
  body: [
    `Commit ${sha} changed the native layer, so the phone needs a new build before it receives over-the-air updates again. Until then it keeps running the code it has.`,
    '',
    `**Build:** ${url}`,
    '',
    '1. Wait until the build has finished (the page shows the status).',
    '2. Open the link on the phone, download the APK and install it over the existing app.',
    '3. Open the app, close it, open it again. The settings menu should show the SHA of `main`.',
    '4. Close this issue.',
    '',
    `Runtime version: \`${runtimeVersion}\``,
    '',
    'If the build failed or its download link expired (about two weeks), see "Install issue" in docs/deploy.md.',
  ].join('\n'),
});

// Decides, then acts through the injected effects. Order matters: no issue
// without a build link, and the older issue stays open until the new one
// exists. Any effect may throw; nothing after it runs.
export const run = ({
  runtimeVersion,
  sha,
  dryRun = false,
  now,
  listPhoneBuilds,
  listOpenIssues,
  startPhoneBuild,
  openIssue,
  closeIssue,
}) => {
  const decision = decide({
    runtimeVersion,
    builds: listPhoneBuilds(),
    openIssues: listOpenIssues(),
    now,
  });
  if (decision.action !== 'build' || dryRun) return decision;

  const url = buildUrl(startPhoneBuild());
  const issue = openIssue(installIssue({ runtimeVersion, sha, url }));
  for (const number of decision.supersedes) {
    closeIssue({ number, supersededBy: issue });
  }
  return { ...decision, url, issue };
};

const exec = (command, args) =>
  execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

const effects = {
  listPhoneBuilds: () =>
    JSON.parse(
      exec('eas', [
        'build:list',
        ...['--platform', 'android', '--build-profile', 'phone'],
        ...['--limit', '20', '--json', '--non-interactive'],
      ]),
    ),
  startPhoneBuild: () =>
    JSON.parse(
      exec('eas', [
        'build',
        ...['--profile', 'phone', '--platform', 'android'],
        ...['--non-interactive', '--no-wait', '--json'],
      ]),
    )[0],
  listOpenIssues: () =>
    JSON.parse(
      exec('gh', [
        ...['issue', 'list', '--state', 'open', '--label', ISSUE_LABEL],
        ...['--limit', '100', '--json', 'number,title'],
      ]),
    ),
  // `gh issue create` prints the new issue's URL.
  openIssue: ({ title, body, labels }) =>
    Number(
      exec('gh', [
        ...['issue', 'create', '--title', title, '--body', body],
        ...labels.flatMap((label) => ['--label', label]),
      ])
        .trim()
        .split('/')
        .pop(),
    ),
  closeIssue: ({ number, supersededBy }) =>
    exec('gh', [
      ...['issue', 'close', String(number), '--reason', 'not planned'],
      ...['--comment', `Superseded by #${supersededBy}.`],
    ]),
};

const headline = (action, dryRun) => {
  if (action === 'none') return 'not needed';
  if (action === 'blocked') return 'needed but not started (build brake)';
  return dryRun ? 'needed (dry run, nothing started)' : 'started';
};

const report = (result, dryRun) =>
  [
    `**Phone build** ${headline(result.action, dryRun)}. ${result.reason}`,
    ...(result.url
      ? [`Build: ${result.url}`, `Install issue: #${result.issue}`]
      : []),
  ].join('\n');

const main = () => {
  const dryRun = process.argv.includes('--dry-run');
  const result = run({
    runtimeVersion: process.env.RUNTIME_VERSION ?? '',
    sha: process.env.SHA ?? '',
    dryRun,
    ...effects,
  });
  const text = report(result, dryRun);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  }
  if (result.action === 'blocked') process.exitCode = 1;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  }
}
