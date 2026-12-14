// Runs in a Blob-backed dedicated worker even from a double-clicked HTML file.
let workerWorld;
self.onmessage = ({ data: q }) => {
  try {
    if (!workerWorld || workerWorld.seed !== q.seed) workerWorld = new World(q.seed, { cacheScale: 0.82 });
    let payload;
    if (q.cmd === 'preview') {
      payload = { fs: workerWorld.query(q.bounds, 12, { display: true }) };
    } else if (q.cmd === 'map') {
      payload = displayQuery(workerWorld, q.bounds, q.z);
      payload.relief = workerWorld.terrainRaster(q.bounds, q.z);
    } else if (q.cmd === 'landmarks') {
      payload = workerWorld.landmarks(...q.origin);
    } else if (q.cmd === 'districts') {
      payload = workerWorld.neighbourhoods(...q.origin);
    } else if (q.cmd === 'nearby') {
      payload = workerWorld.nearby(q.origin, q.query, { limit: 12, radius: q.radius });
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
                  bounds: q.bounds,
                  ...roadGraph(model.features, { noded: true })
                })
              : JSON.stringify(model);
      payload = { blob: new Blob([str], { type: q.format === 'osm' ? 'application/xml' : 'application/json' }) };
    } else if (q.cmd === 'route') {
      payload = route(workerWorld, q.start, q.end);
    }
    self.postMessage({ cmd: q.cmd, id: q.id, seed: q.seed, payload }, displayTransfer(payload));
  } catch (e) {
    self.postMessage({ cmd: q.cmd, id: q.id, seed: q.seed, error: e.message, stack: e.stack });
  }
};
