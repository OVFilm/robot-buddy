// A few voice words, recognised fully offline. Instead of trying to understand anything Kaleb
// says, the recogniser only chooses between a short list of phrases (or "something else"), which
// is what makes it reliable, even with a five-year-old's voice. Nothing leaves the phone.
import { bus } from './bus.js';
import { mem } from './memory.js';
import { audioCtx } from './sound.js';
import { getMicStream, openMic } from './senses.js';
import { makingNoise } from './babble.js';

const MODEL_URL = new URL('../models/vosk-model-small-en-us-0.15.tar.gz', import.meta.url).href;
export const keywords = { status: 'off', last: '', lastAt: 0 };

// Phrase -> what it means. Lumi's name is added at start-up (plus sound-alikes, because the
// recogniser only knows real English words, and "Lumi" may not be one of them).
const PHRASES = {
  stop: ['stop', 'stop it', 'freeze', 'stop stop', 'whoa'],
  come: ['come here', 'come on', 'come back', 'follow me'],
  hideseek: ['hide and seek', 'hide and go seek', 'hide and seek please'],
  dance: ['dance party', 'lets dance', 'dance'],
  peekaboo: ['peekaboo', 'peek a boo'],
  sleep: ['good night', 'go to sleep', 'bedtime', 'night night'],
  wake: ['wake up', 'good morning'],
};
const SOUND_ALIKES = ['lumi', 'lou me', 'loo me', 'louie', 'looney', 'lumie'];

let model = null, rec = null, connected = null, map = new Map();

function grammar() {
  map = new Map();
  for (const [meaning, list] of Object.entries(PHRASES)) for (const p of list) map.set(p, meaning);
  const name = (mem.robotName || 'Lumi').toLowerCase().replace(/[^a-z ]/g, '').trim();
  for (const p of new Set([name, ...SOUND_ALIKES, 'hey ' + name, 'hi ' + name].filter(Boolean))) map.set(p, 'name');
  return JSON.stringify([...map.keys(), '[unk]']);
}

export async function startKeywords() {
  if (keywords.status !== 'off') return;
  if (!window.Vosk) { keywords.status = 'failed'; return; }
  keywords.status = 'loading'; bus.emit('keywordsStatus', keywords);
  try {
    model = await window.Vosk.createModel(MODEL_URL, -2);
    const a = audioCtx();
    rec = new model.KaldiRecognizer(a.sampleRate, grammar());
    rec.setWords(true);
    rec.on('result', (m) => onResult(m && m.result));
    attach(getMicStream() || await openMic());
    bus.on('micStream', (s) => attach(s));
    keywords.status = 'ready'; bus.emit('keywordsStatus', keywords);
  } catch (e) {
    console.warn('voice words failed', e);
    keywords.status = 'failed'; bus.emit('keywordsStatus', keywords);
  }
}

function attach(stream) {
  if (!rec || !stream || stream === connected) return;
  const a = audioCtx();
  const src = a.createMediaStreamSource(stream);
  const node = a.createScriptProcessor(4096, 1, 1);
  node.onaudioprocess = (ev) => {
    if (makingNoise()) return;   // don't listen to its own sounds
    try { rec.acceptWaveform(ev.inputBuffer); } catch (e) {}
  };
  src.connect(node);
  const silent = a.createGain(); silent.gain.value = 0; node.connect(silent); silent.connect(a.destination);
  connected = stream;
}

// Only act when the recogniser is sure: anything it isn't confident about is ignored.
function onResult(r) {
  if (!r) return;
  const text = (r.text || '').trim();
  if (!text || text === '[unk]') return;
  const words = r.result || [];
  const conf = words.length ? words.reduce((s, w) => s + (w.conf || 0), 0) / words.length : 0;
  const meaning = map.get(text);
  if (!meaning) return;
  const need = meaning === 'stop' ? 0.55 : meaning === 'name' ? 0.7 : 0.8;
  if (conf < need || words.some((w) => w.word === '[unk]')) return;
  keywords.last = text; keywords.lastAt = Date.now();
  bus.emit('keyword', { meaning, text, conf });
}

export const _test = { onResult, grammar };
