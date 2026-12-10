// The robot's sounds in droid mode: R2-style beeps shaped by mood (droidvoice.js), droid
// versions of cartoon noises (giggle, gasp, sneeze, snore...), and a few real words in a bright,
// kid-friendly voice. Same names as before, so the games and antics just call these.
import { audioCtx, getMaster } from './sound.js';
import { bus, sleep, pick } from './bus.js';
import { mem } from './memory.js';
import { beep, voice, blip, robotWord } from './droidvoice.js';

let face = null;
export function attachBabbleFace(f) { face = f; }

// Ears ignore the microphone while it's making noise (so it doesn't hear itself).
let busyUntil = 0;
function busy(ms) {
  const until = performance.now() + ms + 150;
  if (until > busyUntil) busyUntil = until;
  bus.emit('lumiSound', { until: busyUntil });
  return ms;
}
export const makingNoise = () => performance.now() < busyUntil;
let talkTimer = null;
function talk(ms) { if (!face) return ms; face.setTalking(true); clearTimeout(talkTimer); talkTimer = setTimeout(() => face.setTalking(false), ms); return ms; }

// Droid "talking" in a mood. Returns its length in ms.
const MOOD = { happy: 'happy', excited: 'excited', curious: 'curious', sad: 'sad', grumpy: 'grumpy', scared: 'scared', sleepy: 'sleepy' };
export function babble(mood = 'happy') { return busy(talk(beep(MOOD[mood] || 'chatter'))); }

// ---------- sound pieces ----------
const now = () => audioCtx().currentTime + 0.02;
function hiss(t, dur, vol, freq, type = 'bandpass') {
  const a = audioCtx(), len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buf; f.type = type; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(getMaster()); s.start(t);
}
const ms = (t0, t1) => Math.round((t1 - t0) * 1000) + 60;

export const sounds = {
  giggle: () => busy(talk(beep('laugh'))),
  laugh: () => busy(talk(beep('laugh'))),
  gasp: () => busy(beep('surprised')),
  whee: () => { const t = now(); return busy(ms(t, voice(t, 900, 2800, 0.45, { vib: 0.02 }))); },
  whoa: () => { const t = now(); return busy(ms(t, voice(t, 2200, 800, 0.5, { mod: 0.1, modRate: 12 }))); },
  uhoh: () => { const t = now(); let e = voice(t, 1500, 1550, 0.14) + 0.08; e = voice(e, 1100, 1000, 0.25); return busy(ms(t, e)); },
  yay: () => busy(talk(beep('excited'))),
  raspberry: () => { const t = now(); return busy(ms(t, voice(t, 220, 180, 0.6, { type: 'sawtooth', mod: 0.3, modRate: 32, vol: 0.16 }))); },
  sneeze: () => { const t = now(); let e = blip(t, 1200, 0.08) + 0.12; e = blip(e, 1500, 0.1) + 0.15; e = voice(e, 1800, 2400, 0.12) + 0.05; hiss(e, 0.25, 0.5, 3500); e = voice(e, 600, 200, 0.15, { type: 'square', vol: 0.1 }); return busy(ms(t, e + 0.1)); },
  hiccup: () => { const t = now(); return busy(ms(t, voice(t, 1200, 2600, 0.06, { vol: 0.16 }))); },
  yawn: () => busy(beep('sleepy')),
  snore: () => { const t = now(); hiss(t, 1.0, 0.14, 300, 'lowpass'); voice(t, 140, 110, 1.0, { type: 'sawtooth', vol: 0.05 }); voice(t + 1.3, 1400, 1100, 0.4, { vol: 0.05, vib: 0.02 }); return busy(1900); },
  purr: () => busy(talk(beep('love'))),
  grumble: () => busy(talk(beep('grumpy'))),
  trill: () => { const t = now(); let e = t; for (let i = 0; i < 8; i++) e = blip(e, i % 2 ? 2600 : 2100, 0.035, { vol: 0.13 }) + 0.008; return busy(ms(t, e)); },
  zoom: () => { const t = now(); const e = voice(t, 400, 3000, 0.3, { vol: 0.12 }); voice(e, 3000, 500, 0.35, { vol: 0.1 }); hiss(t, 0.65, 0.08, 2500); return busy(750); },
  boing: () => { const t = now(); return busy(ms(t, voice(t, 500, 1600, 0.35, { mod: 0.25, modRate: 14, vol: 0.15 }))); },
  pop: () => { const t = now(); return busy(ms(t, voice(t, 2400, 900, 0.06, { vol: 0.2 }))); },
  boop: () => { const t = now(); return busy(ms(t, blip(blip(t, 1500, 0.05) + 0.02, 2000, 0.06))); },
  ding: () => { const t = now(); return busy(ms(t, voice(t, 2093, 2093, 0.4, { vol: 0.13 }))); },
  tada: () => busy(beep('proud')),
  sadTrombone: () => busy(talk(beep('sad'))),
  thud: () => { const t = now(); voice(t, 180, 50, 0.25, { vol: 0.3 }); hiss(t, 0.12, 0.25, 400, 'lowpass'); return busy(300); },
  // A little whistled tune (a few different ones).
  sing: () => {
    const t = now(); let e = t;
    const tune = pick([[1047, 1175, 1319, 1047, 1319, 1568], [1568, 1319, 1397, 1175, 1047], [880, 1047, 1175, 1319, 1175, 1047, 880], [1319, 1319, 1397, 1568, 1568, 1397, 1319, 1175]]);
    for (const f of tune) e = voice(e, f, f * 1.01, 0.2, { vib: 0.015, vol: 0.13 }) + 0.06;
    return busy(talk(ms(t, e)));
  },
  count: (i) => { const t = now(); return busy(ms(t, blip(t, 1200 + i * 90, 0.09))); },
  backup: () => { const t = now(); for (let i = 0; i < 3; i++) blip(t + i * 0.5, 1050, 0.25, { type: 'square', vol: 0.1 }); return busy(1400); },
};

// ---------- the few real words ----------
export function word(text, { rate } = {}) {
  if (mem.settings.lumiWords === false) { babble('happy'); return sleep(700); }
  face?.setTalking(true);
  busy(700 + text.length * 90);
  const s = { ...mem.settings }; if (rate) s.wordRate = (s.wordRate ?? 1.05) * rate;
  return robotWord(text, s).then(() => face?.setTalking(false));
}
export const kid = () => (mem.kidName || '').trim() || 'buddy';
export async function chatter(mood) { await sleep(babble(mood) + 120); }
export async function play(name, ...args) { const m = sounds[name] ? sounds[name](...args) : 0; await sleep(m + 60); }
