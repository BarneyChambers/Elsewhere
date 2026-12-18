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

async function run(files) {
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

exports.testArgs = testArgs;
exports.launchReview = launchReview;
exports.reserve = reserve;
if (require.main === module) run(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
