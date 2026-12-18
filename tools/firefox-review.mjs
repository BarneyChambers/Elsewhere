// Stock Firefox speaks WebDriver BiDi. Use a brand new, offline profile for this
// run. The endpoint must be the one emitted by this headless child on loopback.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { until } from './browser-review.mjs';

function binary() {
  if (process.env.FIREFOX_BINARY) return process.env.FIREFOX_BINARY;
  if (process.platform === 'darwin') return '/Applications/Firefox.app/Contents/MacOS/firefox';
  if (process.platform === 'win32')
    return join(process.env.ProgramFiles, 'Mozilla Firefox', 'firefox.exe');
  return 'firefox';
}

async function preferences(profile, files) {
  const preferences = {
    'browser.shell.checkDefaultBrowser': false,
    'browser.startup.homepage': 'about:blank',
    'browser.startup.page': 0,
    'browser.startup.homepage_override.mstone': 'ignore',
    'browser.startup.firstrunSkipsHomepage': true,
    'browser.aboutwelcome.enabled': false,
    'browser.newtabpage.enabled': false,
    'browser.newtabpage.activity-stream.feeds.telemetry': false,
    'browser.download.dir': files,
    'browser.download.folderList': 2,
    'browser.download.useDownloadDir': true,
    'browser.download.always_ask_before_handling_new_types': false,
    'browser.helperApps.neverAsk.saveToDisk': 'application/json,application/octet-stream',
    'app.update.enabled': false,
    'app.normandy.enabled': false,
    'app.shield.optoutstudies.enabled': false,
    'network.captive-portal-service.enabled': false,
    'network.connectivity-service.enabled': false,
    'network.manage-offline-status': false,
    'network.prefetch-next': false,
    'network.dns.disablePrefetch': true,
    'network.proxy.type': 1,
    'network.proxy.http': '127.0.0.1',
    'network.proxy.http_port': 9,
    'network.proxy.ssl': '127.0.0.1',
    'network.proxy.ssl_port': 9,
    'network.proxy.no_proxies_on': '',
    'datareporting.policy.dataSubmissionEnabled': false,
    'toolkit.telemetry.enabled': false,
    'toolkit.telemetry.unified': false,
  };
  const lines = Object.entries(preferences).map(([k, v]) =>
    'user_pref(' + JSON.stringify(k) + ',' + JSON.stringify(v) + ');'
  );
  await writeFile(join(profile, 'user.js'), lines.join('\n'));
}

async function connect(child) {
  const endpoint = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Firefox did not start WebDriver BiDi')), 20000);
    let buffer = '';
    const read = chunk => {
      buffer = (buffer + chunk).slice(-4096);
      const url = buffer.match(/WebDriver BiDi listening on (ws:\/\/(?:localhost|127\.0\.0\.1):\d+)\s/);
      if (url) {
        clearTimeout(timeout);
        resolve(url[1]);
      }
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.once('error', e => { clearTimeout(timeout); reject(e); });
    child.once('exit', () => { clearTimeout(timeout); reject(Error('Firefox stopped early')); });
  });
  const ws = new WebSocket(endpoint + '/session');
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(Error('Firefox rejected WebDriver BiDi'));
  });
  return ws;
}

function commands(socket, errors, requests) {
  let id = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if ('id' in m) {
      pending.get(m.id)?.(m);
      pending.delete(m.id);
    } else if (m.method === 'network.beforeRequestSent') {
      const url = m.params.request.url;
      if (/^(https?|wss?):/.test(url)) requests.push(url);
    } else if (m.method === 'log.entryAdded' && m.params.level === 'error') {
      errors.push(m.params.text);
    }
  };
  socket.onclose = () => {
    for (const finish of pending.values()) finish({ error: 'Connection closed' });
    pending.clear();
  };
  return (method, params = {}) => new Promise((resolve, reject) => {
    const key = ++id;
    const timeout = setTimeout(() => {
      pending.delete(key);
      reject(Error('Firefox timeout in ' + method));
    }, 30000);
    pending.set(key, response => {
      clearTimeout(timeout);
      if (response.error) reject(Error(method + ': ' + (response.message || response.error)));
      else resolve(response.result);
    });
    socket.send(JSON.stringify({ id: key, method, params }));
  });
}

export async function firefox(out, url, viewport, run) {
  if (!globalThis.WebSocket) throw Error('Use Node 22+ for WebDriver BiDi');
  const dir = await realpath(out);
  const files = await mkdtemp(join(dir, 'downloads-'));
  const profile = await mkdtemp(join(dir, 'firefox-profile-'));
  await preferences(profile, files);
  const child = spawn(binary(), [
    '--no-remote', '--headless', '--profile', profile, '--offline',
    '--remote-debugging-port', '0', 'about:blank?capture=off',
  ], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MOZ_HEADLESS: '1', MOZ_CRASHREPORTER_DISABLE: '1', MOZ_NO_REMOTE: '1' },
  });
  let socket, send;
  const closed = new Promise(resolve => child.once('close', resolve));
  try {
    socket = await connect(child);
    const errors = [], requests = [];
    send = commands(socket, errors, requests);
    const { capabilities } = await send('session.new', { capabilities: {} });
    const [{ context }] = (await send('browsingContext.getTree')).contexts;
    await send('session.subscribe', {
      events: ['network.beforeRequestSent', 'log.entryAdded'], contexts: [context],
    });
    await send('browsingContext.setViewport', { context, viewport });
    await send('browsingContext.navigate', { context, url, wait: 'complete' });
    async function evaluate(fn) {
      const response = await send('script.evaluate', {
        expression: '(' + fn.toString() + ')()', target: { context },
        awaitPromise: true, userActivation: true,
      });
      if (response.type === 'exception') throw Error(response.exceptionDetails.text);
      return response.result.value;
    }
    async function download(fn) {
      await evaluate(fn);
      return until(async () => {
        const names = await readdir(files);
        const name = names.find(n => n.endsWith('.json'));
        if (!name || names.some(n => n.endsWith('.part'))) return;
        const text = await readFile(join(files, name), 'utf8');
        if (text) return text;
      }, 'Firefox JSON download');
    }
    async function screenshot(path) {
      const { data } = await send('browsingContext.captureScreenshot', { context });
      await writeFile(path, Buffer.from(data, 'base64'));
    }
    return await run({ evaluate, download, screenshot, errors, requests, version: capabilities.browserVersion });
  } finally {
    if (send && socket.readyState === WebSocket.OPEN) await send('browser.close').catch(() => {});
    socket?.close();
    if (child.pid) {
      const timeout = setTimeout(() => child.kill(), 5000);
      await closed;
      clearTimeout(timeout);
    }
    const target = await realpath(profile);
    if (dirname(target) === dir && basename(target) === basename(profile))
      await rm(target, { recursive: true, maxRetries: 5 });
  }
}
