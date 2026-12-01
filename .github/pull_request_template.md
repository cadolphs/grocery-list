## Summary

<!--
One sentence: what the PR does and why, with the issue link (`Closes #n`).
Then the smallest view that makes the key point clear: pseudocode, call tree,
component tree, file tree, diff sketch or mermaid (the `pr` skill shows each).
-->

## Evidence

<!--
Before and after: a screenshot or --record video for UI changes, otherwise the
test or command output that failed before and passes now. `Touches: Screens`
fails CI without an image or video link, or a `No screenshot: <reason>` line.
Hosting: see the control-grocery-list skill.
Commands run and their results: `npm run verify`, then control CLI proof, e.g.
`npm run control -- browse --path / --click settings-button --contains "Section Order" --record`
or `npm run control -- execute --code-file <fixture.mjs>`. What data you used.
Why any test expectation changed. What you could not verify.
Review counts: `pr-review: N passes` / `Claude review: N rounds` (caps in .github/ship-pr.json).
-->

## Merge Danger

Door: <!-- two-way | one-way (data, Firestore schema/rules, auth, security, store release) -->
Blast radius: <!-- one word or phrase for what a bad merge breaks, then the ramifications if they are not obvious -->
Risk: <!-- low | medium | high (see AGENTS.md risk tiers) -->
Touches: <!-- primitive or area from docs/primitives.md --> (<!-- composes | extends | adds -->)

## Housekeeping

Cleanup: <!-- none | needed (#issue) | done -->
Friction: <!-- #issue filed | none (add the `friction-skipped` label) -->
