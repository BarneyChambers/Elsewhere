// Opt in with data-atlas="1" on a same-origin iframe. The host sets
// data-viewport, data-survivor, data-link and data-close-keys before srcdoc.
// Revisions distinguish successive loads, including A → B → A.
function connectAtlas(frame) {
  let revision = 0, live, previous, previousTrip;
  const host = frame.closest('#atlas');
  const seed = $('seed');
  const edited = () => seed.value !== state.seed;
  // Activation can race the next paint or message. Let the host sample the
  // exact camera and pending edit synchronously, without submitting a form.
  window.atlasView = () => lookupWorld && ({
    source: 'elsewhere-atlas', generator: GENERATOR_ID, revision,
    planKey: JSON.stringify([GENERATOR_ID, state.seed, 'world', 1]),
    seed: state.seed, lakeStage: lookupWorld.lakeStage, x: state.x, y: state.y, z: state.z,
    journey: journey?.p || null, plan: usableRoute(journey) ? journey : null, mode: travelMode, pending: edited()
  });
  // The srcdoc URL itself is opaque. Use its same-origin owner's location.
  const owner = frame.ownerDocument?.location;
  const targetOrigin = owner?.protocol === 'https:' || owner?.protocol === 'http:' ? owner.origin : '*';
  const sendView = () => window.parent.postMessage(window.atlasView(), targetOrigin);
  if (host) {
    // Leave room for Back and travel at the ends of the native toolbar.
    const bar = host.querySelector('.atlasbar'), where = host.querySelector('#where3d');
    const style = document.createElement('style');
    style.textContent = `
      #toolbar{height:var(--bar-height);padding:0 var(--bar-right) 0 var(--bar-left);gap:12px;
        background:#0b2532;color:#f7edd4;border-bottom:1px solid #dfae68}
      #toolbar .brand,#toolbar .divider{display:none}
      #toolbar #seed-form{flex:1;min-width:0;max-width:430px;color:#fff;background:#061925;border-color:#a58459;
        border-radius:1px;height:38px}
      #toolbar #seed-form:focus-within{border-color:#ffcf69;box-shadow:0 0 0 1px #ffcf69}
      #toolbar #seed-form label,#toolbar #random{color:#ffcf69}
      #toolbar #seed-form input{flex:1;width:auto;color:#fff;min-width:25px}
      #toolbar #apply{border-radius:1px;background:#ffcf69;color:#321918}
      #toolbar button:focus-visible{outline:2px solid #ffcf69;outline-offset:2px}
      #toolbar nav button{border:1px solid #a58459;background:#0b2532;border-radius:1px;color:#f7edd4;
        text-transform:uppercase;font:600 12px system-ui,sans-serif;letter-spacing:.045em;padding:0 11px;
        gap:7px;height:38px;width:auto;margin:0}
      #toolbar nav button:is(:hover,[aria-expanded=true]),#toolbar #random:hover{background:#74351d;color:#fff}
      .short-bar #toolbar nav button{padding:0;width:35px;justify-content:center}
      .short-bar #toolbar nav button span{display:none}
      .two-rows #toolbar{padding:var(--bar-height) 9px 5px;height:calc(var(--bar-height) + 47px)}
      .two-rows #toolbar #seed-form{max-width:none}
      body.clean::before{content:"";background:#0b2532;flex:none;height:var(--bar-height)}
      #map:focus-visible{outline:3px solid #ae5721;outline-offset:-3px}
    `;
    document.head.append(style);
    const layout = () => {
      const box = frame.getBoundingClientRect();
      const left = Math.ceil(bar.firstElementChild.getBoundingClientRect().right - box.left + 12);
      const right = Math.ceil(box.right - where.getBoundingClientRect().left + 12);
      const root = document.documentElement;
      const stacked = box.width - left - right < 340;
      root.style.setProperty('--bar-left', left + 'px');
      root.style.setProperty('--bar-right', right + 'px');
      root.style.setProperty('--bar-height', Math.ceil(bar.getBoundingClientRect().height) + 'px');
      root.classList.toggle('two-rows', stacked);
      root.classList.toggle('short-bar', (stacked ? box.width : box.width - left - right) < 560);
      // Wrapping the controls changes the canvas height even if the iframe
      // has not resized. Keep the selected point at the centre of the map.
      if (map.style.width && (map.clientWidth !== vp.clientWidth || map.clientHeight !== vp.clientHeight))
        resize();
    };
    const observer = new ResizeObserver(layout);
    for (const el of [bar, ...bar.children, frame, vp]) observer.observe(el);
    addEventListener('pagehide', () => observer.disconnect(), { once: true });
    layout();
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) map.focus({ preventScroll: true });
    });
  }
  const marker = document.createElement('div'), target = document.createElement('div');
  marker.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;width:17px;height:17px;background:#146f77;border:2px solid white;box-shadow:0 0 0 2px #153f4d,0 2px 8px #0005;clip-path:polygon(50% 0,100% 100%,50% 78%,0 100%);z-index:1';
  target.style.cssText = 'box-sizing:border-box;position:absolute;left:50%;top:50%;pointer-events:none;width:23px;height:23px;transform:translate(-50%,-50%);border:2px solid #d3541b;border-radius:50%;box-shadow:0 0 0 2px #fffc,inset 0 0 0 1px #fffc;z-index:1';
  marker.hidden = true;
  vp.insertBefore(marker, map.nextSibling);
  vp.insertBefore(target, map.nextSibling);

  function place() {
    marker.hidden = !live?.p;
    if (marker.hidden) return;
    const [x, y] = screen(live.p);
    marker.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%) rotate(' +
      (live.camYaw || 0) + 'rad)';
  }
  function sync() {
    if (!lookupWorld) return;
    const key = [revision, state.x, state.y, state.z, travelMode, edited(), map.clientWidth, map.clientHeight].join('/');
    if (key === previous && previousTrip === journey) return;
    previous = key;
    previousTrip = journey;
    sendView();
    place();
  }
  seed.addEventListener('input', sync);
  addEventListener('message', e => {
    const q = e.data;
    if (e.source !== window.parent || (targetOrigin !== '*' && e.origin !== targetOrigin) ||
        q?.source !== 'elsewhere-game' || !lookupWorld ||
        q.generator !== GENERATOR_ID || q.revision !== revision || q.seed !== state.seed ||
        (q.planKey !== undefined && q.planKey !== JSON.stringify([GENERATOR_ID, state.seed, 'world', 1]))) return;
    if (q.action === 'view') sendView();
    if (q.action === 'applySeed') {
      if (edited()) $('seed-form').requestSubmit();
      sync();
    }
    if (q.action === 'progress' && q.progress?.seed === state.seed && lookupWorld.lakeStage === 'current') {
      live = q.progress;
      place();
    }
    if (q.action === 'focus' && Number.isFinite(q.x) && Number.isFinite(q.y)) jumpTo(q.x, q.y, 17.4);
  });
  const closeKeys = (frame.dataset.closeKeys || 'KeyN').split(' ');
  addEventListener('keydown', event => {
    if ($('share-view').open || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.target?.matches?.('input,textarea,select,[contenteditable]') ||
        routeMode || active || document.body.classList.contains('clean')) return;
    if (event.key === 'Tab' && event.target === map && host) {
      const control = host.querySelector(event.shiftKey ? '[data-do="close"]' : '[data-do="travel"]');
      if (control) {
        event.preventDefault();
        control.focus({ preventScroll: true });
      }
      return;
    }
    const close = event.key === 'Escape' || closeKeys.includes(event.code) ||
      event.shiftKey && closeKeys.includes('Shift+' + event.code);
    if (!close || event.repeat) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.parent.postMessage({ source: 'elsewhere-close' }, targetOrigin);
  }, true);
  return {
    sync,
    worldChanged() {
      revision++;
      live = undefined;
      marker.hidden = true;
    },
    progress() {
      // An explicitly imported file owns its own progress. Never replace it
      // with another character who happens to share the same seed.
      if (worldProgress != null) return worldProgress;
      if (frame.dataset.survivor === state.seed && lookupWorld.lakeStage === 'current' && !live)
        throw Error('Waiting for the survivor. Try saving again or use Export save in the game.');
      return live;
    }
  };
}
