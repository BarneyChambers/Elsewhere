// A pan changes a small part of a display list. Preserve its exact order
// (including repeated ids), but post the previous array index for unchanged
// records. Only the map renderer uses this. Public queries and exports keep
// their original, self-contained objects. The producer owns a single base.
function sameMapValue(a, b, depth = 0) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || depth > 6) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++)
      if (!sameMapValue(a[i], b[i], depth + 1) || (a[i] === undefined && (i in a) !== (i in b))) return false;
    return true;
  }
  // Conservative fallback for typed arrays and any future non-record fields.
  if (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype) return false;
  const keys = Object.keys(a),
    other = Object.keys(b);
  if (keys.length !== other.length) return false;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== other[i] || !sameMapValue(a[k], b[k], depth + 1)) return false;
  }
  return true;
}

export function mapPatch(previous, current) {
  const index = new Map();
  for (let i = 0; i < previous.length; i++) index.set(previous[i].id, i);
  return current.map(f => {
    const i = index.get(f.id);
    return i !== undefined && sameMapValue(f, previous[i]) ? i : f;
  });
}

export function resolveMapPatch(previous, patch) {
  for (let i = 0; i < patch.length; i++) {
    const k = patch[i];
    if (typeof k !== 'number') continue;
    if (!previous[k]) throw new Error('Missing map feature');
    patch[i] = previous[k];
  }
  return patch;
}

// Keep a few complete views for reversing a pan, revisiting a place, or
// zooming out again. Hit testing and PNG export need the exact same data
// as the pixels. Store neither intermediate previews nor overlay drawings.
function frameBytes(frame) {
  const { canvas, base, fs, relief, houses } = frame;
  // The canvas and backing buffers dominate. Budget for cloned records,
  // coordinates and dictionary strings too. These are estimates on purpose.
  let size = 4 * canvas.width * canvas.height + (relief?.data.byteLength || 0);
  if (base) size += 4 * base.width * base.height;
  if (houses) size += houses.data.buffer.byteLength + houses.props.buffer.byteLength + houses.strings.length * 96;
  for (const f of fs) size += 960 + 56 * f.p.length;
  return size;
}

export class RecentMaps {
  constructor(budget) {
    this.budget = budget;
    this.frames = [];
  }
  clear() {
    this.frames.length = 0;
  }
  put(frame) {
    if (!frame || frame.preview || !this.budget) return;
    let bytes = frameBytes(frame);
    if (bytes > this.budget) return;
    this.frames.unshift({ frame, bytes });
    let n = 1;
    while (n < this.frames.length && n < 3 && (bytes += this.frames[n].bytes) <= this.budget) n++;
    this.frames.length = n;
  }
  take(cam, scale, tolerance) {
    const i = this.frames.findIndex(({ frame }) => {
      const c = frame.cam;
      return frame.scale === scale && c.w === cam.w && c.h === cam.h && c.z === cam.z &&
        Math.abs(c.x - cam.x) <= tolerance && Math.abs(c.y - cam.y) <= tolerance;
    });
    return i < 0 ? null : this.frames.splice(i, 1)[0].frame;
  }
}
