// Background helper for the heavy senses, so the face never stutters: marker cards (ArUco),
// hand signals and objects (MediaPipe vision) and sounds (MediaPipe audio + YAMNet).
// Runs in its own thread (one copy per job: vision, audio, markers, so their libraries never clash);
// the page sends camera frames / sound clips and gets answers back.
(() => {
const BASE = new URL('../', self.location.href).href;
let V = null, A = null, vFiles = null, aFiles = null, hands = null, objects = null, sounds = null, aruco = null;
function loadCjs(path) { self.module = { exports: {} }; self.exports = self.module.exports; importScripts(BASE + path); return self.module.exports; }
async function vision() { if (!V) { V = loadCjs('vendor/mediapipe/vision_bundle.worker.js'); vFiles = await V.FilesetResolver.forVisionTasks(BASE + 'vendor/mediapipe/wasm'); } return V; }
async function create(Kind, files, opts) {
  for (const delegate of ['GPU', 'CPU']) {
    try { return await Kind.createFromOptions(files, { ...opts, baseOptions: { ...opts.baseOptions, delegate } }); } catch (e) { if (delegate === 'CPU') throw e; }
  }
}
const handlers = {
  async init({ what }) {
    if (what === 'hands' && !hands) { const m = await vision(); hands = await create(m.HandLandmarker, vFiles, { baseOptions: { modelAssetPath: BASE + 'models/hand_landmarker.task' }, numHands: 1, runningMode: 'VIDEO', minHandDetectionConfidence: 0.6 }); }
    if (what === 'objects' && !objects) { const m = await vision(); objects = await create(m.ObjectDetector, vFiles, { baseOptions: { modelAssetPath: BASE + 'models/efficientdet_lite0.tflite' }, scoreThreshold: 0.3, maxResults: 6, runningMode: 'IMAGE' }); }
    if (what === 'audio' && !sounds) {
      A = loadCjs('vendor/mediapipe/audio_bundle.worker.js');
      aFiles = await A.FilesetResolver.forAudioTasks(BASE + 'vendor/mediapipe/wasm');
      sounds = await A.AudioClassifier.createFromOptions(aFiles, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite' }, maxResults: 4, scoreThreshold: 0.25 });
    }
    if (what === 'markers' && !aruco) { importScripts(BASE + 'vendor/cv.js', BASE + 'vendor/aruco.js'); aruco = new self.AR.Detector({ dictionaryName: 'ARUCO' }); }
    return true;
  },
  hands({ bitmap, ts }) {
    try { const r = hands.detectForVideo(bitmap, ts); return (r.landmarks?.[0] || null); } finally { bitmap.close(); }
  },
  objects({ bitmap }) {
    try {
      const W = bitmap.width, H = bitmap.height, r = objects.detect(bitmap);
      return (r.detections || []).map((d) => ({ label: d.categories[0].categoryName, score: d.categories[0].score, box: { x: d.boundingBox.originX / W, y: d.boundingBox.originY / H, w: d.boundingBox.width / W, h: d.boundingBox.height / H } }));
    } finally { bitmap.close(); }
  },
  audio({ samples, sr }) {
    const r = sounds.classify(samples, sr);
    return (r?.[0]?.classifications?.[0]?.categories || []).map((c) => ({ categoryName: c.categoryName, score: c.score }));
  },
  markers({ data, width, height }) {
    return aruco.detect({ data: new Uint8ClampedArray(data), width, height }).map((m) => ({ id: m.id, corners: m.corners }));
  },
};
self.onmessage = async (e) => {
  const { id, type } = e.data;
  try { self.postMessage({ id, ok: true, result: await handlers[type](e.data) }); }
  catch (err) { self.postMessage({ id, ok: false, error: String(err && err.message || err) }); }
};
})();
