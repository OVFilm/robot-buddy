// Boot: show the sleeping face, wait for a tap, then turn on every sense.
import * as chat from './chat.js';
import { startHud, hud } from './hud.js';
import { bus, sleep } from './bus.js';
import { mem } from './memory.js';
import { Face } from './face.js';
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

const canvas = document.getElementById('face');
const face = new Face(canvas);
attachFace(face);
attachFaceToGames(face);
face.set('asleep');
face.setDim(0.4);
face.autoGaze = false;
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

async function boot() {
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
    } catch (e) { console.warn('mic unavailable', e); }
  }
  // Camera (faces, markers, peekaboo, colours).
  if (mem.settings.camera) {
    try { await startCamera(); } catch (e) { console.warn('camera unavailable', e); }
  }
  // Robot body: reconnect quietly if we've paired before.
  if (B.hasBluetooth && mem.settings.btKnown) B.connect().catch(() => {});

  startBrain();
  startGames();
  const first = needsSetup();
  if (first) {
    face.set('curious');
    face.setDim(1);
    await showSetup();
    brain.state = 'awake';
    await wakeUp(true);
    emote('joy', 3000);
    SFX.tada();
    await speak(`Hello, ${mem.kidName}. ${mem.robotName ? 'I\'m ' + mem.robotName + ', your' : 'I\'m your'} new personal assistant. All systems are online, and I'm at your service.`);
  } else {
    await wakeUp();
  }
  setTimeout(calibrateMotion, 1500);
  if (isBedtime(mem.settings)) setTimeout(() => { if (!brain.chatting) speak('It\'s nearly bedtime, I notice. Just so you know.', { react: true }); }, 4000);
}

document.getElementById('wake').addEventListener('click', boot, { once: true });

// Offline support / install as an app.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch((e) => console.warn('sw', e));
  // When a new version takes over, reload once (only before he's woken it up) so it runs the new code.
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && brain.state === 'off') { reloaded = true; location.reload(); } });
}

// Handy for testing from the browser console.
window.robot = { face, brain, vision, body: B.body, bus, mem, chat };
