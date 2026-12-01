import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  checkPrBody,
  fieldOnlyHeadings,
  templateFields,
  templateHeadings,
} from './check-pr-body.mjs';

const template = readFileSync(
  new URL('../.github/pull_request_template.md', import.meta.url),
  'utf8',
);

const GOOD = `## Summary

Does a thing, because.

## Evidence

verify green.

## Merge Danger

Door: two-way
Blast radius: CI
Risk: medium (new dep)
Touches: CI gate (adds)

## Housekeeping

Cleanup: none
Friction: #61
`;

describe('template parsing', () => {
  it('reads headings and fields from the real template', () => {
    assert.deepEqual(templateHeadings(template), [
      'Summary',
      'Evidence',
      'Merge Danger',
      'Housekeeping',
    ]);
    assert.deepEqual(templateFields(template), [
      'Door',
      'Blast radius',
      'Risk',
      'Touches',
      'Cleanup',
      'Friction',
    ]);
  });

  it('finds the sections that hold only fields', () => {
    assert.deepEqual(fieldOnlyHeadings(template), [
      'Merge Danger',
      'Housekeeping',
    ]);
  });
});

describe('checkPrBody', () => {
  it('accepts a filled-in body', () => {
    assert.deepEqual(checkPrBody({ template, body: GOOD }), {
      ok: true,
      problems: [],
    });
  });

  it('rejects the untouched template', () => {
    const result = checkPrBody({ template, body: template });
    assert.equal(result.ok, false);
    assert.ok(result.problems.length >= 7);
  });

  it('rejects a body with its own headings instead of the template', () => {
    const result = checkPrBody({
      template,
      body: '## What\n\nstuff\n\n## Evidence\n\nok\n\nRisk: low',
    });
    assert.equal(result.ok, false);
    assert.ok(result.problems.includes('missing section "## Summary"'));
    assert.ok(result.problems.includes('missing section "## Merge Danger"'));
  });

  it('rejects an empty body and undefined', () => {
    assert.equal(checkPrBody({ template, body: '' }).ok, false);
    assert.equal(checkPrBody({ template, body: undefined }).ok, false);
  });

  it('rejects an empty section even when other sections are filled', () => {
    const result = checkPrBody({
      template,
      body: GOOD.replace('verify green.', ''),
    });
    assert.deepEqual(result.problems, ['section "## Evidence" is empty']);
  });

  it('counts a prose line that looks like a field as content', () => {
    const body = GOOD.replace('verify green.', 'Before: 3 failing\nAfter: 0');
    assert.equal(checkPrBody({ template, body }).ok, true);
  });

  it('accepts a field-only section without prose, but checks its fields', () => {
    const result = checkPrBody({
      template,
      body: GOOD.replace('Blast radius: CI', 'Blast radius:'),
    });
    assert.deepEqual(result.problems, [
      'field "Blast radius:" is missing or unfilled',
    ]);
  });

  it('rejects a field value outside the template options', () => {
    const result = checkPrBody({
      template,
      body: GOOD.replace('Door: two-way', 'Door: maybe'),
    });
    assert.equal(result.ok, false);
    assert.match(result.problems[0], /Door: maybe/);
  });

  it('requires the friction-skipped label for Friction: none', () => {
    const body = GOOD.replace('Friction: #61', 'Friction: none');
    assert.equal(checkPrBody({ template, body }).ok, false);
    assert.equal(
      checkPrBody({ template, body, labels: ['friction-skipped'] }).ok,
      true,
    );
  });

  it('requires an issue number when Cleanup is needed', () => {
    const body = GOOD.replace('Cleanup: none', 'Cleanup: needed');
    assert.equal(checkPrBody({ template, body }).ok, false);
    assert.equal(
      checkPrBody({ template, body: body.replace('needed', 'needed (#12)') })
        .ok,
      true,
    );
  });

  describe('a PR that touches Screens', () => {
    const screens = GOOD.replace(
      'Touches: CI gate (adds)',
      'Touches: Screens: Store rows (extends)',
    );
    const withEvidence = (evidence) =>
      screens.replace('verify green.', `verify green.\n\n${evidence}`);

    it('rejects Evidence with no screenshot or video', () => {
      const result = checkPrBody({ template, body: screens });
      assert.equal(result.ok, false);
      assert.match(result.problems[0], /screenshot/);
    });

    it('accepts a markdown image, an <img> tag or a video link', () => {
      for (const evidence of [
        '![Store after](https://github.com/o/r/blob/pr-assets/pr-1/after.png?raw=true)',
        '<img src="https://example.com/after.png" width="300">',
        '[recording](https://github.com/o/r/blob/pr-assets/pr-1/flow.webm?raw=true)',
      ])
        assert.deepEqual(
          checkPrBody({ template, body: withEvidence(evidence) }).problems,
          [],
          evidence,
        );
    });

    it('does not count a file name mentioned in prose', () => {
      const body = withEvidence('Updated icon.png and see flow.mov.');
      assert.equal(checkPrBody({ template, body }).ok, false);
    });

    it('accepts a stated reason in place of the screenshot', () => {
      const body = withEvidence('No screenshot: only a testID changed.');
      assert.equal(checkPrBody({ template, body }).ok, true);
    });

    it('does not count an image inside an HTML comment', () => {
      const body = withEvidence('<!-- ![x](https://e.com/a.png) -->');
      assert.equal(checkPrBody({ template, body }).ok, false);
    });

    it('leaves PRs that touch other areas alone', () => {
      assert.equal(checkPrBody({ template, body: GOOD }).ok, true);
    });
  });

  it('does not count text inside HTML comments as content', () => {
    const body = GOOD.replace('verify green.', '<!-- verify green. -->');
    assert.equal(checkPrBody({ template, body }).ok, false);
  });

  it('strips nested comment openers completely', () => {
    const body = GOOD.replace('verify green.', '<!<!-- x -->-- hidden -->');
    assert.deepEqual(checkPrBody({ template, body }).problems, [
      'section "## Evidence" is empty',
    ]);
  });
});
