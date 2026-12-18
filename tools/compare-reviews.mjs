import { launchReview } from './check.cjs';
// Compare offline screenshots from tools/review.mjs at identical coordinates.
// The browser only decodes the local PNGs. No web page or map server is needed.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function pairViews(before, after) {
  const index = picks => {
    const map = new Map();
    for (const p of picks) {
      if (
        typeof p.slug !== 'string' ||
        !/^[a-z0-9-]+$/.test(p.slug) ||
        map.has(p.slug) ||
        typeof p.seed !== 'string' ||
        typeof p.camera !== 'string' ||
        ![p.x, p.y, p.z].every(Number.isFinite)
      )
        throw Error('Invalid or repeated camera');
      map.set(p.slug, p);
    }
    return map;
  };
  const a = index(before),
    b = index(after);
  if (a.size === 0 || a.size !== b.size) throw Error('Unequal or empty camera sets');
  return Array.from(a, ([slug, p]) => {
    const q = b.get(slug);
    if (!q || ['seed', 'x', 'y', 'z', 'camera'].some(k => p[k] !== q[k]))
      throw Error('Different camera for ' + slug);
    return [p, q];
  });
}

// The map starts below the 65 px header. Count all colour changes and
// separately flag a 20-level shift in any channel for a first visual pass.
export function comparePixels(a, b, width, height, top = 65) {
  let left = width,
    right = -1,
    low = height,
    high = -1,
    changed = 0,
    any = 0,
    peak = 0;
  if (a.length !== b.length || a.length !== width * height * 4 || height <= top)
    throw Error('Different or invalid image sizes');
  for (let y = top; y < height; y++) {
    for (let x = 0, i = y * width * 4; x < width; x++, i += 4) {
      const diff = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      if (!diff) continue;
      any++;
      peak = Math.max(peak, diff);
      if (diff < 20) continue;
      changed++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      low = Math.min(low, y);
      high = y;
    }
  }
  return { changed, any, peak, bounds: changed ? [left, low, right, high] : null };
}

function verified(dir, pick) {
  const file = join(dir, pick.slug + '.png');
  const buf = readFileSync(file);
  if (createHash('sha256').update(buf).digest('hex') !== pick.pngSHA256) throw Error('Changed file ' + file);
  if (
    buf.length < 24 ||
    buf.readUInt32BE(0) !== 0x89504e47 ||
    buf.readUInt32BE(16) !== 1280 ||
    buf.readUInt32BE(20) !== 820
  )
    throw Error('Expected 1280 × 820 PNG in ' + file);
  return buf;
}

async function compare(dirs) {
  const [before, after] = dirs.map(d => JSON.parse(readFileSync(join(d, 'cameras.json'), 'utf8')));
  const pairs = pairViews(before.picks, after.picks);
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await launchReview(chromium, { channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const results = [];
  try {
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ content: comparePixels.toString() });
    for (const pair of pairs) {
      const [a, b] = pair.map((p, i) => verified(dirs[i], p));
      let stats = { changed: 0, any: 0, peak: 0, bounds: null };
      if (!a.equals(b)) {
        await page.evaluate(
          async images => {
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d', { willReadFrequently: true });
            canvas.width = 1280;
            canvas.height = 820;
            window.pixels = await Promise.all(
              images.map(async encoded => {
                const image = new Image();
                image.src = 'data:image/png;base64,' + encoded;
                await image.decode();
                context.drawImage(image, 0, 0);
                return context.getImageData(0, 0, canvas.width, canvas.height).data;
              })
            );
          },
          [a.toString('base64'), b.toString('base64')]
        );
        stats = await page.evaluate(() => window.comparePixels(window.pixels[0], window.pixels[1], 1280, 820));
      }
      results.push({ slug: pair[0].slug, ...stats });
    }
    results.sort((a, b) => b.changed - a.changed || b.any - a.any);
    return { before: before.bundleSHA256, after: after.bundleSHA256, results };
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [a, b, ...flags] = process.argv.slice(2);
  if (!a || !b || flags.some(v => !['--strict', '--json'].includes(v)))
    throw Error('Usage: node tools/compare-reviews.mjs BEFORE AFTER [--json] [--strict]');
  const data = await compare([a, b]);
  const flagged = data.results.filter(row => row.changed);
  if (flags.includes('--json')) console.log(JSON.stringify(data, null, 2));
  else {
    console.log(
      `${flagged.length} of ${data.results.length} cameras changed by 20 or more levels in an RGB channel.`
    );
    for (const row of flagged) console.log(row.slug, row.changed, 'pixels within', row.bounds.join(', '));
  }
  if (flags.includes('--strict') && flagged.length) process.exitCode = 1;
}
