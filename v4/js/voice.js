// Scrappy's voice: one consistent R2-style droid voice (beeps, whistles and warbles shaped by
// mood), no words. Ported from the earlier build's droidvoice.js and babble.js, plus work-site
// sounds for the car. Everything is synthesized with Web Audio: no files, no internet.
import { settings, bus } from './util.js';

const R = (a, b) => a + Math.random() * (b - a);
const P = (arr) => arr[Math.floor(Math.random() * arr.length)];
let ac = null, master = null;
export function audio() {
  if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = settings.volume; master.connect(ac.destination); }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
bus.on('settings', (s) => { if (master) master.gain.value = s.volume; });
const now = () => audio().currentTime + 0.02;
const ms = (t0, end) => Math.round((end - t0) * 1000) + 60;

// ---------- primitives ----------
function env(t, a, hold, rel, vol) {
  const g = audio().createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a);
  g.gain.setValueAtTime(vol, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
  return g;
}
// A tone gliding f0 -> f1, with optional wobble (FM) for the droid warble. Returns its end time.
function voice(t, f0, f1, dur, { vol = 0.18, type = 'sine', mod = 0, modRate = 30, vib = 0, curve = 'exp' } = {}) {
  const a = audio(), o = a.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur); else o.frequency.linearRampToValueAtTime(Math.max(40, f1), t + dur);
  const extra = [];
  if (mod) { const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = modRate; lg.gain.value = mod * f0; l.connect(lg); lg.connect(o.frequency); extra.push(l); }
  if (vib) { const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = 6.5; lg.gain.value = vib * f0; l.connect(lg); lg.connect(o.frequency); extra.push(l); }
  const g = env(t, Math.min(0.012, dur / 4), Math.max(0, dur - 0.04), 0.03, vol);
  if (type !== 'sine') { const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400; o.connect(f); f.connect(g); } else o.connect(g);
  g.connect(master); o.start(t); o.stop(t + dur + 0.06);
  for (const x of extra) { x.start(t); x.stop(t + dur + 0.06); }
  return t + dur;
}
const blip = (t, f, dur = 0.06, opt) => voice(t, f, f * R(0.97, 1.03), dur, opt);
function hiss(t, dur, vol = 0.2, freq = 1200, type = 'bandpass') {
  const a = audio(), len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource(); s.buffer = buf;
  const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = a.createGain(); g.gain.value = vol;
  s.connect(f).connect(g).connect(master); s.start(t);
  return t + dur;
}

// ---------- mood phrases: his recognisable voice ----------
const PHRASES = {
  happy(t) { const n = 2 + Math.floor(R(0, 3)); for (let i = 0; i < n; i++) t = voice(t, R(1300, 1700), R(2000, 2500), R(0.06, 0.1)) + 0.035; for (let i = 0; i < 5; i++) t = blip(t, i % 2 ? 2600 : 2200, 0.035, { vol: 0.14 }) + 0.005; return t; },
  excited(t) { for (let i = 0; i < 9; i++) t = blip(t, 1500 + i * 120 + R(-80, 80), 0.04, { vol: 0.15 }) + 0.012; return voice(t + 0.03, 1400, 3000, 0.22, { vib: 0.02 }); },
  curious(t) { t = voice(t, 900, 850, 0.14, { vib: 0.015 }) + 0.05; return voice(t, 1100, 2400, 0.32, { curve: 'lin' }); },
  question(t) { return voice(voice(t, 1200, 1150, 0.1) + 0.04, 1300, 2600, 0.25, { curve: 'lin' }); },
  surprised(t) { return voice(t, 700, 3200, 0.2, { mod: 0.08, modRate: 40 }) + 0.05; },
  sad(t) { t = voice(t, 1800, 900, 0.55, { vib: 0.03, vol: 0.15 }) + 0.08; return voice(t, 800, 500, 0.45, { vib: 0.02, vol: 0.12 }); },
  scared(t) { t = voice(t, 2400, 2000, 0.5, { mod: 0.18, modRate: 26, vol: 0.14 }) + 0.03; for (let i = 0; i < 4; i++) t = blip(t, P([2600, 2300]), 0.03, { vol: 0.12 }) + 0.02; return t; },
  grumpy(t) { t = voice(t, 260, 220, 0.25, { type: 'sawtooth', mod: 0.15, modRate: 22, vol: 0.16 }) + 0.05; return voice(t, 300, 180, 0.3, { type: 'square', mod: 0.1, modRate: 18, vol: 0.12 }); },
  laugh(t) { for (let i = 0; i < 7; i++) t = voice(t, 2300 - i * 110, 2000 - i * 110, 0.055, { vol: 0.15 }) + 0.045; return t; },
  love(t) { t = voice(t, 1000, 1400, 0.22, { vib: 0.015, vol: 0.14 }) + 0.06; return voice(t, 1500, 1100, 0.32, { vib: 0.02, vol: 0.13 }); },
  sleepy(t) { t = voice(t, 1200, 700, 0.5, { vol: 0.1 }) + 0.15; return voice(t, 700, 400, 0.6, { vol: 0.08, vib: 0.01 }); },
  dizzy(t) { return voice(t, 1600, 1500, 0.9, { mod: 0.35, modRate: 5, vol: 0.13 }); },
  proud(t) { t = blip(t, 1320, 0.08) + 0.04; t = blip(t, 1660, 0.08) + 0.04; return voice(t, 1980, 2100, 0.28, { vib: 0.02 }); },
  hello(t) { t = voice(t, 900, 2200, 0.18) + 0.05; t = blip(t, 2000, 0.05) + 0.04; return blip(t, 2400, 0.07) + 0.02; },
  bye(t) { t = voice(t, 2000, 1500, 0.15) + 0.05; return voice(t, 1500, 700, 0.35, { vib: 0.02 }); },
  ok(t) { return blip(blip(t, 1500, 0.06) + 0.03, 2000, 0.08); },
  no(t) { t = voice(t, 600, 500, 0.12, { type: 'square', vol: 0.1 }) + 0.06; return voice(t, 550, 420, 0.18, { type: 'square', vol: 0.1 }); },
  chatter(t) {
    const n = 4 + Math.floor(R(0, 6));
    for (let i = 0; i < n; i++) {
      const k = Math.random();
      if (k < 0.5) t = blip(t, R(1200, 2600), R(0.04, 0.08)) + R(0.02, 0.06);
      else if (k < 0.8) t = voice(t, R(1000, 2400), R(1000, 2800), R(0.08, 0.16)) + R(0.03, 0.08);
      else t = voice(t, R(1500, 2200), R(1500, 2200), R(0.12, 0.2), { mod: 0.1, modRate: 30 }) + 0.05;
    }
    return t;
  },
};
const ALIAS = { joy: 'excited', neutral: 'chatter', thinking: 'curious', focused: 'curious', bored: 'grumpy', grumble: 'grumpy', angry: 'grumpy', hungry: 'sad', wink: 'happy', asleep: 'sleepy' };
// Say something in droid. Returns how long it lasts (ms).
export function beep(mood = 'chatter') { const t0 = now(); return ms(t0, (PHRASES[mood] || PHRASES[ALIAS[mood]] || PHRASES.chatter)(t0)); }
export const chatter = (mood) => say(mood);   // (brain's name for it)

// ---------- sound effects (each returns roughly how long it lasts, ms) ----------
const at = (fn) => () => { const t = now(); return ms(t, fn(t)); };
export const SFX = {
  chirp: () => beep('ok'), happy: () => beep('happy'), tada: () => beep('proud'), sad: () => beep('sad'),
  question: () => beep('question'), surprise: () => beep('surprised'), giggle: () => beep('laugh'), purr: () => beep('love'),
  scared: () => beep('scared'), dizzy: () => beep('dizzy'), grumble: () => beep('grumpy'), wake: () => beep('hello'),
  sleep: () => beep('sleepy'), yawn: () => beep('sleepy'), no: () => beep('no'), hello: () => beep('hello'), bye: () => beep('bye'),
  boop: at((t) => blip(blip(t, 1500, 0.05) + 0.02, 2000, 0.06)),
  busy: at((t) => blip(t, 900, 0.05, { vol: 0.08 })),
  wheee: at((t) => voice(t, 900, 2800, 0.45, { vib: 0.02 })),
  whoa: at((t) => voice(t, 2200, 800, 0.5, { mod: 0.1, modRate: 12 })),
  uhoh: at((t) => { const e = voice(t, 1500, 1550, 0.14) + 0.08; return voice(e, 1100, 1000, 0.25); }),
  raspberry: at((t) => voice(t, 220, 180, 0.6, { type: 'sawtooth', mod: 0.3, modRate: 32, vol: 0.16 })),
  sneeze: at((t) => { let e = blip(t, 1200, 0.08) + 0.12; e = blip(e, 1500, 0.1) + 0.15; e = voice(e, 1800, 2400, 0.12) + 0.05; hiss(e, 0.25, 0.5, 3500); return voice(e, 600, 200, 0.15, { type: 'square', vol: 0.1 }) + 0.1; }),
  hiccup: at((t) => voice(t, 1200, 2600, 0.06, { vol: 0.16 })),
  snore: at((t) => { hiss(t, 1.0, 0.14, 300, 'lowpass'); voice(t, 140, 110, 1.0, { type: 'sawtooth', vol: 0.05 }); return voice(t + 1.3, 1400, 1100, 0.4, { vol: 0.05, vib: 0.02 }); }),
  trill: at((t) => { let e = t; for (let i = 0; i < 8; i++) e = blip(e, i % 2 ? 2600 : 2100, 0.035, { vol: 0.13 }) + 0.008; return e; }),
  zoom: at((t) => { const e = voice(t, 400, 3000, 0.3, { vol: 0.12 }); hiss(t, 0.65, 0.08, 2500); return voice(e, 3000, 500, 0.35, { vol: 0.1 }); }),
  boing: at((t) => voice(t, 500, 1600, 0.35, { mod: 0.25, modRate: 14, vol: 0.15 })),
  pop: at((t) => voice(t, 2400, 900, 0.06, { vol: 0.2 })),
  ding: at((t) => voice(t, 2093, 2093, 0.4, { vol: 0.13 })),
  thud: at((t) => { hiss(t, 0.12, 0.25, 400, 'lowpass'); return voice(t, 180, 50, 0.25, { vol: 0.3 }); }),
  munch: at((t) => { let e = t; for (let i = 0; i < 4; i++) e = hiss(e, 0.07, 0.35, 700) + 0.08; return e; }),
  burp: at((t) => voice(t, 160, 90, 0.35, { type: 'sawtooth', mod: 0.2, modRate: 25, vol: 0.18 })),
  sing: at((t) => {
    let e = t;
    const tune = P([[1047, 1175, 1319, 1047, 1319, 1568], [1568, 1319, 1397, 1175, 1047], [880, 1047, 1175, 1319, 1175, 1047, 880], [1319, 1319, 1397, 1568, 1568, 1397, 1319, 1175]]);
    for (const f of tune) e = voice(e, f, f * 1.01, 0.2, { vib: 0.015, vol: 0.13 }) + 0.06;
    return e;
  }),
  count: (i) => { const t = now(); return ms(t, blip(t, 1200 + i * 90, 0.09)); },
  // Work-site sounds for the car.
  horn: at((t) => { voice(t, 330, 330, 0.35, { type: 'sawtooth', vol: 0.12 }); return voice(t, 415, 415, 0.35, { type: 'sawtooth', vol: 0.1 }); }),
  reverse: at((t) => { let e = t; for (let i = 0; i < 3; i++) e = blip(t + i * 0.5, 1050, 0.25, { type: 'square', vol: 0.1 }); return e; }),
  rumble: at((t) => { let e = t; for (let i = 0; i < 8; i++) e = voice(t + i * 0.1, 55 + R(-6, 6), 55, 0.12, { type: 'sawtooth', vol: 0.14 }); return voice(e, 90, 150, 0.5, { type: 'sawtooth', vol: 0.1 }); }),
  hydraulic: (up = true) => { const t = now(); hiss(t, 0.5, 0.08, 2500); return ms(t, voice(t, up ? 200 : 400, up ? 450 : 180, 0.5, { type: 'sawtooth', vol: 0.07 })); },
  clunk: at((t) => { hiss(t, 0.12, 0.35, 300, 'lowpass'); return voice(t, 90, 70, 0.12, { type: 'square', vol: 0.12 }); }),
  stretch: at((t) => { const e = voice(t, 250, 750, 0.5, { vol: 0.12 }); return voice(e, 750, 550, 0.3, { vol: 0.12 }); }),
};

let busyUntil = 0;
// Looping dance music. Returns stop(). Emits 'beat' so the body can move in time.
export function music(bpm = 120) {
  audio();
  const beat = 60 / bpm, bass = [130.8, 130.8, 196, 174.6], mel = [523, 659, 784, 659, 587, 698, 880, 698];
  let step = 0;
  const id = setInterval(() => {
    const t = now();
    voice(t, bass[Math.floor(step / 2) % 4], bass[Math.floor(step / 2) % 4], beat * 0.4, { type: 'square', vol: 0.12 });
    if (step % 2 === 0) hiss(t, 0.05, 0.2, 4000);
    voice(t + beat / 2, mel[step % 8], mel[step % 8], beat * 0.3, { type: 'triangle', vol: 0.1 });
    step++; bus.emit('beat', step);
    busyUntil = Math.max(busyUntil, performance.now() + beat * 1000 + 400);   // his own music isn't a clap or a song to dance to
  }, beat * 1000);
  return () => clearInterval(id);
}
// Whether Scrappy himself is making noise right now (so his ears ignore his own voice).
const origBeep = beep;
export const selfNoise = () => performance.now() < busyUntil;
for (const k of Object.keys(SFX)) { const f = SFX[k]; SFX[k] = (...a) => { const d = f(...a); busyUntil = Math.max(busyUntil, performance.now() + d + 250); return d; }; }
export function say(mood) { const d = origBeep(mood); busyUntil = Math.max(busyUntil, performance.now() + d + 250); return d; }
