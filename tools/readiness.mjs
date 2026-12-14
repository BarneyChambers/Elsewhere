// Read the reviewed evidence in the release plan. A score is an engineering
// estimate. Rerun the underlying tests when the generator or viewer changes.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const plan = new URL('../docs/Readiness.md', import.meta.url);

export function readiness(markdown, loadProof) {
  const rows = markdown
    .split(/\r?\n/)
    .filter(line => line.startsWith('| '))
    .map(line =>
      line
        .split('|')
        .slice(1, -1)
        .map(cell => cell.trim())
    );
  const targets = rows.filter(([, base, target, max]) => [base, target, max].every(v => /^\d+$/.test(v)));
  const byArea = new Map(
    targets.map(([name, b, t, m]) => [name, { baseline: +b, target: +t, available: +m, earned: 0, possible: 0 }])
  );
  const checks = new Set(),
    open = [];
  for (const section of markdown.split(/^### /m).slice(1)) {
    const name = section.split(/\r?\n/)[0];
    const group = byArea.get(name);
    if (!group) throw new Error('Unknown section ' + name);
    for (const line of section.split(/\r?\n/)) {
      if (!/^\| [a-z]+ \|/.test(line)) continue;
      const [, id, value, proof, description] = line.split('|').map(c => c.trim());
      if (!description || !/^[1-9]$/.test(value) || checks.has(id)) throw new Error('Invalid check ' + id);
      checks.add(id);
      group.possible += Number(value);
      if (proof === 'Open') {
        open.push(id);
        continue;
      }
      const match = proof.match(/^\[Reviewed\]\(([\w./-]+\.md)#([a-z-]+)\)$/);
      if (!match || match[1].includes('..') || match[1].startsWith('/') || match[2] !== id)
        throw new Error('Invalid record ' + id);
      const page = loadProof(match[1]);
      if (!page.split(/\r?\n/).includes('## ' + id)) throw new Error('Missing evidence for ' + id);
      group.earned += Number(value);
    }
  }
  const totals = { baseline: 0, target: 0, available: 0, earned: 0 };
  for (const [name, g] of byArea) {
    if (g.baseline + g.possible !== g.target || g.available < g.target)
      throw new Error('Check the points for ' + name);
    for (const k of Object.keys(totals)) totals[k] += g[k];
  }
  if (totals.baseline !== 62 || totals.target !== 95 || totals.available !== 100 || checks.size !== 27)
    throw new Error('Release rubric changed');
  const score = totals.baseline + totals.earned;
  const ready = score >= totals.target && /^\*\*Status • Cleared for release\*\*$/m.test(markdown);
  return { score, target: totals.target, ready, open, areas: Object.fromEntries(byArea) };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const report = readiness(readFileSync(plan, 'utf8'), path => readFileSync(new URL(path, plan), 'utf8'));
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(
      'Readiness estimate ' +
        report.score +
        '/100 · Target ' +
        report.target +
        ' · ' +
        (report.ready ? 'Cleared' : 'In development')
    );
    console.log('Open checks (' + report.open.length + ') ' + report.open.join(', '));
  }
  if (process.argv.includes('--release') && !report.ready) process.exitCode = 1;
}
