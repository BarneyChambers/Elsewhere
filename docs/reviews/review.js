(() => {
  'use strict';
  const reviews = window.elsewhereReviews;
  const byId = id => document.getElementById(id);
  const picker = byId('round'),
    list = byId('list'),
    filter = byId('filter');
  const map = byId('map'),
    slider = byId('split'),
    modes = document.querySelectorAll('[data-size]');
  const names = {
    world: 'World',
    biome: 'Landscape',
    metro: 'Metropolis',
    ward: 'District',
    street: 'Street level',
    coast: 'Coast'
  };
  const label = item => names[item.category] || item.category[0].toUpperCase() + item.category.slice(1);
  let review,
    visible,
    current,
    selected,
    split = 50;
  const make = (tag, content) => {
    const el = document.createElement(tag);
    el.textContent = content;
    return el;
  };
  for (const entry of reviews) {
    picker.add(new Option('Review ' + entry.id + '  ·  ' + entry.captured.slice(11, 16) + ' UTC', entry.id));
  }

  function showSplit(value) {
    const paired = !!selected.revision;
    if (paired) split = Number(value);
    const amount = paired ? split : 100;
    slider.value = amount;
    slider.hidden = !paired;
    map.style.setProperty('--split', amount + '%');
    byId('handle').hidden = amount === 0 || amount === 100;
    byId('first').hidden = amount < 26;
    byId('last').hidden = amount > 74;
    byId('first').textContent = paired ? 'Before' : 'Reviewed';
    for (const button of modes) {
      button.disabled = !paired;
      button.setAttribute('aria-pressed', (amount === 0 || amount === 100 ? amount : 50) === +button.dataset.size);
    }
    byId('full').href = byId(amount === 100 ? 'before' : 'after').src;
    byId('full').title = 'Open the ' + (amount === 100 ? 'reviewed' : 'follow-up') + ' image at full resolution';
    slider.setAttribute('aria-valuetext', amount + '% before, ' + (100 - amount) + '% after');
  }

  const issueURL = n => 'https://github.com/BarneyChambers/Elsewhere/issues/' + n;
  function showIssues(numbers) {
    const issues = byId('issues');
    issues.replaceChildren();
    for (const num of numbers) {
      const row = make('article', ''),
        a = make('a', '');
      a.href = issueURL(num);
      a.target = '_blank';
      a.rel = 'noopener';
      a.append(make('b', '#' + num), make('span', review.notes[num] + ' ↗'));
      row.append(a);
      if (review.closeups[num] && selected !== review.closeups[num]) {
        const detail = make('button', 'Close-up');
        detail.setAttribute('aria-label', 'Show close-up for issue ' + num);
        detail.onclick = () => {
          choose(current, true, num);
          byId('back').focus({ preventScroll: true });
          byId('return').scrollIntoView({ block: 'start' });
        };
        row.append(detail);
      }
      const outcome = review.results[num];
      const description = make('p', outcome || 'Awaiting check');
      if (!outcome) description.className = 'pending';
      row.append(description);
      issues.append(row);
    }
    if (!numbers.length) issues.append(make('p', 'No issues linked to this view.'));
  }
  function choose(index, reveal = true, number) {
    current = (index + visible.length) % visible.length;
    const scene = visible[current],
      focus = scene.issues.includes(number),
      detail = focus && review.closeups[number],
      pick = detail || scene,
      base = review.id + '/' + (detail ? detail.file : scene.slug),
      fragment = '#' + review.id + '/' + scene.slug + (focus ? '/' + number : '');
    selected = detail || review;
    byId('return').hidden = !focus;
    if (focus) {
      byId('ticket').href = issueURL(number);
      byId('ticket').textContent = 'Issue #' + number + ' ↗';
    }
    for (const button of list.children) button.removeAttribute('aria-current');
    const item = list.children[current];
    item.setAttribute('aria-current', 'true');
    if (reveal) {
      if (list.scrollWidth > list.clientWidth)
        list.scrollLeft = item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
      else {
        const bounds = item.getBoundingClientRect(),
          aside = list.parentElement;
        const area = aside.getBoundingClientRect();
        if (bounds.top < area.top) aside.scrollTop += bounds.top - area.top - 12;
        if (bounds.bottom > area.bottom) aside.scrollTop += bounds.bottom - area.bottom + 12;
      }
    }
    document.title = pick.name + ' · Review ' + review.id + ' · Elsewhere';
    byId('count').textContent = current + 1 + ' / ' + visible.length;
    byId('prev').disabled = byId('next').disabled = visible.length === 1;
    byId('type').textContent = (detail ? 'Close-up · ' + scene.name : label(pick)) + '  /  Zoom ' + pick.z;
    byId('name').textContent = pick.name;
    byId('before').src = base + '.webp';
    byId('after').src = base + (selected.revision ? '-after' : '') + '.webp';
    byId('before').alt = 'Reviewed map of ' + pick.name;
    byId('after').alt = selected.revision ? 'Follow-up map of ' + pick.name : '';
    showSplit(split);
    byId('revision').textContent = selected.revision
      ? 'Follow-up · ' + selected.revision
      : selected.original
        ? 'Reviewed · ' + selected.original
        : 'Awaiting follow-up';
    byId('seed').textContent = pick.seed;
    byId('scale').textContent = pick.scale + ' m/px · 1280 × 820';
    byId('launch').href = '../../Elsewhere.html' + pick.camera;
    byId('match').textContent = pick.match + ' ↗';
    byId('match').href = pick.url;
    byId('ground').textContent = 'Approx. ' + pick.ground + ' m/px';
    showIssues(focus ? [number] : pick.issues);
    if (location.hash !== fragment) history.replaceState(null, '', fragment);
  }
  function populate(id, slug, number) {
    review = reviews.find(r => r.id === id) || reviews[0];
    picker.value = review.id;
    document.querySelector('.checks-link').href = 'checks.html' + (review.checks ? '#' + review.id : '');
    filter.disabled = !review.scenes.some(p => p.issues.length);
    if (filter.disabled) filter.checked = false;
    visible = review.scenes.filter(p => !filter.checked || p.issues.length);
    list.replaceChildren(
      ...visible.map((p, i) => {
        const button = make('button', ''),
          image = new Image(),
          span = make('span', '');
        image.src = review.id + '/' + p.slug + '.webp';
        image.alt = '';
        const name = make('b', p.name);
        name.dir = 'auto';
        span.append(make('em', p.slug.slice(0, 2) + '  ·  ' + label(p)), name);
        button.append(image, span);
        button.title = p.name;
        button.addEventListener('click', () => choose(i, false));
        return button;
      })
    );
    choose(
      Math.max(
        0,
        visible.findIndex(p => (slug ? p.slug === slug : p.issues.length))
      ),
      true,
      Number(number)
    );
  }
  byId('prev').onclick = () => choose(current - 1);
  byId('next').onclick = () => choose(current + 1);
  picker.onchange = () => populate(picker.value, visible[current].slug);
  filter.onchange = () => populate(review.id, visible[current].slug);
  slider.oninput = () => showSplit(slider.value);
  for (const button of modes) button.onclick = () => showSplit(button.dataset.size);
  byId('back').onclick = () => {
    choose(current);
    byId('name').scrollIntoView({ block: 'center' });
  };

  // Search the complete local catalogue. One issue may be visible at several
  // locations. Keep a single result and prefer its diagnostic camera.
  const finder = byId('finder'),
    term = byId('term'),
    pending = byId('awaiting'),
    matches = byId('matches');
  const normalise = s => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
  const index = reviews
    .flatMap(r =>
      Object.keys(r.notes)
        .map(Number)
        .map(n => {
          const scenes = r.scenes.filter(s => s.issues.includes(n)),
            detail = r.closeups[n];
          return {
            r,
            n,
            scenes,
            detail,
            search: normalise(
              [
                r.notes[n],
                r.results[n],
                detail?.name,
                detail?.seed,
                detail?.match,
                ...scenes.flatMap(s => [s.name, s.seed, s.category, s.match])
              ].join(' ')
            )
          };
        })
    )
    .sort((a, b) => b.n - a.n);
  function renderMatches() {
    const query = normalise(term.value.trim());
    const number = /^#?\d+$/.test(query) ? Number(query.replace('#', '')) : null;
    const words = query.split(/\s+/);
    const found = index.filter(
      ({ n, r, search }) =>
        (!pending.checked || !r.results[n]) &&
        (number !== null ? n === number : words.every(word => search.includes(word)))
    );
    byId('hits').textContent = found.length + ' ' + (found.length === 1 ? 'issue' : 'issues');
    matches.replaceChildren();
    for (const { r, n, scenes, detail } of found) {
      const button = make('button', '');
      const title = make('span', ''),
        meta = make('em', 'Review ' + r.id + ' · ' + (detail ? 'Close-up · ' : '') + scenes[0].name);
      title.append(make('strong', r.notes[n]), meta);
      const num = make('b', '#' + n);
      if (!r.results[n]) num.className = 'pending';
      button.append(num, title);
      button.onclick = () => {
        finder.close();
        filter.checked = false;
        populate(r.id, scenes[0].slug, n);
        byId('back').focus({ preventScroll: true });
        window.scrollTo(0, 0);
      };
      matches.append(button);
    }
    if (!found.length) matches.append(make('p', 'No matching checks. Try a different issue number or topic.'));
    matches.scrollTop = 0;
  }
  function openFinder() {
    if (finder.open) return;
    renderMatches();
    finder.showModal();
    term.select();
  }
  byId('find-open').onclick = openFinder;
  byId('find-close').onclick = () => finder.close();
  term.oninput = pending.onchange = renderMatches;
  term.onkeydown = e => {
    if (e.isComposing) return;
    if (e.key === 'Enter') {
      // Selecting a result moves focus to Back. Do not activate it on the same keystroke.
      e.preventDefault();
      matches.querySelector('button')?.click();
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      matches.querySelector('button')?.focus();
    }
  };
  matches.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling || term;
      next?.focus();
    }
  };
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !finder.open && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      openFinder();
    }
  });
  function openHash() {
    filter.checked = false;
    populate(...location.hash.slice(1).split('/'));
  }
  window.addEventListener('hashchange', openHash);
  openHash();
})();
