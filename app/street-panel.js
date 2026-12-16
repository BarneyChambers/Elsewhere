// The moving layer owns only its transparent canvas. Panning, labelling,
// hit testing and export continue to use the ordinary static atlas.
function createStreetView() {
  const canvas = $('street-overlay'),
    g = canvas.getContext('2d');
  const mode = $('flow-mode'),
    slider = $('flow-time'),
    pause = $('flow-pause');
  let net,
    sim,
    seed,
    pendingTile,
    focusTile,
    frameId,
    request = 0,
    selected,
    rows = [],
    heads = [];
  let following = false;
  let paused = reduced,
    time = 0,
    accumulated = 0,
    stamp = 0,
    lastDraw = 0,
    lastStats = 0,
    origin;
  const colour = ['#ad5333', '#26797b', '#e0a331', '#4d678b', '#f6edd7', '#618555', '#8b5471', '#4b535f'];
  const set = (id, text) => {
    const node = $(id);
    if (node.textContent !== String(text)) node.textContent = text;
  };
  let checked, valid;
  const game = () => {
    const progress = worldProgress?.roadLife;
    if (checked !== progress) {
      checked = progress;
      valid = !!progress && validStreetSnapshot(progress);
    }
    return valid && worldProgress.seed === state.seed ? worldProgress : null;
  };
  const readable = n => String(Math.floor(n)).padStart(2, '0');
  const clock = n => readable((n % 1440) / 60) + ':' + readable(n % 60);
  const label = {
    queue: 'In a queue',
    red: 'Waiting at a signal',
    yield: 'Giving way',
    crossing: 'Waiting for a pedestrian',
    parking: 'Pulling in',
    parked: 'Parked',
    end: 'End of the street',
    bend: 'Turning',
    passing: 'Passing',
    reversing: 'Reversing to give way',
    stopping: 'Coasting to a stop',
    collision: 'Crashed',
    breakdown: 'Breakdown',
    abandoned: 'Abandoned'
  };
  function dotAt(x, y, r, fill, stroke) {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = 1.25;
      g.stroke();
    }
  }
  function mark(a, x, y, k, seconds) {
    const id = a.seed ?? hash(a.id, lookupWorld.s);
    if (selected === a.id) dotAt(x, y, Math.max(12, 3.5 * k), '#f5e78c80', '#0c6555');
    if (a.walk) {
      dotAt(x + 1, y + 1, 2.5, '#12403c53');
      dotAt(x, y, Math.max(2.75, k * 0.59), '#134f48', '#fffdf3');
      return;
    }
    const s = clamp(k * 1.12, 2.75, 5.7);
    g.save();
    g.translate(x, y);
    g.rotate(Math.atan2(a.u[1], a.u[0]));
    g.scale(s, s);
    const body = (x, y, w, h, r, c) => {
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
    };
    body(-2.36, -0.77, 4.94, 2.2, 0.49, '#18293044');
    body(-2.33, -1.06, 4.66, 2.12, 0.45, '#243a40');
    body(-2.15, -0.89, 4.3, 1.78, 0.34, colour[id % colour.length]);
    body(-1.44, -0.8, 2.76, 1.6, 0.28, '#253e49');
    body(-1, -0.71, 1.67, 1.42, 0.17, colour[id % colour.length]);
    g.fillStyle = '#fcf3cc';
    for (const side of [-1, 1]) g.fillRect(1.9, side * 0.58 - 0.16, 0.36, 0.32);
    g.fillStyle = a.braking ? '#ff3126' : '#a0473c';
    for (const side of [-1, 1]) g.fillRect(-2.32, side * 0.58 - 0.21, 0.42, 0.42);
    if ((a.indicator || a.incident) && Math.floor(seconds * 2.4) % 2 === 0) {
      g.fillStyle = '#ffc538';
      for (const side of [-1, 1])
        if (a.incident || a.indicator === 2 || a.indicator === side)
          g.fillRect(-1.72, side * 1.08 - 0.27, 1.02, 0.54);
    }
    g.restore();
    if (a.incident) dotAt(x, y - 2 * s, 3.4, '#d65d27', '#fff');
  }
  function draw(agents, seconds) {
    const r = ratio(),
      w = map.clientWidth,
      h = map.clientHeight;
    if (canvas.width !== map.width || canvas.height !== map.height) {
      canvas.width = map.width;
      canvas.height = map.height;
    }
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, w, h);
    const k = 1 / metersPerPixel(state.z);
    for (const head of heads) {
      const x = w / 2 + (head.p[0] - state.x) * k,
        y = h / 2 + (head.p[1] - state.y) * k;
      const fill = { green: '#16d68c', red: '#f24b3e', amber: '#ffc44c' }[aspect(head.timing, seconds)];
      dotAt(x, y, clamp(0.92 * k, 2, 4), fill, '#17342e');
    }
    for (const a of agents) {
      const x = w / 2 + (a.p[0] - state.x) * k,
        y = h / 2 + (a.p[1] - state.y) * k;
      if (x >= -22 && x < w + 22 && y >= -22 && y < h + 22) mark(a, x, y, k, seconds);
    }
  }
  function status(agents, save) {
    const cars = agents.filter(a => !a.walk),
      moving = cars.filter(a => !a.incident && !(a.parked || a.stop?.parked));
    const speed = (moving.reduce((sum, a) => sum + a.speed, 0) * 3.6) / Math.max(1, moving.length);
    const n = cars.filter(a => a.waiting === 'queue' && a.speed < 1).length,
      stranded = cars.filter(a => a.incident).length;
    set('flow-cars', cars.length);
    set('flow-people', agents.length - cars.length);
    set('flow-speed', Math.round(speed));
    set(
      'flow-queues',
      n + ' queued   ·   ' + stranded + ' stranded   ·   ' + new Set(heads.map(h => h.id)).size + ' signals'
    );
    set('flow-title', save ? 'Game at ' + clock(save.clock) : mode.selectedOptions[0].textContent);
    set('flow-status', pendingTile ? 'Surveying' : save || paused ? 'Paused' : 'Live');
    set(
      'flow-note',
      save
        ? 'Current game positions. Resume in 3D to move time forward.'
        : !agents.length
          ? 'No active street traffic here. Try a busier district or a different time of day.'
          : 'Select a car or walker to inspect it. Counts cover the streets around the map centre.'
    );
    $('flow-controls').hidden = !!save;
    $('flow-demo').hidden = !!save;
    const chosen = agents.find(a => a.id === selected);
    $('flow-detail').hidden = !chosen;
    $('flow-stop').hidden = !!save || !chosen || chosen.walk || !!chosen.stop;
    set('flow-stop', chosen?.incident ? 'Clear breakdown' : 'Simulate breakdown');
    if (chosen) {
      const edge = typeof chosen.edge === 'string' ? net.edges.get(chosen.edge) : chosen.edge;
      const movement = label[chosen.incident || chosen.waiting] || (chosen.walk ? 'Walking' : 'Driving');
      const limit = chosen.walk || !edge ? '' : '   ·   ' + Math.round(edge.limit * 3.6) + ' km/h limit';
      set(
        'flow-detail',
        (edge?.name ? edge.name + '   ·   ' : '') +
          movement +
          '   ·   ' +
          Math.round(chosen.speed * 3.6) +
          ' km/h' +
          limit
      );
    }
  }
  function changeTime() {
    set('flow-clock', clock(+slider.value));
    for (const button of all('#flow-presets button'))
      button.setAttribute('aria-pressed', button.value === slider.value ? 'true' : 'false');
    accumulated = 0;
    if (net) sim = new StreetLife(net, lookupWorld.s);
    selected = null;
    following = false;
    lastStats = 0;
  }
  slider.oninput = changeTime;
  mode.onchange = changeTime;
  for (const button of all('#flow-presets button'))
    button.onclick = () => {
      slider.value = button.value;
      changeTime();
    };
  pause.onclick = () => {
    paused = !paused;
    set('flow-pause', paused ? 'Resume' : 'Pause');
    lastStats = 0;
  };
  $('flow-demo').onclick = () => {
    loadSeed('Briar-AFCQWT', false);
    focusMap(11945503.376, 6504345.685, 18.1);
    mode.value = 'explore';
    slider.value = '480';
    changeTime();
    panel('streets');
  };
  $('flow-stop').onclick = () => {
    const c = sim?.travellers.find(a => a.id === selected);
    if (!c || game() || c.walk || c.stop) return;
    if (c.incident) {
      delete c.incident;
      delete c.fault;
      c.risk = 1;
      c.waiting = null;
    } else sim.strand(c, 'breakdown');
    lastStats = 0;
  };
  function locate(p) {
    const mobile = map.clientWidth <= 620;
    const z = Math.max(18.25, state.z),
      scale = metersPerPixel(z);
    focusMap(p[0] + (mobile ? 0 : 130 * scale), p[1] + (mobile ? map.clientHeight * 0.18 * scale : 0), z);
  }
  $('flow-go').onclick = () => {
    if (game()?.p) {
      locate(game().p);
      return;
    }
    if (state.z < 16.5 || !rows.length) {
      focusMap(state.x, state.y, 18.1);
      return;
    }
    if (following) {
      following = false;
      lastStats = 0;
      return;
    }
    const score = c => dist(c.p, [state.x, state.y]) + (c.speed < 2 ? 130 : 0);
    const target =
      rows.find(c => c.id === selected) ||
      rows.filter(c => !c.walk).sort((a, b) => score(a) - score(b))[0] ||
      rows[0];
    selected = target.id;
    following = true;
    locate(target.p);
    lastStats = 0;
  };
  function stop() {
    cancelAnimationFrame(frameId);
    canvas.hidden = true;
    selected = null;
    following = false;
    pendingTile = focusTile = null;
    rows = [];
    heads = [];
    net = sim = undefined;
    request++;
  }
  function update(now) {
    if (active !== 'streets') return;
    frameId = requestAnimationFrame(update);
    if (now - lastDraw < 32 || document.hidden) return;
    const dt = Math.min(0.12, Math.max(0, (now - stamp) / 1000));
    stamp = lastDraw = now;
    if (state.z < 16.5) {
      canvas.hidden = true;
      set('flow-status', 'Zoom in');
      set('flow-note', 'Zoom to street level to see individual drivers, signals and pedestrians.');
      set('flow-action', 'Zoom to street level');
      for (const id of ['flow-cars', 'flow-people', 'flow-speed']) set(id, '–');
      set('flow-queues', '');
      $('flow-detail').hidden = true;
      return;
    }
    const grid = trafficTileSize;
    const tile = [state.x, state.y].map(x => Math.floor(x / grid + 0.5)).join(':');
    if (!pendingTile && focusTile !== tile && !drag && !fly) {
      pendingTile = tile;
      origin = [state.x, state.y];
      worker.postMessage({
        cmd: 'streets',
        seed: state.seed,
        id: ++request,
        origin,
        keep: [...net.patches.keys()]
      });
    }
    const save = game();
    canvas.hidden = false;
    if (save) {
      rows = save.roadLife.agents.concat(
        Object.values(save.vehicles || {})
          .filter(v => v.incident && v.p && v.u)
          .map(v => ({ id: v.id, p: v.p, u: v.u, speed: 0, incident: v.incident }))
      );
    } else {
      const context = { mode: mode.value, focus: origin, radius: streetRadius, minute: +slider.value, time };
      if (!sim.populated && net.patches.size) sim.step(0, context);
      if (!paused) {
        accumulated += dt;
        while (accumulated >= streetStep) {
          context.time = time += streetStep;
          sim.step(streetStep, context);
          accumulated -= streetStep;
        }
      }
      rows = sim.travellers;
    }
    if (following) {
      const a = rows.find(c => c.id === selected);
      if (!a || drag || save) following = false;
      else {
        const [x, y] = screen(a.p);
        if (
          x < 58 ||
          x > map.clientWidth - (map.clientWidth <= 620 ? 38 : 342) ||
          y < 46 ||
          y > map.clientHeight * (map.clientWidth <= 620 ? 0.5 : 0.9)
        )
          locate(a.p);
      }
    }
    draw(rows, save?.time ?? time);
    if (!lastStats || now - lastStats > 350) {
      lastStats = now;
      status(rows, save);
      set(
        'flow-action',
        save
          ? 'Centre on player'
          : following
            ? 'Stop following'
            : !rows.length
              ? 'Zoom to street level'
              : selected
                ? 'Follow selection'
                : 'Follow a driver'
      );
    }
  }
  function receive(message) {
    if (message.id !== request || !net || message.seed !== seed) return;
    focusTile = pendingTile;
    pendingTile = null;
    if (message.error) return;
    const { patches } = message.payload;
    const present = new Set(patches.map(q => q.id));
    for (const id of net.patches.keys()) if (!present.has(id)) net.detach(id);
    for (const { id, patch } of patches) if (patch) net.attach(id, patch);
    heads = [...net.edges.values()]
      .filter(e => e.signal)
      .map(e => ({
        id: e.control,
        p: add(add(e.to.p, e.u, -(e.clearance || 7.5)), e.n, e.offset),
        timing: e.signal
      }));
    lastStats = 0;
  }
  function open() {
    stop();
    seed = state.seed;
    net = new StreetNetwork();
    sim = new StreetLife(net, lookupWorld.s);
    lastStats = stamp = time = 0;
    $('flow-controls').hidden = $('flow-demo').hidden = !!game();
    set('flow-pause', paused ? 'Resume' : 'Pause');
    changeTime();
    if (state.z < 16.5) focusMap(state.x, state.y, 17.8);
    frameId = requestAnimationFrame(update);
  }
  function select(p) {
    following = false;
    const near = rows.filter(c => dist(c.p, p) < Math.max(2.8, metersPerPixel(state.z) * 12));
    selected = near.sort((a, b) => dist2(a.p, p) - dist2(b.p, p))[0]?.id;
    lastStats = 0;
  }
  return { open, stop, receive, select };
}
