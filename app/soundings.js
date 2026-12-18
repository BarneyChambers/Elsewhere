// Both inspectors read the same point query. Null samples interrupt the
// section instead of connecting two bays beneath dry land.
export function sounding(w, p) {
  const bed = w.seafloorAt(...p);
  if (!bed) return null;
  const span = bed.vent ? 256 : bed.depth < 30 ? 2048 : 128000;
  const profile = Array.from({ length: 129 }, (_, i) => {
    if (i === 64) return bed.depth;
    const x = p[0] + (i - 64) * (span / 128);
    return Math.abs(x) <= 2 ** 40 ? (w.seafloorAt(x, p[1])?.depth ?? null) : null;
  });
  return { ...bed, span, profile };
}

// Chart markup interpolates only numbers and fixed unit labels, never
// feature tags or seed text. The vertical window follows the relief.
export function soundingsChart({ profile, span, depth }) {
  const samples = profile.filter(Number.isFinite);
  const low = Math.floor(Math.min(...samples));
  const high = Math.max(low + 1, Math.ceil(Math.max(...samples)));
  const y = d => (24 + (d - low) * (72 / (high - low))).toFixed(2);
  const metres = span >= 10000 ? span / 1000 + ' km' : +span + ' m';
  const label = `Seabed from west to east over ${metres}. Depths from ${low} to ${high} m. Centre ${depth.toFixed(2)} m. Gaps are outside the ocean.`;
  let line = '',
    fill = '',
    run = '',
    start;
  for (let i = 0; i <= profile.length; i++) {
    const x = 11 + i * 2;
    if (Number.isFinite(profile[i])) {
      if (!run) start = x;
      run += (run ? 'L' : 'M') + x + ' ' + y(profile[i]);
    } else if (run) {
      line += run;
      fill += run + 'V98H' + start + 'Z';
      run = '';
    }
  }
  return `<svg viewBox="0 0 278 124" width="100%" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">
    <rect width="278" height="124" rx="7" fill="#102b37"/>
    <g fill="#e0f1ef" font-family="system-ui,sans-serif" font-size="11">
      <text x="11" y="16">${low} m</text><text x="267" y="16" text-anchor="end">DEPTH</text>
      <text x="11" y="115">${high} m</text><text x="267" y="115" text-anchor="end">W – E · ${metres}</text>
    </g>
    <path d="M11 24H267M11 60H267M11 96H267" stroke="#426472" stroke-dasharray="2 3"/>
    <path d="${fill}" fill="#26585a"/><path d="${line}" fill="none" stroke="#89e0ce" stroke-width="1.7"/>
    <path d="M139 24V96" stroke="#ffd794" stroke-dasharray="3 3"/>
    <circle cx="139" cy="${y(depth)}" r="3.5" stroke="#102b37" fill="#ffd794"/>
  </svg>`;
}
