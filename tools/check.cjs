// Loopback leases span clones and worktrees. The OS releases them on exit.
const { createServer } = require('node:net');
const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { setTimeout: delay } = require('node:timers/promises');

function reserve(port, label) {
  return new Promise((resolve, reject) => {
    const server = createServer(socket => socket.destroy());
    server.once('error', error => {
      if (error.code === 'EADDRINUSE') error.message = 'Elsewhere ' + label + ' busy on ' + port + '. Retry after it finishes.';
      reject(error);
    });
    server.listen({ host: '127.0.0.1', port, exclusive: true }, () => resolve(server));
  });
}

async function launchReview(chromium, options, port = 43891) {
  const lease = await reserve(port, 'browser review');
  try {
    const browser = await chromium.launch(options);
    browser.once('disconnected', () => lease.close());
    lease.unref();
    return browser;
  } catch (error) {
    lease.close();
    throw error;
  }
}

function testArgs(files, game) {
  const paths = files.map(file => file.replaceAll('\\', '/').replace(/^\.\//, ''));
  for (const file of paths) {
    if (!/^tests\/[\w.-]+\.test\.m?js$/.test(file) || !existsSync(file))
      throw Error('Expected an existing test file under tests/, got ' + file);
  }
  if (!paths.length && game) paths.push('tests/*.test.mjs');
  return ['--test', '--test-concurrency=2', ...new Set(paths)];
}

// Restrict this runner before spawning Node. Windows children inherit affinity.
// Never widen an existing processor mask or change a persistent OS setting.
function background() {
  const os = require('node:os');
  try {
    os.setPriority(Math.max(os.getPriority(), os.constants.priority.PRIORITY_BELOW_NORMAL));
    if (process.platform === 'win32' && os.availableParallelism() > 6) {
      const script = [
        '$ErrorActionPreference = "Stop"',
        '$p = Get-Process -Id ' + process.pid,
        '$mask = $p.ProcessorAffinity.ToInt64()',
        '$subset = 0L',
        'for ($i = 0; $i -lt 6 -and $mask -ne 0; $i++) {',
        '  $bit = $mask -band (-$mask)',
        '  $subset = $subset -bor $bit',
        '  $mask = $mask -bxor $bit',
        '}',
        'if ($subset) { $p.ProcessorAffinity = [IntPtr]$subset }'
      ].join('\n');
      require('node:child_process').execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
        { windowsHide: true, timeout: 5000 });
    }
  } catch (error) {
    console.warn('Could not lower test CPU usage. Worker limits still apply.', error.message);
  }
}

// This is an iteration aid. CI always uses Node's full discovery, including
// indirect imports, generated consumers and dynamically loaded modules.
function focusedFiles({ repo, files, trails }, paths, read = require('node:fs').readFileSync) {
  const { posix } = require('node:path');
  if (!paths.length) throw Error('No changed paths. Supply source paths or explicit test files.');
  const wanted = new Set(paths.map(file => posix.normalize(file.replaceAll('\\', '/'))));
  const matched = new Set();
  const tests = new Set(files.map(f => f.path).filter(path => /^tests\/[\w.-]+\.test\.m?js$/.test(path)));
  const picks = new Set();
  function include(source, test) {
    if (!wanted.has(source) || !tests.has(test)) return;
    matched.add(source);
    picks.add(test);
  }
  for (const test of tests) {
    include(test, test);
    // Accept static imports, dynamic imports and literal paths used by
    // readFile/URL fixtures. A stray literal can only add an extra test.
    const text = read(test, 'utf8');
    for (const [, spec] of text.matchAll(/['"]((?:\.\.?\/|src\/|tests\/|tools\/|docs\/|Elsewhere\/)[\w./-]+)['"]/g)) {
      include(spec.startsWith('.') ? posix.join('tests', spec) : spec, test);
    }
  }
  const prefix = repo + '/';
  for (const { steps } of trails) {
    const local = steps.filter(id => id?.startsWith(prefix)).map(id => id.slice(prefix.length));
    for (const id of steps) {
      const path = id?.startsWith(prefix) ? id.slice(prefix.length)
        : repo === 'game' && id?.startsWith('atlas/') ? 'Elsewhere/' + id.slice(6) : null;
      if (wanted.has(path)) for (const test of local) include(path, test);
    }
  }
  const unknown = [...wanted].filter(path => !matched.has(path));
  if (unknown.length) throw Error('No focused tests for ' + unknown.join(', ') + '. Choose explicit test files or run the full suite.');
  return [...picks].sort();
}

function changedPaths() {
  const list = (...args) => require('node:child_process').execFileSync('git', args,
    { encoding: 'utf8', windowsHide: true }).split('\0').filter(Boolean);
  return [...list('diff', '--name-only', '--no-renames', '-z', 'HEAD'),
    ...list('ls-files', '-z', '--others', '--exclude-standard')];
}

async function run(files) {
  if (files[0] === '--focus' || files[0] === '--list') {
    const [mode, ...paths] = files;
    const { scanMap } = await import('./codemap.mjs');
    files = focusedFiles(scanMap(process.cwd()), paths.length ? paths : changedPaths());
    console.error('Focused selection (' + files.length + ' files, direct references and mapped routes only)');
    if (mode === '--list') return console.log(files.join('\n'));
    console.error(files.join('\n'));
  }
  const game = require(process.cwd() + '/package.json').name === 'elsewhere-3d';
  const args = testArgs(files, game);
  const focused = files.length > 0 && files.length <= 12;
  const port = focused ? 43892 : 43893;
  const label = focused ? 'focused tests' : 'full suite';
  let lease;
  for (let attempt = 0; !lease; attempt++) {
    try {
      lease = await reserve(port, label);
    } catch (error) {
      if (error.code !== 'EADDRINUSE' || attempt >= 60) throw error;
      if (!attempt) console.error(error.message + ' Waiting up to 60 seconds.');
      await delay(1000);
    }
  }
  try {
    console.error(label + ' · 2 workers · ' + (game ? 'game' : 'atlas'));
    background()
    const child = spawn(process.execPath, args, { stdio: 'inherit' });
    const stop = () => child.kill();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    process.exitCode = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', code => resolve(code ?? 1));
    });
  } finally {
    lease.close();
  }
}

exports.focusedFiles = focusedFiles;
exports.testArgs = testArgs;
exports.launchReview = launchReview;
exports.reserve = reserve;
if (require.main === module) run(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
