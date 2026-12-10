// Boot: show the sleeping face, wait for a tap, then turn on every sense.
import * as chat from './chat.js';
import { startHud, hud } from './hud.js';
import { firstMeeting } from './onboarding.js';
import { startEars } from './ears.js';
import { startMeaning } from './meaning.js';
import { bus, sleep } from './bus.js';
import { mem } from './memory.js';
import { Face } from './face.js';
import { Creature, CREATURE_FILES } from './creature.js';
import { SolidEyes } from './eyes.js';
import { audioCtx, setVolume, SFX } from './sound.js';
import { setMicStream, say } from './voice.js';
import { bus as _bus } from './bus.js';
_bus.on('micStream', (m) => setMicStream(m));
import { startMotion, openMic, startBattery, isBedtime, calibrateMotion } from './senses.js';
import { startCamera, vision } from './vision.js';
import { brain, attachFace, startBrain, wakeUp, goToSleep, speak, emote } from './brain.js';
import { attachFaceToGames, startGames } from './games.js';
import { setupTouch, setupPanel, setupParentMenu, needsSetup, showSetup } from './ui.js';
import * as B from './body.js';
import { initWardrobe } from './costumes.js';
import { startPerception } from './perceive.js';
import { startReactions } from './perceive-talk.js';
import { startBrainLink } from './llm.js';
import { startTurntable } from './turntable.js';
import { initHolo } from './holo-talk.js';
import { initRoutines } from './routines.js';
import { startDroid, wake as droidWake } from './droid.js';
import { startDroidUI } from './droid-ui.js';
import { startKeywords } from './keywords.js';

// Droid mode (the default): Lumi beeps, babbles, plays games from picture buttons and knows a few
// voice words. Talking mode (the old conversation experiment) is still there in the parent menu.
const DROID = (mem.settings.mode || 'droid') !== 'talk';

const canvas = document.getElementById('face');
// Lumi (the drawn creature) by default; the old pixel-eyes face is still there as a setting.
// Droid mode: solid Cozmo-style eyes (or the original pixel eyes from the parent menu).
// Talking mode keeps Lumi, the drawn creature.
const face = mem.settings.character === 'pixels' ? new Face(canvas) : DROID && mem.settings.character !== 'lumi' ? new SolidEyes(canvas) : new Creature(canvas);
attachFace(face);
attachFaceToGames(face);
face.set('asleep');
face.setDim(0.45);
face.autoGaze = false;
face.setColour(mem.settings.faceColour || [47, 230, 208]);
face.setEyeSize(mem.settings.eyeSize || 1);
if (mem.settings.rainbow) face.setRainbow(true);
initWardrobe(face);
initHolo(face);
initRoutines({ speak, emote, brain, SFX });
vision.flipX = mem.settings.flipX ?? true;
setVolume(mem.settings.volume);

setupTouch(canvas);
setupPanel();
setupParentMenu();

const note = document.getElementById('wakeNote');
if (!window.isSecureContext) note.textContent = 'Open me from the https:// address so my camera, microphone and Bluetooth work.';

let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) { /* not allowed */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && brain.state !== 'off') keepAwake(); });

// Some browsers never answer fullscreen/orientation/wake-lock requests; never let that stall waking up.
const within = (p, ms = 1500) => Promise.race([Promise.resolve(p).catch(() => {}), new Promise((r) => setTimeout(r, ms))]);

async function bootDroid() {
  startHud();
  document.getElementById('wake').classList.add('hidden');
  audioCtx();
  try { await within(document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })); } catch (e) {}
  try { await within(screen.orientation?.lock?.('landscape')); } catch (e) {}
  within(keepAwake());
  startMotion();
  startBattery();
  if (!mem.robotName) mem.robotName = 'Lumi';
  startDroidUI();
  startDroid(face);
  if (mem.settings.mic) {
    try { setMicStream(await openMic()); startKeywords(); } catch (e) { console.warn('mic unavailable', e); }
  }
  if (mem.settings.camera) {
    try { await startCamera(); } catch (e) { console.warn('camera unavailable', e); }
  }
  if (B.hasBluetooth && mem.settings.btKnown) B.connect().catch(() => {});
  setTimeout(startTurntable, 3000);
  if (needsSetup()) await showSetup();          // a parent types his name once
  brain.state = 'awake';                         // (lets the app update itself only before waking)
  await droidWake();
  setTimeout(calibrateMotion, 1500);
}

async function boot() {
  if (DROID) return bootDroid();
  startHud();
  document.getElementById('wake').classList.add('hidden');
  audioCtx();
  try { await within(document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })); } catch (e) {}
  try { await within(screen.orientation?.lock?.('landscape')); } catch (e) {}
  within(keepAwake());
  startMotion();
  startBattery();

  // Microphone (claps + parrot mode).
  if (mem.settings.mic) {
    try {
      setMicStream(await openMic());
      startEars();   // offline speech + wake word (loads in the background)
    } catch (e) { console.warn('mic unavailable', e); }
  }
  // Camera (faces, markers, peekaboo, colours).
  if (mem.settings.camera) {
    try { await startCamera(); } catch (e) { console.warn('camera unavailable', e); }
  }
  // Robot body: reconnect quietly if we've paired before.
  if (B.hasBluetooth && mem.settings.btKnown) B.connect().catch(() => {});

  startBrain();
  setTimeout(startMeaning, 6000);   // meaning matcher (loads in the background)
  startReactions();
  startBrainLink();   // the offline brain in Termux, if it's installed
  setTimeout(startTurntable, 3000);   // the 360° turntable neck, if it was paired before
  setTimeout(startPerception, 12000); // gestures + sound recognition (load after speech, to spread the work)
  startGames();
  if (needsSetup()) await showSetup();          // a parent types his name once
  if (!mem.met) await firstMeeting();            // the robot meets him: he names it and picks its colour
  else await wakeUp();
  setTimeout(calibrateMotion, 1500);
  if (isBedtime(mem.settings)) setTimeout(() => { if (!brain.chatting) speak('It\'s nearly bedtime, I notice. Just so you know.', { react: true }); }, 4000);
}

document.getElementById('wake').addEventListener('click', boot, { once: true });

// Make sure every model is stored on the phone for offline use: quietly fetch any that aren't cached yet.
const OFFLINE_FILES = [ ...CREATURE_FILES,
  'models/vosk-model-small-en-us-0.15.tar.gz', 'vendor/vosk/vosk.js',
  'models/minilm/model.onnx', 'models/minilm/vocab.txt', 'vendor/ort/ort.wasm.min.mjs', 'vendor/ort/ort-wasm-simd-threaded.mjs', 'vendor/ort/ort-wasm-simd-threaded.wasm',
  'vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm',
  'vendor/mediapipe/audio_bundle.mjs', 'vendor/mediapipe/vision_bundle.worker.js', 'vendor/mediapipe/audio_bundle.worker.js', 'vendor/mediapipe/wasm/audio_wasm_internal.js', 'vendor/mediapipe/wasm/audio_wasm_internal.wasm',
  'models/icons/icons-geo.json', 'models/icons/icons-index.json', 'models/efficientdet_lite0.tflite', 'models/hand_landmarker.task', 'models/pose_landmarker_lite.task',
  'vendor/tesseract/tesseract.min.js', 'vendor/tesseract/worker.min.js', 'vendor/tesseract/tesseract-core-simd-lstm.wasm.js', 'models/tesseract/eng.traineddata.gz',
];
async function warmOfflineCache() {
  if (!('caches' in window) || !navigator.onLine) return;
  for (const f of OFFLINE_FILES) {
    try { if (!(await caches.match(f, { ignoreSearch: true }))) { await fetch(f); await new Promise((r) => setTimeout(r, 1500)); } } catch (e) { /* try again next time */ }
  }
}
setTimeout(warmOfflineCache, 45000);

// Offline support / install as an app.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch((e) => console.warn('sw', e));
  // When a new version takes over, reload once (only before he's woken it up) so it runs the new code.
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && brain.state === 'off') { reloaded = true; location.reload(); } });
}

// Handy for testing from the browser console.
window.robot = { face, brain, vision, body: B.body, bus, mem, chat };
