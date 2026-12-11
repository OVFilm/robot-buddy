// The selfie camera. Off the car it watches Kaleb (face position, movement); docked it looks at
// the floor ahead. Everything runs on the phone; nothing leaves it. Off while asleep.
import { bus, log, sleep } from './util.js';
import { L, addFace, whoIs } from './life.js';

export const cam = {
  on: false, video: null,
  face: null,        // { x, y, w } as fractions of the picture (x 0 = Scrappy's left), or null
  faceAt: 0,         // when a face was last seen (ms)
  movement: 0,       // 0..1, how much of the picture changed in the last frame
  ready: false,
  who: null,         // name of the face in view, if he knows it ('Kaleb'), else null
  brightness: 0.5, covered: false, dark: false,
};
let avgBright = 0.3, darkSince = 0, recogReady = false, recognizing = false;
let faceapi = null, small = null, sctx = null, prev = null, running = false;

export async function startCamera() {
  if (cam.on) return true;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    cam.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: s });
    await cam.video.play();
    cam.on = true;
    small = Object.assign(document.createElement('canvas'), { width: 64, height: 48 });
    sctx = small.getContext('2d', { willReadFrequently: true });
    if (!faceapi) {
      faceapi = await import('../../vendor/face-api/face-api.esm.js');
      await faceapi.tf.setBackend('webgl').catch(() => faceapi.tf.setBackend('cpu'));
      await faceapi.tf.ready();
      await faceapi.nets.tinyFaceDetector.loadFromUri('../vendor/face-api/model');
    }
    cam.ready = true;
    if (!running) loop();
    log('camera on');
    return true;
  } catch (e) { log('camera: ' + e.message); return false; }
}
export function stopCamera() {
  if (!cam.on) return;
  cam.on = false; cam.face = null; prev = null;
  try { cam.video.srcObject.getTracks().forEach((t) => t.stop()); } catch (e) {}
  log('camera off');
}

async function loop() {
  running = true;
  const opts = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 });
  while (cam.on) {
    const v = cam.video;
    if (v.videoWidth) {
      // Movement: compare a tiny grey copy of the picture with the last one.
      sctx.drawImage(v, 0, 0, 64, 48);
      const d = sctx.getImageData(0, 0, 64, 48).data, g = new Uint8Array(64 * 48);
      let changed = 0, sx = 0, sy = 0;
      for (let i = 0; i < g.length; i++) {
        g[i] = (d[i * 4] + d[i * 4 + 1] * 2 + d[i * 4 + 2]) >> 2;
        if (prev && Math.abs(g[i] - prev[i]) > 28) { changed++; sx += i % 64; sy += (i / 64) | 0; }
      }
      cam.movement = prev ? changed / g.length : 0; prev = g;
      // Brightness: a hand over the camera (covered) or the room going dark (ported from vision.js).
      let sum = 0; for (let i = 0; i < g.length; i++) sum += g[i]; const b = sum / g.length / 255;
      cam.brightness = b;
      if (!cam.covered && b < 0.06 && avgBright > 0.12) { cam.covered = true; bus.emit('covered'); }
      else if (cam.covered && b > Math.max(0.1, avgBright * 0.5)) { cam.covered = false; bus.emit('uncovered'); }
      if (!cam.covered) avgBright = avgBright * 0.97 + b * 0.03;
      if (avgBright < 0.08 && !cam.covered) { darkSince ||= Date.now(); if (!cam.dark && Date.now() - darkSince > 15000) { cam.dark = true; bus.emit('dark'); } }
      else { darkSince = 0; if (cam.dark && avgBright > 0.14) { cam.dark = false; bus.emit('light'); } }
      // Where the movement is (for Follow my hand), mirrored like the face.
      cam.moveAt = changed > 40 ? { x: 1 - sx / changed / 64, y: sy / changed / 48 } : null;
      try {
        const f = cam.covered ? null : await faceapi.detectSingleFace(v, opts());
        if (f) {
          const b = f.box, W = v.videoWidth, H = v.videoHeight;
          // The selfie picture is mirrored relative to Scrappy: his left is the picture's right.
          cam.face = { x: 1 - (b.x + b.width / 2) / W, y: (b.y + b.height / 2) / H, w: b.width / W };
          if (!cam.faceAt || Date.now() - cam.faceAt > 1500) { cam.who = null; recognize().then(() => bus.emit('faceAppeared', cam.who)); }
          cam.faceAt = Date.now();
        } else if (cam.face && Date.now() - cam.faceAt > 700) { cam.face = null; cam.who = null; bus.emit('faceGone'); }
      } catch (e) {}
    }
    await sleep(180);
  }
  running = false;
}
export const seesFace = () => !!cam.face && Date.now() - cam.faceAt < 700;

// ---------- Knowing who it is (only once faces have been taught in the parent menu) ----------
async function loadRecognition() {
  if (recogReady) return true;
  try {
    await faceapi.nets.faceLandmark68TinyNet.loadFromUri('../vendor/face-api/model');
    await faceapi.nets.faceRecognitionNet.loadFromUri('../vendor/face-api/model');
    recogReady = true; return true;
  } catch (e) { log('face recognition failed to load: ' + e.message); return false; }
}
async function descriptor() {
  const r = await faceapi.detectSingleFace(cam.video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 })).withFaceLandmarks(true).withFaceDescriptor();
  return r ? Array.from(r.descriptor) : null;
}
async function recognize() {
  if (recognizing || !L.faces.length || !cam.ready) return;
  recognizing = true;
  try { if (await loadRecognition()) { const d = await descriptor(); if (d) cam.who = whoIs(d); } } catch (e) {}
  recognizing = false;
}
// Parent menu: teach a face (several looks, about 5 seconds).
export async function teachFace(name, samples = 6) {
  if (!cam.ready) throw new Error('camera not ready');
  if (!(await loadRecognition())) throw new Error('could not load the face model');
  const got = [];
  for (let i = 0; i < samples * 3 && got.length < samples; i++) { const d = await descriptor(); if (d) got.push(d); await sleep(350); }
  if (got.length < 2) throw new Error("couldn't see a face clearly");
  addFace(name, got);
  return got.length;
}
