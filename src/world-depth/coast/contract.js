/**
 * A-COAST.K01. Inspect one charted berth and its two-way connection to water.
 * The host owns the immutable survey. No reservation or write occurs here.
 *
 * All the listed fields are required and non-null. IDs are exact, nonempty
 * strings. All lengths are i32 millimetres and grade is signed i32 parts per
 * million. Positive height points up. Depth is positive below the water.
 * Measure available space downwards and round craft requirements upwards.
 *
 * input.cell             ID at the water end of the gangway
 * input.depthMm          least nominal depth across that cell, zero if dry
 * input.tideMm           signed change from nominal to the other supported stage
 * input.gradePpm         steepest signed grade on the dry return
 * input.rootEdge         ID of the final edge of that public walk
 * input.clearanceMm      nominal clear air above the water at the cell
 * input.protected        boolean excluding this cell from boat use
 *
 * state.planKey and state.revision (u32) bind the read to the accepted plan.
 * context.seed and context.pair {generator, game, atlas, pin} identify the
 * native world and a matching atlas checkout. context.craft supplies loaded
 * draftMm, required marginMm, swept width sweepMm, overhead need airMm,
 * boarding deckMm above water, maxStepMm, maxGradePpm and allowReeds.
 *
 * context.survey {planKey, revision, entries} contains the host's complete
 * approaches for that craft. Each entry contains a reading (the same fields
 * as input), an ID openWater, an ordered arc from openWater to cell and a
 * return. A leg from one water node to another reports the minimum depthMm,
 * overhead clearanceMm and clear widthMm over the WHOLE interval, water kind,
 * cover and protected status. Each arc shares the reading's signed tide shift.
 * A dry interval cannot be bridged by two deep endpoints. Use separate arcs
 * for independently staged water. Fixed open sea has zero shift.
 *
 * The return records the actual rootEdge, access, surface, lowest freeboard
 * dryMm, landing height stepMm relative to nominal water, and boolean dry,
 * clear and protected checks. A pier may have a dry walking slab at datum.
 * Protected water does not close an independent public walk.
 */
import { GENERATOR_ID } from '../../revision.js';
import { admitSeed } from '../admit.js';
import { rankCandidates } from '../random.js';

const id = x => typeof x === 'string' && x.length > 0;
const bool = x => typeof x === 'boolean';
const i32 = x => Number.isInteger(x) && x >= -2147483648 && x <= 2147483647;
const revision = x => Number.isInteger(x) && x >= 0 && x <= 4294967295;
const length = x => i32(x) && x >= 0;
const positive = x => i32(x) && x > 0;
const hash = x => typeof x === 'string' && /^[a-f0-9]{40}$/.test(x);
const code = (...values) => x => values.includes(x);
const reading = { cell: id, depthMm: length, tideMm: i32, gradePpm: i32,
  rootEdge: id, clearanceMm: length, protected: bool };
const vessel = { draftMm: positive, marginMm: length, sweepMm: positive,
  airMm: positive, deckMm: length, maxStepMm: length, maxGradePpm: length, allowReeds: bool };
const interval = { from: id, to: id, water: code('sea', 'river', 'lake', 'tidal', 'land'),
  depthMm: length, widthMm: length, clearanceMm: length,
  cover: code('open', 'reeds', 'roots'), protected: bool };
const landing = { rootEdge: id, access: code('public', 'sealed', 'private'),
  surface: code('path', 'pier'), dryMm: i32, stepMm: i32, dry: bool, clear: bool, protected: bool };
const present = value => value != null;
const issue = (reason, field) => ({ reason, field });

function data(object, key) {
  const field = Object.getOwnPropertyDescriptor(object, key);
  return field?.enumerable && Object.hasOwn(field, 'value');
}

// Inspect only own data fields. A missing sounding, a sparse array or a
// getter cannot stand in for a measured zero, or run code during validation.
function record(value, path, schema, exact = true) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(value))) return issue('invalid_record', path);
  for (const [name, check] of Object.entries(schema)) {
    if (!data(value, name) || !check(value[name])) return issue('invalid_field', path + '.' + name);
  }
  if (exact) {
    for (const key of Reflect.ownKeys(value)) {
      if (!Object.hasOwn(schema, key)) return issue('unknown_field', path + '.' + String(key));
    }
  }
}

function list(value, path) {
  if (!Array.isArray(value) || !value.length || Object.getPrototypeOf(value) !== Array.prototype) return issue('invalid_list', path);
  for (let i = 0; i < value.length; i++) {
    if (!data(value, i)) return issue('invalid_field', path + '[' + i + ']');
  }
  if (Reflect.ownKeys(value).length !== value.length + 1) return issue('invalid_list', path);
}

function boundary(state, input, context) {
  const fields = record(input, 'input', reading) ||
    record(state, 'state', { planKey: id, revision }, false) ||
    record(context, 'context', { seed: id, pair: present, craft: present, survey: present }, false) ||
    record(context.pair, 'context.pair', { generator: id, game: hash, atlas: hash, pin: hash }) ||
    record(context.craft, 'context.craft', vessel) ||
    record(context.survey, 'context.survey', { planKey: id, revision, entries: present });
  if (fields) return fields;
  const { seed, pair, survey, craft } = context;
  try {
    admitSeed(seed);
  } catch {
    return issue('invalid_seed', 'context.seed');
  }
  if (pair.generator !== GENERATOR_ID) return issue('wrong_generator', 'context.pair.generator');
  if (pair.atlas !== pair.pin) return issue('wrong_pin', 'context.pair.pin');
  if (state.planKey !== JSON.stringify([GENERATOR_ID, seed, 'world', 1])) return issue('wrong_world', 'state.planKey');
  if (survey.planKey !== state.planKey) return issue('wrong_world', 'context.survey.planKey');
  if (survey.revision !== state.revision) return issue('stale_survey', 'context.survey.revision');
  if (!length(craft.draftMm + craft.marginMm)) return issue('overflow', 'context.craft.marginMm');
  return list(survey.entries, 'context.survey.entries');
}

function range(row, shift, path) {
  if (!i32(row.depthMm + shift)) return issue('overflow', path + '.depthMm');
  if (!i32(row.clearanceMm - shift)) return issue('overflow', path + '.clearanceMm');
}

function validate(entry, path) {
  const fields = record(entry, path, { reading: present, openWater: id, arc: present, return: present }) ||
    record(entry.reading, path + '.reading', reading) ||
    list(entry.arc, path + '.arc') || record(entry.return, path + '.return', landing);
  if (fields) return fields;
  const { reading: at, arc } = entry;
  const overflow = range(at, at.tideMm, path + '.reading');
  if (overflow) return overflow;
  for (let i = 0; i < arc.length; i++) {
    const here = path + '.arc[' + i + ']';
    const invalid = record(arc[i], here, interval) || range(arc[i], at.tideMm, here);
    if (invalid) return invalid;
  }
}

function walkable(at, end, high, craft) {
  return end.rootEdge === at.rootEdge && end.access === 'public' && !end.protected &&
    end.dry && end.clear && end.dryMm <= end.stepMm &&
    (end.dryMm > high || (end.surface === 'pier' && end.dryMm === high)) &&
    Math.abs(at.gradePpm) <= craft.maxGradePpm;
}

// Two approaches can meet on the same protected part of the channel.
// Neither switching direction nor choosing another berth lifts that limit.
function reach(leg) {
  return JSON.stringify(leg.from < leg.to ? [leg.from, leg.to] : [leg.to, leg.from]);
}

function inspect(entry, path, craft, closed) {
  const { reading: at, arc, return: end } = entry;
  const low = Math.min(0, at.tideMm), high = Math.max(0, at.tideMm);
  const shoreWalk = !closed.roots.has(end.rootEdge) && walkable(at, end, high, craft);
  const reject = (reason, field) => ({ reason, field: path + '.' + field, shoreWalk });
  if (at.protected) return reject('protected', 'reading.protected');
  if (closed.roots.has(end.rootEdge)) return reject('protected', 'return.protected');
  if (end.rootEdge !== at.rootEdge) return reject('wrong_return', 'return.rootEdge');
  if (end.access !== 'public') return reject('closed_return', 'return.access');
  if (!end.clear) return reject('blocked_return', 'return.clear');
  if (!end.dry) return reject('wet_return', 'return.dry');
  if (end.dryMm > end.stepMm) return reject('invalid_floor', 'return.dryMm');
  if (Math.abs(at.gradePpm) > craft.maxGradePpm) return reject('steep', 'reading.gradePpm');
  if (!shoreWalk) return reject('wet_return', 'return.dryMm');
  const gap = end.stepMm - craft.deckMm;
  const stepMm = Math.max(Math.abs(gap - low), Math.abs(gap - high));
  if (stepMm > craft.maxStepMm) return reject('deck_step', 'return.stepMm');

  const requiredMm = craft.draftMm + craft.marginMm;
  let depthMm = at.depthMm + low, clearanceMm = at.clearanceMm - high;
  if (depthMm < requiredMm) return reject('shallow', 'reading.depthMm');
  if (clearanceMm < craft.airMm) return reject('overhead', 'reading.clearanceMm');
  let widthMm = arc[0].widthMm;
  if (arc[0].from !== entry.openWater) return reject('disconnected', 'arc[0].from');
  const seen = new Set([arc[0].from]);
  for (let i = 0; i < arc.length; i++) {
    const leg = arc[i], here = 'arc[' + i + '].';
    if (closed.links.has(reach(leg))) return reject('protected', here + 'protected');
    if (closed.cells.has(leg.from)) return reject('protected', here + 'from');
    if (closed.cells.has(leg.to)) return reject('protected', here + 'to');
    if (i && leg.from !== arc[i - 1].to) return reject('disconnected', here + 'from');
    if (seen.has(leg.to)) return reject('loop', here + 'to');
    seen.add(leg.to);
    if (leg.water === 'land') return reject('dry', here + 'water');
    if (leg.cover === 'roots' || (leg.cover === 'reeds' && !craft.allowReeds))
      return reject('vegetation', here + 'cover');
    depthMm = Math.min(depthMm, leg.depthMm + low);
    widthMm = Math.min(widthMm, leg.widthMm);
    clearanceMm = Math.min(clearanceMm, leg.clearanceMm - high);
    if (depthMm < requiredMm) return reject('shallow', here + 'depthMm');
    if (widthMm < craft.sweepMm) return reject('narrow', here + 'widthMm');
    if (clearanceMm < craft.airMm) return reject('overhead', here + 'clearanceMm');
  }
  if (arc.at(-1).to !== at.cell) return reject('wrong_cell', 'arc[' + (arc.length - 1) + '].to');
  return Object.freeze({ cell: at.cell, rootEdge: at.rootEdge, shoreWalk, depthMm, requiredMm,
    spareMm: depthMm - requiredMm, widthMm, clearanceMm, stepMm });
}

// Reservations here select a suitable alternative for the caller to offer.
// A refusal never changes the accepted plan, last receipt or guest inventory.
export function classifyLanding(state, input, context) {
  const refuse = ({ reason, field, shoreWalk }, reserve = null) => {
    const receipt = shoreWalk === undefined ? { field } : { field, shoreWalk, reserve };
    return { ok: false, next: state, events: [], reason, receipt: Object.freeze(receipt) };
  };
  const error = boundary(state, input, context);
  if (error) return refuse(error);
  const { entries } = context.survey;
  const ids = new Set();
  const closed = { roots: new Set(), cells: new Set(), links: new Set() };
  let selected = -1;
  for (let i = 0; i < entries.length; i++) {
    const path = 'context.survey.entries[' + i + ']';
    const invalid = validate(entries[i], path);
    if (invalid) return refuse(invalid);
    const at = entries[i].reading;
    if (ids.has(at.cell)) return refuse(issue('duplicate_cell', path + '.reading.cell'));
    ids.add(at.cell);
    if (at.protected) closed.cells.add(at.cell);
    if (entries[i].return.protected) closed.roots.add(entries[i].return.rootEdge);
    for (const leg of entries[i].arc) if (leg.protected) closed.links.add(reach(leg));
    if (at.cell === input.cell) selected = i;
  }
  if (selected < 0) return refuse(issue('unknown_cell', 'input.cell'));
  for (const key of Object.keys(reading)) {
    if (entries[selected].reading[key] !== input[key]) return refuse(issue('survey_changed', 'input.' + key));
  }
  const evaluate = i => inspect(entries[i], 'context.survey.entries[' + i + ']', context.craft, closed);
  const result = evaluate(selected);
  if (!result.reason) return { ok: true, next: state, events: [], reason: null, receipt: result };

  // Only eligible berths enter the draw. Prefer the most spare water under
  // the loaded hull. Break equal-depth ties independently of discovery order.
  const best = new Map();
  let spare = -1;
  for (let i = 0; i < entries.length; i++) {
    if (i === selected) continue;
    const option = evaluate(i);
    if (option.reason || option.spareMm < spare) continue;
    if (option.spareMm > spare) best.clear();
    spare = option.spareMm;
    best.set(option.cell, option);
  }
  if (!best.size) return refuse(result);
  const [cell] = rankCandidates(context.seed, 'coast', 'reserve', [...best.keys()]);
  return refuse(result, best.get(cell));
}
