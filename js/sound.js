import { bus } from './bus.js';
// Procedural robot sounds with Web Audio (no audio files needed).
import { rand } from './bus.js';
import { mem } from './memory.js';
const droidStyle = () => (mem.settings.voiceStyle || 'words') === 'beeps';

let ac = null;
let master = null;
let volume = 0.8;

export function audioCtx() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain();
    master.gain.value = volume;
    master.connect(ac.destination);
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
export function getMaster() { audioCtx(); return master; }

function tone(freq, dur, { type = 'square', vol = 0.15, slide = 0, delay = 0 } = {}) {
  const a = audioCtx();
  const t0 = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur, { vol = 0.2, delay = 0, freq = 1200 } = {}) {
  const a = audioCtx();
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(a.currentTime + delay);
}

const DROID_SFX = {
  chirp() { tone(900, 0.08, { slide: 600 }); tone(1500, 0.08, { delay: 0.09, slide: -300 }); },
  happy() { [660, 880, 990, 1320].forEach((f, i) => tone(f, 0.09, { delay: i * 0.07, type: 'triangle', vol: 0.2 })); },
  sad() { tone(600, 0.35, { slide: -320, type: 'triangle', vol: 0.18 }); tone(420, 0.4, { delay: 0.32, slide: -200, type: 'triangle', vol: 0.15 }); },
  question() { tone(500, 0.12, { type: 'triangle' }); tone(700, 0.18, { delay: 0.12, slide: 300, type: 'triangle' }); },
  surprise() { tone(400, 0.15, { slide: 1200, type: 'sawtooth', vol: 0.12 }); },
  giggle() { for (let i = 0; i < 5; i++) tone(rand(900, 1300), 0.06, { delay: i * 0.08, type: 'triangle', vol: 0.18 }); },
  purr() { for (let i = 0; i < 6; i++) tone(70 + rand(-5, 5), 0.12, { delay: i * 0.13, type: 'sawtooth', vol: 0.08 }); },
  snore() { noise(0.9, { vol: 0.12, freq: 300 }); },
  sneeze() { tone(500, 0.25, { slide: 400, type: 'triangle', vol: 0.12 }); noise(0.25, { delay: 0.35, vol: 0.4, freq: 2500 }); },
  hiccup() { tone(800, 0.06, { slide: 700, type: 'square', vol: 0.15 }); },
  yawn() { tone(300, 0.8, { slide: 200, type: 'triangle', vol: 0.12 }); },
  angry() { tone(180, 0.2, { type: 'sawtooth', vol: 0.15 }); tone(150, 0.25, { delay: 0.2, type: 'sawtooth', vol: 0.15 }); },
  scared() { for (let i = 0; i < 6; i++) tone(1000 + (i % 2) * 300, 0.05, { delay: i * 0.06, vol: 0.12 }); },
  dizzy() { tone(800, 0.6, { slide: -500, type: 'sine', vol: 0.15 }); tone(600, 0.6, { delay: 0.3, slide: 400, type: 'sine', vol: 0.12 }); },
  munch() { for (let i = 0; i < 4; i++) noise(0.07, { delay: i * 0.15, vol: 0.35, freq: 700 }); },
  burp() { tone(120, 0.35, { slide: -40, type: 'sawtooth', vol: 0.2 }); },
  beepBeep() { for (let i = 0; i < 3; i++) tone(1050, 0.25, { delay: i * 0.5, type: 'square', vol: 0.15 }); },
  wake() { [400, 600, 900, 1300].forEach((f, i) => tone(f, 0.12, { delay: i * 0.1, type: 'sine', vol: 0.2 })); },
  sleep() { [900, 600, 400].forEach((f, i) => tone(f, 0.18, { delay: i * 0.14, type: 'sine', vol: 0.15 })); },
  hum() { const notes = [523, 587, 659, 587, 523, 659, 784]; notes.forEach((f, i) => tone(f, 0.18, { delay: i * 0.2, type: 'sine', vol: 0.1 })); },
  tada() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { delay: i * 0.1, type: 'triangle', vol: 0.2 })); },
  boop() { tone(440, 0.1, { type: 'sine', vol: 0.2 }); },
  error() { tone(200, 0.3, { type: 'square', vol: 0.12 }); },
};

// ---------- Droid chatter ----------
// Expressive beep-and-whistle "speech", shaped by mood. Returns its length in ms.
const MOODS = {
  happy:   { base: 900, spread: 500, len: [0.05, 0.11], gap: 0.03, rise: 1, wave: ['sine', 'triangle'] },
  excited: { base: 1100, spread: 700, len: [0.03, 0.07], gap: 0.015, rise: 1, wave: ['square', 'sine'] },
  sad:     { base: 600, spread: 250, len: [0.12, 0.25], gap: 0.06, rise: -1, wave: ['sine'] },
  scared:  { base: 1300, spread: 600, len: [0.03, 0.06], gap: 0.01, rise: 0, wave: ['square'], wobble: true },
  angry:   { base: 250, spread: 150, len: [0.08, 0.15], gap: 0.03, rise: -1, wave: ['sawtooth', 'square'] },
  curious: { base: 800, spread: 400, len: [0.06, 0.12], gap: 0.05, rise: 1, wave: ['sine', 'triangle'], endUp: true },
  neutral: { base: 800, spread: 450, len: [0.05, 0.12], gap: 0.04, rise: 0, wave: ['sine', 'triangle', 'square'] },
  grumble: { base: 300, spread: 120, len: [0.06, 0.12], gap: 0.02, rise: 0, wave: ['sawtooth'] },
};
// Soft assistant interface tones (the default personality).
function chime(notes, { gap = 0.09, dur = 0.16, vol = 0.07, type = 'sine' } = {}) {
  notes.forEach((f, i) => { tone(f, dur, { delay: i * gap, type, vol }); tone(f * 2, dur * 0.8, { delay: i * gap, type: 'sine', vol: vol * 0.25 }); });
  return Math.round((notes.length * gap + dur) * 1000);
}
const SOFT_SFX = {
  chirp: () => chime([1320]), boop: () => chime([880], { vol: 0.05 }),
  happy: () => chime([784, 1175]), tada: () => chime([659, 880, 1319], { gap: 0.11, dur: 0.3 }),
  sad: () => chime([659, 494], { gap: 0.18, dur: 0.3 }), question: () => chime([880, 1109]),
  surprise: () => chime([1047, 1568], { gap: 0.05 }), giggle: () => chime([1175, 1397, 1175], { gap: 0.07, vol: 0.05 }),
  scared: () => chime([740, 698, 659], { gap: 0.08 }), angry: () => chime([330, 311], { type: 'triangle', gap: 0.12 }),
  error: () => chime([440, 349], { type: 'triangle', gap: 0.14 }), dizzy: () => chime([988, 880, 784, 698], { gap: 0.06 }),
  wake: () => { tone(220, 0.6, { type: 'sine', vol: 0.08, slide: 660 }); return chime([880, 1319], { gap: 0.12 }) + 400; },
  sleep: () => { tone(880, 0.7, { type: 'sine', vol: 0.07, slide: -700 }); return 700; },
  hum: () => { tone(196, 1.2, { type: 'sine', vol: 0.05, slide: 30 }); return 1200; },
  purr: () => chime([523, 659], { vol: 0.05, dur: 0.3 }), munch: () => chime([1568, 1760, 2093], { gap: 0.05, vol: 0.05 }),
  beepBeep: () => chime([1000, 1000, 1000], { gap: 0.3, type: 'triangle', vol: 0.06 }),
};
// No sound effects while someone is talking to it: a beep over his first word wrecks what it hears
// ("puncher" came out as "hunter"). Quiet from the first sound of speech until a moment after he stops.
let quietUntil = 0;
bus.on('earsPartial', () => { quietUntil = performance.now() + 1500; });
bus.on('earsFinal', () => { quietUntil = performance.now() + 300; });
bus.on('listening', ({ on }) => { if (on) quietUntil = performance.now() + 900; });
const quiet = () => performance.now() < quietUntil;
export const SFX = new Proxy({}, { get: (_, k) => (quiet() ? () => 0 : (droidStyle() ? DROID_SFX[k] : SOFT_SFX[k] || DROID_SFX[k]) || (() => 0)) });

export function chatter(mood = 'neutral', syllables = 0) {
  if (!droidStyle()) {
    // Assistant style: one soft tone instead of droid babble.
    const notes = { happy: [784, 1175], excited: [880, 1319], sad: [587, 440], scared: [740, 659], angry: [330, 311], curious: [880, 1109], grumble: [392, 349] }[mood] || [988];
    return chime(notes, { vol: 0.045 });
  }
  const m = MOODS[mood] || MOODS.neutral;
  const n = syllables || 3 + Math.floor(Math.random() * 6);
  let t = 0;
  for (let i = 0; i < n; i++) {
    const d = rand(m.len[0], m.len[1]);
    const progress = i / Math.max(1, n - 1);
    let f = m.base + rand(-m.spread, m.spread) + m.rise * progress * m.spread * 0.8;
    if (m.endUp && i === n - 1) f *= 1.6;
    const slide = m.wobble ? rand(-600, 600) : rand(-300, 300) + m.rise * 200;
    tone(Math.max(120, f), d, { delay: t, type: m.wave[Math.floor(Math.random() * m.wave.length)], vol: 0.13, slide });
    // Occasional whistle sweep, like a droid getting carried away.
    if (Math.random() < 0.12) tone(f * 0.8, d * 2, { delay: t, type: 'sine', vol: 0.08, slide: f * (m.rise >= 0 ? 0.9 : -0.5) });
    t += d + m.gap * rand(0.5, 1.5);
  }
  return Math.round(t * 1000);
}

// Simple looping dance music. Returns a stop() function.
export function playMusic(bpm = 120) {
  const a = audioCtx();
  const beat = 60 / bpm;
  const bass = [130.8, 130.8, 196, 174.6];
  const mel = [523, 659, 784, 659, 587, 698, 880, 698];
  let step = 0;
  let stopped = false;
  const id = setInterval(() => {
    if (stopped) return;
    const b = bass[Math.floor(step / 2) % bass.length];
    tone(b, beat * 0.4, { type: 'square', vol: 0.12 });
    if (step % 2 === 0) noise(0.05, { vol: 0.2, freq: 4000 });
    tone(mel[step % mel.length], beat * 0.3, { type: 'triangle', vol: 0.1, delay: beat / 2 });
    step++;
  }, beat * 1000);
  return () => { stopped = true; clearInterval(id); };
}
