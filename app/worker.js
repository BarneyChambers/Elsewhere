// Runs in a Blob-backed dedicated worker even from a double-clicked HTML file.
let workerWorld, awaitingTerrain, sentFrame, previewRaster;

// Keep Places short, but make every stop and branch on its diagrams
// addressable. These small records refer to complete, unclipped features.
function linkedTour(w, cmd, origin) {
  if (cmd === 'shires') return w.shireDestinations(origin);
  if (cmd === 'isles') return w.islandDestinations();
  if (cmd === 'heritage') return w.heritageDestinations(origin);
  if (cmd === 'infrastructure') return w.infrastructureDestinations(origin);
  const rows = [...(cmd === 'levels' ? w.levelDestinations() : w.landformDestinations())];
  const known = new Set(rows.map(a => a.feature.id));
  const related = (feature, p, z) => {
    if (!known.has(feature.id)) rows.push({ related: true, feature, p, z });
  };
  if (cmd === 'levels') {
    for (const f of w.cityLevels())
      if (f.transit.kind === 'station') related(f, f.transit.entry, 18.8);
  } else {
    const tower = rows.find(a => a.feature.karst);
    const valley = tower && karstAt(w, ...tower.p);
    for (const f of valley?.features || []) if (f.karst.stream) related(f, f.p[0], 18);
    const coast = sedimentCoast(w);
    if (coast) {
      for (const f of coast.arms) related(f, f.p[Math.floor(f.p.length * 0.68)], 14.1);
      for (const { land, barrier } of coast.deposits) related(land, land.focus, barrier ? 15.7 : 15);
    }
  }
  return rows;
}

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
    port.onmessage = ({ data }) => finish(data.id === q.id && data.seed === q.seed &&
      data.payload?.lakeStage === (q.lakeStage ?? 'current') ? data.payload.relief : null);
  });
}
self.onmessage = async ({ data: q, ports }) => {
  const reply = q.cmd === 'terrain' ? ports[0] : self;
  try {
    if (q.cmd === 'cancelTerrain') {
      if (awaitingTerrain?.id === q.id) awaitingTerrain.cancel();
      return;
    }
    // Validate before constructing or replacing the cached world. The second
    // world in a comparison must meet the same rules as the primary one.
    seedToken(q.seed);
    if ((q.generator !== undefined && q.generator !== GENERATOR_ID) ||
        (q.planKey !== undefined && q.planKey !== JSON.stringify([GENERATOR_ID, q.seed, 'world', 1])))
      throw new TypeError('Mismatched world request');
    if (q.cmd === 'formationSearch' && q.compare !== undefined && q.compare !== '') seedToken(q.compare);
    if (!workerWorld || workerWorld.seed !== q.seed || workerWorld.lakeStage !== (q.lakeStage ?? 'current')) {
      workerWorld = new World(q.seed, { cacheScale: 0.82, lakeStage: q.lakeStage });
      sentFrame = previewRaster = null;
    }
    let payload;
    if (q.cmd === 'preview') {
      const world = workerWorld;
      const fs = world.query(q.bounds, 12, { display: true });
      const terrain = ports.length ? await receiveTerrain(ports[0], q) : null;
      const relief = terrain || displayRelief(world, q.bounds, q.z);
      // Preview and detail use the same camera. Retain a private typed
      // array until the full request, so we pay for terrain just once.
      previewRaster = { id: q.id, relief: { ...relief, data: relief.data.slice() } };
      payload = { fs, relief };
    } else if (q.cmd === 'map') {
      const world = workerWorld;
      payload = displayQuery(world, q.bounds, q.z);
      const fs = payload.fs;
      if (sentFrame && q.base === sentFrame.id) {
        payload.fs = mapPatch(sentFrame.fs, fs);
        payload.base = sentFrame.id;
      }
      sentFrame = { id: q.id, fs };
      const relief = ports.length ? await receiveTerrain(ports[0], q)
        : previewRaster?.id === q.id ? previewRaster.relief : null;
      previewRaster = null;
      payload.relief = relief || displayRelief(world, q.bounds, q.z);
    } else if (q.cmd === 'terrain') {
      payload = { lakeStage: workerWorld.lakeStage, relief: displayRelief(workerWorld, q.bounds, q.z) };
    } else if (q.cmd === 'formationSearch') {
      const seed=q.compare && q.compare!==q.seed ? q.compare : null;
      const worlds=seed ? [workerWorld,new World(seed,{cacheScale:.15})] : [workerWorld];
      payload=[];
      for(const w of worlds) {
        const examples=w.formationExamples(q.model,{around:q.origin,limit:seed?1:2});
        for (const s of examples) {
          const rows=s.volume?w.formationRoute(s.id):w.formationSection(s.id,{samples:61,across:!!s.structure});
          const heights=rows.map(r=>r.top);
          const relief=Math.round(Math.max(...heights)-Math.min(...heights));
          payload.push({seed:w.seed,p:s.p,id:s.id,rock:s.rock,rows,relief});
        }
      }
    } else if (q.cmd === 'landmarks') {
      payload = workerWorld.landmarks(...q.origin);
    } else if (q.cmd === 'streets') {
      payload = {patches:streetTiles(workerWorld,q.origin,q.keep)};
    } else if (q.cmd === 'climbs') {
      payload = workerWorld.mountainRoads();
    } else if (q.cmd === 'landforms' || q.cmd === 'levels' || q.cmd === 'infrastructure' || q.cmd === 'heritage' || q.cmd === 'shires' || q.cmd === 'isles') {
      payload = linkedTour(workerWorld, q.cmd, q.origin);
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
              ? JSON.stringify(toStreets(model))
              : JSON.stringify(model);
      payload = { blob: new Blob([str], { type: q.format === 'osm' ? 'application/xml' : 'application/json' }) };
    } else if (q.cmd === 'route') {
      payload = planRoute(workerWorld, q.start, q.end, q);
    }
    reply.postMessage({ cmd: q.cmd, id: q.id, seed: q.seed, payload }, displayTransfer(payload));
  } catch (e) {
    reply.postMessage({ cmd: q.cmd, id: q.id, seed: q.seed, error: e.message, stack: e.stack });
  } finally {
    if (q.cmd === 'terrain') reply.close();
  }
};
