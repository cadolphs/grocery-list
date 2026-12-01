#!/usr/bin/env node
// Fail a PR whose body does not follow .github/pull_request_template.md.
// The required headings and field names are read from the template itself,
// so this check cannot drift from it. Risk tier correctness is checked
// separately (check-risk-tier.mjs); here Risk only has to be filled in.
//
// Zero npm dependencies; Node built-ins only.
//
// Usage (CI):
//   PR_BODY="$body" PR_LABELS='["friction-skipped"]' node scripts/check-pr-body.mjs
//
// Exit codes: 0 ok, 1 body does not follow the template, 2 unexpected error.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TEMPLATE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '.github',
  'pull_request_template.md',
);

// Removes every `<!-- ... -->` span (an unterminated opener drops the rest).
// Plain scanning instead of a regex replace: nothing is left to re-combine
// into a new opener, and static analysis has no sanitizer pattern to flag.
const stripComments = (text) => {
  const start = text.indexOf('<!--');
  if (start === -1) return text;
  const end = text.indexOf('-->', start + 4);
  const joined = text.slice(0, start) + (end === -1 ? '' : text.slice(end + 3));
  return stripComments(joined); // joining can form a new opener; length shrinks, so this ends
};

// `## Heading` lines of the template, in order.
export const templateHeadings = (template) =>
  [...stripComments(template).matchAll(/^##\s+(.+?)\s*$/gm)].map((m) => m[1]);

// `Name: <!-- hint -->` lines of the template (comment kept in the raw text).
// A name may be more than one word (`Blast radius`).
export const templateFields = (template) =>
  [...template.matchAll(/^([A-Z][A-Za-z ]*):[ \t]*<!--/gm)].map((m) => m[1]);

// The part of `text` under `## heading`, up to the next `## ` heading, without
// the heading line itself. Null when the heading is absent.
const rawSection = (text, heading) => {
  const part = text
    .split(/^##\s+/m)
    .slice(1)
    .find((p) => p.split('\n')[0].trim() === heading);
  return part === undefined ? null : part.split('\n').slice(1).join('\n');
};

// Headings whose template section holds only field lines (Merge Danger,
// Housekeeping). The field checks cover them, so they need no prose.
export const fieldOnlyHeadings = (template) =>
  templateHeadings(template).filter(
    (heading) => templateFields(rawSection(template, heading) ?? '').length > 0,
  );

// Free text under `## heading`, comments removed. The template's field lines
// (`Door: two-way`) are not prose. Only those names are dropped, so a line
// like `Before: 3 failing` still counts.
const sectionText = (body, heading, fields) => {
  const section = rawSection(stripComments(body), heading);
  return section === null
    ? null
    : section
        .split('\n')
        .filter((line) => !fields.some((name) => line.startsWith(`${name}:`)))
        .join('\n');
};

const fieldValue = (body, name) => {
  const match = new RegExp(`^${name}:[ \\t]*(.*)$`, 'm').exec(
    stripComments(body),
  );
  return match ? match[1].trim() : null;
};

// Allowed shapes for fields whose template hint lists the options. Fields
// not listed here only have to be non-empty.
const FIELD_PATTERNS = {
  Door: /^(two-way|one-way)\b/i,
  Cleanup: /^(none|needed\b.*#\d+|done)\b/i,
  Friction: /^(#\d+|none)\b/i,
  Risk: /^(low|medium|high)\b/i,
};

// A screen change proves itself with a picture (#136 shipped without one).
// Comments are already stripped, so a commented-out image does not count.
const MEDIA_LINK =
  /!\[[^\]]*\]\([^)]+\)|<img\s|<video\s|https?:\/\/[^\s)]+\.(png|jpe?g|gif|webp|webm|mp4|mov)\b/i;
const showsUi = (evidence) =>
  MEDIA_LINK.test(evidence) || /^\s*No screenshot:\s*\S/im.test(evidence);

export const checkPrBody = ({ template, body, labels = [] }) => {
  const problems = [];
  const text = body ?? '';
  const fields = templateFields(template);
  const fieldOnly = fieldOnlyHeadings(template);

  for (const heading of templateHeadings(template)) {
    const content = sectionText(text, heading, fields);
    if (content === null) problems.push(`missing section "## ${heading}"`);
    else if (!fieldOnly.includes(heading) && content.trim() === '')
      problems.push(`section "## ${heading}" is empty`);
  }

  for (const name of fields) {
    const value = fieldValue(text, name);
    if (value === null || value === '') {
      problems.push(`field "${name}:" is missing or unfilled`);
      continue;
    }
    const pattern = FIELD_PATTERNS[name];
    if (pattern && !pattern.test(value))
      problems.push(
        `field "${name}: ${value}" does not match the template's options`,
      );
  }

  const friction = fieldValue(text, 'Friction');
  if (/^none\b/i.test(friction ?? '') && !labels.includes('friction-skipped'))
    problems.push(
      'Friction: none needs the `friction-skipped` label (or file the friction issue and write its number)',
    );

  const evidence = sectionText(text, 'Evidence', fields) ?? '';
  if (
    /^Screens\b/i.test(fieldValue(text, 'Touches') ?? '') &&
    !showsUi(evidence)
  )
    problems.push(
      'Touches: Screens needs a before/after screenshot or video in Evidence (or a "No screenshot: <reason>" line)',
    );

  return { ok: problems.length === 0, problems };
};

const main = () => {
  const result = checkPrBody({
    template: readFileSync(TEMPLATE, 'utf8'),
    body: process.env.PR_BODY,
    labels: JSON.parse(process.env.PR_LABELS ?? '[]'),
  });
  if (result.ok) {
    console.log('OK: PR body follows .github/pull_request_template.md');
    process.exit(0);
  }
  console.error('PR body does not follow .github/pull_request_template.md:');
  for (const problem of result.problems) console.error(`  - ${problem}`);
  process.exit(1);
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (err) {
    console.error('check-pr-body: unexpected error');
    console.error(err);
    process.exit(2);
  }
}
