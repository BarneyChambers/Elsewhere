import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readiness } from '../tools/readiness.mjs';

const plan = new URL('../docs/Readiness.md', import.meta.url);
const current = readFileSync(plan, 'utf8');
const read = path => readFileSync(new URL(path, plan), 'utf8');

test('the reviewed release plan accounts for every point', () => {
  const report = readiness(current, read);
  assert.equal(report.target, 95);
  assert.ok(current.includes('Reviewed estimate • ' + report.score + ' / 100'));
  assert.ok(report.score >= 62 && report.score <= report.target);
  assert.equal(Object.keys(report.areas).length, 8);
  if (report.open.length) assert.equal(report.ready, false);
});

test('missing evidence, double counting and an open release decision cannot pass', () => {
  const start = current
    .replace(/\[Reviewed\]\([^)]*\)/g, 'Open')
    .replace('Status • Cleared for release', 'Status • In development');
  const sample = start.replace(/\| ([a-z]+) \| (\d+) \| Open/g, '| $1 | $2 | [Reviewed](Results.md#$1)');
  const headings = readiness(start, read)
    .open.map(id => '## ' + id)
    .join('\n');
  assert.equal(readiness(start, read).score, 62);
  assert.throws(() => readiness(sample, () => ''), /Missing evidence/);
  assert.throws(() => readiness(start.replace('| seams |', '| coast |'), read), /Invalid check/);
  assert.throws(() => readiness(start.replace('coast | 2', 'coast | 3'), read), /points/);
  assert.equal(readiness(sample, () => headings).score, 95);
  assert.equal(readiness(sample, () => headings).ready, false);
  assert.equal(
    readiness(sample.replace('Status • In development', 'Status • Cleared for release'), () => headings).ready,
    true
  );
});
