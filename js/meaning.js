// The meaning matcher: a small on-device language model (all-MiniLM-L6-v2, int8) that turns a
// sentence into a "meaning fingerprint". Comparing fingerprints lets the robot understand
// paraphrases it was never explicitly taught ("say something funny" = "tell me a joke").
// Runs entirely on the phone. Not a chatbot: it never writes anything, it only compares.
import { bus } from './bus.js';

const BASE = new URL('../', import.meta.url).href;
export const meaning = { status: 'off', ready: false };
let ort = null, session = null, vocab = null;

// ---------- Tokenizer (BERT WordPiece, uncased) ----------
const isPunct = (ch) => /[!-\/:-@\[-`{-~]/.test(ch) || /\p{P}/u.test(ch);
function basicTokens(text) {
  const out = text.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
  const tokens = [];
  for (const word of out.split(/\s+/)) {
    if (!word) continue;
    let cur = '';
    for (const ch of word) { if (isPunct(ch)) { if (cur) tokens.push(cur); tokens.push(ch); cur = ''; } else cur += ch; }
    if (cur) tokens.push(cur);
  }
  return tokens;
}
function wordPiece(w) {
  const chars = [...w];
  if (chars.length > 100) return [vocab.get('[UNK]')];
  const out = []; let start = 0;
  while (start < chars.length) {
    let end = chars.length, found;
    while (start < end) {
      const id = vocab.get((start > 0 ? '##' : '') + chars.slice(start, end).join(''));
      if (id !== undefined) { found = id; break; }
      end--;
    }
    if (found === undefined) return [vocab.get('[UNK]')];
    out.push(found); start = end;
  }
  return out;
}
const encode = (text) => [vocab.get('[CLS]'), ...basicTokens(text).flatMap(wordPiece).slice(0, 62), vocab.get('[SEP]')];

// ---------- Model ----------
export async function startMeaning() {
  if (meaning.status !== 'off') return;
  meaning.status = 'loading';
  try {
    ort = await import(BASE + 'vendor/ort/ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths = BASE + 'vendor/ort/';
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = true;          // run the model in a background thread so the face never stutters
    const [model, voc] = await Promise.all([
      fetch(BASE + 'models/minilm/model.onnx').then((r) => r.arrayBuffer()),
      fetch(BASE + 'models/minilm/vocab.txt').then((r) => r.text()),
    ]);
    vocab = new Map(voc.split('\n').map((t, i) => [t.trim(), i]));
    session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
    meaning.ready = true; meaning.status = 'ready';
    await prepareIntents();
    bus.emit('meaningReady');
  } catch (e) {
    console.warn('meaning matcher unavailable', e);
    meaning.status = 'failed'; meaning.error = String(e && e.message || e);
  }
}

export async function embed(text) {
  const ids = encode(text), n = ids.length;
  const big = (f) => BigInt64Array.from({ length: n }, (_, i) => BigInt(f(i)));
  const out = await session.run({
    input_ids: new ort.Tensor('int64', big((i) => ids[i]), [1, n]),
    attention_mask: new ort.Tensor('int64', big(() => 1), [1, n]),
    token_type_ids: new ort.Tensor('int64', big(() => 0), [1, n]),
  });
  const h = out.last_hidden_state.data, D = 384, v = new Float32Array(D);
  for (let t = 0; t < n; t++) for (let d = 0; d < D; d++) v[d] += h[t * D + d];
  let norm = 0;
  for (let d = 0; d < D; d++) { v[d] /= n; norm += v[d] * v[d]; }
  norm = Math.sqrt(norm) || 1;
  for (let d = 0; d < D; d++) v[d] /= norm;
  return v;
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// ---------- Fingerprint libraries (cached on the phone after the first run) ----------
const libs = {};
async function buildLib(name, items, textOf) {
  const key = 'robotBuddy.vec.' + name + '.' + hash(items.map(textOf).join('|'));
  let vecs = null;
  try {
    const raw = localStorage.getItem(key);
    if (raw) { const bin = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)); vecs = new Float32Array(bin.buffer); }
  } catch (e) {}
  if (!vecs || vecs.length !== items.length * 384) {
    vecs = new Float32Array(items.length * 384);
    for (let i = 0; i < items.length; i++) {
      vecs.set(await embed(textOf(items[i])), i * 384);
      if (i % 8 === 7) await new Promise((r) => setTimeout(r, 0));   // stay responsive while building
    }
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith('robotBuddy.vec.' + name + '.')) localStorage.removeItem(k);
      let s = ''; const b = new Uint8Array(vecs.buffer);
      for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
      localStorage.setItem(key, btoa(s));
    } catch (e) {}
  }
  libs[name] = { items, vecs };
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

// Nearest items in a library: [{item, score}]
export async function nearest(name, text, k = 3) {
  const lib = libs[name];
  if (!meaning.ready || !lib) return [];
  const q = await embed(text);
  const res = [];
  for (let i = 0; i < lib.items.length; i++) res.push({ item: lib.items[i], score: dot(q, lib.vecs.subarray(i * 384, i * 384 + 384)) });
  return res.sort((a, b) => b.score - a.score).slice(0, k);
}
export async function addLibrary(name, items, textOf = (x) => x) { if (meaning.ready) await buildLib(name, items, textOf); else pendingLibs.push([name, items, textOf]); }
const pendingLibs = [];

// ---------- Intents: what each request means, with a few example phrasings ----------
// "say" is a sentence the regular conversation engine already understands.
export const INTENTS = [
  { say: 'tell me a joke', ex: ['tell me a joke', 'say something funny', 'make me laugh', 'do you know any jokes', 'i want to hear something silly'] },
  { say: 'tell me a riddle', ex: ['tell me a riddle', 'give me a puzzle to solve', 'ask me a brain teaser', 'quiz me'] },
  { say: 'tell me a story', ex: ['tell me a story', 'can you read me a story', 'i want a bedtime story', 'make up an adventure'] },
  { say: 'tell me a fact', ex: ['tell me a fact', 'tell me something interesting', 'teach me something cool', 'what do you know'] },
  { say: 'dance', ex: ['dance', 'show me your moves', 'can you boogie', 'lets have a dance party', 'shake it'] },
  { say: 'lets play peekaboo', ex: ['peekaboo', 'play peek a boo with me', 'cover your eyes game'] },
  { say: 'hide and seek', ex: ['hide and seek', 'come find me', 'i will hide and you seek', 'lets play hiding'] },
  { say: 'freeze dance', ex: ['freeze dance', 'play the freezing game', 'music and stop game'] },
  { say: 'would you rather', ex: ['would you rather', 'give me a choice question', 'ask me which one i would pick'] },
  { say: 'lets invent something', ex: ['lets invent something', 'lets build an invention', 'help me make a machine', 'lets go to the lab', 'i want to be an inventor'] },
  { say: 'lets pretend', ex: ['lets pretend', 'lets go on an adventure', 'lets imagine something', 'make believe game'] },
  { say: 'lets play a game', ex: ['lets play a game', 'im bored', 'what can we do', 'play with me', 'i dont know what to do'] },
  { say: 'what time is it', ex: ['what time is it', 'tell me the time', 'is it late', 'whats the time right now'] },
  { say: 'what day is it', ex: ['what day is it', 'whats the date today', 'is it the weekend'] },
  { say: 'what is the weather', ex: ['what is the weather', 'is it cold outside', 'do i need my coat', 'is it going to snow', 'whats it like outside'] },
  { say: 'status report', ex: ['status report', 'how are your batteries', 'are you working properly', 'check your systems'] },
  { say: 'lights on', ex: ['lights on', 'its too dark in here', 'i cant see anything', 'can you be a flashlight', 'make it bright'] },
  { say: 'time me', ex: ['time me', 'see how fast i can run', 'start a stopwatch', 'race me', 'count how long it takes'] },
  { say: 'how loud can i be', ex: ['how loud can i be', 'measure how loud i am', 'listen to me yell', 'can you hear how loud i can scream'] },
  { say: 'scavenger hunt', ex: ['scavenger hunt', 'treasure hunt', 'lets find things around the house', 'find something game'] },
  { say: 'show me my inventions', ex: ['show me my inventions', 'what have i built', 'show me the things i made', 'look at my old creations'] },
  { say: 'remember my invention', ex: ['remember my invention', 'look what i made', 'i built something new', 'take a picture of this', 'check out my creation'] },
  { say: 'spirit level', ex: ['spirit level', 'is this straight', 'is my tower crooked', 'check if its level'] },
  { say: 'how many sleeps until christmas', ex: ['how many sleeps until christmas', 'when is christmas', 'how long until santa comes', 'is it christmas yet'] },
  { say: 'what do you know about me', ex: ['what do you know about me', 'do you remember me', 'tell me about myself', 'what are my favourite things'] },
  { say: 'what can you do', ex: ['what can you do', 'help', 'what are you able to do', 'what kind of things can you do', 'what games do you have'] },
  { say: 'whats your name', ex: ['whats your name', 'who are you', 'what are you called'] },
  { say: 'who made you', ex: ['who made you', 'who built you', 'where did you come from', 'how were you made'] },
  { say: 'how are you', ex: ['how are you', 'are you okay', 'how are you feeling', 'are you happy'] },
  { say: 'i love you', ex: ['i love you', 'youre my best friend', 'you are the best robot', 'i really like you'] },
  { say: 'i feel sad', ex: ['i feel sad', 'im upset', 'i want to cry', 'im not happy', 'something bad happened', 'nobody wants to play with me'] },
  { say: 'im scared', ex: ['im scared', 'i had a bad dream', 'im afraid of the dark', 'there is a monster'] },
  { say: 'im hurt', ex: ['im hurt', 'i fell down', 'i bumped my head', 'my knee is bleeding', 'it hurts'] },
  { say: 'im so mad', ex: ['im so mad', 'im angry', 'my sister broke my tower', 'its not fair'] },
  { say: 'thank you', ex: ['thank you', 'thanks robot', 'that was nice of you'] },
  { say: 'goodnight', ex: ['goodnight', 'time for bed', 'i have to go to sleep now', 'nighty night'] },
  { say: 'goodbye', ex: ['goodbye', 'see you later', 'i have to go now', 'bye bye'] },
  { say: 'make your eyes bigger', ex: ['make your eyes bigger', 'bigger eyes please', 'open your eyes wider'] },
  { say: 'make your eyes smaller', ex: ['make your eyes smaller', 'tiny eyes', 'shrink your eyes'] },
  { say: 'turn rainbow', ex: ['turn rainbow', 'be all the colours', 'change colours over and over'] },
  { say: 'go back to your normal colour', ex: ['go back to your normal colour', 'change back', 'be the colour you were before'] },
  { say: 'ask me a question', ex: ['ask me a question', 'ask me something', 'quiz me about me'] },
  { say: 'what does a cow say', ex: ['what sound does a cow make', 'what noise does a dog make'] },
  { say: 'count to ten', ex: ['count to ten', 'can you count', 'count for me'] },
  { say: 'colour game', ex: ['colour game', 'guess what colour this is', 'what colour am i holding'] },
  { say: 'activate party protocol', ex: ['party time', 'lets party', 'put on some music'] },
  { say: 'sentry mode', ex: ['guard my room', 'protect my lego', 'watch my stuff while im gone', 'keep my toys safe'] },
  { say: 'scan the room', ex: ['scan the room', 'look around', 'is anyone there', 'check for intruders'] },
];

// Colour by description: "the colour of a fire truck" -> red.
const COLOUR_WORDS = {
  red: ['a fire truck', 'a strawberry', 'a tomato', 'a stop sign', 'a ladybug', 'a cherry', 'an apple'],
  orange: ['an orange', 'a pumpkin', 'a carrot', 'a traffic cone', 'a basketball'],
  yellow: ['a banana', 'the sun', 'a lemon', 'a school bus', 'a duckling', 'cheese'],
  green: ['grass', 'leaves', 'a frog', 'broccoli', 'a garbage truck', 'a cucumber', 'a dinosaur'],
  blue: ['the sky', 'the ocean', 'water', 'a blueberry', 'a police car'],
  purple: ['grapes', 'a plum', 'an eggplant', 'a grape popsicle'],
  pink: ['bubblegum', 'a flamingo', 'cotton candy', 'a pig'],
  white: ['snow', 'a cloud', 'milk', 'a polar bear', 'a ghost'],
  gold: ['treasure', 'a gold coin', 'a crown', 'a trophy'],
  teal: ['your normal colour', 'your usual colour', 'turquoise'],
};
export const COLOUR_CONCEPTS = Object.entries(COLOUR_WORDS).flatMap(([c, list]) => list.map((w) => [c, w]));

async function prepareIntents() {
  const flat = INTENTS.flatMap((it) => it.ex.map((e) => ({ say: it.say, text: e })));
  await buildLib('intents', flat, (x) => x.text);
  await buildLib('colours', COLOUR_CONCEPTS, (x) => x[1]);
  for (const [n, items, f] of pendingLibs.splice(0)) await buildLib(n, items, f);
}

// What did he most likely mean? Returns {say, score} or null.
export async function understand(text, minScore = 0.56) {
  const best = await nearest('intents', text, 3);
  if (!best.length) return null;
  const top = best[0], second = best.find((b) => b.item.say !== top.item.say);
  // Confident, and clearly ahead of the next different meaning.
  if (top.score >= minScore && (!second || top.score - second.score > 0.03 || top.score > 0.8)) return { say: top.item.say, score: top.score };
  return null;
}
export async function colourFromDescription(text) {
  const best = await nearest('colours', text, 1);
  return best.length && best[0].score > 0.45 ? best[0].item[0] : null;
}
