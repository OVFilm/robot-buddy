// Lumi-speak: the creature's own voice. Gibberish "talking" made from little synthesized
// syllables (a buzzy voice through vowel filters, like a tiny alien), plus cartoon sounds
// (giggles, gasps, sneezes, snores) and a handful of real Earth words it has learned,
// said with the phone's speech voice pitched way up. No files, no internet.
import { audioCtx, getMaster } from './sound.js';
import { bus, rand, pick, sleep } from './bus.js';
import { mem } from './memory.js';

let face = null;
export function attachBabbleFace(f) { face = f; }

// Ears ignore the microphone while Lumi is making noise (so it doesn't hear itself).
let busyUntil = 0;
function busy(ms) {
  const until = performance.now() + ms + 150;
  if (until > busyUntil) busyUntil = until;
  bus.emit('lumiSound', { until: busyUntil });
  return ms;
}
export const makingNoise = () => performance.now() < busyUntil;

let talkTimer = null;
function mouth(ms) {
  if (!face) return;
  face.setTalking(true);
  clearTimeout(talkTimer);
  talkTimer = setTimeout(() => face.setTalking(false), ms);
}

// ---------- building blocks ----------
function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function osc(type, f0, f1, t, dur, vol, dest) {
  const a = audioCtx(), o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  env(g, t, Math.min(0.02, dur / 4), vol, dur);
  o.connect(g); g.connect(dest || getMaster());
  o.start(t); o.stop(t + dur + 0.05);
  return o;
}
let noiseBuf = null;
function hiss(t, dur, vol, freq, q = 1, type = 'bandpass') {
  const a = audioCtx();
  if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
  env(g, t, 0.005, vol, dur);
  s.connect(f); f.connect(g); g.connect(getMaster());
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}

// One syllable: a short consonant tick, then a vowel sung at pitch f (sliding to f2).
const VOWELS = [[800, 1200], [500, 1900], [320, 2300], [520, 900], [340, 800], [650, 1700]];
function syllable(t, f, f2, dur, vol = 0.22) {
  const a = audioCtx();
  const [F1, F2] = pick(VOWELS);
  if (Math.random() < 0.7) hiss(t, 0.025, vol * 0.5, pick([2500, 4000, 6000, 1500]), 1.5);
  const src = a.createOscillator(); src.type = 'sawtooth';
  src.frequency.setValueAtTime(f, t + 0.02);
  src.frequency.exponentialRampToValueAtTime(Math.max(60, f2), t + 0.02 + dur);
  // A little vibrato makes it sound alive.
  const lfo = a.createOscillator(), lg = a.createGain(); lfo.frequency.value = rand(5, 8); lg.gain.value = f * 0.03;
  lfo.connect(lg); lg.connect(src.frequency);
  const g = a.createGain(); env(g, t + 0.02, 0.015, vol, dur);
  for (const [F, gain] of [[F1, 1], [F2, 0.6]]) {
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = F * rand(0.95, 1.1); bp.Q.value = 6;
    const bg = a.createGain(); bg.gain.value = gain * 2.2;
    src.connect(bp); bp.connect(bg); bg.connect(g);
  }
  g.connect(getMaster());
  src.start(t); lfo.start(t); src.stop(t + dur + 0.08); lfo.stop(t + dur + 0.08);
}

// ---------- gibberish talking ----------
// How each mood sings: base pitch, how much it wanders, how it ends, how fast.
const TALK = {
  happy:   { base: 480, spread: 0.35, end: 1.25, len: [0.07, 0.13], gap: 0.03 },
  excited: { base: 600, spread: 0.5, end: 1.5, len: [0.05, 0.09], gap: 0.015 },
  curious: { base: 460, spread: 0.25, end: 1.7, len: [0.08, 0.14], gap: 0.04 },
  sad:     { base: 330, spread: 0.15, end: 0.7, len: [0.14, 0.24], gap: 0.06 },
  grumpy:  { base: 260, spread: 0.12, end: 0.85, len: [0.07, 0.12], gap: 0.03 },
  scared:  { base: 640, spread: 0.4, end: 1.1, len: [0.04, 0.07], gap: 0.01 },
  sleepy:  { base: 300, spread: 0.1, end: 0.75, len: [0.16, 0.26], gap: 0.08 },
};
export function babble(mood = 'happy', n = 0) {
  const m = TALK[mood] || TALK.happy;
  const a = audioCtx();
  const count = n || 2 + Math.floor(rand(0, 5));
  let t = a.currentTime + 0.03, total = 0;
  const pitch = (mem.settings.babblePitch || 1);
  for (let i = 0; i < count; i++) {
    const d = rand(m.len[0], m.len[1]);
    const last = i === count - 1;
    let f = m.base * pitch * (1 + rand(-m.spread, m.spread));
    let f2 = last ? f * m.end : f * rand(0.85, 1.2);
    syllable(t, f, f2, d);
    t += d + m.gap + rand(0, 0.04);
    if (!last && Math.random() < 0.15) t += 0.12;   // a little breath
  }
  total = Math.round((t - a.currentTime) * 1000);
  mouth(total); busy(total);
  return total;
}

// ---------- cartoon sounds ----------
export const sounds = {
  giggle() { const a = audioCtx(); let t = a.currentTime; const n = 4 + Math.floor(rand(0, 3)); for (let i = 0; i < n; i++) { syllable(t, 700 - i * 25, 640 - i * 25, 0.07, 0.18); t += 0.11; } return mouthBusy(n * 110); },
  laugh() { const a = audioCtx(); let t = a.currentTime; for (let i = 0; i < 7; i++) { syllable(t, 620 + (i % 2) * 80, 560, 0.09, 0.2); t += 0.13; } return mouthBusy(950); },
  gasp() { const t = audioCtx().currentTime; hiss(t, 0.25, 0.35, 1800, 0.8); osc('sine', 500, 1100, t, 0.22, 0.12); return busy(300); },
  whee() { const t = audioCtx().currentTime; syllable(t, 500, 1100, 0.55, 0.22); return mouthBusy(620); },
  whoa() { const t = audioCtx().currentTime; syllable(t, 700, 380, 0.5, 0.22); return mouthBusy(560); },
  uhoh() { const t = audioCtx().currentTime; syllable(t, 520, 540, 0.14, 0.22); syllable(t + 0.22, 400, 360, 0.25, 0.22); return mouthBusy(520); },
  yay() { const t = audioCtx().currentTime; syllable(t, 600, 900, 0.32, 0.24); return mouthBusy(380); },
  raspberry() { const t = audioCtx().currentTime; const a = audioCtx(); const o = a.createOscillator(), lfo = a.createOscillator(), lg = a.createGain(), g = a.createGain(); o.type = 'sawtooth'; o.frequency.value = 120; lfo.frequency.value = 32; lg.gain.value = 60; lfo.connect(lg); lg.connect(o.frequency); env(g, t, 0.03, 0.18, 0.7); o.connect(g); g.connect(getMaster()); o.start(t); lfo.start(t); o.stop(t + 0.8); lfo.stop(t + 0.8); hiss(t, 0.7, 0.12, 900, 0.7); return mouthBusy(750); },
  sneeze() { const t = audioCtx().currentTime; syllable(t, 380, 520, 0.18, 0.15); syllable(t + 0.25, 460, 700, 0.22, 0.17); hiss(t + 0.55, 0.3, 0.6, 3500, 0.6); osc('square', 300, 120, t + 0.55, 0.12, 0.1); return busy(950); },
  hiccup() { const t = audioCtx().currentTime; osc('sine', 600, 1300, t, 0.06, 0.25); hiss(t, 0.04, 0.2, 3000); return busy(120); },
  yawn() { const t = audioCtx().currentTime; syllable(t, 380, 260, 0.9, 0.18); hiss(t + 0.1, 0.8, 0.06, 900, 0.5); return mouthBusy(1000); },
  snore() { const t = audioCtx().currentTime; hiss(t, 1.0, 0.18, 260, 2, 'lowpass'); osc('sawtooth', 70, 60, t, 1.0, 0.07); hiss(t + 1.3, 0.6, 0.08, 1500, 1); osc('sine', 900, 700, t + 1.4, 0.4, 0.04); return busy(2000); },
  purr() { const t = audioCtx().currentTime; const a = audioCtx(); const o = a.createOscillator(), lfo = a.createOscillator(), lg = a.createGain(), g = a.createGain(); o.type = 'triangle'; o.frequency.value = 95; lfo.frequency.value = 24; lg.gain.value = 0.12; lfo.connect(lg); lg.connect(g.gain); env(g, t, 0.2, 0.2, 1.3); o.connect(g); g.connect(getMaster()); o.start(t); lfo.start(t); o.stop(t + 1.6); lfo.stop(t + 1.6); return busy(1500); },
  grumble() { return babble('grumpy', 4); },
  trill() { const t = audioCtx().currentTime; for (let i = 0; i < 8; i++) osc('sine', 1300 + (i % 2) * 350, 1300 + (i % 2) * 350, t + i * 0.045, 0.04, 0.12); return busy(400); },
  zoom() { const t = audioCtx().currentTime; osc('sawtooth', 200, 1400, t, 0.35, 0.08); osc('sine', 1400, 300, t + 0.35, 0.4, 0.08); hiss(t, 0.7, 0.12, 2500, 0.6); return busy(800); },
  boing() { const t = audioCtx().currentTime; const a = audioCtx(); const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.08); o.frequency.exponentialRampToValueAtTime(220, t + 0.4); env(g, t, 0.01, 0.25, 0.45); o.connect(g); g.connect(getMaster()); o.start(t); o.stop(t + 0.5); return busy(500); },
  pop() { const t = audioCtx().currentTime; osc('sine', 900, 200, t, 0.08, 0.3); return busy(100); },
  boop() { const t = audioCtx().currentTime; osc('sine', 660, 880, t, 0.12, 0.2); return busy(150); },
  ding() { const t = audioCtx().currentTime; osc('sine', 1568, 1568, t, 0.5, 0.15); osc('sine', 3136, 3136, t, 0.3, 0.05); return busy(500); },
  tada() { const t = audioCtx().currentTime; [523, 659, 784, 1047].forEach((f, i) => osc('triangle', f, f, t + i * 0.1, 0.25, 0.18)); return busy(650); },
  sadTrombone() { const t = audioCtx().currentTime; [392, 370, 349, 311].forEach((f, i) => osc('sawtooth', f, i === 3 ? f * 0.9 : f, t + i * 0.32, i === 3 ? 0.7 : 0.28, 0.08)); return busy(1700); },
  thud() { const t = audioCtx().currentTime; osc('sine', 140, 40, t, 0.25, 0.4); hiss(t, 0.12, 0.25, 400, 0.7, 'lowpass'); return busy(300); },
  sing() {
    const a = audioCtx(); let t = a.currentTime;
    const tune = pick([[523, 587, 659, 523, 659, 784], [784, 659, 698, 587, 523], [440, 523, 587, 659, 587, 523, 440], [659, 659, 698, 784, 784, 698, 659, 587]]);
    for (const f of tune) { syllable(t, f * 0.6, f * 0.62, 0.22, 0.2); t += 0.28; }
    return mouthBusy(Math.round((t - a.currentTime) * 1000));
  },
  count(i) { const t = audioCtx().currentTime; osc('square', 500 + i * 60, 500 + i * 60, t, 0.12, 0.12); return busy(150); },
  backup() { const t = audioCtx().currentTime; for (let i = 0; i < 3; i++) osc('square', 1050, 1050, t + i * 0.5, 0.25, 0.12); return busy(1400); },
};
function mouthBusy(ms) { mouth(ms); return busy(ms); }

// ---------- the few real words Lumi has learned ----------
// Spoken with the phone's voice, pitched up so it still sounds like Lumi.
export function word(text, { rate = 1.1 } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (done) return; done = true; face?.setTalking(false); resolve(); };
    try {
      if (!('speechSynthesis' in window) || mem.settings.lumiWords === false) { babble('happy', 3); setTimeout(finish, 600); return; }
      const u = new SpeechSynthesisUtterance(text);
      u.pitch = 2; u.rate = rate; u.volume = 1;
      const v = speechSynthesis.getVoices().filter((x) => /^en/i.test(x.lang));
      u.voice = v.find((x) => x.localService && /google/i.test(x.name) && /us/i.test(x.lang)) || v.find((x) => x.localService) || v[0] || null;
      u.onend = finish; u.onerror = finish;
      face?.setTalking(true);
      busy(400 + text.length * 90);
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
      setTimeout(finish, 1500 + text.length * 120);   // never hang on a stuck speech engine
    } catch (e) { finish(); }
  });
}
export const kid = () => (mem.kidName || '').trim() || 'buddy';

// Babble, then wait for it to finish.
export async function chatter(mood, n) { await sleep(babble(mood, n) + 120); }
export async function play(name, ...args) { const ms = sounds[name] ? sounds[name](...args) : 0; await sleep(ms + 60); }
