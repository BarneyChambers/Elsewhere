// Run all non-visual checks against the current engine. Store summaries plus
// reproducible witnesses. The constituent tools can emit every row as JSON.
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { surveyPlan, continuityAt, stats } from './continuity-audit.mjs';
import { pinnedSites, drawSites, totals } from './settlement-audit.mjs';

function siteSummary(rows) {
  const metrics = totals(rows);
  for (const [k, v] of Object.entries(metrics)) {
    const examples = rows.filter(r => r.checks[k]?.example);
    // Try different contexts before adding a second of the same kind.
    const first = [...new Set(examples.map(r => r.category))].map(category =>
      examples.find(r => r.category === category)
    );
    v.examples = [...new Set([...first, ...examples])].slice(0, 5).map(r => ({
      seed: r.seed,
      category: r.category,
      ...r.checks[k].example
    }));
  }
  return { seeds: new Set(rows.map(r => r.seed)).size, sites: rows.length, metrics };
}

export function scorecard(revision, round, continuity, fixed, rotating) {
  if (!/^[0-9a-f]{40}$/.test(revision) || !Number.isSafeInteger(round) || round < 1)
    throw Error('Invalid checkpoint');
  if (continuity.filter(r => r.source === 'review').length !== 10 || fixed.length !== 119 || !rotating.length)
    throw Error('Incomplete survey');
  const conflicts = [];
  for (const r of continuity)
    for (const kind of ['pan', 'zoom']) {
      if (!r[kind].misses.length) continue;
      const { source, label, seed, z } = r;
      conflicts.push({ source, label, seed, z, kind, count: r[kind].misses.length, example: r[kind].misses[0] });
    }
  return {
    revision,
    round,
    continuity: stats(continuity),
    conflicts,
    fixed: siteSummary(fixed),
    rotating: siteSummary(rotating)
  };
}

function currentRevision() {
  const cwd = fileURLToPath(new URL('../', import.meta.url));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  if (git('status', '--porcelain', '--', 'src', 'vendor'))
    throw Error('Save the generator changes in Git before recording a snapshot.');
  return git('rev-parse', 'HEAD');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [input, save] = process.argv.slice(2);
  if (
    !/^\d+$/.test(input) ||
    +input < 1 ||
    +input > 9999 ||
    process.argv.length > 4 ||
    (save && save !== '--save')
  )
    throw Error('Use node tools/review-checks.mjs ROUND [--save]');
  const round = Number(input);
  const output = new URL('../docs/reviews/' + String(round).padStart(2, '0') + '/checks.json', import.meta.url);
  if (save && existsSync(output))
    throw Error('This round already has a saved result. Use a new review or omit --save.');
  const revision = save ? currentRevision() : '0'.repeat(40);
  const plan = surveyPlan(round, 30, true);
  const all = plan.map((p, i) => {
    if (i % 10 === 0) console.error('Continuity', i + 1, 'of', plan.length);
    return continuityAt(p);
  });
  console.error('Revisiting the 119 fixed sites');
  const fixed = pinnedSites();
  console.error('Sampling new settlements on 20 additional seeds');
  const other = Array.from({ length: 20 }, (_, i) => drawSites(i, round)).flat();
  const summary = scorecard(revision, round, all, fixed, other);
  if (save) {
    if (currentRevision() !== revision)
      throw Error('The build changed during the survey. Run again on a fixed revision.');
    writeFileSync(output, JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
    console.error('Saved', fileURLToPath(output));
  } else delete summary.revision;
  console.log(JSON.stringify(summary));
}
