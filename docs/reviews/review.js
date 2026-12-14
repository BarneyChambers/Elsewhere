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
    if (review.revision) split = Number(value);
    const amount = review.revision ? split : 100;
    slider.value = amount;
    slider.hidden = !review.revision;
    map.style.setProperty('--split', amount + '%');
    byId('handle').hidden = amount === 0 || amount === 100;
    byId('first').hidden = amount < 26;
    byId('last').hidden = amount > 74;
    byId('first').textContent = review.revision ? 'Before' : 'Reviewed';
    for (const button of modes) {
      button.disabled = !review.revision;
      button.setAttribute('aria-pressed', (amount === 0 || amount === 100 ? amount : 50) === +button.dataset.size);
    }
    byId('full').href = byId(amount === 100 ? 'before' : 'after').src;
    byId('full').title = 'Open the ' + (amount === 100 ? 'reviewed' : 'follow-up') + ' image at full resolution';
    slider.setAttribute('aria-valuetext', amount + '% before, ' + (100 - amount) + '% after');
  }
  function choose(index, reveal = true) {
    current = (index + visible.length) % visible.length;
    const pick = visible[current],
      base = review.id + '/' + pick.slug;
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
    byId('type').textContent = label(pick) + '  /  Zoom ' + pick.z;
    byId('name').textContent = pick.name;
    byId('before').src = base + '.webp';
    byId('after').src = base + (review.revision ? '-after' : '') + '.webp';
    byId('before').alt = 'Reviewed map of ' + pick.name;
    byId('after').alt = review.revision ? 'Follow-up map of ' + pick.name : '';
    showSplit(split);
    byId('revision').textContent = review.revision ? 'Follow-up · ' + review.revision : 'Awaiting follow-up';
    byId('seed').textContent = pick.seed;
    byId('scale').textContent = pick.scale + ' m/px · 1280 × 820';
    byId('launch').href = '../../Elsewhere.html' + pick.camera;
    byId('match').textContent = pick.match + ' ↗';
    byId('match').href = pick.url;
    byId('ground').textContent = 'Approx. ' + pick.ground + ' m/px';
    const issues = byId('issues');
    issues.replaceChildren();
    for (const num of pick.issues) {
      const a = make('a', '');
      a.href = 'https://github.com/BarneyChambers/Elsewhere/issues/' + num;
      a.target = '_blank';
      a.rel = 'noopener';
      a.append(make('b', '#' + num), make('span', review.notes[num] + ' ↗'));
      issues.append(a);
    }
    if (!pick.issues.length) issues.append(make('p', 'No issues linked to this view.'));
    if (location.hash !== '#' + base) history.replaceState(null, '', '#' + base);
  }
  function populate(id, slug) {
    review = reviews.find(r => r.id === id) || reviews[0];
    picker.value = review.id;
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
      )
    );
  }
  byId('prev').onclick = () => choose(current - 1);
  byId('next').onclick = () => choose(current + 1);
  picker.onchange = () => populate(picker.value, visible[current].slug);
  filter.onchange = () => populate(review.id, visible[current].slug);
  slider.oninput = () => showSplit(slider.value);
  for (const button of modes) button.onclick = () => showSplit(button.dataset.size);
  function openHash() {
    filter.checked = false;
    populate(...location.hash.slice(1).split('/'));
  }
  window.addEventListener('hashchange', openHash);
  openHash();
})();
