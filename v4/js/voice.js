// Scrappy's voice: synthesized droid beeps and whistles, no words. Web Audio only, no files.
import { rand, settings, bus } from './util.js';

let ac = null, master = null;
export function audio() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = settings.volume; master.connect(ac.destination);
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
bus.on('settings', (s) => { if (master) master.gain.value = s.volume; });

function tone(freq, dur, { type = 'square', vol = 0.15, slide = 0, delay = 0 } = {}) {
  const a = audio(), t0 = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(dur, { vol = 0.2, delay = 0, freq = 1200 } = {}) {
  const a = audio(), len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = a.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(master); src.start(a.currentTime + delay);
}
const seq = (notes, gap, opt) => { notes.forEach((f, i) => tone(f, opt.dur || 0.1, { ...opt, delay: i * gap })); return Math.round((notes.length * gap + (opt.dur || 0.1)) * 1000); };

// Every sound returns roughly how long it lasts (ms).
export const SFX = {
  chirp: () => { tone(900, 0.08, { slide: 600 }); tone(1500, 0.08, { delay: 0.09, slide: -300 }); return 200; },
  happy: () => seq([660, 880, 990, 1320], 0.07, { type: 'triangle', vol: 0.2, dur: 0.09 }),
  tada: () => seq([523, 659, 784, 1047], 0.1, { type: 'triangle', vol: 0.2, dur: 0.25 }),
  sad: () => { tone(600, 0.35, { slide: -320, type: 'triangle', vol: 0.18 }); tone(420, 0.4, { delay: 0.32, slide: -200, type: 'triangle', vol: 0.15 }); return 750; },
  question: () => { tone(500, 0.12, { type: 'triangle' }); tone(700, 0.18, { delay: 0.12, slide: 300, type: 'triangle' }); return 320; },
  surprise: () => { tone(400, 0.15, { slide: 1200, type: 'sawtooth', vol: 0.12 }); return 160; },
  giggle: () => { for (let i = 0; i < 5; i++) tone(rand(900, 1300), 0.06, { delay: i * 0.08, type: 'triangle', vol: 0.18 }); return 420; },
  purr: () => { for (let i = 0; i < 6; i++) tone(70 + rand(-5, 5), 0.12, { delay: i * 0.13, type: 'sawtooth', vol: 0.08 }); return 800; },
  scared: () => { for (let i = 0; i < 6; i++) tone(1000 + (i % 2) * 300, 0.05, { delay: i * 0.06, vol: 0.12 }); return 380; },
  dizzy: () => { tone(800, 0.6, { slide: -500, type: 'sine', vol: 0.15 }); tone(600, 0.6, { delay: 0.3, slide: 400, type: 'sine', vol: 0.12 }); return 900; },
  grumble: () => { tone(180, 0.2, { type: 'sawtooth', vol: 0.15 }); tone(150, 0.25, { delay: 0.2, type: 'sawtooth', vol: 0.15 }); return 450; },
  boop: () => { tone(440, 0.1, { type: 'sine', vol: 0.2 }); return 100; },
  busy: () => { tone(700, 0.05, { type: 'square', vol: 0.08 }); return 60; },
  wake: () => seq([400, 600, 900, 1300], 0.1, { type: 'sine', vol: 0.2, dur: 0.12 }),
  sleep: () => seq([900, 600, 400], 0.14, { type: 'sine', vol: 0.15, dur: 0.18 }),
  yawn: () => { tone(300, 0.8, { slide: 200, type: 'triangle', vol: 0.12 }); return 800; },
  snore: () => { noise(0.9, { vol: 0.12, freq: 300 }); return 900; },
  wheee: () => { tone(500, 0.6, { slide: 1400, type: 'sine', vol: 0.15 }); return 600; },
  // Work-site sounds.
  horn: () => { tone(330, 0.35, { type: 'sawtooth', vol: 0.12 }); tone(415, 0.35, { type: 'sawtooth', vol: 0.1 }); return 380; },
  reverse: () => seq([1050, 1050, 1050], 0.5, { type: 'square', vol: 0.12, dur: 0.25 }),
  rumble: () => { for (let i = 0; i < 8; i++) tone(55 + rand(-6, 6), 0.12, { delay: i * 0.1, type: 'sawtooth', vol: 0.12 }); tone(90, 0.5, { delay: 0.8, slide: 60, type: 'sawtooth', vol: 0.1 }); return 1300; },
  hydraulic: (up = true) => { tone(up ? 200 : 400, 0.5, { slide: up ? 250 : -220, type: 'sawtooth', vol: 0.07 }); noise(0.5, { vol: 0.08, freq: 2500 }); return 500; },
  clunk: () => { noise(0.12, { vol: 0.35, freq: 300 }); tone(90, 0.12, { type: 'square', vol: 0.12 }); return 150; },
  stretch: () => { tone(250, 0.5, { slide: 500, type: 'triangle', vol: 0.12 }); tone(750, 0.3, { delay: 0.5, slide: -200, type: 'triangle', vol: 0.12 }); return 850; },
};

// Droid babble shaped by mood. Returns its length in ms.
const MOODS = {
  happy:   { base: 900, spread: 500, len: [0.05, 0.11], gap: 0.03, rise: 1, wave: ['sine', 'triangle'] },
  excited: { base: 1100, spread: 700, len: [0.03, 0.07], gap: 0.015, rise: 1, wave: ['square', 'sine'] },
  sad:     { base: 600, spread: 250, len: [0.12, 0.25], gap: 0.06, rise: -1, wave: ['sine'] },
  scared:  { base: 1300, spread: 600, len: [0.03, 0.06], gap: 0.01, rise: 0, wave: ['square'], wobble: true },
  curious: { base: 800, spread: 400, len: [0.06, 0.12], gap: 0.05, rise: 1, wave: ['sine', 'triangle'], endUp: true },
  neutral: { base: 800, spread: 450, len: [0.05, 0.12], gap: 0.04, rise: 0, wave: ['sine', 'triangle', 'square'] },
  grumble: { base: 300, spread: 120, len: [0.06, 0.12], gap: 0.02, rise: 0, wave: ['sawtooth'] },
};
export function chatter(mood = 'neutral', syllables = 0) {
  const m = MOODS[mood] || MOODS.neutral, n = syllables || 3 + Math.floor(Math.random() * 5);
  let t = 0;
  for (let i = 0; i < n; i++) {
    const d = rand(m.len[0], m.len[1]), p = i / Math.max(1, n - 1);
    let f = m.base + rand(-m.spread, m.spread) + m.rise * p * m.spread * 0.8;
    if (m.endUp && i === n - 1) f *= 1.6;
    tone(Math.max(120, f), d, { delay: t, type: m.wave[Math.floor(Math.random() * m.wave.length)], vol: 0.13, slide: m.wobble ? rand(-600, 600) : rand(-300, 300) + m.rise * 200 });
    if (Math.random() < 0.12) tone(f * 0.8, d * 2, { delay: t, type: 'sine', vol: 0.08, slide: f * (m.rise >= 0 ? 0.9 : -0.5) });
    t += d + m.gap * rand(0.5, 1.5);
  }
  return Math.round(t * 1000);
}

// Looping dance music. Returns stop().
export function music(bpm = 120) {
  audio();
  const beat = 60 / bpm, bass = [130.8, 130.8, 196, 174.6], mel = [523, 659, 784, 659, 587, 698, 880, 698];
  let step = 0;
  const id = setInterval(() => {
    tone(bass[Math.floor(step / 2) % 4], beat * 0.4, { type: 'square', vol: 0.12 });
    if (step % 2 === 0) noise(0.05, { vol: 0.2, freq: 4000 });
    tone(mel[step % 8], beat * 0.3, { type: 'triangle', vol: 0.1, delay: beat / 2 });
    step++;
    bus.emit('beat', step);
  }, beat * 1000);
  return () => clearInterval(id);
}
