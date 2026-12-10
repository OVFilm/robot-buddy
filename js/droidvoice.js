// The robot's voice: R2-style beeps, whistles and warbles, shaped by mood. One consistent
// "voice" (the same register and timbre every time, like a character), with a little variety so
// it never sounds like a looped sound file. Everything is synthesized; no files, no internet.
import { audioCtx, getMaster } from './sound.js';

const R = (a, b) => a + Math.random() * (b - a);
const P = (arr) => arr[Math.floor(Math.random() * arr.length)];
let pitchScale = 1;
export const setVoicePitch = (k) => { pitchScale = k; };

// ---------- primitives ----------
function gainEnv(t, a, hold, rel, vol) {
  const g = audioCtx().createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + a);
  g.gain.setValueAtTime(vol, t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
  return g;
}
// A pure tone gliding f0 -> f1, with optional wobble (FM) for the classic droid warble.
export function voice(t, f0, f1, dur, { vol = 0.18, type = 'sine', mod = 0, modRate = 30, vib = 0, curve = 'exp' } = {}) {
  const a = audioCtx();
  f0 *= pitchScale; f1 *= pitchScale;
  const o = a.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(60, f1), t + dur);
  else o.frequency.linearRampToValueAtTime(Math.max(60, f1), t + dur);
  const extra = [];
  if (mod) { const l = a.createOscillator(), lg = a.createGain(); l.type = 'sine'; l.frequency.value = modRate; lg.gain.value = mod * f0; l.connect(lg); lg.connect(o.frequency); extra.push(l); }
  if (vib) { const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = 6.5; lg.gain.value = vib * f0; l.connect(lg); lg.connect(o.frequency); extra.push(l); }
  const g = gainEnv(t, Math.min(0.012, dur / 4), Math.max(0, dur - 0.04), 0.03, vol);
  // Square/saw tones get softened so they buzz without being harsh.
  if (type !== 'sine') { const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400; o.connect(f); f.connect(g); } else o.connect(g);
  g.connect(getMaster());
  o.start(t); o.stop(t + dur + 0.06);
  for (const x of extra) { x.start(t); x.stop(t + dur + 0.06); }
  return t + dur;
}
export const blip = (t, f, dur = 0.06, opt) => voice(t, f, f * R(0.97, 1.03), dur, opt);

// ---------- mood phrases ----------
// Each returns the end time. Built from a few signature shapes so the voice stays recognisable.
const PHRASES = {
  happy(t) {   // bright rising chirps ending in a little trill
    const n = 2 + Math.floor(R(0, 3));
    for (let i = 0; i < n; i++) t = voice(t, R(1300, 1700), R(2000, 2500), R(0.06, 0.1)) + 0.035;
    for (let i = 0; i < 5; i++) t = blip(t, i % 2 ? 2600 : 2200, 0.035, { vol: 0.14 }) + 0.005;
    return t;
  },
  excited(t) { // fast high blip runs that climb, then a whoop
    for (let i = 0; i < 9; i++) t = blip(t, 1500 + i * 120 + R(-80, 80), 0.04, { vol: 0.15 }) + 0.012;
    return voice(t + 0.03, 1400, 3000, 0.22, { vib: 0.02 });
  },
  curious(t) { // "hmm-WEE?" a low note, then a rising question whistle
    t = voice(t, 900, 850, 0.14, { vib: 0.015 }) + 0.05;
    return voice(t, 1100, 2400, 0.32, { curve: 'lin' });
  },
  question(t) { return voice(voice(t, 1200, 1150, 0.1) + 0.04, 1300, 2600, 0.25, { curve: 'lin' }); },
  surprised(t) { // sharp up-sweep with a wobble
    return voice(t, 700, 3200, 0.2, { mod: 0.08, modRate: 40 }) + 0.05;
  },
  sad(t) {     // a slow falling whistle with vibrato, then a soft low sigh
    t = voice(t, 1800, 900, 0.55, { vib: 0.03, vol: 0.15 }) + 0.08;
    return voice(t, 800, 500, 0.45, { vib: 0.02, vol: 0.12 });
  },
  scared(t) {  // fast nervous warble, high
    t = voice(t, 2400, 2000, 0.5, { mod: 0.18, modRate: 26, vol: 0.14 }) + 0.03;
    for (let i = 0; i < 4; i++) t = blip(t, P([2600, 2300]), 0.03, { vol: 0.12 }) + 0.02;
    return t;
  },
  grumpy(t) {  // low buzzy raspberry and a grumble
    t = voice(t, 260, 220, 0.25, { type: 'sawtooth', mod: 0.15, modRate: 22, vol: 0.16 }) + 0.05;
    return voice(t, 300, 180, 0.3, { type: 'square', mod: 0.1, modRate: 18, vol: 0.12 });
  },
  laugh(t) {   // quick chirps stepping down, like a giggle
    for (let i = 0; i < 7; i++) t = voice(t, 2300 - i * 110, 2000 - i * 110, 0.055, { vol: 0.15 }) + 0.045;
    return t;
  },
  love(t) {    // a soft two-note "coo"
    t = voice(t, 1000, 1400, 0.22, { vib: 0.015, vol: 0.14 }) + 0.06;
    return voice(t, 1500, 1100, 0.32, { vib: 0.02, vol: 0.13 });
  },
  sleepy(t) {  // slow drooping tones
    t = voice(t, 1200, 700, 0.5, { vol: 0.1 }) + 0.15;
    return voice(t, 700, 400, 0.6, { vol: 0.08, vib: 0.01 });
  },
  dizzy(t) {   // a wobbling up-and-down siren
    return voice(t, 1600, 1500, 0.9, { mod: 0.35, modRate: 5, vol: 0.13 });
  },
  proud(t) {   // a confident "da-da-DAA"
    t = blip(t, 1320, 0.08) + 0.04; t = blip(t, 1660, 0.08) + 0.04;
    return voice(t, 1980, 2100, 0.28, { vib: 0.02 });
  },
  hello(t) {   // the greeting: whistle up, chirp chirp
    t = voice(t, 900, 2200, 0.18) + 0.05;
    t = blip(t, 2000, 0.05) + 0.04;
    return blip(t, 2400, 0.07) + 0.02;
  },
  bye(t) { t = voice(t, 2000, 1500, 0.15) + 0.05; return voice(t, 1500, 700, 0.35, { vib: 0.02 }); },
  ok(t) { return blip(blip(t, 1500, 0.06) + 0.03, 2000, 0.08); },
  no(t) { t = voice(t, 600, 500, 0.12, { type: 'square', vol: 0.1 }) + 0.06; return voice(t, 550, 420, 0.18, { type: 'square', vol: 0.1 }); },
  chatter(t) { // generic "talking" droid babble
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
// Mood names the faces use that share a phrase.
const ALIAS = { joy: 'excited', neutral: 'chatter', thinking: 'curious', focused: 'curious', bored: 'grumpy', angry: 'grumpy', hungry: 'sad', wink: 'happy', asleep: 'sleepy' };

// Say something in droid. Returns how long it lasts (ms).
export function beep(mood = 'chatter') {
  const a = audioCtx();
  const fn = PHRASES[mood] || PHRASES[ALIAS[mood]] || PHRASES.chatter;
  const t0 = a.currentTime + 0.02;
  const end = fn(t0);
  return Math.round((end - t0) * 1000) + 60;
}
export const MOODS = Object.keys(PHRASES);

// The voice for its few real words: a bright, friendly one. The parent menu can choose any
// installed voice and the pitch; otherwise it prefers a female English voice on the phone.
const FEMALE = /female|woman|girl|samantha|karen|tessa|moira|fiona|victoria|zira|susan|hazel|libby|aria|jenny|ava|allison|serena|sfg|tpf|tpc|iob|iog|cxx|ene/i;
export function wordVoice(settings = {}) {
  const v = speechSynthesis.getVoices().filter((x) => /^en/i.test(x.lang));
  if (settings.wordVoice) { const m = v.find((x) => x.name === settings.wordVoice); if (m) return m; }
  return v.find((x) => x.localService && FEMALE.test(x.name + ' ' + x.voiceURI) && /us|ca/i.test(x.lang))
    || v.find((x) => x.localService && FEMALE.test(x.name + ' ' + x.voiceURI))
    || v.find((x) => x.localService && /google/i.test(x.name) && /us/i.test(x.lang))
    || v.find((x) => x.localService) || v[0] || null;
}
// A short real word, with a little chirp first so it's clearly the robot talking.
export function robotWord(text, settings = {}) {
  return new Promise((resolve) => {
    let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
    try {
      const a = audioCtx(); blip(a.currentTime + 0.01, 1900, 0.05, { vol: 0.12 }); blip(a.currentTime + 0.08, 2500, 0.05, { vol: 0.12 });
      const u = new SpeechSynthesisUtterance(text);
      u.pitch = settings.wordPitch ?? 1.35; u.rate = settings.wordRate ?? 1.05; u.volume = 1;
      u.voice = wordVoice(settings);
      u.onend = () => setTimeout(fin, 80);
      u.onerror = fin;
      try { speechSynthesis.cancel(); } catch (e) {}
      setTimeout(() => speechSynthesis.speak(u), 140);
      setTimeout(fin, 2500 + text.length * 120);
    } catch (e) { fin(); }
  });
}
