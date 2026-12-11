// Background senses (ported from the earlier build's senses.js, plus music detection):
//  - hearing, loudness only, never words: claps, sudden loud bangs, music playing
//  - the phone battery (his "food"): low, charging, full
//  - time of day: bedtime and morning
// Nothing is recorded or sent anywhere; the mic is only measured.
import { bus, log, settings } from './util.js';
import { audio, selfNoise } from './voice.js';

export const ears = { on: false, level: 0, floor: 0.02, music: false };
let analyser = null, stream = null, lastClap = 0, lastLoud = 0, clapAt = 0;
const buf = new Float32Array(1024);
// Music detector: onsets (sudden rises in loudness) arriving at a steady rhythm for several seconds.
let prevRms = 0, onsets = [], musicSince = 0, quietSince = 0, calmRms = 0.02;

export async function startEars() {
  if (ears.on) return true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
    const a = audio(), src = a.createMediaStreamSource(stream);
    analyser = a.createAnalyser(); analyser.fftSize = 1024; src.connect(analyser);   // not to the speakers
    ears.on = true; tick(); log('ears on');
    return true;
  } catch (e) { log('microphone: ' + e.message); return false; }
}
export function stopEars() { if (!ears.on) return; ears.on = false; try { stream.getTracks().forEach((t) => t.stop()); } catch (e) {} analyser = null; log('ears off'); }

function tick() {
  if (!ears.on || !analyser) return;
  analyser.getFloatTimeDomainData(buf);
  let sum = 0, peak = 0;
  for (let i = 0; i < buf.length; i++) { const v = buf[i]; sum += v * v; const a = Math.abs(v); if (a > peak) peak = a; }
  const rms = Math.sqrt(sum / buf.length), t = performance.now();
  ears.level = rms;
  if (!selfNoise()) {
    // Clap: a sharp peak well above the room's background. Two within a second = "Scrappy!"
    // (and only out of quiet: a steady noise or music isn't a clap)
    if (peak > 0.45 && rms > ears.floor * 6 && calmRms < ears.floor * 3 && t - lastClap > 180) {
      if (t - clapAt < 1000 && t - clapAt > 150) { bus.emit('doubleClap'); clapAt = 0; } else clapAt = t;
      lastClap = t;
    } else if (settings.startle && rms > Math.max(0.15, ears.floor * 8) && t - lastLoud > 4000 && !ears.music) {
      lastLoud = t; bus.emit('loud', rms);       // a bang or a shout
    }
    // Music: steady beat.
    if (rms > prevRms * 1.6 && rms > ears.floor * 2.5 && rms > 0.02) { if (!onsets.length || t - onsets[onsets.length - 1] > 200) onsets.push(t); }
    onsets = onsets.filter((x) => t - x < 6000);
    let steady = false;
    if (onsets.length >= 8) {
      const gaps = onsets.slice(1).map((x, i) => x - onsets[i]).sort((a, b) => a - b);
      const med = gaps[Math.floor(gaps.length / 2)];
      const near = gaps.filter((g) => Math.abs(g - med) < med * 0.22 || Math.abs(g - 2 * med) < med * 0.3).length;
      steady = med > 250 && med < 1000 && near / gaps.length > 0.65;
    }
    if (steady) { quietSince = 0; if (!musicSince) musicSince = t; if (!ears.music && t - musicSince > 4000) { ears.music = true; bus.emit('music', true); } }
    else { musicSince = 0; if (ears.music) { if (!quietSince) quietSince = t; if (t - quietSince > 5000) { ears.music = false; bus.emit('music', false); } } }
  }
  prevRms = prevRms * 0.6 + rms * 0.4;
  calmRms = calmRms * 0.8 + rms * 0.2;   // loudness over the last ~quarter second
  ears.floor = ears.floor * 0.995 + Math.min(rms, 0.1) * 0.005;
  setTimeout(tick, 50);
}

// ---------- Battery: his food ----------
export const battery = { level: 1, charging: false, known: false };
export async function startBattery() {
  if (!navigator.getBattery) return;
  try {
    const b = await navigator.getBattery();
    const upd = () => {
      const was = { ...battery };
      Object.assign(battery, { level: b.level, charging: b.charging, known: true });
      if (battery.charging !== was.charging) bus.emit('charging', battery.charging);
      if (!battery.charging && battery.level <= 0.2 && (was.level > 0.2 || !was.known)) bus.emit('hungry', battery.level);
      if (battery.charging && battery.level >= 0.99 && was.level < 0.99) bus.emit('full');
    };
    b.addEventListener('levelchange', upd); b.addEventListener('chargingchange', upd); upd();
  } catch (e) {}
}

// ---------- Time of day ----------
const toMin = (hhmm) => { const [h, m] = (hhmm || '0:0').split(':').map(Number); return h * 60 + m; };
export function isBedtime() {
  const d = new Date(), n = d.getHours() * 60 + d.getMinutes(), bed = toMin(settings.bedtime), wake = toMin(settings.wakeTime);
  return bed > wake ? n >= bed || n < wake : n >= bed && n < wake;
}
export const partOfDay = () => { const h = new Date().getHours(); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'; };
