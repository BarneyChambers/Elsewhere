// Distances along the map trace locate sign changes in both clients.
// The separate travel distance includes surveyed rises and descents.
import { dist, dot, lerp, segDist2, sub } from './math.js';
import { structureAt } from './grade.js';
import { destinationAccess, driveDirection, postedSpeed, roadToll, travelLanes } from './traffic-rules.js';

function drivingReverse(f, a, b) {
  const one = driveDirection(f.tags);
  if (one) return one < 0;
  // Either snap can be inside a curve and the source way may run
  // backwards. Read the tangent of this leg, not the end-to-end chord.
  const mid = lerp(a,b,0.5);
  let best = Infinity, reverse = false;
  for (let i = 1; i < f.p.length; i++) {
    const start = f.p[i-1], end = f.p[i];
    const d = segDist2(mid,start,end);
    if (d >= best) continue;
    best = d;
    reverse = dot(sub(b,a),sub(end,start)) < 0;
    if (d < 1e-12) break;
  }
  return reverse;
}

function drivingStep(f,reverse,p,from) {
  const t = f.tags, suffix = reverse ? ':backward' : ':forward';
  const text = v => String(v ?? '').replaceAll(';',', ').trim();
  const label = (...values) => [...new Set(values.map(text).filter(Boolean))].join(' · ');
  const sign = label(t['destination:ref'+suffix] ?? t['destination:ref'], t['destination'+suffix] ?? t.destination);
  const speed = postedSpeed(t,reverse);
  const lanes = Number(t['lanes'+suffix]) > 0 || Number(t.lanes) > 0 ? travelLanes(t,reverse) : 0;
  const kind = t.bridge ? 'Bridge' : t.tunnel ? 'Tunnel' : t.junction === 'roundabout' ? 'Roundabout' :
    t.highway.endsWith('_link') ? 'Slip road' : 'Road';
  const level = Number(t.layer) || f.stratum?.level || (t.bridge ? 1 : t.tunnel ? -1 : 0);
  return {
    way:f.id, p, from, to:from, metres:0, reverse, kind, name:label(t.ref,t.name) || kind,
    ...(level && {level}), ...(sign && {sign}), ...(speed && {speed}), ...(lanes && {lanes}),
    ...(driveDirection(t) && {oneWay:true}), ...(destinationAccess(t) && {local:true}),
    ...(roadToll(t,reverse) && {toll:true})
  };
}

export function drivingBook(world,features,sections) {
  const wanted = new Set(sections.map(s => s.way)), sources = new Map();
  for (const f of features) if (wanted.has(f.id)) sources.set(f.id,f);
  const book = { steps:[], ascent:0, descent:0, measured:0 };
  let step, along = 0, last, height;
  // Sample the selected route only. Retain every noded pass station,
  // including both portals, and bound extra ground probes on long trips.
  const interval = Math.max(24,sections.reduce((n,s) => n + s.metres,0) / 1200);
  for (const {way,a,b,metres} of sections) {
    const f = sources.get(way), reverse = drivingReverse(f,a,b);
    if (step?.way !== way || step.reverse !== reverse) {
      step = drivingStep(f,reverse,a,along);
      book.steps.push(step);
    }
    const run = dist(a,b);
    step.metres += metres;
    step.to = along += run;
    // A legacy layer tag gives a stacking order only. Never infer
    // the slope of an unsurveyed bridge from the river bed below it.
    const design = f.structure;
    if (!(run > 0) || (!design && (step.level || !world.groundAt))) continue;
    const y = p => design ? structureAt(design,p) : world.groundAt(...p);
    const count = design ? 1 : Math.ceil(run / interval);
    let h = !design && last === a ? height : y(a);
    for (let i = 1; i <= count; i++) {
      const next = y(i === count ? b : lerp(a,b,i/count));
      if (Number.isFinite(next) && Number.isFinite(h)) {
        const dy = next - h, grade = 100 * dy * count / run;
        step.up = Math.max(step.up || 0, grade);
        step.down = Math.max(step.down || 0, -grade);
        book.ascent += Math.max(0,dy);
        book.descent += Math.max(0,-dy);
        book.measured += run / count;
      }
      h = next;
    }
    last = b;
    height = h;
    // A junction can join a ground street to a deck at the same XY.
    // Reuse a ground sample only between two ordinary ground links.
    if (design) last = undefined;
  }
  return book;
}

const roadMeasure = n => Math.round(n) + ' m';
const roadPercent = n => Math.round(n * 10) / 10 + '%';
export function roadInstructions(book, measure = roadMeasure) {
  const steps = book.steps.map(s => {
    const parts = [
      s.kind !== 'Road' && s.kind !== s.name && s.kind,
      s.level && 'layer ' + (s.level > 0 ? '+' : '') + s.level,
      s.speed && s.speed + ' km/h',
      s.lanes && s.lanes + (s.lanes === 1 ? ' lane' : ' lanes'),
      s.oneWay && 'one way', s.toll && 'toll', s.local && 'local access',
      s.up >= 0.05 && 'up to ' + roadPercent(s.up) + ' uphill',
      s.down >= 0.05 && 'up to ' + roadPercent(s.down) + ' downhill',
      s.up == null && 'grade unknown'
    ];
    return { p:s.p, title:measure(s.metres) + ' · ' + s.name + (s.sign ? ' towards ' + s.sign : ''),
      detail:parts.filter(Boolean).join(' · '), signed:!!s.sign };
  });
  const changes = steps.length + (steps.length === 1 ? ' section' : ' sections');
  const wait = book.measured ? measure(book.ascent) + ' ascent · ' + measure(book.descent) + ' descent · ' +
    measure(book.measured) + ' sampled' : 'Grade unknown';
  return { lines:'Road guide', changes, wait, steps };
}

// Give advance notice before a signed slip, slower road or structure even
// when the road stays straight. The current instruction survives the split.
export function roadCue(book,along = 0,measure = roadMeasure) {
  const rows = book?.steps;
  if (!rows?.length) return '';
  let i = 0, hi = rows.length - 1;
  while (i < hi) {
    const mid = (i+hi) >> 1;
    if (along < rows[mid].to) hi = mid;
    else i = mid + 1;
  }
  const here = rows[i];
  const speed = here.speed ? here.speed + ' km/h' : '';
  let cue = here.sign ? 'To ' + here.sign : here.kind !== 'Road' ? here.kind : here.name;
  for (let j = i + 1; j < rows.length && rows[j].from - along <= 180; j++) {
    const next = rows[j];
    const note = next.sign ? 'To ' + next.sign : next.speed < here.speed ? next.speed + ' km/h' :
      next.toll ? 'Toll' : next.kind !== 'Road' && next.kind !== here.kind ? next.kind : '';
    if (note) {
      cue = note + ' in ' + measure(rows[j].from - along);
      break;
    }
  }
  return [speed,cue].filter(Boolean).join(' · ');
}
