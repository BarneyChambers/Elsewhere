// Runs in a Blob-backed dedicated worker even from a double-clicked HTML file.
let workerWorld, awaitingTerrain;

// Each camera gets a private channel. A late raster from an obsolete job
// cannot substitute for a different seed or zoom. Keep a serial fallback for
// a closed port, a failed helper or a browser without worker support.
function receiveTerrain(port, q) {
  return new Promise(resolve => {
    const finish = raster => {
      clearTimeout(timer);
      port.close();
      awaitingTerrain = null;
      resolve(raster);
    };
    const timer = setTimeout(() => finish(null), 15000);
    awaitingTerrain = { id: q.id, cancel: () => finish(null) };
    port.onmessageerror = awaitingTerrain.cancel;
    port.onmessage = ({ data }) => finish(data.id === q.id && data.seed === q.seed ? data.payload?.relief : null);
  });
}
self.onmessage = async ({ data: q, ports }) => {
  const reply = q.cmd === 'terrain' ? ports[0] : self;
  try {
    if (q.cmd === 'cancelTerrain') {
      if (awaitingTerrain?.id === q.id) awaitingTerrain.cancel();
      return;
    }
    if (!workerWorld || workerWorld.seed !== q.seed) workerWorld = new World(q.seed, { cacheScale: 0.82 });
    let payload;
    if (q.cmd === 'preview') {
      payload = { fs: workerWorld.query(q.bounds, 12, { display: true }) };
    } else if (q.cmd === 'map') {
      const world = workerWorld;
      payload = displayQuery(world, q.bounds, q.z);
      const relief = ports.length ? await receiveTerrain(ports[0], q) : null;
      payload.relief = relief || displayRelief(world, q.bounds, q.z);
    } else if (q.cmd === 'terrain') {
      payload = { relief: displayRelief(workerWorld, q.bounds, q.z) };
    } else if (q.cmd === 'landmarks') {
      payload = workerWorld.landmarks(...q.origin);
    } else if (q.cmd === 'climbs') {
      payload = workerWorld.mountainRoads();
    } else if (q.cmd === 'landforms') {
      payload = workerWorld.landformDestinations();
    } else if (q.cmd === 'levels') {
      payload = workerWorld.levelDestinations();
    } else if (q.cmd === 'wilderness') {
      payload = workerWorld.wildernessDestinations();
    } else if (q.cmd === 'districts') {
      payload = workerWorld.neighbourhoods(...q.origin);
    } else if (q.cmd === 'airport') {
      payload = workerWorld.facilitiesIn(q.bounds).find(s => s.id === q.field && s.aviation) || null;
    } else if (q.cmd === 'nearby') {
      payload = workerWorld.nearby(q.origin, q.query, { limit: 12, radius: q.radius, openAt: q.openAt });
    } else if (q.cmd === 'export') {
      const model = extract(workerWorld, q.bounds);
      const str =
        q.format === 'osm'
          ? toOSM(model)
          : q.format === 'geojson'
            ? JSON.stringify(toGeoJSON(model))
            : q.format === 'streets'
              ? JSON.stringify({
                  units: 'm',
                  seed: q.seed,
                  version: model.version,
                  generatorId: model.generatorId,
                  bounds: q.bounds,
                  ...roadGraph(model.features, { noded: true })
                })
              : JSON.stringify(model);
      payload = { blob: new Blob([str], { type: q.format === 'osm' ? 'application/xml' : 'application/json' }) };
    } else if (q.cmd === 'route') {
      payload = route(workerWorld, q.start, q.end, { mode: q.mode, maxSnap: q.maxSnap });
    }
    reply.postMessage({ cmd: q.cmd, id: q.id, seed: q.seed, payload }, displayTransfer(payload));
  } catch (e) {
    reply.postMessage({ cmd: q.cmd, id: q.id, seed: q.seed, error: e.message, stack: e.stack });
  } finally {
    if (q.cmd === 'terrain') reply.close();
  }
};
