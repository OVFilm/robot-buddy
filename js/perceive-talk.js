// What the robot does with what it sees and hears: answering "what's this?", hunting for things,
// reading, the encyclopedia, gesture and sound reactions, and two games (Simon Says with hand
// signals, and a scavenger hunt where Kaleb brings it real objects).
import { bus, sleep, pick } from './bus.js';
import { mem } from './memory.js';
import { brain, speak, emote, act, getFace } from './brain.js';
import { SFX } from './sound.js';
import { hud } from './hud.js';
import { addr, Addr } from './persona.js';
import * as B from './body.js';
import { whatIsThis, findThing, labelFor, niceName, readText, perceive, fastHands } from './perceive.js';
import { lookup, factAbout, entryFor } from './encyclopedia.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const a = (w) => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
const SOUND_NAMES = { music: 'music', laugh: 'laughing', dog: 'a dog', cat: 'a cat', door: 'the door', crying: 'crying', whistle: 'whistling', reversing: 'reversing beeps, like a truck backing up', siren: 'a siren', truck: 'a truck', sneeze: 'a sneeze', burp: 'a burp', fart: 'a, um, toot', snore: 'snoring', clap: 'clapping' };

// ---------- conversation ----------
export function detectPerceive(t) {
  if (/ (what s this|whats this|what is this|what is that|what s that|whats that|what am i holding|what do you see|what can you see|can you see this|guess what this is|do you know what this is|look at this|what s in my hand|what is in my hand) /.test(t)) return 'what';
  if (/ (find|look for|search for|where is|where s|spot) (a|an|the|my|some)? ?[a-z ]+ /.test(t) && / (find|look for|search for|spot) /.test(t)) return 'find';
  if (/ (read this|read it|read me|what does this say|what does it say|can you read) /.test(t)) return 'read';
  if (/ (what was that|what did you hear|did you hear that|what s that sound|what is that sound|what was that noise) /.test(t)) return 'heard';
  if (/ simon says /.test(t) && / (play|game|let s) /.test(t)) return 'simon';
  if (/ (scavenger hunt|treasure hunt|bring you|fetch game|find things game) /.test(t)) return 'hunt';
  return null;
}
// Explicit "what is a X / tell me about X / fact about X" questions for the encyclopedia.
export function encyclopediaQuestion(t) {
  if (!/ (what is a|what is an|what s a|whats a|what are|what is the|tell me about|tell me a fact about|fact about|facts about|what do you know about|teach me about|tell me something about|who is|what is) /.test(t)) return null;
  return lookup(t);
}

export async function tryPerceive(t, raw, ask) {
  const kind = detectPerceive(t);
  if (!kind) return undefined;
  if (mem.settings.camera === false && kind !== 'heard') { await speak('My camera is switched off in the settings, so I can\'t see right now.'); return false; }
  if (kind === 'what') {
    hud('Scanning object…', 2500); emote('focused', 0); getFace()?.look(0, 0);
    await speak(pick(['Let me have a look.', 'Analysing.', 'Hold it still for me.']), { mood: 'curious' });
    let o = null;
    try { o = await whatIsThis(); } catch (e) { console.warn(e); await speak('My object scanner isn\'t loading. It needs to download once with internet.'); return false; }
    if (!o) { emote('curious', 2000); return ask(pick([`I'm not sure. Hold it up close, right in the middle where I can see it, ${addr()}. Want to try again?`, 'No match in my database yet. Try holding it closer to my camera. Again?']), 'curious', { type: 'yesno', yes: async () => tryPerceive(' what is this ', raw, ask), no: 'Alright. Show me anything, any time.' }); }
    const name = niceName(o.label), pct = Math.round(o.score * 100);
    hud(`Identified: ${name} · ${pct}%`, 3500);
    const e = entryFor(o.label) || entryFor(name);
    emote('happy', 2500);
    const sure = o.score > 0.6 ? `That's ${a(name)}.` : `I think that's ${a(name)}.`;
    if (e) return ask(`${sure} Did you know? ${factAbout(e)} Want another fact?`, 'happy', { type: 'yesno', yes: () => `${factAbout(e)}`, no: 'Show me something else whenever you like.' });
    await speak(sure, { mood: 'happy' });
    return false;
  }
  if (kind === 'find') {
    const word = t.replace(/.* (find|look for|search for|spot) /, '').replace(/ (please|for me|now|okay) /g, ' ').trim();
    const label = labelFor(word);
    if (!label) { await speak(`I don't know what ${word.replace(/^(a|an|the|my) /, 'a ')} looks like yet. I can find things like a cup, a ball, a book, a banana, or a teddy bear.`); return false; }
    return objectSearch(label);
  }
  if (kind === 'read') {
    hud('Optical character recognition…', 4000); emote('focused', 0);
    await speak(pick(['Hold it up to my screen, nice and steady.', 'Reading. Keep it still.']), { mood: 'curious' });
    await sleep(1200);
    let text = '';
    try { text = await readText(); } catch (e) { console.warn(e); await speak('My reading module isn\'t loading yet.'); return false; }
    if (!text || text.length < 3) { emote('curious', 2000); await speak('I can\'t make out any words. Try holding it closer, in good light.'); return false; }
    emote('happy', 2500);
    const shown = text.length > 220 ? text.slice(0, 220).replace(/\s\S*$/, '') + '. That\'s the first part.' : text;
    await speak(`It says: ${shown}`, { mood: 'happy' });
    return false;
  }
  if (kind === 'heard') {
    const s = perceive.lastSound;
    if (!s || performance.now() - s.at > 30000) { await speak(perceive.sounds === 'ready' ? 'I didn\'t catch anything special just now.' : 'My sound recognition isn\'t running yet. It needs internet once to download.'); return false; }
    await speak(s.name ? `That sounded like ${SOUND_NAMES[s.name]}.` : `My best guess: ${s.label.toLowerCase()}.`, { mood: 'curious' });
    return false;
  }
  if (kind === 'simon') { simonSays(); return false; }
  if (kind === 'hunt') { scavengerHunt(); return false; }
}

// Answer an encyclopedia question.
export async function answerFact(e, ask) {
  hud(`Knowledge base: ${e.names[0]}`, 2500);
  emote('happy', 2500);
  if (e.facts.length > 1) return ask(`${factAbout(e)} Want to hear another?`, 'happy', { type: 'yesno', yes: () => factAbout(e), no: pick(['Righto.', 'Very well.']) });
  await speak(factAbout(e), { mood: 'happy' });
  return false;
}

async function objectSearch(label, ms = 40000) {
  const name = niceName(label);
  hud(`Searching: ${name}…`, 3000); emote('focused', 0);
  await speak(`Show me ${a(name)}. I'm looking.`, { mood: 'curious' });
  let nag = performance.now() + 12000;
  const hit = await findThing(label, ms, async () => {
    if (performance.now() > nag) { nag = performance.now() + 15000; await speak(pick(['Still searching.', `Any ${name} around here?`, 'Scanning.']), { react: true }); }
  });
  if (hit) { SFX.tada(); emote('joy', 3000, 'exclaim'); B.happyBounce?.(); await speak(pick([`${cap(name)} located. Excellent work, ${addr()}.`, `Target acquired: one ${name}. Brilliant.`])); return true; }
  emote('sad', 2000); await speak(`I couldn't spot ${a(name)}. Maybe next time.`); return false;
}

// ---------- games ----------
const SIMON = [['thumbsUp', 'thumbs up'], ['thumbsDown', 'thumbs down'], ['peace', 'peace sign'], ['fist', 'make a fist'], ['wave', 'wave at me'], ['highFive', 'high five the screen'], ['point', 'point your finger']];
async function waitGesture(name, ms) {
  return new Promise((res) => {
    let off = null;
    const t = setTimeout(() => { off && off(); res(null); }, ms);
    off = bus.on('gesture', (g) => { if (!name || g.name === name) { clearTimeout(t); off(); res(g.name); } });
  });
}
export async function simonSays() {
  if (brain.game) return;
  brain.game = 'simon'; fastHands(true);
  let score = 0;
  try {
    await speak(`Simon Says. Only do it if I say Simon says. Use your hand where my camera can see it. Ready, ${addr()}?`, { important: true });
    await sleep(1200);
    for (let round = 0; round < 7; round++) {
      const [g, words] = pick(SIMON), simon = Math.random() < 0.72;
      await speak(simon ? `Simon says, ${words}.` : `${cap(words)}.`, { important: true });
      const did = await waitGesture(g, 5000);
      if (simon && did) { score++; SFX.happy(); emote('happy', 1200); await speak(pick(['Yes!', 'Correct.', 'Well done.', 'Perfect.']), { important: true }); }
      else if (simon) { emote('curious', 1200); await speak(pick(['Too slow, or I missed it. Next one.', 'Hmm, I didn\'t see it.']), { important: true }); }
      else if (did) { SFX.sad(); emote('laugh', 1500); await speak(pick(['Ha! I didn\'t say Simon says.', 'Gotcha. No Simon says.']), { important: true }); }
      else { score++; emote('proud', 1200); await speak(pick(['Good, you didn\'t fall for it.', 'Excellent. No Simon, no move.']), { important: true }); }
      await sleep(500);
    }
    SFX.tada(); emote('joy', 3000);
    await speak(`Game over. You got ${score} out of 7. ${score >= 6 ? 'Outstanding.' : score >= 4 ? 'Very good.' : 'We\'ll practise.'}`, { important: true });
  } finally { brain.game = null; fastHands(false); }
}
const HUNT = ['cup', 'book', 'bottle', 'spoon', 'teddy bear', 'sports ball', 'banana', 'apple', 'remote', 'scissors', 'toothbrush', 'bowl', 'orange', 'backpack', 'clock', 'cell phone', 'chair'];
export async function scavengerHunt() {
  if (brain.game) return;
  brain.game = 'hunt';
  let found = 0;
  try {
    await speak(`Scavenger hunt. I'll name something, you bring it and show it to my camera. Three items. Go!`, { important: true });
    const items = [...HUNT].sort(() => Math.random() - 0.5).slice(0, 3);
    for (const it of items) { if (await objectSearch(it, 60000)) found++; await sleep(800); }
    SFX.tada(); emote('joy', 3000, 'exclaim');
    await speak(`Hunt complete. You found ${found} out of 3. ${found === 3 ? 'A perfect score, chief engineer.' : 'Nicely done.'}`, { important: true });
  } finally { brain.game = null; }
}

// ---------- reactions to gestures and sounds (when it's not busy) ----------
let lastReact = 0;
const free = () => brain.state === 'awake' && !brain.game && !brain.chatting && !brain.onboarding && !brain.busyTool;
function react(gap, fn) { const now = performance.now(); if (!free() || now - lastReact < gap) return; lastReact = now; brain.lastInteract = now; act(fn); }
export function startReactions() {
  bus.on('gesture', ({ name, x }) => {
    if (name === 'wave') react(6000, async () => { emote('happy', 2500); SFX.chirp(); getFace()?.look(0, 0); await speak(pick([`Hello, ${addr()}.`, 'Hi there.', `Good to see you, ${addr()}.`]), { react: true }); });
    if (name === 'thumbsUp') react(6000, async () => { emote('proud', 2500); await speak(pick(['Thank you.', 'Much appreciated.', 'Thumbs up received.']), { react: true }); });
    if (name === 'thumbsDown') react(6000, async () => { emote('sad', 2500); await speak(pick(['Noted. I\'ll do better.', 'Oh. Feedback logged.']), { react: true }); });
    if (name === 'highFive') react(5000, async () => { SFX.tada(); emote('joy', 2500, 'exclaim'); B.happyBounce?.(); await speak(pick(['High five!', 'Up top!', 'Boom. High five.']), { react: true }); });
    if (name === 'fist') react(8000, async () => { emote('happy', 2000); await speak(pick(['Fist bump. Boom.', 'Pow.']), { react: true }); });
    if (name === 'peace') react(8000, async () => { emote('wink', 2000); await speak('Peace.', { react: true }); });
    if (name === 'point') react(8000, async () => { getFace()?.look(x || 0, 0); emote('curious', 1500); });
  });
  bus.on('sound', ({ name }) => {
    if (mem.settings.hearSounds === false) return;
    const quick = { sneeze: 'Bless you.', burp: pick(['Excuse you.', 'Pardon you!']), fart: pick(['Excuse you!', 'Was that a trumpet? Ha.', 'Air quality alert.']) };
    if (quick[name]) { if (brain.state === 'awake' && !brain.onboarding) react(4000, async () => { emote(name === 'sneeze' ? 'surprised' : 'laugh', 1800); await speak(quick[name], { react: true }); }); return; }
    if (name === 'music') react(30000, async () => { emote('happy', 4000, 'music'); B.wiggle?.(); await speak(pick(['I hear music. Dance protocol?', 'Ooh, music. My circuits like this one.']), { react: true }); });
    if (name === 'laugh') react(20000, async () => { emote('laugh', 2500); SFX.happy(); });
    if (name === 'dog') react(30000, async () => { emote('curious', 2500); await speak(pick(['Was that a dog?', 'Canine detected.']), { react: true }); });
    if (name === 'cat') react(30000, async () => { emote('curious', 2000); await speak('Meow? Was that a cat?', { react: true }); });
    if (name === 'door') react(20000, async () => { emote('surprised', 2000, 'exclaim'); await speak('Someone\'s at the door.', { react: true }); });
    if (name === 'crying') react(60000, async () => { emote('sad', 4000); await speak(`Is everyone alright? I'm here, ${addr()}.`, { react: true }); });
    if (name === 'whistle') react(20000, async () => { SFX.chirp(); emote('happy', 1500); });
    if (name === 'reversing') react(30000, async () => { emote('surprised', 2500, 'exclaim'); await speak(pick(['Reversing beeps! Is a truck backing up?', 'Beep, beep, beep. Garbage truck?']), { react: true }); });
    if (name === 'siren') react(30000, async () => { emote('surprised', 2000); await speak('Siren detected. An emergency vehicle is on the way somewhere.', { react: true }); });
    if (name === 'truck') react(45000, async () => { emote('curious', 2000); await speak('Did I hear a truck?', { react: true }); });
    if (name === 'snore') react(60000, async () => { emote('laugh', 2000); await speak('Someone is snoring. Shh.', { react: true }); });
  });
}
