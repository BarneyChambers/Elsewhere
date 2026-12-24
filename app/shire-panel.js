// An illustrated field guide. Construction, storeys and roof pitch come
// from the selected parcel. On a place pin the skyline samples actual
// roof coverings in that village. These are sketches, not survey plans.
function inspectShire(f, description) {
  const t = f.tags, church = t.building === 'church', bridge = !!t.bridge;
  const sheet = $('elevation'), ctx = sheet.getContext('2d');
  sheet.width = 1200;
  sheet.height = 600;
  const name = nameOf(f), place = t.place && t.name;
  const paper = '#fff1cd', ink = '#403f34', windowInk = '#2d3938';
  const r = random(hash(f.id, lookupWorld.s));
  const list = $('architectural-facts');
  list.replaceChildren();
  const field = (label, value) => {
    const item = el('div');
    item.append(el('small', null, label), el('b', null, value));
    list.append(item);
  };
  let buildings;
  if (place) {
    buildings = f.shireSurvey?.samples ?? lookupWorld.query(centerBox(f.p[0], 510), 15)
      .filter(h => h.tags.building && isShire(h) && h.id.startsWith(f.id + '/'));
    $('kind').textContent = 'English countryside · ' + word(t.place);
    field('Population', t.population);
    field('Thatched roofs', String(f.shireSurvey?.thatch ?? buildings.filter(h => h.tags['roof:material'] === 'thatch').length));
    field('Buildings', String(f.shireSurvey?.count ?? buildings.length));
  } else if (bridge) {
    $('kind').textContent = 'Village river crossing · ' + description;
    field('Masonry', 'Limestone');
    field('Road width', roadWidth(t) ? roadWidth(t) + ' m' : word(t.highway));
    field('Deck', description);
  } else {
    const label = church ? 'Parish church' : t.building === 'retail' ? 'Village trade' :
      t.house === 'terraced' ? 'Cottage row' : 'Country cottage';
    $('kind').textContent = label + ' · ' + description;
    field('Walls', t['building:material'] === 'stone' ? 'Limestone' : 'Limewash');
    field('Roof', ({ thatch: 'Thatch', stone: 'Stone slates', slate: 'Slate', roof_tiles: 'Clay tiles' })[t['roof:material']]);
    field('Ridge', (buildingHeight(t) + Number(t['roof:height'])).toFixed(1) + ' m');
  }
  sheet.setAttribute('aria-label', 'Illustration of ' + name + ' in the English countryside');
  ctx.scale(2, 2);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  function stroke(ps, tint, width = 1, fill) {
    ctx.beginPath();
    ctx.moveTo(...ps[0]);
    for (let i = 1; i < ps.length; i++) ctx.lineTo(...ps[i]);
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (width) {
      ctx.strokeStyle = tint;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  function block(x, y, w, h, tint) {
    ctx.fillStyle = tint;
    ctx.fillRect(x, y, w, h);
  }
  function dab(x, y, a, b, tint) {
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.ellipse(x, y, a, b, 0, 0, TAU);
    ctx.fill();
  }
  function tree(x, y, h, leaf) {
    stroke([[x, y], [x - h * 0.01, y - h * 0.46], [x + h * 0.17, y - h * 0.68]], '#433f30', h * 0.045);
    for (let j = 0; j < 22; j++) {
      const a = r(0, TAU), k = r(0, 0.27);
      dab(x + Math.cos(a) * h * k, y - h * (0.62 + Math.sin(a) * k * 1.2),
        h * r(0.096, 0.2), h * r(0.14, 0.22), j < 15 ? leaf : r.pick(['#edcb6245', '#172e2843']));
    }
  }
  const sky = ctx.createLinearGradient(0, 0, 0, 178);
  sky.addColorStop(0, '#89b1bd');
  sky.addColorStop(0.76, '#f8edd2');
  sky.addColorStop(1, '#f6dbb1');
  block(0, 0, 600, 300, sky);
  dab(448, 73, 31, 31, '#fff9dbe3');
  for (let i = 0; i < 27; i++) dab(r(0, 600), r(22, 95), r(19, 81), r(0.5, 4), '#fffde048');
  for (let j = 0; j < 5; j++) {
    const curve = x => 109 + j * 28 + 17 * Math.sin(x * 0.011 + j * 2.82) + 6 * Math.sin(x * 0.026 - j);
    const edge = [];
    for (let x = -2; x <= 607; x += 7) edge.push([x, curve(x)]);
    stroke([...edge, [600, 302], [0, 302]], null, 0, ['#98ae96', '#819577', '#b1b56e', '#8e9e5f', '#b9b567'][j]);
    for (let i = 0; i < 120; i++) {
      const x = r(-10, 615);
      dab(x, curve(x), r(3, 15), r(2, 7), ['#798f82', '#59755e', '#466549', '#496646', '#52643c'][j]);
    }
    if (j === 2 || j === 3) for (let x = 15; x < 659; x += r(57, 147)) {
      stroke([[x, curve(x)], [x - 67, curve(x) + 42]], '#606d3d', 3);
      tree(x, curve(x), r(20, 50), '#456249');
    }
  }
  for (const side of [0, 1]) {
    tree(600 * side + r(-14, 30), 226, r(163, 207), '#384f35');
    tree(527 * side + 28, 229, 114, '#556a39');
  }
  function panes(x, y, w, h, tint = paper) {
    block(x - 1.7, y - 1.5, w + 3.4, h + 3.5, tint);
    block(x, y, w, h, windowInk);
    block(x + 1.2, y + 1.5, w * 0.36, h * 0.5, '#91afac');
    block(x + w / 2 - 0.6, y, 1.2, h, tint);
    block(x, y + h * 0.39, w, 0.86, tint);
    block(x - 2, y + h + 1.1, w + 4, 1.1, ink);
  }
  function wall(x, y, w, h, tint) {
    block(x, y, w, h, tint);
    for (let j = 0; j < h - 3; j += 3.1) {
      for (let i = r(0, 5); i < w - 2;) {
        const span = Math.min(w - i, r(3, 12));
        block(x + i, y + j, span - 0.58, 2.46, r.pick(['#fff3c52c', '#48352427', '#fff4ce54', '#67473426']));
        i += span;
      }
    }
  }
  function parish(x, y, size, data) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    const stone = data['building:colour'], roof = data['roof:colour'];
    wall(-92, -55, 184, 55, stone);
    stroke([[-98, -55], [-64, -91], [73, -91], [100, -55]], ink, 1, roof);
    wall(-113, -148, 51, 148, stone);
    block(-77, -148, 15, 148, '#483f324d');
    for (let i = 0; i < 5; i++) block(-113 + i * 10.7, -153, 8, 9, stone);
    for (const h of [1, 48, 100, 143]) block(-115, -h, 55, 3, '#89785e');
    for (const a of [-112, -74]) {
      for (let j = 0; j < 3; j++) block(a + j * 0.61, -40 * (j + 1), 10 - j, 40, '#e4d2ad');
    }
    for (const a of [-103, -88]) block(a, -133, 9, 18, ink);
    dab(-92, -78, 11, 11, ink);
    dab(-92, -78, 9.1, 9.1, '#f0d895');
    stroke([[-92, -85], [-92, -78], [-87, -76]], ink, 1.6);
    for (let i = -38; i < 80; i += 34) {
      stroke([[i - 7, -11], [i - 7, -35], [i, -45], [i + 7, -35], [i + 7, -11]], '#f1dfb8', 2.4, windowInk);
      block(i - 0.8, -39, 1.6, 29, stone);
      block(i - 7, -30, 14, 1.6, stone);
      block(i - 17, -45, 5, 46, '#dac49e');
    }
    ctx.restore();
  }
  function house(x, y, size, data) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    const straw = data['roof:material'] === 'thatch', two = data['building:levels'] === '2';
    const e = two ? -86 : -55, top = e - clamp(+data['roof:height'] * 14, 39, 73);
    const warm = data['building:colour'], roof = data['roof:colour'];
    block(-86, 0, 184, 3, '#483a2656');
    wall(-88, e, 176, -e, warm);
    block(-88, e, 176, 10, '#40312650');
    block(-88, e, 8, -e, '#40312624');
    for (const s of [-1, 1]) {
      const cx = s * 67;
      wall(cx - 6, top - 19, 13, 34, r.pick(['#a55d42', '#bfa682']));
      block(cx - 9, top - 20, 19, 3, '#7e6553');
      for (const pot of [-4, 3]) block(cx + pot, top - 28, 4, 8, '#985237');
      for (let i = 0; i < (two ? 2 : 1); i++) {
        const z = -33 - i * 36;
        panes(48 * s - 11, z, 22, 22);
        if (!i) for (let k = 0; k < 21; k++)
          dab(48 * s + r(-14, 14), z + r(20, 25), 1.9, 2.4, r.pick(['#ac3646', '#495a29', '#edd5ab']));
      }
    }
    const edge = x => e + (straw ? 2.3 * Math.sin(x * 0.089) + 2 : 0);
    const points = [[-84, top], [84, top], [94, e - 2]];
    for (let x = 94; x >= -94; x -= 2) points.push([x, edge(x)]);
    stroke(points, ink, 1, roof);
    for (let i = 0; i < 210; i++) {
      const q = r(-85, 85), z = r(top + 4, e - 6);
      if (straw) stroke([[q, z], [q + q * 0.009, z + r(1.2, 6)]], r.pick(['#68412140', '#ffe9ad50']), 1);
      else block(q, z, r(1.5, 5), 2.8, r.pick(['#e7d7ac32', '#130e0a24']));
    }
    if (!straw) for (let j = top + 4; j < e; j += 4) block(-85, j, 170, 0.6, '#221f1a4b');
    stroke([[-84, top], [85, top]], '#4f412d', straw ? 6.8 : 3.3);
    if (straw) for (let j = -82; j < 83; j += 6.1)
      stroke([[j, top + 2], [j + 3, top + 6.3], [j + 6, top + 2]], '#d5b572', 0.91);
    for (const cx of two ? [0] : [-48, 48]) {
      const by = e + 4;
      stroke([[cx - 13, by], [cx - 13, by - 18], [cx, by - 30], [cx + 13, by - 18], [cx + 13, by]], ink, 1, warm);
      panes(cx - 7, by - 18, 14, 14);
      stroke([[cx - 15, by - 16], [cx, by - 31], [cx + 15, by - 16]], straw ? '#7c5a33' : '#594d42', straw ? 6.5 : 2.7);
    }
    block(-12, -37, 24, 37, '#e2cca7');
    block(-9.8, -35, 19.6, 35, r.pick(['#375044', '#304651', '#834635']));
    block(-5, -29.5, 10, 7, windowInk);
    dab(6, -15, 1.2, 1.2, '#e6c779');
    stroke([[-16, -37], [0, -46], [16, -37]], ink, 2.4);
    if (data.building === 'retail') {
      block(17, -40, 62, 9, '#334d42');
      for (let i = 20; i < 76; i += 4) block(i, -37, r(1.2, 3.2), 3.7, '#d9b771');
    }
    for (const side of [-1, 1]) {
      const x = side * 78;
      for (let j = 0; j < 57; j++) {
        const y = r(0, 43);
        dab(x + r(-13, 13) * (1 - y / 54), -y, 3.4, 3.1, r.pick(['#47532d', '#31482e', '#77843b', '#93443d']));
      }
    }
    ctx.restore();
  }
  if (place) {
    const tower = buildings.find(h => h.tags.building === 'church');
    if (tower) parish(404, 180, 0.81, tower.tags);
    const homes = buildings.filter(h => h !== tower).sort((a, b) => a.id.localeCompare(b.id, 'en'));
    for (let i = 0; i < Math.min(homes.length, 7); i++)
      house(48 + i * 86, 222 + 9 * Math.cos(i), 0.51, homes[i].tags);
  } else if (church) {
    parish(321, 234, 1.39, t);
    for (let j = 0; j < 17; j++) {
      const x = 96 + 24 * j, y = r(244, 272);
      block(x, y - 11, 8, 11, '#857d68');
      dab(x + 4, y - 11, 4, 3, '#aa9b7e');
    }
  } else if (bridge) {
    block(0, 205, 600, 95, '#6a9490');
    for (let i = 0; i < 120; i++) block(r(0, 592), r(211, 298), r(1, 49), r(1, 3), '#f8e9b547');
    for (let i = -1; i <= 1; i++) {
      const x = 300 + 148 * i;
      ctx.beginPath();
      ctx.moveTo(x - 82, 241);
      ctx.lineTo(x - 82, 161 + Math.abs(i) * 10);
      ctx.lineTo(x + 82, 161 + Math.abs(i) * 10);
      ctx.lineTo(x + 82, 241);
      ctx.ellipse(x, 241, 60, 48, 0, 0, Math.PI, true);
      ctx.fillStyle = '#b6a384';
      ctx.fill();
      ctx.strokeStyle = '#806d57';
      ctx.lineWidth = 5;
      ctx.stroke();
      for (let j = 0; j <= 20; j++) {
        const q = Math.PI * j / 20;
        stroke([[x + 61 * Math.cos(q), 241 - 50 * Math.sin(q)], [x + 73 * Math.cos(q), 241 - 61 * Math.sin(q)]], '#eed7ac', 3.1);
      }
    }
  } else {
    house(307, 245, 1.27, t);
    stroke([[251, 307], [308, 247], [327, 247], [381, 307]], null, 0, '#d5c696');
  }
  for (const start of [0, 496]) {
    wall(start - 41, 253, 151, 52, '#aa976e');
    for (let j = 0; j < 140; j++) {
      const x = start + r(-12, 113), y = r(234, 328);
      dab(x, y, 7, 6, r.pick(['#415633', '#35492d', '#7a8637', '#798145']));
      if (j > 80) dab(x, y, 2, 2, r.pick(['#f0dfbe', '#bf4e42', '#e3ab45']));
    }
  }
  for (let j = 0; j < 5100; j++) block(r(0, 600), r(0, 300), r(0.34, 1.42), r(0.61, 1.74), '#401d1010');
}
