// Talks to the background senses helper (senses-worker.js). Each call returns a promise.
const workers = {}; let seq = 0;
const KIND = { hands: 'vision', objects: 'vision', audio: 'audio', markers: 'markers' };
const waiting = new Map();
function get(kind) {
  let worker = workers[kind];
  if (!worker) {
    worker = workers[kind] = new Worker(new URL('./senses-worker.js?' + kind, import.meta.url));   // a classic worker (MediaPipe needs importScripts)
    worker.onmessage = (e) => { const w = waiting.get(e.data.id); if (!w) return; waiting.delete(e.data.id); e.data.ok ? w.res(e.data.result) : w.rej(new Error(e.data.error)); };
    worker.onerror = (e) => { for (const w of waiting.values()) w.rej(new Error(e.message || 'worker error')); waiting.clear(); };
  }
  return worker;
}
export function call(type, data = {}, transfer = []) {
  const kind = KIND[type === 'init' ? data.what : type];
  return new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); get(kind).postMessage({ id, type, ...data }, transfer); });
}
const inits = {};
export const ready = (what) => (inits[what] ||= call('init', { what }).catch((e) => { delete inits[what]; throw e; }));
