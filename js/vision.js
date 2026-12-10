// Camera-based senses: brightness (covered / dark room), motion, colour,
// face detection + expressions, face recognition, and ArUco markers.
import { bus, clamp } from './bus.js';
import { mem, save } from './memory.js';
import { call, ready } from './senses-link.js';

export const vision = {
  ready: false,
  faceReady: false,
  face: null,           // { x, y, size, expression, name } normalized -1..1 (x already in "look" direction)
  brightness: 0.5,
  motion: 0,
  covered: false,
  dark: false,
  flipX: true,          // front camera: flip so the eyes look toward the person
  fps: 0,
};

let video, small, sctx, mid, mctx;
let prevGray = null;
let avgBright = 0.5;
let darkSince = 0;
let faceapi = null;
let lastFaceSeen = 0;
let faceWasPresent = false;
let recognizing = false;
let detector = null;
const markerStreak = new Map();

export async function startCamera() {
  video = document.createElement('video');
  video.playsInline = true;
  video.muted = true;
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  small = document.createElement('canvas');
  small.width = 64; small.height = 48;
  sctx = small.getContext('2d', { willReadFrequently: true });
  mid = document.createElement('canvas');
  mid.width = 320; mid.height = 240;
  mctx = mid.getContext('2d', { willReadFrequently: true });
  vision.ready = true;
  loopCheap();
  loopMarkers();
  loadFaceApi();
  return stream;
}

export function getVideo() { return video; }

// ---------- Brightness, motion, covered/dark (about 8 times a second) ----------
function loopCheap() {
  if (video.readyState >= 2) {
    sctx.drawImage(video, 0, 0, 64, 48);
    const d = sctx.getImageData(0, 0, 64, 48).data;
    const n = 64 * 48;
    const gray = new Float32Array(n);
    let sum = 0;
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      const g = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
      gray[j] = g; sum += g;
    }
    const b = sum / n;
    let diff = 0;
    if (prevGray) for (let j = 0; j < n; j++) diff += Math.abs(gray[j] - prevGray[j]);
    prevGray = gray;
    vision.motion = vision.motion * 0.6 + (diff / n) * 0.4;
    vision.brightness = b;

    // Covered: sudden, very dark compared with the recent average.
    if (!vision.covered && b < 0.06 && avgBright > 0.12) {
      vision.covered = true; bus.emit('covered');
    } else if (vision.covered && b > Math.max(0.1, avgBright * 0.5)) {
      vision.covered = false; bus.emit('uncovered');
    }
    if (!vision.covered) avgBright = avgBright * 0.97 + b * 0.03;

    // Dark room: stays dim for a while (but not covered).
    const now = performance.now();
    if (avgBright < 0.08 && !vision.covered) {
      if (!darkSince) darkSince = now;
      if (!vision.dark && now - darkSince > 15000) { vision.dark = true; bus.emit('dark'); }
    } else {
      darkSince = 0;
      if (vision.dark && avgBright > 0.14) { vision.dark = false; bus.emit('light'); }
    }
  }
  setTimeout(loopCheap, 120);
}

// ---------- Colour of whatever is held in front of the camera ----------
export function centerColor() {
  if (!vision.ready) return null;
  mctx.drawImage(video, 0, 0, 320, 240);
  const d = mctx.getImageData(120, 80, 80, 80).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  r /= n; g /= n; b /= n;
  return nameColor(r, g, b);
}

function nameColor(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2 / 255;
  const s = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
  let h = 0;
  if (max !== min) {
    if (max === r) h = ((g - b) / (max - min)) % 6;
    else if (max === g) h = (b - r) / (max - min) + 2;
    else h = (r - g) / (max - min) + 4;
    h *= 60; if (h < 0) h += 360;
  }
  if (l < 0.15) return 'black';
  if (s < 0.18) return l > 0.75 ? 'white' : 'grey';
  if (h < 15 || h >= 340) return l < 0.35 ? 'brown' : 'red';
  if (h < 40) return l < 0.4 ? 'brown' : 'orange';
  if (h < 68) return 'yellow';
  if (h < 160) return 'green';
  if (h < 255) return 'blue';
  if (h < 290) return 'purple';
  return 'pink';
}

// ---------- ArUco markers (mission cards, cubes, tools) ----------
// The marker search runs in the background helper; the page only sends a small grey copy of the frame.
let markersReady = null, markerBusy = false;
async function loopMarkers() {
  try {
    markersReady ||= ready('markers').catch((e) => { console.warn('markers', e); markersReady = null; });
    await markersReady;
    if (!markerBusy && video.readyState >= 2 && !vision.covered) {
      markerBusy = true;
      mctx.drawImage(video, 0, 0, 320, 240);
      const img = mctx.getImageData(0, 0, 320, 240);
      const markers = await call('markers', { data: img.data.buffer, width: 320, height: 240 }, [img.data.buffer]);
      markerBusy = false;
      const seen = new Set();
      for (const m of markers) {
        seen.add(m.id);
        const streak = (markerStreak.get(m.id) || 0) + 1;
        markerStreak.set(m.id, streak);
        const cx = m.corners.reduce((a, c) => a + c.x, 0) / 4 / 320;
        const cy = m.corners.reduce((a, c) => a + c.y, 0) / 4 / 240;
        const size = Math.hypot(m.corners[0].x - m.corners[2].x, m.corners[0].y - m.corners[2].y) / 320;
        const info = { id: m.id, x: (vision.flipX ? -1 : 1) * (cx * 2 - 1), y: cy * 2 - 1, size };
        if (streak === 2) bus.emit('marker', info);      // newly shown (seen twice in a row)
        if (streak >= 2) bus.emit('markerTrack', info);  // continuous tracking
      }
      for (const id of [...markerStreak.keys()]) if (!seen.has(id)) markerStreak.delete(id);
    }
  } catch (e) { markerBusy = false; console.warn('marker loop', e); }
  setTimeout(loopMarkers, 250);
}

// ---------- Faces ----------
async function loadFaceApi() {
  try {
    faceapi = await import('../vendor/face-api/face-api.esm.js');
    const url = new URL('../vendor/face-api/model/', import.meta.url).href;
    await faceapi.tf.setBackend('webgl').catch(() => faceapi.tf.setBackend('cpu'));
    await faceapi.tf.ready();
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(url),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(url),
      faceapi.nets.faceExpressionNet.loadFromUri(url),
      faceapi.nets.faceRecognitionNet.loadFromUri(url),
    ]);
    vision.faceReady = true;
    bus.emit('faceReady');
    loopFaces();
  } catch (e) {
    console.warn('face-api failed to load', e);
    bus.emit('faceFailed', { error: String(e) });
  }
}

const opts = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 });

async function loopFaces() {
  const t0 = performance.now();
  try {
    if (video.readyState >= 2 && !vision.covered && !vision.dark) {
      const res = await faceapi.detectAllFaces(video, opts()).withFaceLandmarks(true).withFaceExpressions();
      if (res.length) {
        const best = res.reduce((a, b) => (a.detection.box.area > b.detection.box.area ? a : b));
        const bx = best.detection.box;
        const vw = video.videoWidth, vh = video.videoHeight;
        const nx = (bx.x + bx.width / 2) / vw, ny = (bx.y + bx.height / 2) / vh;
        const ex = best.expressions;
        const expression = Object.keys(ex).reduce((a, b) => (ex[a] > ex[b] ? a : b));
        vision.face = {
          x: clamp((vision.flipX ? -1 : 1) * (nx * 2 - 1) * 1.3, -1, 1),
          y: clamp((ny * 2 - 1) * 1.3, -1, 1),
          size: bx.width / vw,
          expression,
          count: res.length,
          name: vision.face?.name || null,
        };
        lastFaceSeen = performance.now();
        if (!faceWasPresent) {
          faceWasPresent = true;
          vision.faceSince = Date.now();
          bus.emit('faceAppeared', vision.face);
          recognize();
        }
        bus.emit('faceTrack', vision.face);
      } else if (faceWasPresent && performance.now() - lastFaceSeen > 2500) {
        faceWasPresent = false;
        vision.face = null;
        bus.emit('faceGone');
      }
    }
  } catch (e) { console.warn('face loop', e); }
  const dt = performance.now() - t0;
  vision.fps = Math.round(1000 / Math.max(dt, 1));
  setTimeout(loopFaces, Math.max(80, 250 - dt));
}

async function descriptor() {
  const r = await faceapi.detectSingleFace(video, opts()).withFaceLandmarks(true).withFaceDescriptor();
  return r ? Array.from(r.descriptor) : null;
}

// Who is this? Compares against faces taught in the parent menu.
async function recognize() {
  if (recognizing || !mem.family.length) return;
  recognizing = true;
  try {
    const d = await descriptor();
    if (d) {
      let best = null, bestDist = 1;
      for (const person of mem.family) {
        for (const ref of person.descriptors) {
          const dist = Math.sqrt(ref.reduce((s, v, i) => s + (v - d[i]) ** 2, 0));
          if (dist < bestDist) { bestDist = dist; best = person.name; }
        }
      }
      const name = bestDist < 0.5 ? best : null;
      if (vision.face) vision.face.name = name;
      bus.emit('recognized', { name, distance: bestDist });
    }
  } catch (e) { console.warn('recognize', e); }
  recognizing = false;
}

// Parent menu: teach the robot a face (collects several samples).
export async function teachFace(name, samples = 6) {
  if (!vision.faceReady) throw new Error('Face models not loaded yet');
  const got = [];
  for (let i = 0; i < samples * 3 && got.length < samples; i++) {
    const d = await descriptor();
    if (d) got.push(d);
    await new Promise((r) => setTimeout(r, 350));
  }
  if (got.length < 2) throw new Error('Could not see a face clearly');
  let person = mem.family.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (!person) { person = { name, descriptors: [] }; mem.family.push(person); }
  person.descriptors = [...person.descriptors, ...got].slice(-12);
  save();
  return got.length;
}

export function forgetFaces() { mem.family = []; save(); }
