// A section through both actual thresholds. Plot depth and the two stair
// runs are in metres. The dashed survey is the grade before the pads are cut.
function drawSplitSection(canvas, f, world) {
  const s = f.split,
    ctx = canvas.getContext('2d');
  canvas.width = 1200;
  canvas.height = 600;
  canvas.setAttribute(
    'aria-label',
    'Street to raised garden. ' + s.count + ' steps indoors and ' + (18 - s.count) + ' outside.'
  );
  ctx.scale(2, 2);
  const width = 496 / s.endPlot,
    unit = Math.min(22, width * 1.24),
    base = 235;
  const X = d => 55 + d * width,
    Y = h => base - (h - s.front) * unit;
  const rect = (a, b, low, high, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(X(a), Y(high), X(b) - X(a), Y(low) - Y(high));
  };
  const line = (pts, c, w = 2) => {
    ctx.beginPath();
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    for (const [i, [a, b]] of pts.entries()) i ? ctx.lineTo(X(a), Y(b)) : ctx.moveTo(X(a), Y(b));
    ctx.stroke();
  };
  const disk = (x, y, r, c) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(X(x), Y(y), r, 0, 2 * Math.PI);
    ctx.fill();
  };
  const { front, rear, garden, start, end, depth, foot, head, endPlot, count } = s;
  const ink = '#425954',
    plinth = '#baa997',
    paper = '#fff8ea',
    roof = '#8a4e37';
  const sky = ctx.createLinearGradient(0, 0, 0, 238);
  sky.addColorStop(0, '#cce3e6');
  sky.addColorStop(1, '#fff7d9');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 600, 300);
  disk(endPlot - 1, front + 7.1, 25, '#fff7d0');
  for (let row = 0; row < 2; row++) {
    ctx.fillStyle = row ? '#b1c5a0' : '#9bbeb1';
    ctx.beginPath();
    ctx.moveTo(0, 300);
    for (let x = 0; x <= 610; x += 8)
      ctx.lineTo(x, 122 + 43 * row + Math.sin(x / 53 + row) * 14 + Math.sin(x / 89 + row * 4) * 27);
    ctx.lineTo(610, 300);
    ctx.fill();
  }
  const levels = Number(f.tags['building:levels']),
    h = buildingHeight(f.tags);
  rect(-4, endPlot + 4, front - 4, front - 0.12, '#d4c2a7');
  line(
    [
      [-4, front],
      [0, front]
    ],
    ink,
    4
  );
  rect(0, depth, front - 1, front, plinth);
  rect(start, depth, front - 1, rear, plinth);
  function wing(a, b, y) {
    rect(a, b, y, y + h, paper);
    for (let i = 0; i < levels; i++) {
      const floor = y + (i * h) / levels,
        mid = (a + b) / 2;
      rect(mid - 0.72, mid + 0.72, floor + 0.8, floor + 2.4, '#86b5bd');
      rect(mid - 0.79, mid + 0.79, floor + 0.73, floor + 0.87, ink);
      rect(mid - 0.045, mid + 0.045, floor + 0.8, floor + 2.4, paper);
      rect(a, b, floor - 0.1, floor + 0.09, ink);
      rect(a, a + 0.15, floor + 2.31, floor + h / levels, ink);
      rect(b - 0.15, b, floor + 2.31, floor + h / levels, ink);
    }
    line(
      [
        [a - 0.23, y + h],
        [b + 0.16, y + h + 0.46]
      ],
      roof,
      6
    );
  }
  rect(start, end, front, rear + h, paper);
  wing(0, start, front);
  wing(end, depth, rear);
  line(
    [
      [start, front + h + 0.46],
      [start, rear + h]
    ],
    ink,
    2.6
  );
  line(
    [
      [start, rear + h],
      [end, rear + h]
    ],
    roof,
    6
  );
  rect(depth, foot, front - 0.25, rear, plinth);
  rect(head, endPlot, front - 0.25, garden, plinth);
  for (let x = head + 0.23; x < endPlot - 0.12; x += 0.65) {
    line(
      [
        [x, front],
        [Math.min(x + 1.4, endPlot), garden - 0.16]
      ],
      '#9e8c77',
      1
    );
  }
  rect(head, endPlot, garden - 0.17, garden + 0.07, '#5a8454');
  const tree = endPlot - 1.01;
  line(
    [
      [tree, garden],
      [tree, garden + 1.98]
    ],
    ink,
    4
  );
  disk(tree - 0.48, garden + 1.57, 13, '#668b51');
  disk(tree + 0.41, garden + 1.86, 15, '#7ba15f');
  disk(tree - 0.1, garden + 2.35, 15, '#577e53');
  const stairs = (a, b, low, n, indoor) => {
    for (let i = 0; i < n; i++) {
      const x = mix(a, b, i / n),
        x2 = mix(a, b, (i + 1) / n);
      const y = low + (i + 1) * 0.17;
      rect(x, x2, front - 0.2, y, plinth);
      line(
        [
          [x, y - 0.17],
          [x, y],
          [x2, y]
        ],
        ink,
        2
      );
    }
    line(
      [
        [a, low + 0.94],
        [b, low + n * 0.17 + 0.94]
      ],
      indoor ? roof : ink,
      2.6
    );
    for (const x of [a, b])
      line(
        [
          [x, x === a ? low : low + n * 0.17],
          [x, (x === a ? low : low + n * 0.17) + 0.94]
        ],
        ink,
        1.6
      );
  };
  stairs(start, end, front, count, true);
  stairs(foot, head, rear, 18 - count, false);
  const ground = Array.from({ length: 31 }, (_, i) => {
    const d = (i * endPlot) / 30;
    return [d, world.groundAt(...add(s.origin, normal(s.u), d))];
  });
  ctx.setLineDash([5, 5]);
  line(ground, '#865632', 2);
  ctx.setLineDash([]);
  for (const [d, y] of [
    [0, front],
    [depth, rear],
    [head, garden]
  ]) {
    disk(d, y, 7, '#f9fcf4');
    disk(d, y, 4.6, '#14695a');
  }
  ctx.fillStyle = '#fffaf1';
  ctx.fillRect(0, 254, 600, 46);
  ctx.fillStyle = ink;
  ctx.font = '600 19px "Noto Sans", sans-serif';
  ctx.textAlign = 'center';
  for (const [x, label] of [
    [88, 'Street'],
    [300, '+' + (rear - front).toFixed(2) + ' m'],
    [512, '+' + (garden - front).toFixed(2) + ' m']
  ])
    ctx.fillText(label, x, 284);
}
