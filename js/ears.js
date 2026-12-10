// Offline ears: on-device speech recognition (Vosk, running in a background worker).
// Nothing Kaleb says leaves the phone. Always listening for its name ("Hey Sparky"), so he
// doesn't have to hold the screen; also answers listenOnce() for conversations.
import { bus, sleep } from './bus.js';
import { mem } from './memory.js';
import { audioCtx } from './sound.js';
import { getMicStream, openMic } from './senses.js';

const MODEL_URL = new URL('../models/vosk-model-small-en-us-0.15.tar.gz', import.meta.url).href;

// ---------- Whisper (the good ears) ----------
// The small Vosk model above is quick but mishears a lot ("red" -> "read"). When Whisper is running
// in Termux on this phone (127.0.0.1:8081, installed with the brain), Vosk only finds where a
// sentence starts and ends; that stretch of audio is then re-heard by Whisper, which is far more
// accurate, and Whisper's words are used. Nothing leaves the phone. Without Whisper, Vosk's words
// are used, with a few sound-alike fixes.
const WHISPER = 'http://127.0.0.1:8081';
export const whisper = { ready: false, lastMs: 0 };
async function whisperHealth() {
  try { const r = await fetch(WHISPER + '/health', { cache: 'no-store', signal: AbortSignal.timeout(2000) }); whisper.ready = r.ok && (await r.json()).status === 'ok'; }
  catch (e) { whisper.ready = false; }
  bus.emit('whisperStatus', whisper);
  setTimeout(whisperHealth, whisper.ready ? 30000 : 10000);
}
// Recent microphone audio (what he said), so a finished sentence can be handed to Whisper.
let ring = null, ringPos = 0, rate = 48000, uttStart = -1;
function pushAudio(ch) {
  if (!ring) return;
  for (let i = 0; i < ch.length; i++) ring[(ringPos + i) % ring.length] = ch[i];
  ringPos += ch.length;
}
function grab(from, to) {
  from = Math.max(from, ringPos - ring.length + 1, 0); to = Math.min(to, ringPos);
  const n = to - from; if (n <= 0) return null;
  // Down to 16 kHz mono (what Whisper wants).
  const ratio = rate / 16000, outN = Math.floor(n / ratio), out = new Int16Array(outN);
  let peak = 0;
  for (let i = 0; i < outN; i++) {
    const a = from + Math.floor(i * ratio), b = from + Math.floor((i + 1) * ratio);
    let sum = 0; for (let j = a; j < b; j++) sum += ring[j % ring.length];
    const v = Math.max(-1, Math.min(1, sum / Math.max(1, b - a))); peak = Math.max(peak, Math.abs(v));
    out[i] = v * 32767;
  }
  return { pcm: out, peak };
}
function wav(pcm) {
  const buf = new ArrayBuffer(44 + pcm.length * 2), d = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); d.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); d.setUint32(16, 16, true);
  d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 16000, true); d.setUint32(28, 32000, true);
  d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return new Blob([buf], { type: 'audio/wav' });
}
// Words it should expect to hear, so Whisper leans toward them.
function hints() {
  const names = [mem.robotName || 'Sparky', mem.kidName || 'Kaleb'].join(', ');
  return `${names}. Hey ${mem.robotName || 'Sparky'}! Can you be a pirate? Make your hat red. Blue, green, yellow, purple, orange, pink. Garbage truck, excavator, dinosaur, T-rex, Mark Rober, hologram, costume, superhero, Santa hat, drive forward, turn left.`;
}
async function rehear(from, to) {
  if (!whisper.ready || !ring) return null;
  const g = grab(from, to);
  if (!g || g.pcm.length < 16000 * 0.3 || g.peak < 0.02) return null;
  const fd = new FormData();
  fd.append('file', wav(g.pcm), 'speech.wav');
  fd.append('response_format', 'json'); fd.append('temperature', '0'); fd.append('prompt', hints());
  const t0 = performance.now();
  try {
    const r = await fetch(WHISPER + '/inference', { method: 'POST', body: fd, signal: AbortSignal.timeout(6000) });
    const j = await r.json();
    whisper.lastMs = Math.round(performance.now() - t0);
    let text = (j.text || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^(thank you\.?|thanks for watching\.?|you|bye\.?|\.)$/i.test(text)) return null;   // what Whisper "hears" in noise
    return text.replace(/[.!?]+$/, '');
  } catch (e) { return null; }
}
// Sound-alike fixes for the basic ears: "make it read" -> "make it red".
export function fixWords(text) {
  let t = ' ' + text + ' ';
  const reading = /(can you|could you|will you|you|to|please|lets|let s|i can|i want to) read( |$)/i.test(t);
  t = t.replace(/ blew /gi, ' blue ');
  t = t.replace(/ read (?=(hat|cape|one|colou?r|eyes|face|crown|helmet|shirt|and|or|please|instead|now|blue|green) )/gi, ' red ');
  if (!reading) t = t.replace(/ (make|turn|paint|colou?r|be|go|in|it|the|a|your|my|so|all|bright|dark|light) read( |$)/gi, ' $1 red$2').replace(/ read $/i, ' red ');
  return t.trim();
}

export const ears = { status: 'off', ready: false, error: null };
let model = null, rec = null, node = null, src = null, connectedStream = null;
let muteUntil = 0;           // ignore audio while the robot itself is talking (so it doesn't hear itself)
let waiter = null;           // a pending listenOnce()
let lastPartial = '', lastWakeAt = 0;
// Why the first answer used to get lost: if he answered the instant the robot finished talking,
// his words were finished before the conversation had started waiting for them, so they were
// thrown away. Now anything said after the robot stops talking is kept for a few seconds and
// handed to the next listen. The robot also stops ignoring the mic the moment speech ends.
let lastTalkOff = 0, unclaimed = null;
export const earsState = { lastTalkOff: 0, hearing: false };

// ---------- Sound-alike matching for the wake word ----------
// A simple phonetic key so "sparkly"/"spar key" still count as "sparky", "caleb" as "kaleb".
function phon(w) {
  w = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';
  w = w.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/c([eiy])/g, 's$1').replace(/c/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/dg/g, 'j').replace(/gh/g, '').replace(/[wh]/g, (m, i) => (i === 0 ? m : ''));
  const first = w[0];
  const rest = w.slice(1).replace(/[aeiouy]/g, '');
  return (first + rest).replace(/(.)\1+/g, '$1');
}
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function wakeNames() {
  const names = ['robot'];
  if (mem.robotName) names.unshift(...mem.robotName.toLowerCase().split(/\s+/));
  return names;
}
// Returns the text after the wake word, or null if no wake word.
export function findWake(text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const names = wakeNames();
  for (let i = 0; i < words.length; i++) {
    for (const n of names) {
      // Also join two words ("spar key") before comparing.
      for (const cand of [words[i] + (words[i + 1] || ''), words[i]]) {
        if (!cand) continue;
        const exact = cand === n;
        const pc = phon(cand), pn = phon(n);
        const sound = n.length >= 4 && cand[0] === n[0] && Math.abs(cand.length - n.length) <= 1 && (pc === pn || (lev(pc, pn) <= 1 && pn.length >= 3));
        const robot = n === 'robot' && (cand === 'robot' || cand === 'robots');
        if (exact || sound || robot) {
          // "robot" alone only counts with "hey"/"okay" in front, so ordinary talk about robots doesn't trigger it.
          if (n === 'robot' && !(i > 0 && ['hey', 'hi', 'okay', 'ok', 'yo'].includes(words[i - 1]))) continue;
          const skip = cand === words[i] ? 1 : 2;
          if (skip === 2 && words[i + 1] === undefined) continue;
          return words.slice(i + skip).join(' ');
        }
      }
    }
  }
  return null;
}

// ---------- Loading ----------
export async function startEars() {
  if (ears.status !== 'off') return;
  if (!window.Vosk) { ears.status = 'failed'; ears.error = 'library missing'; return; }
  ears.status = 'loading'; bus.emit('earsStatus', ears);
  try {
    model = await window.Vosk.createModel(MODEL_URL, -2);
    const a = audioCtx();
    rec = new model.KaldiRecognizer(a.sampleRate);
    rec.on('result', (m) => onFinal((m.result && m.result.text) || ''));
    rec.on('partialresult', (m) => onPartial((m.result && m.result.partial) || ''));
    rate = a.sampleRate; ring = new Float32Array(Math.round(rate * 15));
    whisperHealth();
    ears.ready = true; ears.status = 'ready'; bus.emit('earsStatus', ears);
    attach(getMicStream() || await openMic());
    bus.on('micStream', (s) => attach(s));
    bus.on('talking', ({ on }) => {
      if (on) { muteUntil = Infinity; try { rec.retrieveFinalResult(); } catch (e) {} lastPartial = ''; unclaimed = null; }
      else { muteUntil = performance.now() + 160; lastTalkOff = earsState.lastTalkOff = performance.now(); }
    });
  } catch (e) {
    console.warn('offline ears failed', e);
    ears.status = 'failed'; ears.error = String(e && e.message || e); bus.emit('earsStatus', ears);
  }
}

function attach(stream) {
  if (!rec || !stream || stream === connectedStream) return;
  const a = audioCtx();
  try { src && src.disconnect(); node && node.disconnect(); } catch (e) {}
  src = a.createMediaStreamSource(stream);
  node = a.createScriptProcessor(4096, 1, 1);
  node.onaudioprocess = (ev) => {
    if (performance.now() < muteUntil) return;
    pushAudio(ev.inputBuffer.getChannelData(0));
    try { rec.acceptWaveform(ev.inputBuffer); } catch (e) {}
  };
  src.connect(node);
  // A ScriptProcessor only runs when connected to the output; send it through a silent gain.
  const silent = a.createGain(); silent.gain.value = 0; node.connect(silent); silent.connect(a.destination);
  connectedStream = stream;
}

// ---------- Results ----------
function onPartial(p) {
  if (!p || p === lastPartial) return;
  if (!lastPartial && uttStart < 0) uttStart = ringPos - Math.round(rate * 1.2);   // he started talking a moment ago
  lastPartial = p;
  earsState.hearing = true;
  bus.emit('earsPartial', { text: p, waiting: !!waiter });
  if (waiter) { waiter.heardSomething = true; return; }
  // Wake word in the middle of an utterance: react right away, keep collecting the rest.
  if (findWake(p) !== null && performance.now() - lastWakeAt > 2500 && !wakePending) {
    wakePending = true;
    bus.emit('wakeHeard', {});
  }
}
let wakePending = false;
let finalChain = Promise.resolve();
function onFinal(text) {
  // Finals are handled one at a time, in order (Whisper takes a moment).
  const from = uttStart, to = ringPos + Math.round(rate * 0.25);
  uttStart = -1;
  finalChain = finalChain.then(() => handleFinal(text, from, to)).catch(() => {});
}
async function handleFinal(text, from, to) {
  lastPartial = '';
  text = (text || '').trim();
  if (text && from >= 0 && whisper.ready) {
    bus.emit('earsPartial', { text: text + '…', waiting: !!waiter });
    const better = await rehear(from, to);
    if (better) text = better;
  } else if (text) text = fixWords(text);
  earsState.hearing = false;
  if (/^(the|a|uh|um|huh|hm+|oh)$/.test(text)) text = '';   // lone filler / noise
  bus.emit('earsFinal', { text });
  if (waiter) {
    if (!text) return;                 // ignore empty finals while waiting
    const w = waiter; waiter = null; clearTimeout(w.timer);
    w.resolve({ text, alts: [text], cmd: null });
    return;
  }
  if (!text) { wakePending = false; return; }
  // Nobody was waiting: keep it in case a conversation is about to ask for it.
  unclaimed = { text, at: performance.now() };
  let rest = findWake(text);
  if (rest !== null && performance.now() - lastWakeAt < 2500) rest = null;
  if (rest !== null) lastWakeAt = performance.now();
  wakePending = false;
  if (mem.settings.wakeWord === false && rest !== null) rest = null;
  // The brain decides whether this was meant for the robot (its name, a follow-up, or he's looking at it).
  bus.emit('utterance', { text, rest: rest === null ? null : rest.trim() });
}
// Take the kept words (used when the brain decides they were meant for the robot).
export function claimUtterance() { const u = unclaimed; unclaimed = null; return u; }

// Wait for the next thing said. Resolves {text} or {text:''} on silence/timeout.
export function listenOnce(timeoutMs = 7000) {
  return new Promise((resolve) => {
    if (!ears.ready) { resolve({ text: '', error: 'not-ready' }); return; }
    if (waiter) { clearTimeout(waiter.timer); waiter.resolve({ text: '' }); }
    // He already answered (finished speaking just before we started waiting): use that.
    if (unclaimed && performance.now() - unclaimed.at < 6000 && unclaimed.at >= lastTalkOff) {
      const u = unclaimed; unclaimed = null; resolve({ text: u.text, alts: [u.text], cmd: null }); return;
    }
    const w = { resolve, heardSomething: !!lastPartial };
    const check = () => {
      // Give him longer once he's started talking.
      if (w.heardSomething) { w.timer = setTimeout(() => { if (waiter === w) { rec.retrieveFinalResult(); w.timer = setTimeout(() => { if (waiter === w) { waiter = null; resolve({ text: lastPartial || '' }); } }, 900); } }, 6000); return; }
      if (waiter === w) { waiter = null; resolve({ text: '' }); }
    };
    w.timer = setTimeout(check, timeoutMs);
    waiter = w;
  });
}
export const earsReady = () => ears.ready;
export const _test = { onFinal, onPartial, setTalkOff: () => { lastTalkOff = earsState.lastTalkOff = performance.now(); }, initRing: (r) => { rate = r; ring = new Float32Array(r * 15); }, pushAudio, whisperCheck: whisperHealth, flush: () => finalChain };
