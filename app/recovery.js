// Keep the last painted map and all world state while replacing a failed worker.
// Side requests carry their own freshness IDs. Only replay the newest request
// of each type if the destination is still open in this world.
let mapWorker, exportWorker, jobTimer;
const interrupted = new Map();
const worker = {
  postMessage(request, transfer) {
    if (!['map', 'preview', 'cancelTerrain'].includes(request.cmd))
      interrupted.set(request.cmd, request);
    if (!mapWorker) return;
    try {
      mapWorker.postMessage({ ...request, lakeStage: lookupWorld.lakeStage }, transfer);
    } catch {
      failMap();
    }
  }
};

function endJob() {
  clearTimeout(jobTimer);
  $('map-job').hidden = true;
}
function showJob(text, retry) {
  $('job-status').textContent = text;
  $('retry-map').hidden = !retry;
  $('stop-map').hidden = retry;
  $('map-job').hidden = false;
}
function watchJob() {
  clearTimeout(jobTimer);
  jobTimer = setTimeout(() => {
    if (pending) showJob('Drawing this view…', false);
  }, 1800);
}
function stopWorker() {
  endJob();
  mapWorker?.terminate();
  terrainWorker?.terminate();
  mapWorker = terrainWorker = undefined;
  pending = null;
  stopMapRequest();
}
function failMap(cancelled = false) {
  stopWorker();
  showJob(cancelled ? 'Drawing stopped. Retry this view when ready.' : 'Map interrupted. Your world is unchanged.', true);
}
function beginWorker() {
  stopWorker();
  try {
    const current = new Worker(workersURL);
    mapWorker = current;
    for (const type of ['error', 'messageerror']) current.addEventListener(type, e => {
      e.preventDefault();
      if (mapWorker === current) failMap();
    });
    return true;
  } catch {
    stopWorker();
    showJob('This view needs a browser that allows local workers.', true);
    return false;
  }
}
function retryMap() {
  const origin = active ? $(active).querySelector('h2') : map;
  origin.focus({ preventScroll: true });
  if (!createWorker()) {
    $('retry-map').focus();
    return;
  }
  map.setAttribute('aria-busy', 'true');
  schedule(0, true);
  for (const [cmd, request] of interrupted) {
    const needed = cmd === 'route' ? routeMode && request.id === routeId :
      cmd === 'streets' ? active === 'streets' :
      cmd === 'airport' ? active === 'inspect' && request.id === airRequest :
      active === 'places';
    if (needed && request.seed === state.seed) worker.postMessage(request);
    else interrupted.delete(cmd);
  }
}
function bindRecovery() {
  $('stop-map').onclick = () => {
    failMap(true);
    $('retry-map').focus();
  };
  $('retry-map').onclick = retryMap;
  $('cancel-export').onclick = () => {
    finishExport('Export cancelled. Adjust the area or download again.');
  };
}

// A large export can occupy a worker for seconds. Isolate it so cancellation
// releases its buffers immediately and leaves live map and route work alone.
function beginExport() {
  saveId = ++id;
  saving(true);
  $('export-status').textContent = '';
  $('cancel-export').hidden = false;
  if (active === 'export') $('cancel-export').focus({ preventScroll: true });
  return saveId;
}
function finishExport(text = '') {
  exportWorker?.terminate();
  exportWorker = undefined;
  const restoreFocus = document.activeElement === $('cancel-export');
  $('cancel-export').hidden = true;
  $('export-status').textContent = text;
  saving(false);
  if (restoreFocus && active === 'export') $('save').focus({ preventScroll: true });
}
function failExport() {
  finishExport('Export interrupted. Choose a smaller area or retry.');
  if (active !== 'export') notify('Export interrupted. Open Export to retry.');
}
function completeExport(job, format, blob) {
  if (job !== saveId) return;
  if (!blob?.size) return failExport();
  try {
    download(blob, format);
    finishExport();
  } catch {
    failExport();
  }
}
function exportArea(format) {
  const job = beginExport();
  try {
    const generator = new Worker(workersURL, { name: 'Elsewhere export' });
    exportWorker = generator;
    for (const type of ['error', 'messageerror']) generator.addEventListener(type, e => {
      e.preventDefault();
      if (job === saveId) failExport();
    });
    generator.onmessage = ({ data }) => {
      if (job !== saveId || data.id !== job || data.seed !== state.seed) return;
      completeExport(job, format, data.payload?.blob);
    };
    generator.postMessage({ cmd: 'export', format, id: job, lakeStage: lookupWorld.lakeStage, seed: state.seed, bounds: exportBounds() });
  } catch {
    failExport();
  }
}
