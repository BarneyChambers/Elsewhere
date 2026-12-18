// Each fresh context isolates viewer state. OS file caches can remain warm.
// Browser timing comes from the page clock, never the automation round trip.
import { cpus, totalmem } from 'node:os';

export function hardware() {
  const processors = cpus();
  return {
    cpu: processors[0]?.model?.trim() || 'unknown',
    threads: processors.length,
    ramGiB: Math.round(totalmem() / 2 ** 30),
  };
}

export const denseCamera = { name: 'Dense city', seed: 'Halcyon', x: -188466, y: 293757, z: 14.25 };

// Playwright injects this function into its own blank page before navigation.
// A completed view is sampled on the animation frame after the viewer drew the
// result to the visible canvas and cleared aria-busy. Previews stay separate.
export function instrument() {
  const trace = window.atlasReview = { views: [], previews: [], issued: 0 };
  let action, response, preview, submitted;
  addEventListener('keydown', event => {
    if (event.key.startsWith('Arrow')) action = { input: 'key', inputAt: performance.now() };
  }, true);
  addEventListener('pointerdown', event => {
    if (event.target.id === 'map') action = { input: 'drag', inputAt: performance.now() };
  }, true);
  window.Worker = class extends Worker {
    constructor(url, options) {
      super(url, options);
      if (options?.name) return;
      this.addEventListener('message', ({ data }) => {
        if (!['preview', 'map'].includes(data.cmd) || data.id !== submitted?.id || data.error) return;
        const delivery = { ...submitted, receivedAt: performance.now(), features: data.payload.fs.length,
          houses: data.payload.houses?.count || 0, kind: data.cmd };
        if (data.cmd === 'map') response = delivery;
        else preview = delivery;
      });
    }
    postMessage(request, ...rest) {
      if (['map', 'preview'].includes(request.cmd)) {
        trace.issued++;
        const { x, y, z } = request.cam;
        submitted = { id: request.id, seed: request.seed, x, y, z,
          ...action, sentAt: performance.now() };
        // On a narrow screen the initial overview is painted locally while
        // the full worker query is in flight.
        if (request.outline) preview = { ...submitted, kind: 'outline' };
      }
      return super.postMessage(request, ...rest);
    }
  };
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const result = context.call(this, ...args);
    if (this.id === 'map' && result) {
      HTMLCanvasElement.prototype.getContext = context;
      const draw = result.drawImage;
      let drawing;
      result.drawImage = function (...args) {
        const value = draw.call(this, ...args);
        const complete = this.canvas.getAttribute('aria-busy') === 'false';
        const view = complete ? response : preview;
        if (view) {
          if (complete) response = null;
          preview = null;
          drawing = view;
          requestAnimationFrame(() => {
            view.readyAt = performance.now();
            view.hash = location.hash;
            if (drawing === view) drawing = null;
            if (view.inputAt != null) view.panMs = view.readyAt - view.inputAt;
            view.fromDispatchMs = view.readyAt - view.sentAt;
            trace[view.kind === 'map' ? 'views' : 'previews'].push(view);
          });
        }
        if (drawing) drawing.drewAt = performance.now();
        return value;
      };
    }
    return result;
  };
}

export function median(rows) {
  if (!rows.length || !rows.every(Number.isFinite)) throw Error('Expected finite samples');
  const values = [...rows].sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return (values[middle] + values[Math.floor((values.length - 1) / 2)]) / 2;
}

export function p95(rows) {
  if (!rows.length || !rows.every(Number.isFinite)) throw Error('Expected finite samples');
  return [...rows].sort((a, b) => a - b)[Math.ceil(rows.length * 0.95) - 1];
}

export function latencySummary(rows) {
  const first = rows.map(row => row.views[0].readyAt);
  const pans = rows.flatMap(row => row.views.slice(1));
  const peak = input => Math.round(p95(pans.filter(p => p.input === input).map(p => p.panMs)));
  const pan = pans.map(view => view.panMs);
  return { coldSamples: first.length, panSamples: pan.length,
    medianCompleteMs: Math.round(median(first)), p95PanMs: Math.round(p95(pan)),
    medianPanMs: Math.round(median(pan)), p95DragMs: peak('drag'), p95KeyMs: peak('key'),
    meetsTarget: median(first) < 3000 && p95(pan) < 750 };
}
