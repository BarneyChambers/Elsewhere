// Use the installed texts verbatim, including dashed separators, email
// brackets and non-ASCII names. Only escape text for HTML display.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const notices = [
  ['Delaunator', 'delaunator.LICENSE'],
  ['Clipper', 'Clipper.BSL.txt'],
  ['jsbn', 'jsbn.LICENSE'],
  ['Noto Sans', 'noto-sans.OFL.txt'],
  ['Noto script fonts', 'noto-script-fonts.OFL.txt'],
  ['OpenStreetMap Carto', 'Carto.LICENSE.txt']
];

export function atlasNotices(root) {
  return notices.map(([label, file]) => [label, readFileSync(join(root, 'vendor', file), 'utf8').replace(/\r\n/g, '\n')]);
}

const escapeText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function noticeMarkup(entries) {
  const sections = [], seen = new Set();
  for (const [label, body] of entries) {
    if (!label.trim() || !body.trim() || seen.has(label)) throw Error('Empty or duplicate notice ' + label);
    seen.add(label);
    sections.push('<details><summary>' + escapeText(label) + '</summary><pre tabindex="0">' + escapeText(body) + '</pre></details>');
  }
  if (!sections.length) throw Error('Missing notices');
  return '<div class="licences">' + sections.join('\n') + '</div>';
}

export function verifyNotices(html, entries) {
  if (!html.includes(noticeMarkup(entries))) throw Error('Packaged notices differ from their sources');
}
