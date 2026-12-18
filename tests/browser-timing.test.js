import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { instrument, median, p95, latencySummary } from '../tools/browser-timing.mjs';

test('browser distributions retain cold outliers and choose nearest-rank p95', () => {
  const values = [3, 2, 201, 1];
  assert.equal(median(values), 2.5);
  assert.equal(p95(values), 201);
  assert.deepEqual(values, [3, 2, 201, 1]);
  assert.equal(p95(Array.from({ length: 20 }, (_, i) => i + 1)), 19);
  assert.throws(() => median([]), /finite/);
  assert.throws(() => p95([3, NaN]), /finite/);
});

test('a preview and a quick worker reply cannot satisfy a completed-frame target', () => {
  const row = {
    previews: [{ readyAt: 12 }],
    views: [{ readyAt: 3000 }, { input: 'key', panMs: 750, fromDispatchMs: 12 },
      { input: 'drag', panMs: 55, fromDispatchMs: 15 }],
  };
  const result = latencySummary([row]);
  assert.equal(result.medianCompleteMs, 3000);
  assert.equal(result.p95PanMs, 750);
  assert.equal(result.p95DragMs, 55);
  assert.equal(result.p95KeyMs, 750);
  assert.equal(result.meetsTarget, false);
  row.views[0].readyAt--;
  row.views[1].panMs--;
  assert.equal(latencySummary([row]).meetsTarget, true);
});

test('the frame clock waits for a matching worker, visible paint and following animation frame', () => {
  const events = {}, frames = [];
  let clock = 0;
  const context = {
    Worker: class {
      addEventListener(type, listener) { this[type] = listener; }
      postMessage() {}
    },
    HTMLCanvasElement: class {
      id = 'map';
      busy = true;
      getAttribute() { return String(this.busy); }
      getContext() { return { canvas: this, drawImage() {} }; }
    },
    addEventListener(type, listener) { events[type] = listener; },
    requestAnimationFrame(animate) { frames.push(animate); },
    performance: { now: () => ++clock },
    location: { hash: '#initial' },
  };
  context.window = context;
  runInNewContext('(' + instrument + ')()', context);
  const { views, previews } = context.atlasReview;
  const worker = new context.Worker();
  const canvas = new context.HTMLCanvasElement();
  const screen = canvas.getContext('2d');
  const cam = { x: 120, y: 12, z: 14.4 };
  worker.postMessage({ id: 41, cmd: 'map', seed: 'Halcyon', cam, outline: true });
  screen.drawImage();
  assert.equal(previews.length, 0);
  frames.shift()();
  assert.equal(previews[0].kind, 'outline');
  assert.equal(views.length, 0);

  events.keydown({ key: 'ArrowRight' });
  worker.postMessage({ id: 42, cmd: 'map', seed: 'Halcyon', cam });
  canvas.busy = false;
  worker.message({ data: { id: 41, cmd: 'map', payload: { fs: [] } } });
  screen.drawImage();
  assert.equal(frames.length, 0);
  worker.message({ data: { id: 42, cmd: 'map', payload: { fs: [1, 2] } } });
  screen.drawImage();
  screen.drawImage();
  assert.equal(views.length, 0);
  assert.equal(frames.length, 1);
  context.location.hash = '#changed';
  frames.shift()();
  assert.equal(views.length, 1);
  const [view] = views;
  assert.equal(view.hash, '#changed');
  assert.equal(view.id, 42);
  assert.equal(view.features, 2);
  assert.equal(view.input, 'key');
  assert.ok(view.inputAt < view.sentAt && view.sentAt < view.receivedAt);
  assert.ok(view.receivedAt < view.drewAt && view.drewAt < view.readyAt);
  assert.equal(view.panMs, view.readyAt - view.inputAt);
});
