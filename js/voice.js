// Talking (text-to-speech), parrot mode (record + pitch-shift playback),
import { openMic, releaseMic, getMicStream } from './senses.js';
// and push-to-talk speech recognition.
import { bus, sleep } from './bus.js';
import { earsReady, listenOnce } from './ears.js';
import { mem } from './memory.js';
import { audioCtx, getMaster } from './sound.js';

let voice = null;
// Prefer a clear Google voice (smoothest on Android), unless the parent picked one. Lumi's pitch is
// raised a little in settings, so a normal voice becomes a small, friendly one.
export function englishVoices() {
  return ('speechSynthesis' in window ? speechSynthesis.getVoices() : []).filter((v) => /^en/i.test(v.lang));
}
export function pickVoice() {
  const vs = speechSynthesis.getVoices();
  const chosen = mem.settings.voiceName && vs.find((v) => v.name === mem.settings.voiceName);
  voice = chosen
    || vs.find((v) => /en[-_](US|CA)/i.test(v.lang) && /google/i.test(v.name) && v.localService !== false)
    || vs.find((v) => /en[-_]GB/i.test(v.lang) && /google/i.test(v.name) && v.localService !== false)
    || vs.find((v) => /en[-_]GB/i.test(v.lang))
    || vs.find((v) => /en[-_](CA|US)/i.test(v.lang) && /google/i.test(v.name))
    || vs.find((v) => /^en/i.test(v.lang)) || vs[0] || null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

export let speaking = false;
let interruptNext = false;
export function interrupt() { interruptNext = true; try { speechSynthesis.cancel(); } catch (e) {} }

export function say(text, { pitch, rate } = {}) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) { resolve(); return; }
    if (interruptNext || (!speechSynthesis.speaking && speechSynthesis.pending)) speechSynthesis.cancel();   // clear a stuck engine, never cut itself off
    interruptNext = false;
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.pitch = pitch ?? mem.settings.voicePitch;
    u.rate = rate ?? mem.settings.voiceRate;
    u.volume = Math.min(1, mem.settings.volume + 0.2);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      speaking = false;
      bus.emit('talking', { on: false });
      resolve();
    };
    let started = false;
    u.onstart = () => { started = true; speaking = true; bus.emit('talking', { on: true }); bus.emit('saying', { text, words: [] }); };
    u.onboundary = (e) => { if (e.name === 'word' || e.charIndex != null) bus.emit('sayWord', { text, i: e.charIndex }); };
    u.onend = finish;
    u.onerror = finish;
    bus.emit('said', { text });
    speechSynthesis.speak(u);
    // Some Android builds fire onend late or never; watch the engine directly so the robot
    // starts listening the moment it stops talking (otherwise the first answer gets missed).
    let quiet = 0;
    const poll = setInterval(() => {
      if (done) { clearInterval(poll); return; }
      if (started && !speechSynthesis.speaking) { if (++quiet >= 1) { clearInterval(poll); finish(); } }
      else quiet = 0;
    }, 90);
    // Safety net in case onend never fires (happens on some Android builds).
    setTimeout(finish, 1500 + text.length * 110);
  });
}

// ---------- Parrot mode ----------
let micStream = null;
export function setMicStream(s) { micStream = s; }

export async function parrot(seconds = 3) {
  if (!micStream || micStream.getAudioTracks().every((t) => t.readyState !== 'live')) { try { micStream = await openMic(); } catch (e) {} }
  if (!micStream || typeof MediaRecorder === 'undefined') return false;
  bus.emit('parrot', { stage: 'listening' });
  const rec = new MediaRecorder(micStream);
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => (rec.onstop = r));
  rec.start();
  await sleep(seconds * 1000);
  rec.stop();
  await stopped;
  bus.emit('parrot', { stage: 'playing' });
  try {
    const a = audioCtx();
    const buf = await a.decodeAudioData(await new Blob(chunks).arrayBuffer());
    const src = a.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1.45; // chipmunk robot voice
    const g = a.createGain();
    g.gain.value = 1.6;
    src.connect(g).connect(getMaster());
    bus.emit('talking', { on: true });
    src.start();
    await new Promise((r) => (src.onended = r));
  } catch (e) {
    console.warn('parrot playback failed', e);
  }
  bus.emit('talking', { on: false });
  bus.emit('parrot', { stage: 'done' });
  return true;
}

// ---------- Push-to-talk commands ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
// True once the offline ears can hear words. Chrome's own recogniser sends audio to Google,
// so it is never used unless a parent switches it on (settings.cloudSpeech), which the app never does by itself.
const cloudOK = () => !!SR && mem.settings.cloudSpeech === true;
export let canListen = cloudOK();
bus.on('earsStatus', (e) => { if (e.ready) canListen = true; });

// Command words, matched forgivingly (a 5-year-old's speech is hard to recognize).
const COMMANDS = [
  { cmd: 'hello', words: ['hello', 'hi', 'hey', 'good morning', 'yo'] },
  { cmd: 'dance', words: ['dance', 'dancing', 'party', 'music'] },
  { cmd: 'spin', words: ['spin', 'turn around', 'twirl', 'circle'] },
  { cmd: 'sleep', words: ['sleep', 'good night', 'goodnight', 'nap', 'bed'] },
  { cmd: 'parrot', words: ['copy', 'repeat', 'parrot', 'say what i say', 'copy me'] },
  { cmd: 'name', words: ['your name', 'who are you', "what's your name"] },
  { cmd: 'love', words: ['love you', 'i love', 'best friend', 'like you'] },
  { cmd: 'feed', words: ['trash', 'garbage', 'food', 'eat', 'hungry', 'snack'] },
  { cmd: 'joke', words: ['joke', 'funny', 'laugh'] },
  { cmd: 'sing', words: ['sing', 'song'] },
  { cmd: 'peekaboo', words: ['peekaboo', 'peek a boo', 'peek'] },
  { cmd: 'colour', words: ['color', 'colour', 'what colour', 'what color'] },
  { cmd: 'freeze', words: ['freeze', 'freeze dance'] },
  { cmd: 'hide', words: ['hide', 'seek', 'hide and seek'] },
  { cmd: 'come', words: ['come here', 'come', 'follow'] },
  { cmd: 'beep', words: ['beep', 'back up', 'reverse', 'garbage truck'] },
  { cmd: 'happy', words: ['happy', 'smile'] },
  { cmd: 'sneeze', words: ['sneeze', 'achoo'] },
  { cmd: 'stop', words: ['stop', 'wait', 'stay'] },
];

export function matchCommand(alternatives) {
  for (const text of alternatives) {
    const t = ' ' + text.toLowerCase() + ' ';
    for (const c of COMMANDS) {
      if (c.words.some((w) => t.includes(w))) return { cmd: c.cmd, text };
    }
  }
  return { cmd: null, text: alternatives[0] || '' };
}

export let lastListen = { text: '', error: '', at: 0 };
export async function listen(timeoutMs = 6000) {
  // Offline ears first: nothing leaves the phone, and no need to free the microphone.
  if (earsReady()) {
    bus.emit('listening', { on: true });
    const r = await listenOnce(timeoutMs);
    bus.emit('listening', { on: false });
    const res = { ...matchCommand(r.text ? [r.text] : []), text: r.text || '', alts: r.text ? [r.text] : [], error: r.text ? '' : r.error === 'not-ready' ? 'not-ready' : '' };
    lastListen = { text: res.text, error: '', at: Date.now() };
    bus.emit('heard', lastListen);
    return res;
  }
  if (!cloudOK()) return { cmd: null, text: '', error: earsReady() ? '' : 'not-ready' };
  // Let go of the mic so Android's recogniser can use it.
  const hadMic = !!getMicStream();
  releaseMic();
  await sleep(150);
  const result = await new Promise((resolve) => {
    const r = new SR();
    r.lang = 'en-CA';
    r.interimResults = false;
    r.continuous = false;
    r.maxAlternatives = 5;
    let settled = false, gotSpeech = false;
    const done = (v) => { if (!settled) { settled = true; clearTimeout(cap); bus.emit('listening', { on: false }); resolve(v); } };
    r.onspeechstart = () => { gotSpeech = true; };
    r.onresult = (e) => {
      const alts = [];
      for (let i = 0; i < e.results[0].length; i++) alts.push(e.results[0][i].transcript);
      done({ ...matchCommand(alts), text: alts[0] || '', alts });
    };
    r.onerror = (e) => done({ cmd: null, text: '', error: e.error === 'no-speech' ? '' : e.error });
    r.onend = () => done({ cmd: null, text: '' });
    bus.emit('listening', { on: true });
    try { r.start(); } catch (e) { done({ cmd: null, text: '', error: 'start' }); }
    // Give up if nobody starts talking; once he's talking, give him longer to finish.
    const cap = setTimeout(() => { if (!gotSpeech) { try { r.stop(); } catch (e) {} } else setTimeout(() => { try { r.stop(); } catch (e) {} }, 6000); }, timeoutMs);
  });
  lastListen = { text: result.text, error: result.error || '', at: Date.now() };
  bus.emit('heard', lastListen);
  if (hadMic) { try { await openMic(); } catch (e) {} }
  return result;
}
