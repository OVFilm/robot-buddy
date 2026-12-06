// Phone sensors: motion (picked up / shaken / tipped), microphone loudness (claps),
// battery level, and time of day.
import { bus } from './bus.js';
import { audioCtx } from './sound.js';

// ---------- Motion ----------
let baseG = null;           // gravity direction when sitting normally on the robot
let lastShake = 0, lastPick = 0, lastTip = 0;
let shakeHits = [];
let tipped = false;
let still = 0;

export function calibrateMotion() { baseG = null; }

function onMotion(e) {
  const g = e.accelerationIncludingGravity;
  if (!g || g.x == null) return;
  const now = performance.now();
  const v = { x: g.x, y: g.y, z: g.z };
  const mag = Math.hypot(v.x, v.y, v.z) || 1;
  const n = { x: v.x / mag, y: v.y / mag, z: v.z / mag };
  if (!baseG) { baseG = n; return; }

  // Tipped over: gravity points a very different way than normal.
  const dot = n.x * baseG.x + n.y * baseG.y + n.z * baseG.z;
  if (dot < 0.45 && !tipped && now - lastTip > 3000) {
    tipped = true; lastTip = now; bus.emit('tipped');
  } else if (dot > 0.85 && tipped) {
    tipped = false; bus.emit('upright');
  }

  // Shaking: several strong jolts in a short window.
  const a = e.acceleration;
  const lin = a && a.x != null ? Math.hypot(a.x, a.y, a.z) : Math.abs(mag - 9.81);
  if (lin > 14) shakeHits.push(now);
  shakeHits = shakeHits.filter((t) => now - t < 900);
  if (shakeHits.length >= 4 && now - lastShake > 2500) {
    lastShake = now; shakeHits = []; bus.emit('shaken');
    return;
  }

  // Picked up: a sustained lift (moderate acceleration, not a single bump),
  // only when the robot's own motors aren't driving it.
  if (lin > 3.2 && lin < 14 && !window.__robotDriving) still += 1; else still = Math.max(0, still - 1);
  if (still > 6 && now - lastPick > 4000) { lastPick = now; still = 0; bus.emit('pickedUp'); }
}

export function startMotion() {
  if (typeof DeviceMotionEvent === 'undefined') return false;
  if (typeof DeviceMotionEvent.requestPermission === 'function') {
    DeviceMotionEvent.requestPermission().catch(() => {});
  }
  addEventListener('devicemotion', onMotion);
  return true;
}

// ---------- Microphone loudness / claps ----------
let analyser = null, micPaused = false, floor = 0.02, lastClap = 0;
export function pauseMic(p) { micPaused = p; }

// The mic is shared: claps/parrot use it normally, but Android's speech recognition
// can't hear anything while we hold it, so we release it while listening for words.
let micStream = null, micSrc = null, meterRunning = false;
export const getMicStream = () => micStream;
export async function openMic() {
  if (micStream && micStream.getAudioTracks().some((t) => t.readyState === 'live')) return micStream;
  micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false } });
  const a = audioCtx();
  try { micSrc?.disconnect(); } catch (e) {}
  micSrc = a.createMediaStreamSource(micStream);
  analyser = a.createAnalyser();
  analyser.fftSize = 1024;
  micSrc.connect(analyser); // not connected to speakers
  if (!meterRunning) { meterRunning = true; meterTick(); }
  bus.emit('micStream', micStream);
  return micStream;
}
export function releaseMic() {
  if (!micStream) return;
  micStream.getTracks().forEach((t) => t.stop());
  try { micSrc?.disconnect(); } catch (e) {}
  micStream = null; micSrc = null; analyser = null;
}
const buf = new Float32Array(1024);
function meterTick() {
  if (!micPaused && analyser) {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0, peak = 0;
    for (let i = 0; i < buf.length; i++) { const v = buf[i]; sum += v * v; if (Math.abs(v) > peak) peak = Math.abs(v); }
    const rms = Math.sqrt(sum / buf.length);
    const now = performance.now();
    bus.emit('micLevel', rms);
    // A clap is a sudden sharp peak well above the room's background level.
    if (peak > 0.5 && rms > floor * 6 && now - lastClap > 1500) {
      lastClap = now;
      bus.emit('clap', { level: peak });
    } else if (rms > floor * 3.5 && rms > 0.08) {
      bus.emit('loud', { level: rms });
    }
    floor = floor * 0.995 + Math.min(rms, 0.1) * 0.005;
  }
  setTimeout(meterTick, 60);
}

// ---------- Battery ----------
export const battery = { level: 1, charging: false };
export async function startBattery() {
  if (!navigator.getBattery) return;
  try {
    const b = await navigator.getBattery();
    const upd = () => { battery.level = b.level; battery.charging = b.charging; bus.emit('battery', { ...battery }); };
    b.addEventListener('levelchange', upd);
    b.addEventListener('chargingchange', upd);
    upd();
  } catch (e) { /* not available */ }
}

// ---------- Time of day ----------
function toMin(hhmm) { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }
export function isBedtime(settings) {
  const d = new Date();
  const now = d.getHours() * 60 + d.getMinutes();
  const bed = toMin(settings.bedtime), wake = toMin(settings.wakeTime);
  return bed > wake ? (now >= bed || now < wake) : (now >= bed && now < wake);
}
