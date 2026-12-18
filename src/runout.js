// A static, finite-volume relaxation in the frame of a single surveyed
// slope. The eroded floor and coherent blocks are immobile. Each exchange
// conserves thickness over equal areas and lowers gravitational potential.
// These are dimensionless model parameters, not measured site properties.
const grades = {
  rockslide: 0.627,
  'rockfall-deposit': 0.663,
  'talus-cone': 0.671,
  'scree-slope': 0.624,
  'debris-avalanche': 0.56,
  'debris-flow': 0.375,
  'colluvial-fan': 0.45,
  'complex-landslide': 0.44,
  earthflow: 0.34,
  mudflow: 0.29
};

export function mobileGrade(s) {
  const grade = grades[s.model];
  if (!grade) return 0;
  return grade * (1.04 - 0.06 * s.slide.age - 0.06 * s.climate.moisture);
}

// A positive quadratic basis integrates to one cell per coefficient.
// The second ring is empty so the value and gradient reach zero before
// the atlas begins blending the formation back into the country rock.
function row(z, i, t) {
  const a = 0.5 - t, b = 0.5 + t;
  return 0.5 * a * a * z[i - 1] + (0.75 - t * t) * z[i] + 0.5 * b * b * z[i + 1];
}
function surface(z, nx, ny, stride) {
  return (x, y) => {
    const u = (x * nx) / 0.7, v = (y * ny) / 0.7;
    const i = Math.round(u), j = Math.round(v);
    if (Math.abs(i) >= nx || Math.abs(j) >= ny) return 0;
    const k = (j + ny) * stride + i + nx, s = u - i, t = v - j;
    const a = 0.5 - t, b = 0.5 + t;
    return 0.5 * a * a * row(z, k - stride, s) +
      (0.75 - t * t) * row(z, k, s) + 0.5 * b * b * row(z, k + stride, s);
  };
}

export function settleRunout(s, grade, sample) {
  const nx = Math.min(130, Math.max(62, Math.ceil(s.a * 0.7 / 4)));
  const ny = Math.min(105, Math.max(54, Math.ceil(s.b * 0.7 / 4)));
  const dx = (0.7 * s.a) / nx, dy = (0.7 * s.b) / ny, area = dx * dy;
  const stride = 2 * nx + 1, size = stride * (2 * ny + 1);
  const base = new Float64Array(size), sediment = new Float64Array(size), fixed = new Float64Array(size);
  base.fill(Infinity);
  let cut = 0, fill = 0, start = 0, hx = 0, hy = 0;
  const active = [];
  for (let j = -ny + 1; j < ny; j++) {
    for (let i = -nx + 1; i < nx; i++) {
      const x = (i * 0.7) / nx, y = (j * 0.7) / ny;
      if (x * x + y * y >= 0.68 ** 2) continue;
      const k = (j + ny) * stride + i + nx;
      const { previous, eroded, loose, intact } = sample(x, y);
      base[k] = previous - eroded;
      fixed[k] = intact;
      sediment[k] = loose;
      cut += eroded;
      fill += loose + intact;
      start += eroded * (previous - eroded / 2);
      hx += eroded * i * dx;
      hy += eroded * j * dy;
      active.push(k);
    }
  }
  if (!cut || !fill) return null;
  const ratio = (cut * s.slide.bulk) / fill;
  let initial = 0;
  for (const k of active) {
    fixed[k] *= ratio;
    sediment[k] *= ratio;
    const h = sediment[k] + fixed[k];
    initial += h * (base[k] + h / 2);
    base[k] += fixed[k];
  }

  // Four opposite pairs. Reverse each pass to avoid favouring one bank.
  // Only the donor's loose layer is eligible, even against a vertical scar.
  const diagonal = Math.hypot(dx, dy);
  const offsets = [1, stride, stride + 1, stride - 1, -1, -stride, -stride - 1, 1 - stride];
  const steps = [dx, dy, diagonal, diagonal];
  let moved = 0, residual = 0, sweeps = 0;
  for (; sweeps < 96; ) {
    const reverse = ++sweeps % 2;
    residual = 0;
    for (let l = 0; l < active.length; l++) {
      const k = active[reverse ? active.length - 1 - l : l];
      if (!sediment[k]) continue;
      for (let n = 0; n < 8 && sediment[k] > 0; n++) {
        const direction = (n + sweeps * 3) % 8;
        const m = k + offsets[direction], distance = steps[direction % 4];
        const excess = base[k] + sediment[k] - base[m] - sediment[m] - grade * distance;
        if (excess <= 0) continue;
        // An over-relaxed step moves the active front faster than simple
        // averaging. It stays strictly below the height difference, so
        // the energy change A * amount * (amount - difference) is negative.
        const amount = Math.min(sediment[k], excess * 0.74);
        sediment[k] -= amount;
        sediment[m] += amount;
        moved += amount;
        residual = Math.max(residual, amount / distance);
      }
    }
    if (residual < 0.0005) break;
  }
  // Report the final, transferable excess grade, including the neighbours
  // activated by the last sweep. An empty headwall cannot feed another cell.
  residual = 0;
  for (const k of active) {
    if (!sediment[k]) continue;
    for (let n = 0; n < 8; n++) {
      const m = k + offsets[n], d = steps[n % 4];
      const excess = base[k] + sediment[k] - base[m] - sediment[m] - grade * d;
      residual = Math.max(residual, Math.min(sediment[k] * 2, excess) / d);
    }
  }
  let volume = 0, tx = 0, ty = 0, end = 0, front = -Infinity;
  for (const k of active) {
    const u = (k % stride - nx) * dx, v = (Math.floor(k / stride) - ny) * dy;
    const h = sediment[k] + fixed[k];
    volume += h;
    tx += h * u;
    ty += h * v;
    if (sediment[k] >= 0.18) front = Math.max(front, u);
    end += h * (base[k] - fixed[k] + h / 2);
  }
  return {
    thickness: surface(sediment, nx, ny, stride),
    volume: cut * area,
    ratio,
    head: [hx / cut, hy / cut],
    toe: [tx / volume, ty / volume],
    descent: start / cut - end / volume,
    settlement: {
      grade, dx, dy, sweeps, residual, front: Number.isFinite(front) ? front : null,
      moved: moved * area, volume: volume * area, loss: (initial - end) / volume
    }
  };
}
