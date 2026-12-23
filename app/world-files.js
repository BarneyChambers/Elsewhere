// World file transactions belong to the world that started them.
function restoreView(data) {
  Object.assign(state, data.camera, { seed: data.seed });
  Object.assign(layers, defaultLayers, data.layers);
  for (const box of all('#toggles input')) box.checked = layers[box.name];
}
function fileError(error) {
  $('world-error').hidden = !error;
  $('world-error').textContent = error?.message || '';
  if (error && active === 'export') $('world-error').scrollIntoView({ block: 'nearest' });
}
async function worldFile(command, file) {
  const source = lookupWorld;
  const buttons = all('#world-files button');
  for (const b of buttons) b.disabled = true;
  fileError(null);
  try {
    if (command === 'open') {
      if (!file || file.size > MAX_SAVE_BYTES) throw new Error('Choose a world save no larger than 8 MiB.');
      const data = await readWorldSave(await file.text());
      if (lookupWorld !== source) return;
      restoreView(data);
      loadSeed(data.seed, false, data.progress, data.lakeStage ?? 'current');
      notify('Restored ' + data.seed);
      document.querySelector('[data-panel="export"]').focus();
      return;
    }
    const text = await saveWorld(source, { camera: state, layers, progress: embedded?.progress() ?? worldProgress, compact: true });
    if (lookupWorld !== source) return;
    download(command === 'html' ? portableCopy(text) : new Blob([text], { type: 'application/json' }), command);
  } catch (error) {
    if (lookupWorld === source) fileError(error);
  } finally {
    for (const b of buttons) b.disabled = false;
    $('world-file').value = '';
  }
}
