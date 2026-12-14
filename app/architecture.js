// Small illustrated elevations for the feature inspector. The projector works
// in the site's local street frame so the wings, courts and height of a building
// agree with its footprint even when the entire block is rotated in the world.
function drawArchitecture(canvas, f) {
  const ctx = canvas.getContext('2d'),
    t = f.tags,
    design = f.design;
  canvas.width = 1200;
  canvas.height = 600;
  canvas.setAttribute('aria-label', 'Architectural sketch of ' + t.name);
  ctx.scale(2, 2);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const tower = f.landmark === 'observation_tower',
    obelisk = f.landmark === 'monument';
  const rng = random(hash(f.id + t.name + t.start_date)),
    sky = ctx.createLinearGradient(0, 0, 0, 240);
  sky.addColorStop(0, '#d1e7e6');
  sky.addColorStop(0.75, '#f9f1d9');
  sky.addColorStop(1, '#e7deb9');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 600, 300);
  function line2(ps, color, w = 1, fill = null, closed = false) {
    ctx.beginPath();
    ps.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (closed) ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (w) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }
  function oval(x, y, a, b, color) {
    ctx.beginPath();
    ctx.ellipse(x, y, a, b, 0, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }
  const sunX = rng(380, 503);
  oval(sunX, 74, 33, 33, '#fff8d9');
  for (let j = 0; j < 7; j++) {
    const x = rng(0, 620),
      y = rng(20, 115),
      w = rng(25, 88);
    oval(x, y, w, 2.4, '#ffffff92');
    oval(x - w * 0.35, y - 3, w * 0.38, 4.8, '#ffffff76');
  }
  const floor = tower || obelisk ? 260 : 245;
  for (const [y, color] of [
    [floor - 48, '#bccfc0'],
    [floor - 34, '#a0bdad'],
    [floor - 16, '#7c9c8b']
  ]) {
    const ps = [[0, 300]];
    let h = y;
    for (let x = 0; x <= 620; x += 12) {
      h = h * 0.73 + (y + rng(-21, 21)) * 0.27;
      ps.push([x, h]);
    }
    line2([...ps, [620, 300]], '', 0, color, true);
  }
  // A distant skyline gives the height of the lattice a visual reference.
  if (tower || obelisk)
    for (let x = 0; x < 600; ) {
      const w = rng(9, 28),
        h = rng(8, 37) * (rng() < 0.085 ? 1.8 : 1);
      ctx.fillStyle = rng.pick(['#8da9a3', '#a6bcac', '#c1c8af']);
      ctx.fillRect(x, floor - 22 - h, w, h + 15);
      ctx.fillStyle = '#708f8960';
      ctx.fillRect(x, floor - 22 - h, w * 0.3, h + 15);
      if (h > 28) ctx.fillRect(x + w * 0.55, floor - 29 - h, 2, 8);
      x += w + rng(1, 3);
    }
  ctx.fillStyle = '#c7d39d';
  ctx.fillRect(0, floor - 8, 600, 80);
  line2(
    [
      [0, floor + 32],
      [600, floor - 1],
      [600, 300],
      [0, 300]
    ],
    '',
    0,
    '#b8c88f',
    true
  );
  line2(
    [
      [275, floor - 8],
      [324, floor - 8],
      [493, 300],
      [80, 300]
    ],
    '',
    0,
    '#e6d8b1',
    true
  );
  function tree2(x, y, size) {
    oval(x + size * 0.25, y + 1, size * 0.45, size * 0.06, '#55665245');
    ctx.fillStyle = '#706447';
    ctx.fillRect(x - 1, y - size * 0.6, 2, size * 0.6);
    const dark = rng.pick(['#427564', '#59815b', '#5d8d71', '#6b915a']);
    const light = rng.pick(['#93af72', '#83a774', '#729969', '#aeae6d']);
    oval(x, y - size * 0.6, size * 0.25, size * 0.43, dark);
    oval(x - size * 0.08, y - size * 0.66, size * 0.2, size * 0.37, light);
    oval(x - size * 0.16, y - size * 0.77, size * 0.075, size * 0.17, '#f7f2ad47');
  }
  for (let x = 0; x < 625; x += rng(6, 14)) tree2(x, floor - rng(8, 14), rng(21, 49));
  if (tower) {
    const H = Number(t.height),
      s = 237 / H,
      leg = Math.max(26, Math.min(51, (H * 0.115) / design.scale)) * design.scale;
    const foot = clamp(leg * s * 1.45, 34, 79);
    const span = t => foot * (0.061 + 0.94 * (1 - t) ** 3.1);
    const level = t => floor - t * 237;
    const ink = '#344f50',
      patina = '#73847b';
    oval(335, floor + 2, foot * 1.76, 6, '#4c625643');
    // Four tapered trusses. A half-bay shift separates front and rear legs.
    for (const back of [true, false])
      for (const sign of [-1, 1]) {
        const center = t => 300 + (back ? 1 : -1) * span(t) * 0.29;
        const truss = (t, d) => [
          center(t) + sign * span(t) * (1 + d * 0.24),
          level(t) + (back ? -1 : 1) * span(t) * 0.071
        ];
        const col = back ? patina : ink;
        for (let j = 0; j < 22; j++) {
          const a = (+0.84 * j) / 22,
            b = (0.84 * (j + 1)) / 22;
          const q = [truss(a, -1), truss(a, 1), truss(b, 1), truss(b, -1)];
          line2(q, col, back ? 0.9 : 1.15, null, true);
          line2([q[0], q[2]], col, 1.1);
          line2([q[1], q[3]], col, 0.82);
        }
        for (const d of [-1, 1])
          line2(
            Array.from({ length: 30 }, (_, i) => truss((0.84 * i) / 29, d)),
            col,
            back ? 1.65 : 2.75
          );
        const [x, y] = truss(0, 0);
        line2(
          [
            [x - foot * 0.37, y + 3],
            [x - foot * 0.26, y - 6],
            [x + foot * 0.24, y - 6],
            [x + foot * 0.32, y + 3]
          ],
          ink,
          1,
          '#b1a38a',
          true
        );
      }
    ctx.beginPath();
    ctx.ellipse(300 - foot * 0.21, floor - 1, foot * 0.81, 37, 0, Math.PI, TAU);
    ctx.lineWidth = 4.1;
    ctx.strokeStyle = ink;
    ctx.stroke();
    for (const [h, w] of [
      [0.18, foot * 1.02],
      [0.427, foot * 0.63],
      [0.84, 14]
    ]) {
      const y = level(h);
      line2(
        [
          [300 - w, y - 5],
          [300 + w, y - 5],
          [298 + w, y + 4],
          [302 - w, y + 4]
        ],
        ink,
        1.8,
        '#c6b182',
        true
      );
      for (let j = 305 - w; j < 298 + w; j += 5)
        line2(
          [
            [j, y - 5],
            [j, y + 4]
          ],
          ink,
          0.95
        );
      line2(
        [
          [298 - w, y - 6],
          [302 + w, y - 6]
        ],
        ink,
        2.7
      );
    }
    for (let j = 10; j < 20; j++)
      line2(
        [
          [300 - span(j / 24), level(j / 24)],
          [300 + span(j / 24), level((j + 1) / 24)]
        ],
        ink,
        1.14
      );
    line2(
      [
        [293, level(0.86)],
        [298, level(0.904)],
        [302, level(0.904)],
        [307, level(0.86)]
      ],
      ink,
      1.5,
      ink,
      true
    );
    line2(
      [
        [300, level(0.9)],
        [300, level(1)]
      ],
      ink,
      2.6
    );
    oval(300, level(1), 2.2, 2.2, '#bd533d');
  } else if (obelisk) {
    const w = clamp(1050 / Number(t.height), 14, 35),
      k = floor - 21;
    oval(361, floor, 161, 10, '#44634e42');
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#af9880' : '#c6b399';
      ctx.fillRect(220 + i * 10, floor - 6 * (i + 1), 160 - i * 20, 6);
    }
    const stone = t.material === 'bronze';
    line2(
      [
        [300 - w, k],
        [300 - w * 0.65, 68],
        [300, 37],
        [300 + w * 0.7, 68],
        [300 + w, k]
      ],
      '#85745f',
      1,
      stone ? '#74a18a' : '#fff4d2',
      true
    );
    line2(
      [
        [300 + 2, k],
        [300 + 2, 72],
        [300, 37],
        [300 + w * 0.7, 68],
        [300 + w, k]
      ],
      '#85745f',
      0.8,
      stone ? '#375e52' : '#b99979',
      true
    );
    line2(
      [
        [300 - w * 0.65, 68],
        [302, 72],
        [300 + w * 0.7, 68]
      ],
      '#86765b',
      1.2
    );
    for (let j = 0; j < 5; j++)
      line2(
        [
          [300 - w * 0.73, 183 + j * 4],
          [298, 183 + j * 4]
        ],
        '#9b896e',
        1
      );
    for (const sign of [-1, 1])
      for (let k = 0; k < 5; k++) tree2(300 + sign * (132 + k * 22), floor - 5 + k * 2, 80 + k * 8);
  } else {
    drawFrontage();
  }
  for (const sign of [-1, 1]) {
    const n = tower || obelisk ? 9 : 4;
    for (let i = 0; i < n; i++)
      tree2(300 + sign * rng(tower || obelisk ? 119 : 236, 318), rng(floor + 9, 300), rng(18, 64));
  }
  function drawFrontage() {
    const axis = design.axis,
      v = normal(axis),
      sin = 0.314,
      cos = Math.sqrt(1 - sin * sin),
      pitch = 0.365;
    const local = p => {
      const d = sub(p, design.centre),
        x = dot(d, axis),
        y = dot(d, v);
      return [cos * x + sin * y, cos * y - sin * x];
    };
    const rings = [f.p, ...(f.holes || [])].map(ps => ps.map(local)),
      shell = rings[0],
      box = bounds(shell);
    const H = Number(t.height),
      levels = Number(t['building:levels']),
      opera = f.landmark === 'opera_house';
    const scale = Math.min(493 / (box[2] - box[0]), 191 / (H + (box[3] - box[1]) * pitch + (opera ? 12 : 0)));
    const base = 248 + box[1] * scale * pitch,
      centre = 300 - (box[2] + box[0]) * 0.5 * scale;
    const project = (p, z) => [centre + p[0] * scale, base - (p[1] * pitch + z) * scale];
    const tint = t['building:material'] === 'brick',
      roof = t['roof:material'];
    const ink = tint ? '#78574b' : '#90795e',
      light = tint ? '#d29677' : '#f5ddb2',
      shade = tint ? '#a9715a' : '#c2a789';
    const slate = roof === 'tiles' ? '#9f5d47' : roof === 'copper' ? '#4d8075' : '#465e67';
    const roofTop = roof === 'tiles' ? '#cc8460' : roof === 'copper' ? '#84af96' : '#758992';
    const eave = H * 0.79;
    // Continue the ground plane beneath the whole building. In a long court
    // the furthest wall may sit well above the foreground tree line.
    const height = base - box[3] * pitch * scale;
    const x1 = centre + box[0] * scale,
      x2 = centre + box[2] * scale;
    line2(
      [
        [x1, height - 3],
        [x2, height - 3],
        [x2 + 12, 255],
        [x1 - 12, 255]
      ],
      null,
      0,
      '#bfcd96',
      true
    );
    line2(
      [
        [267, height],
        [338, height],
        [493, 300],
        [80, 300]
      ],
      null,
      0,
      '#e6d8b1',
      true
    );
    line2(
      shell.map(p => add(project(p, 0), [22, 7])),
      null,
      0,
      '#40544246',
      true
    );
    const walls = [];
    for (const [j, ps] of rings.entries()) {
      if (area(ps) > 0 !== (j === 0)) ps.reverse();
      ps.forEach((a, i) => {
        const b = ps[(i + 1) % ps.length];
        if (a[0] < b[0]) walls.push([a, b]);
      });
    }
    walls.sort(([a, b], [p, q]) => p[1] + q[1] - a[1] - b[1]);
    let front,
      closest = Infinity;
    for (const [a, b] of walls) {
      const local = (s, h) => project(lerp(a, b, s), h);
      const block = (u, l, r, h, col, edge = 0) =>
        line2([local(u, l), local(r, l), local(r, h), local(u, h)], ink, edge, col, true);
      const bright = a[1] > b[1],
        len = dist(a, b),
        columns = Math.max(1, Math.round(len / 4.5));
      block(0, 0, 1, eave, bright ? light : shade, 0.72);
      block(0, 0, 1, 0.94, ink);
      block(0, eave - 0.7, 1, eave, '#fff3cf');
      const midpoint = lerp(a, b, 0.5),
        z = Math.abs(dot(midpoint, [cos, -sin]));
      const isFront = z < 3 && len >= 14 && dot(midpoint, [sin, cos]) < 0;
      if (isFront && z < closest) {
        front = local;
        closest = z;
      }
      for (let j = 0; j < levels; j++) {
        const h = (eave - 1) / levels,
          low = 1 + j * h;
        block(0, low, 1, low + 0.27, bright ? '#cfb591' : ink);
        if (len < 1.2 || b[0] - a[0] < 0.95) continue;
        for (let i = 0; i < columns; i++) {
          const x = (i + 0.5) / columns,
            w = 0.205 / columns;
          const arch = isFront && !j && Math.abs(x - 0.5) < 0.15;
          const y = arch ? 0 : low + h * 0.217;
          block(x - w * 1.32, y - 0.19, x + w * 1.35, low + h * 0.83, bright ? '#fdf4d7' : '#e6ceb1');
          block(x - w, y, x + w, low + h * 0.761, arch ? '#423d35' : bright ? '#446268' : '#374d53');
          if (!arch) block(x - w, y + h * 0.265, x + w, y + h * 0.3, '#dabf96');
        }
      }
      block(0, eave, 1, H, slate, 0.63);
      line2([local(0, eave + 1), local(1, eave + 1)], '#ffffff50', 0.8);
    }
    ctx.beginPath();
    for (const ps of rings) {
      ps.forEach((p, i) => (i ? ctx.lineTo(...project(p, H)) : ctx.moveTo(...project(p, H))));
      ctx.closePath();
    }
    ctx.fillStyle = roofTop;
    ctx.fill('evenodd');
    ctx.strokeStyle = slate;
    ctx.lineWidth = 1;
    ctx.stroke();
    if (front) {
      const [x, y] = front(0.5, eave);
      const half = Math.min(38, (front(1, eave)[0] - front(0, eave)[0]) * 0.5);
      for (let j = 0; j <= 5; j++) {
        const a = j / 5;
        line2([front(a, 0.7), front(a, eave)], ink, 3.6);
        line2([front(a, 0.7), front(a, eave)], '#fff2ce', 2.6);
      }
      line2([front(0, eave - 1), [x, y - half * 0.46], front(1, eave - 1)], ink, 1, '#ffedc9', true);
      line2([front(0, eave), front(1, eave)], ink, 1);
      oval(x, y - half * 0.135, Math.max(1, half * 0.064), Math.max(1, half * 0.064), ink);
      if (f.landmark === 'residence' || f.landmark === 'palace') {
        const y0 = y - half * 0.46;
        line2(
          [
            [x, y0],
            [x, y0 - 24]
          ],
          '#654f38',
          1.2
        );
        line2(
          [
            [x, y0 - 24],
            [x + 15, y0 - 22],
            [x + 14, y0 - 14],
            [x, y0 - 16]
          ],
          null,
          0,
          '#a6533c',
          true
        );
      }
    }
    if (opera) {
      const [x, y] = project([0, 0], H),
        r = 22 * design.scale * scale;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.56, 0, Math.PI, TAU);
      ctx.fillStyle = slate;
      ctx.fill();
      oval(x, y, r, r * 0.13, slate);
      for (let j = 1; j < 7; j++) {
        ctx.beginPath();
        ctx.moveTo(x, y - r * 0.56);
        ctx.quadraticCurveTo(x + r * (j - 3.5) * 0.32, y - r * 0.44, x + r * (j - 3.5) * 0.33, y);
        ctx.strokeStyle = '#e1d699';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
      oval(x, y - r * 0.56, 3, 4, '#ddad5a');
    }
  }
}
