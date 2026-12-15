// A local survey in true east/south metres. A doorway, a paved approach
// and a floor all refer to the same source point, including on a cliff.
import { add, normal, rectangle, point, line, polygon } from './math.js';
import { floorFinish } from './grade.js';

export function heritagePlan(site, group, metadata) {
  const { id, c, u, v } = site;
  const at = (x, y) => add(add(c, u, x), v, y);
  const shape = (x, y, w, d, axis = u) => rectangle(at(x, y), axis, w, d);
  const parts = (site.parts = []),
    links = (site.links = []),
    houses = (site.buildings = []);
  function record(factory, key, kind, ps, tags, height, detail, extra) {
    const f = factory(id + '/' + key, ps, tags, { detail, [group]: { ...metadata, kind, ...extra } });
    if (Array.isArray(height)) f.structure = { path: f.p, heights: height };
    else if (Number.isFinite(height)) f.structure = { start: height };
    parts.push(f);
    if (tags.highway && f.kind === 'line') links.push(f);
    return f;
  }
  const pin = (key, kind, p, tags, h, z = 15, extra = {}) => record(point, key, kind, p, tags, h, z, extra);
  const path = (key, kind, ps, tags, h, z = 14, extra = {}) => record(line, key, kind, ps, tags, h, z, extra);
  const plot = (key, kind, ps, tags, h, z = 13, extra = {}) => record(polygon, key, kind, ps, tags, h, z, extra);
  function building(key, kind, x, y, axis, w, d, h, tags, extra = {}) {
    const centre = at(x, y),
      door = add(centre, normal(axis), d / 2);
    const f = plot(key, kind, shape(x, y, w, d, axis), tags, h + floorFinish, 14, {
      centre,
      door,
      u: axis,
      w,
      d,
      ...extra
    });
    const e = pin(key + '/door', 'door', door, { entrance: 'main' }, h + floorFinish, 16, { parent: f.id });
    e.entranceFor = f.id;
    houses.push(f);
    return f;
  }
  return { at, shape, pin, path, plot, building };
}
