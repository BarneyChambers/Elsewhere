// Opt in with data-atlas="1" on a same-origin iframe. The host sets
// data-viewport, data-survivor, data-link and data-close-keys before srcdoc.
// Revisions distinguish successive loads, including A → B → A.
function connectAtlas(frame) {
  let revision = 0, live, previous, previousTrip;
  const sendView = () => window.parent.postMessage({
    source: 'elsewhere-atlas', generator: GENERATOR_ID, revision,
    seed: state.seed, lakeStage: lookupWorld.lakeStage, x: state.x, y: state.y, z: state.z,
    journey: journey?.p || null, plan: usableRoute(journey) ? journey : null, mode: travelMode
  }, '*');
  const marker=document.createElement('div'),target=document.createElement('div')
  marker.style.cssText='position:absolute;left:0;top:0;pointer-events:none;width:17px;height:17px;background:#146f77;border:2px solid white;box-shadow:0 0 0 2px #153f4d,0 2px 8px #0005;clip-path:polygon(50% 0,100% 100%,50% 78%,0 100%);z-index:1'
  target.style.cssText='box-sizing:border-box;position:absolute;left:50%;top:50%;pointer-events:none;width:23px;height:23px;transform:translate(-50%,-50%);border:2px solid #d3541b;border-radius:50%;box-shadow:0 0 0 2px #fffc,inset 0 0 0 1px #fffc;z-index:1'
  marker.hidden=true
  vp.insertBefore(marker,map.nextSibling)
  vp.insertBefore(target,map.nextSibling)

  function place() {
    marker.hidden = !live?.p;
    if (marker.hidden) return;
    const [x, y] = screen(live.p);
    marker.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%) rotate(' +
      (live.camYaw || 0) + 'rad)';
  }
  function sync() {
    const key = [revision, state.x, state.y, state.z, travelMode, map.clientWidth, map.clientHeight].join('/');
    if (key === previous && previousTrip === journey) return;
    previous = key;
    previousTrip = journey;
    sendView();
    place();
  }
  addEventListener('message', e => {
    const q = e.data;
    if (e.source !== window.parent || q?.source !== 'elsewhere-game' ||
        q.generator !== GENERATOR_ID || q.revision !== revision || q.seed !== state.seed) return;
    if (q.action === 'view') sendView();
    if (q.action === 'progress' && q.progress?.seed === state.seed && lookupWorld.lakeStage === 'current') {
      live = q.progress;
      place();
    }
    if (q.action === 'focus' && Number.isFinite(q.x) && Number.isFinite(q.y)) jumpTo(q.x, q.y, 17.4);
  });
  const closeKeys=(frame.dataset.closeKeys||'KeyN').split(' ')
  addEventListener('keydown',event=>{
    if(document.getElementById('share-view')?.open||event.isComposing||event.ctrlKey||event.altKey||event.metaKey)return
    if(event.target?.matches?.('input,textarea,select,[contenteditable]')||routeMode||active)return
    const close=event.key==='Escape'||closeKeys.includes(event.code)||event.shiftKey&&closeKeys.includes('Shift+'+event.code)
    if(!close||event.repeat)return
    event.preventDefault()
    event.stopImmediatePropagation()
    window.parent.postMessage({source:'elsewhere-close'},'*')
  },true)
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
