// A gate is a terminal exit. Its passenger route ends at a fixed transfer
// point off the lead-in. A parked jet can extend a sleeve beyond this head.
import { add, contains, dist, dot, intersection, line, normal, point, segDist2, sub, unit } from './math.js';

function boardingClear(path, obstacle, gap) {
  const ring = obstacle.kind === 'area';
  const ps = obstacle.p;
  if (ring && path.some(p => contains(p, ps))) return false;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    for (let j = ring ? 0 : 1; j < ps.length; j++) {
      const c = ps[j], d = ps[j ? j - 1 : ps.length - 1];
      if (
        intersection(a, b, c, d) ||
        Math.min(segDist2(a, c, d), segDist2(b, c, d), segDist2(c, a, b), segDist2(d, a, b)) < gap * gap
      ) return false;
    }
  }
  return true;
}

function boardingLayout(gate, stand, hall, obstacles, elevated, side = -1) {
  const a = gate.p[0], q = stand.p.at(-1), u = unit(sub(stand.p.at(-2), q));
  // A short or skewed lead-in cannot safely serve a contact gate.
  if (dist(a, q) < 18 || dot(unit(sub(q, a)), u) < 0.98) return;
  const pivot = add(a, u, 3.14);
  const head = add(add(a, u, 8.8), normal(u), side * 4.4);
  const path = [a, pivot, head];
  const gap = elevated ? 2.4 : 1.5;
  if (!boardingClear([pivot, head], hall, gap) || contains(add(a, u, 0.5), hall.p)) return;
  if (!hall.p.some((b, i) => segDist2(a, b, hall.p[(i + 1) % hall.p.length]) < 1e-6)) return;
  for (const [f, radius] of obstacles) {
    if (f === hall) continue;
    if (!boardingClear(path, f, radius + gap)) return;
  }
  return path;
}

export function boardingConnections(site, aviation) {
  const { terminals, status, size } = aviation;
  if (!terminals.length || status === 'disused') return;
  const byId = new Map(site.features.map(f => [f.id, f]));
  const obstacles = [];
  for (const f of [...site.features, ...site.roads]) {
    const t = f.tags;
    if (t.building) obstacles.push([f, 0]);
    else if (f.kind === 'line') {
      if (t.highway) obstacles.push([f, Number(t.width) / 2 || 4]);
      if (t.aeroway === 'parking_position') obstacles.push([f, 7]);
      if (t.aeroway === 'taxiway') obstacles.push([f, Number(t.width) / 2 || 12]);
    }
  }
  for (const terminal of terminals) {
    terminal.bridges = terminal.transfers = 0;
    const hall = byId.get(terminal.id);
    const contact = ['large', 'very_large', 'mega'].includes(size) &&
      !['compact', 'remote_stand'].includes(terminal.concourse) && Number(hall.tags['building:levels']) >= 2;
    for (const gate of byId.values()) {
      if (gate.tags.aeroway !== 'gate' || gate.terminalId !== terminal.id) continue;
      const { standId, terminalId, id: gateId } = gate;
      const stand = byId.get(standId);
      if (stand?.terminalId !== terminalId || stand.tags.aeroway !== 'parking_position') continue;
      gate.entranceFor = terminalId;
      Object.assign(gate.tags, { entrance: 'exit', access: 'private' });
      // On a recessed frontage a projecting finger can block the rotunda.
      // Only a clear, separately checked ground route may replace it.
      const bridge = contact && boardingLayout(gate, stand, hall, obstacles, true);
      const elevated = !!bridge;
      const path = bridge || boardingLayout(gate, stand, hall, obstacles, false) ||
        boardingLayout(gate, stand, hall, obstacles, false, 1);
      if (!path) continue;
      const ref = gate.tags.ref;
      const boardingId = gateId + '/boarding', headId = boardingId + '/head';
      const shared = { detail: 16, gateId, standId, terminalId, boardingId, headId };
      const tags = { highway: 'footway', access: 'private', foot: 'private', ref };
      if (elevated) {
        Object.assign(tags, { aeroway: 'jet_bridge', bridge: 'yes', layer: '1', covered: 'yes', width: '3.4' });
        terminal.bridges++;
      } else {
        Object.assign(tags, { surface: 'concrete', width: '2.2' });
        terminal.transfers++;
      }
      const transfer = line(boardingId, path, tags, { ...shared, boardingPath: elevated ? 'bridge' : 'apron' });
      const head = point(headId, path.at(-1), { ref, access: 'private', 'boarding:point': 'yes' }, shared);
      gate.boardingId = stand.boardingId = boardingId;
      site.features.push(transfer, head);
      obstacles.push([transfer, elevated ? 2.4 : 1.5]);
    }
  }
}
