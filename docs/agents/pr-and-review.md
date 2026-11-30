# PR bodies and review

How the mattpocock `pr` and `code-review` skills fit this repo's ship loop ([ship-pr skill](../../.claude/skills/ship-pr/SKILL.md)). The `pr` skill decides what a PR body says and shows; ship-pr only runs the process around it.

## PR body

Write every PR body with the `pr` skill. [`.github/pull_request_template.md`](../../.github/pull_request_template.md) is that skill's Summary / Evidence / Merge Danger body with the lines this repo's gates need added. Pass it with `gh pr create --body-file`. The `PR hygiene` check (`scripts/check-pr-body.mjs`) reads the headings and field names from the template and fails a body that lacks one.

Where the template differs from the skill's own:

| Template | Difference from the `pr` skill | Why |
| --- | --- | --- |
| **Summary** | Opens with one sentence on what and why, with the issue link | The skill has no "why" section; the review's spec source is this sentence |
| **Evidence** | Also lists `npm run verify`, the control CLI commands, and the review counts | The ship loop's proof (ship-pr steps 2 and 6) |
| `Door:`, `Blast radius:` | Plain `Name: value` lines, not bold | The check finds fields by that shape |
| `Risk:`, `Touches:` | Added under **Merge Danger** | `Risk:` gates who merges (`AGENTS.md`, `scripts/check-risk-tier.mjs`) |
| **Housekeeping** (`Cleanup:`, `Friction:`) | Added section | ship-pr step 7 |

## Review

The gate is the [pr-review subagent](../../.claude/agents/pr-review.md), run by ship-pr step 2. Its passes count toward `maxLocalReviewPasses`.

The `code-review` skill is an optional extra pass when the maintainer asks for one; it does not replace pr-review. When running it:

- **Spec source**: the first sentence of the PR's **Summary**, then the linked issue, then the planning board item (`npm run board`). Specs live on the board, not under `docs/`.
- **Standards sources**: `AGENTS.md`, `docs/adrs/README.md` (the "no" table), `docs/primitives.md`, and `CLAUDE.md`.
- **Smell baseline**: the code is functional with no classes ([ADR-009](../adrs/ADR-009-no-classes-fp-only.md)). Turn class-shaped fixes into their functional form: Repeated Switches → one lookup map or discriminated-union handler both sites share; Feature Envy → move the function into the module that owns the data; Refused Bequest → does not apply.
