---
name: ship-pr
description:
  Shepherd a pull request to merged or parked. Use when a PR is ready to
  finish, and for every change once it is on a branch.
---

# Ship PR

1. Work on a branch, never `main` (ADR-010). Write the PR body with the `pr`
   skill (`mattpocock-skills:pr`) in the shape of
   `.github/pull_request_template.md`: the skill's three sections, plus the
   repo's `Risk:` (tiers in `AGENTS.md`), `Touches:`, `Cleanup:` and
   `Friction:` lines. See [PR bodies and review](../../../docs/agents/pr-and-review.md).
2. After `npm run verify` is green and before marking the PR ready, run the
   [pr-review subagent](../../agents/pr-review.md) on `git diff main...HEAD`
   (skip for docs-only or generated-file changes). Fix each finding, or answer
   it in the PR body. Re-run it after fixes, at most `maxLocalReviewPasses`
   (2, `.github/ship-pr.json`) passes in all; a finding still open after the
   last pass parks the PR as in step 5. Write `pr-review: N passes` under
   **Evidence**. The Claude review workflow is disabled for now (#89), so
   this pass is the only review before the maintainer. When it is enabled
   again: drafts get no Claude review, so mark the PR ready once, when the
   pass is done, since the Claude review then runs on every push.
3. Run `npx kcd-skills@latest autopilot ship-pr <pr-number> --risk <tier> --json`
   (reads state with `gh`; config in `.github/ship-pr.json`).
4. Do the one action it returns: fix CI, address review threads (fix, or reply
   with why), resolve conflicts, mark ready, merge, or wait. Any changed test
   expectation needs a reason in the PR body.
5. Repeat step 3 until it says `merge`, `parked`, or `done`. Add `--merge` only
   for **low** risk. While the Claude review workflow is disabled (#89),
   `reviewers` in `.github/ship-pr.json` is empty and no review rounds happen.
   When enabled, that workflow (`github-actions[bot]`, matched by its check
   name, `Claude review`) is the reviewer on every tier: the autopilot waits
   for it, then asks you to fix or answer each thread. Count rounds: one `address-review`
   or `fix-ci` action followed by a push that triggers a new review is a
   round, fixed or disagreed alike. The autopilot does not count yet (#78),
   so you do. At `maxReviewRounds` (3) rounds, or the step 2 pass cap: stop
   pushing, post one PR comment listing each unresolved thread with your
   position (fixed / disagrees and why / unsure), add the `needs-decision`
   label, and treat the PR as `parked` for the maintainer, whatever the tier.
   Write `Claude review: N rounds` under **Evidence**. Otherwise medium and
   high end in `park` (human approval): request the maintainer's review and
   stop; they merge.
6. Before asking for merge, prove the change with the
   [control CLI](../control-grocery-list/SKILL.md) and cite the commands under
   **Evidence**. After merge the deploy check waits for
   `npm run control -- health --sha <merge-sha>`.
7. File leftover friction ([friction-log](../friction-log/SKILL.md)) and
   `Cleanup:` issues, each with a `P0`-`P3` label and `needs-decision` when it
   needs the maintainer. If nothing was worth filing, add the
   `friction-skipped` label to the PR. Do one or the other on every PR, and
   fill the template's `Friction:` line to match. Anything you worked around
   to get proof (a missing browser, missing credentials, a blocked host) is
   friction: file it, do not only mention it under **Evidence**.
8. Summarize in the PR (final comment): what shipped, risk, links, what is
   left.

Steps 7 and 8 apply in every environment, including cloud sessions and PRs
that end parked for the maintainer.
