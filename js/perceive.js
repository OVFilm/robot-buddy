// Perception, all on the phone (no internet once downloaded):
//  · objects  — "what's this?", "find a cup", scavenger hunts   (MediaPipe EfficientDet-Lite0, 80 everyday things)
//  · gestures — wave, thumbs up/down, high five, peace, fist bump, pointing (MediaPipe hand landmarks)
//  · sounds   — music, laughter, a dog, the doorbell, sirens, reversing beeps, sneezes… (YAMNet, 521 sounds)
//  · reading  — "read this" for a page held up to the screen       (Tesseract)
// Each model loads only when first needed, and the always-on ones (hands, sounds) run slowly
// in the background so the face stays smooth on the Note 10.
import { bus, sleep } from './bus.js';
import { mem } from './memory.js';
import { vision, getVideo } from './vision.js';
import { audioCtx } from './sound.js';
import { getMicStream } from './senses.js';

const base = (p) => new URL('../' + p, import.meta.url).href;
export const perceive = { objects: 'off', hands: 'off', sounds: 'off', reading: 'off', lastSound: null, lastGesture: null };

// ---------- shared MediaPipe vision ----------
let visionMod = null, visionFiles = null;
async function mpVision() {
  if (!visionMod) {
    visionMod = await import('../vendor/mediapipe/vision_bundle.mjs');
    visionFiles = await visionMod.FilesetResolver.forVisionTasks(base('vendor/mediapipe/wasm'));
  }
  return visionMod;
}
async function create(Kind, opts) {
  for (const delegate of ['GPU', 'CPU']) {
    try { return await Kind.createFromOptions(visionFiles, { ...opts, baseOptions: { ...opts.baseOptions, delegate } }); } catch (e) { if (delegate === 'CPU') throw e; }
  }
}

// ---------- objects ----------
let detector = null;
const NICE = { 'sports ball': 'ball', 'dining table': 'table', 'potted plant': 'plant', tv: 'TV', 'cell phone': 'phone', 'hair drier': 'hair dryer', 'wine glass': 'glass', couch: 'couch', 'teddy bear': 'teddy bear', 'baseball glove': 'baseball glove', laptop: 'laptop' };
export const niceName = (l) => NICE[l] || l;
export const OBJECT_LABELS = ['person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat', 'traffic light', 'fire hydrant', 'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe', 'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee', 'skis', 'snowboard', 'sports ball', 'kite', 'baseball bat', 'baseball glove', 'skateboard', 'surfboard', 'tennis racket', 'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'chair', 'couch', 'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop', 'mouse', 'remote', 'keyboard', 'cell phone', 'microwave', 'oven', 'toaster', 'sink', 'refrigerator', 'book', 'clock', 'vase', 'scissors', 'teddy bear', 'hair drier', 'toothbrush'];
// Spoken name -> detector label ("ball" -> "sports ball", "phone" -> "cell phone").
export function labelFor(word) {
  word = word.toLowerCase().trim().replace(/^(a|an|the|my|some)\s+/, '');
  const alias = { ball: 'sports ball', phone: 'cell phone', table: 'dining table', plant: 'potted plant', television: 'tv', teddy: 'teddy bear', sofa: 'couch', mug: 'cup', glass: 'wine glass', fridge: 'refrigerator', 'hair dryer': 'hair drier', doughnut: 'donut', bike: 'bicycle', motorbike: 'motorcycle', plane: 'airplane', puppy: 'dog', kitten: 'cat', 'remote control': 'remote' };
  const sing = word.replace(/(es|s)$/, (m) => (/(ss|sh|ch|x)es$/.test(word) ? '' : m === 'es' ? 'e' : '')).replace(/ee$/, 'e');
  for (const w of [word, sing, word.replace(/s$/, '')]) { if (alias[w]) return alias[w]; const l = OBJECT_LABELS.find((x) => x === w); if (l) return l; }
  return null;
}
async function ensureDetector() {
  if (detector) return detector;
  perceive.objects = 'loading';
  const m = await mpVision();
  detector = await create(m.ObjectDetector, { baseOptions: { modelAssetPath: base('models/efficientdet_lite0.tflite') }, scoreThreshold: 0.3, maxResults: 6, runningMode: 'IMAGE' });
  perceive.objects = 'ready';
  return detector;
}
// Everything it sees right now: [{label, score, box:{x,y,w,h} 0..1, centre}]
export async function see() {
  const v = getVideo();
  if (!v || v.readyState < 2) return [];
  const d = await ensureDetector();
  const r = d.detect(v);
  const W = v.videoWidth, H = v.videoHeight;
  return (r.detections || []).map((x) => {
    const c = x.categories[0], b = x.boundingBox;
    const box = { x: b.originX / W, y: b.originY / H, w: b.width / W, h: b.height / H };
    return { label: c.categoryName, score: c.score, box, centre: 1 - Math.hypot(box.x + box.w / 2 - 0.5, box.y + box.h / 2 - 0.5) };
  });
}
// The thing he's most likely showing it: not himself, big and near the middle.
export async function whatIsThis() {
  let best = null;
  for (let i = 0; i < 3; i++) {             // a few looks, keep the most confident
    const all = (await see()).filter((o) => o.label !== 'person');
    for (const o of all) { const s = o.score * 0.6 + o.centre * 0.25 + Math.min(1, o.box.w * o.box.h * 4) * 0.15; if (!best || s > best.s) best = { ...o, s }; }
    await sleep(180);
  }
  return best;
}
export async function findThing(label, ms = 30000, onTick) {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    const all = await see();
    const hit = all.find((o) => o.label === label && o.score > 0.4);
    if (hit) return hit;
    if (onTick && (await onTick()) === false) return null;
    await sleep(500);
  }
  return null;
}

// ---------- gestures ----------
let hands = null, handTimer = null, handFast = false;
const hist = [];
const held = { name: null, n: 0 }, lastFired = {};
async function ensureHands() {
  if (hands) return hands;
  perceive.hands = 'loading';
  const m = await mpVision();
  hands = await create(m.HandLandmarker, { baseOptions: { modelAssetPath: base('models/hand_landmarker.task') }, numHands: 1, runningMode: 'VIDEO', minHandDetectionConfidence: 0.6 });
  perceive.hands = 'ready';
  return hands;
}
const D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function classifyHand(L) {
  const w = L[0], size = D(w, L[9]) || 1e-3;
  const ext = (tip, pip) => D(L[tip], w) > D(L[pip], w) * 1.12;
  const idx = ext(8, 6), mid = ext(12, 10), ring = ext(16, 14), pinky = ext(20, 18);
  const thumb = D(L[4], L[5]) > size * 0.6 && D(L[4], w) > D(L[3], w);
  const fingers = [idx, mid, ring, pinky].filter(Boolean).length;
  if (fingers === 4 && thumb) return 'open';
  if (fingers === 0 && thumb) {
    const dy = (L[4].y - L[2].y) / size;
    if (dy < -0.6) return 'thumbsUp';
    if (dy > 0.6) return 'thumbsDown';
    return null;
  }
  if (fingers === 0 && !thumb) return 'fist';
  if (idx && mid && !ring && !pinky) return 'peace';
  if (idx && !mid && !ring && !pinky) return 'point';
  return null;
}
function handTick() {
  const v = getVideo();
  if (v && v.readyState >= 2 && hands && (handFast || mem.settings.gestures !== false)) {
    let r = null;
    try { r = hands.detectForVideo(v, performance.now()); } catch (e) {}
    const L = r?.landmarks?.[0];
    const now = performance.now();
    if (L) {
      const g = classifyHand(L);
      const xs = L.map((p) => p.x), ys = L.map((p) => p.y);
      const sz = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      hist.push({ t: now, x: L[0].x, g, sz });
      while (hist.length && now - hist[0].t > 1600) hist.shift();
      let name = g;
      // Wave: an open hand swinging side to side.
      const open = hist.filter((h) => h.g === 'open');
      if (open.length >= 4) {
        let turns = 0, dir = 0;
        for (let i = 1; i < open.length; i++) { const d = open[i].x - open[i - 1].x; if (Math.abs(d) > 0.02) { const s = Math.sign(d); if (dir && s !== dir) turns++; dir = s; } }
        const span = Math.max(...open.map((h) => h.x)) - Math.min(...open.map((h) => h.x));
        if (turns >= 2 && span > 0.08) name = 'wave';
      }
      // High five: an open hand coming right up to the screen.
      if (g === 'open' && sz > 0.55) name = 'highFive';
      if (name === held.name) held.n++; else { held.name = name; held.n = 1; }
      const need = name === 'wave' ? 1 : handFast ? 2 : 2;
      if (name && name !== 'open' && held.n >= need && now - (lastFired[name] || 0) > 2500) {
        lastFired[name] = now; perceive.lastGesture = { name, at: now, x: L[8].x };
        bus.emit('gesture', { name, x: 1 - L[8].x * 2 });
      }
    } else { held.name = null; held.n = 0; }
  }
  // Faster while a game needs it or a face is in view; slow otherwise to save the battery.
  handTimer = setTimeout(handTick, handFast ? 110 : vision.face ? 260 : 700);
}
export async function startHands() { if (handTimer) return; try { await ensureHands(); handTick(); } catch (e) { perceive.hands = 'failed'; console.warn('hands failed', e); } }
export function fastHands(on) { handFast = on; if (on && !handTimer) startHands(); }

// ---------- sounds ----------
const YAMNET = 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite';
let classifier = null, soundNode = null, soundBuf = [], soundLen = 0, muted = false;
const SOUND_MAP = [
  [/^(music|musical instrument|guitar|piano|drum|singing|pop music|rock music|electronic music|music for children|lullaby|song)/i, 'music'],
  [/(laughter|giggle|chuckle|baby laughter|belly laugh)/i, 'laugh'],
  [/^(dog|bark|yip|bow-wow|howl)/i, 'dog'],
  [/^(cat|meow|purr)/i, 'cat'],
  [/(doorbell|ding-dong|knock)/i, 'door'],
  [/(crying, sobbing|baby cry|whimper)/i, 'crying'],
  [/^(whistling|whistle)$/i, 'whistle'],
  [/reversing beeps/i, 'reversing'],
  [/(siren|fire engine|ambulance|police car)/i, 'siren'],
  [/^(truck|air brake|vehicle horn|car horn|honk)/i, 'truck'],
  [/^sneeze/i, 'sneeze'],
  [/^(burping|eructation)/i, 'burp'],
  [/^fart/i, 'fart'],
  [/^snoring/i, 'snore'],
  [/^(applause|clapping)/i, 'clap'],
];
const soundStreak = {};
export async function startSounds() {
  if (classifier || perceive.sounds === 'loading') return;
  if (mem.settings.hearSounds === false) return;
  const stream = getMicStream(); if (!stream) return;
  perceive.sounds = 'loading';
  try {
    const m = await import('../vendor/mediapipe/audio_bundle.mjs');
    const files = await m.FilesetResolver.forAudioTasks(base('vendor/mediapipe/wasm'));
    classifier = await m.AudioClassifier.createFromOptions(files, { baseOptions: { modelAssetPath: YAMNET }, maxResults: 4, scoreThreshold: 0.25 });
    perceive.sounds = 'ready';
  } catch (e) { perceive.sounds = 'failed'; console.warn('sound classifier failed (needs internet once to download)', e); return; }
  attachSounds(stream);
  bus.on('micStream', (s) => attachSounds(s));
  bus.on('talking', ({ on }) => { muted = on; soundBuf = []; soundLen = 0; });
}
let soundSrc = null;
function attachSounds(stream) {
  const a = audioCtx();
  try { soundSrc?.disconnect(); soundNode?.disconnect(); } catch (e) {}
  soundSrc = a.createMediaStreamSource(stream);
  soundNode = a.createScriptProcessor(4096, 1, 1);
  const need = Math.round(a.sampleRate * 0.98);
  let busy = false;
  soundNode.onaudioprocess = (ev) => {
    if (muted || busy) return;
    soundBuf.push(new Float32Array(ev.inputBuffer.getChannelData(0))); soundLen += 4096;
    if (soundLen < need) return;
    const clip = new Float32Array(soundLen); let o = 0; for (const b of soundBuf) { clip.set(b, o); o += b.length; }
    soundBuf = []; soundLen = 0; busy = true;
    // Quick check for silence: don't spend battery classifying nothing.
    let e = 0; for (let i = 0; i < clip.length; i += 8) e += clip[i] * clip[i];
    if (Math.sqrt(e / (clip.length / 8)) < 0.008) { busy = false; return; }
    setTimeout(() => { try { handleSound(classifier.classify(clip, a.sampleRate)); } catch (err) {} busy = false; }, 0);
  };
  soundSrc.connect(soundNode);
  const silent = a.createGain(); silent.gain.value = 0; soundNode.connect(silent); silent.connect(a.destination);
}
function handleSound(results) {
  const cats = results?.[0]?.classifications?.[0]?.categories || [];
  const seen = new Set();
  for (const c of cats) {
    const hit = SOUND_MAP.find(([re]) => re.test(c.categoryName));
    if (hit && c.score > (hit[1] === 'music' ? 0.4 : 0.3)) seen.add(hit[1]);
  }
  for (const k of Object.keys(soundStreak)) if (!seen.has(k)) soundStreak[k] = 0;
  for (const k of seen) {
    soundStreak[k] = (soundStreak[k] || 0) + 1;
    const need = k === 'music' ? 3 : k === 'crying' ? 2 : 1;      // music must keep going; crying must be real
    if (soundStreak[k] === need) { perceive.lastSound = { name: k, label: cats[0].categoryName, at: performance.now() }; bus.emit('sound', { name: k, label: cats[0].categoryName }); }
  }
  if (cats[0] && !seen.size) perceive.lastSound = { name: null, label: cats[0].categoryName, at: performance.now() };
}

// ---------- reading ----------
let ocr = null;
export async function readText() {
  const v = getVideo();
  if (!v || v.readyState < 2) return '';
  if (!ocr) {
    perceive.reading = 'loading';
    if (!window.Tesseract) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = base('vendor/tesseract/tesseract.min.js'); s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    ocr = await window.Tesseract.createWorker('eng', 1, { workerPath: base('vendor/tesseract/worker.min.js'), corePath: base('vendor/tesseract/tesseract-core-simd-lstm.wasm.js'), langPath: base('models/tesseract/'), gzip: true });
    perceive.reading = 'ready';
  }
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.4)'; g.drawImage(v, 0, 0);
  const { data } = await ocr.recognize(c);
  // Keep lines that look like real words.
  return (data.text || '').split('\n').map((l) => l.trim()).filter((l) => (l.match(/[a-z]{2,}/gi) || []).length >= 1 && /[aeiou]/i.test(l)).join(' ').replace(/\s+/g, ' ').trim();
}

// ---------- start the background senses ----------
export function startPerception() {
  if (mem.settings.camera !== false) setTimeout(() => { if (vision.ready) startHands(); }, 2000);
  if (mem.settings.mic !== false) setTimeout(startSounds, 6000);
}
