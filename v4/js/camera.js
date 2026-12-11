// The selfie camera. Off the car it watches Kaleb (face position, movement); docked it looks at
// the floor ahead. Everything runs on the phone; nothing leaves it. Off while asleep.
import { bus, log, sleep } from './util.js';

export const cam = {
  on: false, video: null,
  face: null,        // { x, y, w } as fractions of the picture (x 0 = Scrappy's left), or null
  faceAt: 0,         // when a face was last seen (ms)
  movement: 0,       // 0..1, how much of the picture changed in the last frame
  ready: false,
};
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
      // Where the movement is (for Follow my hand), mirrored like the face.
      cam.moveAt = changed > 40 ? { x: 1 - sx / changed / 64, y: sy / changed / 48 } : null;
      try {
        const f = await faceapi.detectSingleFace(v, opts());
        if (f) {
          const b = f.box, W = v.videoWidth, H = v.videoHeight;
          // The selfie picture is mirrored relative to Scrappy: his left is the picture's right.
          cam.face = { x: 1 - (b.x + b.width / 2) / W, y: (b.y + b.height / 2) / H, w: b.width / W };
          if (!cam.faceAt || Date.now() - cam.faceAt > 1500) bus.emit('faceAppeared');
          cam.faceAt = Date.now();
        } else if (cam.face && Date.now() - cam.faceAt > 700) { cam.face = null; bus.emit('faceGone'); }
      } catch (e) {}
    }
    await sleep(180);
  }
  running = false;
}
export const seesFace = () => !!cam.face && Date.now() - cam.faceAt < 700;
