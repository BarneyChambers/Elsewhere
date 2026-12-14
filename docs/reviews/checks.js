(() => {
  'use strict';
  const get = id => document.getElementById(id),
    fmt = v => v.toLocaleString('en-GB');
  const element = (tag, txt, cls) => {
    const e = document.createElement(tag);
    if (txt != null) e.textContent = txt;
    if (cls) e.className = cls;
    return e;
  };
  const data = window.elsewhereReviews;
  const results = data.filter(r => r.checks);
  const topics = {
    station: [
      98,
      'Missing rail platforms',
      'A mainline station has no rail platform vertex within 100 m. A nearby platform still needs a walking route to be useful.'
    ],
    schoolDoor: [
      99,
      'Schools without a door',
      'No mapped entrance lies within 5 cm of the school building outline. Check the walk and the shared door node in the export.'
    ],
    residentialDoor: [
      94,
      'Gaps at residential doors',
      'A mapped residential door is more than 5 cm from every ground-level street or path. Private access still counts.'
    ],
    marina: [
      90,
      'Marinas over dry land',
      'More than 1% of the marina samples fall on land. A 4 m grid tests the underlying shoreline inside each basin.'
    ],
    sharedTrack: [
      97,
      'Repeated rail segments',
      'Two mainline ways share the same segment on the same level. Endpoints match to the millimetre. Only repetitions count.'
    ],
    tree: [
      93,
      'Trees on paths',
      'A roadside trunk lies inside a walking or cycling path. The check uses the mapped width or assumes 2 m when absent.'
    ],
    tallVillage: [
      96,
      'Tall village housing',
      'A village under 1,000 residents has at least one residential building with five or more storeys. Review local context before changing it.'
    ]
  };
  const names = { urban: 'City', coast: 'Coast', village: 'Village', port: 'Port', station: 'Station' };
  const rows = { review: 'Visual review', replay: 'Previous fixes', fresh: 'New locations' };
  const picker = get('audit-round');
  const formatShare = v =>
    !v?.total
      ? '—'
      : v.flagged && v.flagged / v.total < 0.001
        ? '<0.1%'
        : Number(((100 * v.flagged) / v.total).toFixed(1)) + '%';
  const pct = v => (v?.total ? (100 * v.flagged) / v.total + '%' : '0%');
  const link = (seed, p, z) =>
    '../../Elsewhere.html#seed=' + encodeURIComponent(seed) + '&x=' + p[0] + '&y=' + p[1] + '&z=' + z;
  let review, mode, selection;
  function address() {
    const hash = '#' + review.id + '/' + mode + '/' + selection;
    if (location.hash !== hash) history.replaceState(null, '', hash);
  }
  function example() {
    const index = Number(get('witness').value);
    const e = review.checks[mode].metrics[selection].examples[index];
    get('feature').textContent = e.id;
    get('inspect').href = link(e.seed, e.p, selection === 'marina' || selection === 'tallVillage' ? 16.5 : 18.5);
  }
  function select(key) {
    selection = key;
    for (const b of get('metrics').children) b.setAttribute('aria-pressed', b.dataset.key === key);
    const [n, title, note] = topics[key],
      metric = review.checks[mode].metrics[key];
    get('finding').textContent = title;
    get('method').textContent = note;
    get('issue').href = 'https://github.com/BarneyChambers/Elsewhere/issues/' + n;
    get('issue').textContent = '#' + n + ' ↗';
    const original = data.find(r => r.closeups[n]);
    const scene = original.scenes.find(s => s.issues.includes(n));
    get('picture').src = original.id + '/' + original.closeups[n].file + '.webp';
    get('picture').alt = original.closeups[n].name + ' in the original issue';
    get('proof').href = 'index.html#' + original.id + '/' + scene.slug + '/' + n;
    const den = metric?.sites || 0,
      num = metric?.affected || 0;
    get('frequency').textContent = den
      ? num + ' of ' + den + ' eligible sites flagged.'
      : 'No eligible sites in this sample.';
    const examples = metric?.examples || [];
    get('witnesses').hidden = !examples.length;
    get('resolved').hidden = !!examples.length;
    if (examples.length) {
      const menu = get('witness');
      menu.replaceChildren(
        ...examples.map((e, i) => new Option((names[e.category] || e.category) + ' · ' + e.seed, i))
      );
      example();
    } else
      get('resolved').textContent = den
        ? 'No flags here. The original report remains available above.'
        : 'Use the other sample or open the original report.';
    address();
  }
  function sample(group) {
    mode = group;
    for (const id of ['fixed', 'rotating']) get(id).setAttribute('aria-pressed', group === id);
    const set = review.checks[group],
      fixed = group === 'fixed',
      earlier = fixed ? results[results.indexOf(review) + 1]?.checks.fixed : null;
    get('scope').textContent =
      set.sites +
      ' locations across ' +
      set.seeds +
      ' seeds. ' +
      (fixed ? 'The same coordinates return each round.' : 'Each round draws a new set of places.') +
      ' Choose a check to see the evidence.';
    const grid = get('metrics');
    grid.replaceChildren();
    for (const [k, [, name]] of Object.entries(topics)) {
      const current = set.metrics[k],
        old = earlier?.metrics[k];
      const control = element('button', null, 'metric grid-row');
      control.type = 'button';
      control.dataset.key = k;
      control.setAttribute('aria-controls', 'evidence');
      const ratio = current ? fmt(current.flagged) + ' / ' + fmt(current.total) : 'No cases';
      control.append(element('strong', name), element('span', ratio, 'total'), element('b', formatShare(current)));
      const meter = element('span', null, 'meter');
      const bar = element('i');
      bar.style.width = pct(current);
      meter.append(bar);
      if (old?.total) {
        const anchor = element('em');
        anchor.style.left = 'clamp(0px, ' + pct(old) + ', calc(100% - 2px))';
        meter.append(anchor);
        control.title =
          'Previous sample · ' + fmt(old.flagged) + ' / ' + fmt(old.total) + ' (' + formatShare(old) + ')';
      }
      control.append(meter);
      control.addEventListener('click', () => select(k));
      grid.append(control);
    }
    get('guide').textContent =
      (earlier ? 'The vertical mark shows the previous fixed sample. ' : '') +
      'Counts use the objects present at the time of each survey. A flag is a reason to inspect a place. Samples target particular settings and cannot estimate worldwide prevalence.';
    select(selection);
  }
  function show(entry) {
    review = entry;
    picker.value = entry.id;
    const c = entry.checks;
    get('capture').textContent =
      'Survey ' +
      entry.id +
      '  ·  ' +
      new Date(entry.captured).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC'
      });
    get('revision-link').textContent = 'Build ' + c.revision.slice(0, 8) + ' ↗';
    get('revision-link').href = 'https://github.com/BarneyChambers/Elsewhere/commit/' + c.revision;
    get('gallery').href = 'index.html#' + entry.id + '/' + entry.scenes[0].slug;
    get('raw').href = entry.id + '/checks.json';
    const groups = Object.values(c.continuity);
    const sum = fn => groups.reduce((s, r) => s + fn(r), 0);
    const views = sum(r => r.views);
    const overview = get('overview');
    overview.replaceChildren();
    for (const [count, what, detail] of [
      [
        views,
        'Views checked',
        c.continuity.replay.views + ' revisited · ' + (views - c.continuity.replay.views) + ' new'
      ],
      [sum(r => r.pan.checked), 'Tile comparisons', sum(r => r.pan.conflicts) + ' feature conflicts'],
      [sum(r => r.zoom.checked), 'Zoom comparisons', sum(r => r.zoom.conflicts) + ' feature conflicts']
    ]) {
      const box = element('div');
      box.append(element('b', fmt(count)), element('span', what), element('p', detail));
      overview.append(box);
    }
    const body = get('windows');
    body.replaceChildren();
    for (const [group, name] of Object.entries(rows)) {
      const row = element('tr'),
        g = c.continuity[group];
      const fraction = k => (g[k].active ? g[k].flagged + ' / ' + g[k].active : '—');
      for (const txt of [name, g.views, fraction('pan'), fraction('zoom')]) row.append(element('td', txt));
      body.append(row);
    }
    get('limits').textContent =
      'Conflicts are shown as affected views out of views with comparable features. ' +
      (views - sum(r => r.zoom.active)) +
      ' views had no persistent features at the next zoom. Map links open the current local viewer, which can differ from the saved build.';
    get('conflicts').replaceChildren(
      ...c.conflicts.map(a => {
        const e = element(
          'a',
          rows[a.source] +
            ' · ' +
            a.label +
            ' · ' +
            (a.kind === 'pan' ? 'tile' : 'zoom') +
            ' · ' +
            a.example.kind +
            ' ' +
            a.example.id +
            ' ↗'
        );
        e.href = link(a.seed, a.example.p, a.z);
        e.target = '_blank';
        e.rel = 'noopener';
        return e;
      })
    );
    sample(mode);
  }
  function openHash() {
    const [id, g, k] = location.hash.slice(1).split('/');
    mode = g === 'rotating' ? 'rotating' : 'fixed';
    selection = Object.hasOwn(topics, k) ? k : 'station';
    show(results.find(r => r.id === id) || results[0]);
  }
  for (const r of results) picker.add(new Option('Review ' + r.id, r.id));
  get('fixed').onclick = () => sample('fixed');
  get('rotating').onclick = () => sample('rotating');
  picker.onchange = () => show(results.find(r => r.id === picker.value));
  get('witness').onchange = example;
  window.addEventListener('hashchange', openHash);
  openHash();
})();
