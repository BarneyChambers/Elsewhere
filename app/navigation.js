// Mouse, touch and keyboard use the same map coordinates, route model and
// feature inspector. Preserve native text entry, sliders and button activation.
let keyboardNavigation = false, panelOrigin, routeOrigin, positionTimer, returnResult;
function focusControl(target) {
  if (!target?.isConnected || target === document.body || target.disabled || !target.getClientRects().length)
    target = map;
  target.focus({ preventScroll: true });
}
function openedPanel(id, trigger) {
  panelOrigin = trigger?.closest('.panel') ? map : trigger;
  vp.classList.add('panel-open');
  const sheet = $(id);
  sheet.scrollTop = 0;
  // Inspection sets the feature name after opening the panel. Let that finish
  // before moving focus so a reader gets the actual heading.
  queueMicrotask(() => {
    if (active !== id) return;
    const search = id === 'places' && (keyboardNavigation || map.clientWidth > 650);
    focusControl(search ? $('search') : sheet.querySelector('h2'));
  });
}
function closedPanel(restore) {
  vp.classList.remove('panel-open');
  if (restore) focusControl(panelOrigin);
  panelOrigin = null;
}
function chooseRoute(on) {
  if (on && !routeMode) routeOrigin = active ? map : document.activeElement;
  setRoute(on);
  if (!on) focusControl(routeOrigin);
  else if (keyboardNavigation) focusControl(map);
}
function updateTarget() {
  $('aim-label').textContent = !routeMode ? 'Enter · Inspect centre' :
    waypoints.length === 2 ? 'Enter · New route' :
    waypoints.length === 1 ? 'Enter · Set destination' : 'Enter · Set start';
}
function readPosition() {
  clearTimeout(positionTimer);
  if (!keyboardNavigation) return;
  positionTimer = setTimeout(() => {
    if (document.activeElement !== map) return;
    $('map-readout').textContent = [
      $('district').textContent, 'X ' + Math.round(state.x), 'Y ' + Math.round(state.y),
      'Zoom ' + Number(state.z.toFixed(2))
    ].join(' · ');
  }, 300);
}
function chooseCentre() {
  const point = [state.x, state.y];
  if (routeMode) pickRoute(point);
  else if (active === 'streets') streetView.select(point);
  else if (!shot || shot.preview || pending && !pending.obsolete || latest)
    notify('Wait for this view to finish drawing, then press Enter.');
  else selectFeature(point);
}
function centreKeys(e) {
  if (e.target === map && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    if (!e.repeat) chooseCentre();
    return true;
  }
  if (routeMode && !active && e.key === 'Tab' && $('map-job').hidden) {
    const modes = $('route-modes');
    if (!e.shiftKey && e.target === map) {
      e.preventDefault();
      focusControl(modes.querySelector('[aria-pressed=true]'));
      return true;
    }
    if (e.shiftKey && e.target === modes.firstElementChild) {
      e.preventDefault();
      focusControl(map);
      return true;
    }
  }
  return false;
}
function rememberResult(place) {
  returnResult = { id: place.feature.id, request: nearbyId };
}
function describeResults(rows, list) {
  const amount = rows.length;
  $('search-status').textContent = !amount ? list.textContent :
    amount + (amount === 1 ? ' nearby result. ' : ' nearby results. ') +
    'Closest is ' + rows[0].name + ', ' + measure(rows[0].distance) + '.';
  if (returnResult?.request !== nearbyId) return;
  const index = rows.findIndex(row => row.feature.id === returnResult.id);
  returnResult = null;
  if (index < 0 || active !== 'places' || !document.activeElement.matches('#search, #places h2')) return;
  const button = list.querySelectorAll('.nearby-entry')[index];
  button.scrollIntoView({ block: 'center' });
  focusControl(button);
}
function bindNavigation() {
  for (const sheet of all('.panel')) {
    const title = sheet.querySelector('h2');
    title.id ||= sheet.id + '-heading';
    title.tabIndex = -1;
    sheet.setAttribute('aria-labelledby', title.id);
  }
  for (const button of all('[data-panel]')) button.setAttribute('aria-controls', button.dataset.panel);
  if (window.parent !== window) $('aim').classList.add('embedded');
  window.addEventListener('pointerdown', () => {
    keyboardNavigation = false;
    clearTimeout(positionTimer);
  }, true);
  window.addEventListener('keydown', () => { keyboardNavigation = true; }, true);
  map.addEventListener('focus', readPosition);
  vp.addEventListener('focusin', e => {
    if (!keyboardNavigation || !active || e.target.closest('#map-job')) return;
    const sheet = $(active);
    // Tabbing past the side sheet must never put focus behind the sheet.
    if (!sheet.contains(e.target)) {
      closePanel();
      return;
    }
    if (!e.target.closest('.heading')) e.target.scrollIntoView({ block: 'nearest' });
  });
}
