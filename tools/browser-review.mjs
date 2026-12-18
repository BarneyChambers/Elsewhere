import { launchReview } from './check.cjs';
// Optional local browser checks. Keep Playwright outside the standalone build.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { revision, sha256 } from './artifact.mjs';
import { GENERATOR_ID } from '../src/revision.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const artifact = join(root, 'Elsewhere.html');

export function localView(camera = {}) {
  const url = pathToFileURL(artifact);
  url.searchParams.set('capture', 'off');
  url.hash = new URLSearchParams({ seed: 'Halcyon', x: 0, y: -165, z: 15.65, ...camera });
  return url.href;
}

export async function evidence(name) {
  const bytes = await readFile(artifact);
  const parent = join(root, 'dist', 'review');
  await mkdir(parent, { recursive: true });
  const out = await mkdtemp(join(parent, name + '-'));
  const identity = {
    revision: revision(root),
    generator: GENERATOR_ID,
    sha256: sha256(bytes),
    started: new Date().toISOString(),
    node: process.version,
    platform: process.platform + '/' + process.arch,
  };
  async function record(results) {
    const data = { ...identity, results };
    await writeFile(join(out, 'report.json'), JSON.stringify(data, null, 2) + '\n');
    console.log(out, JSON.stringify(data, null, 2));
  }
  return { out, record };
}

export async function until(test, label, timeout = 60000) {
  const limit = performance.now() + timeout;
  while (performance.now() < limit) {
    const result = await test();
    if (result) return result;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + label);
}

export async function chrome(run) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await launchReview(chromium, {
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    headless: true,
  });
  try {
    return await run(browser);
  } finally {
    await browser.close();
  }
}

export async function offlinePage(browser, viewport, options = {}) {
  const page = await browser.newPage({
    ...options, viewport, offline: true, acceptDownloads: true, serviceWorkers: 'block',
  });
  const errors = [];
  const requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.context().on('request', request => {
    if (/^(https?|wss?):/.test(request.url())) requests.push(request.url());
  });
  page.on('websocket', socket => requests.push(socket.url()));
  return { page, errors, requests };
}

export function checkOffline({ errors, requests }) {
  assert.deepEqual(requests, [], 'The viewer requested a network resource');
  assert.deepEqual(errors, [], 'The viewer logged an error');
}
