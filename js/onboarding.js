// The first time the robot ever wakes up (Christmas morning): it comes online in front of Kaleb,
// asks him to name it, picks up its colour from him, and asks what to call him.
import { mem, save } from './memory.js';
import { brain, speak, emote, getFace, wakeUp } from './brain.js';
import { listen, canListen } from './voice.js';
import { pauseMic } from './senses.js';
import { vision } from './vision.js';
import { SFX } from './sound.js';
import { hud } from './hud.js';
import { sleep } from './bus.js';
import * as B from './body.js';
import { COLOURS, colourIn, applyColour, cleanName, titleFrom } from './customize.js';

const norm = (t) => ' ' + (t || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const has = (t, ...p) => p.some((x) => t.includes(' ' + x + ' '));
const yes = (t) => has(t, 'yes', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'uh huh', 'i do', 'right', 'correct', 'it is', 'thats me', 'me');
const no = (t) => has(t, 'no', 'nope', 'nah', 'not');

async function hear(prompt, tries = 2) {
  for (let i = 0; i < tries; i++) {
    await speak(i === 0 ? prompt : 'Sorry, I didn\'t catch that. ' + prompt, { important: true });
    pauseMic(true); emote('curious', 0);
    const r = await listen(8000);
    pauseMic(false);
    if (r.error === 'network') return { offline: true };
    if (r.text) return { text: r.text, raw: r.alts?.[0] || r.text, t: norm(r.alts?.[0] || r.text) };
  }
  return {};
}

export async function firstMeeting() {
  const face = getFace();
  brain.state = 'awake'; brain.chatting = true; brain.onboarding = true;
  face.setDim(1); face.autoGaze = false; face.set('neutral');
  // Coming online: the swarm wakes up and slowly finds its shape.
  hud('Initializing…', 2400); SFX.hum();
  await sleep(1600);
  hud('Core systems online', 2400);
  face.assemble(); SFX.wake();
  await sleep(1800);
  hud('Optical sensors online', 2400);
  face.set('surprised'); await sleep(450); face.doBlink(); await sleep(500);
  face.set('curious'); face.look(-0.8, 0); await sleep(800); face.look(0.8, -0.1); await sleep(800); face.look(0, 0);
  B.lookLevel();
  face.autoGaze = true;
  if (vision.face) hud('Face detected');
  emote('happy', 0);
  const kid = mem.kidName || 'friend';
  await speak('Hello. I have just come online, for the very first time.', { important: true });

  if (!canListen) {
    await speak(`You must be ${kid}. I'm your new assistant. A grown-up can give me a name in my settings. It's very nice to meet you.`, { important: true });
    mem.met = true; save(); brain.chatting = false; brain.onboarding = false;
    return;
  }

  // Is it him?
  let r = await hear(`You must be ${kid}. Is that right?`);
  if (r.offline) { await speak('I need an internet connection to hear words. Let\'s try again later.'); brain.chatting = false; brain.onboarding = false; return; }
  if (r.t && no(r.t) && !yes(r.t)) await speak(`Ah. Well, I'm looking for ${kid}. But it's very nice to meet you too.`, { important: true });
  emote('joy', 2500); SFX.happy();
  await speak(`Excellent. I've been told you're the chief engineer, and that I'm your new assistant. But there's one problem. I don't have a name yet.`, { important: true });

  // He names it.
  let name = '';
  for (let attempt = 0; attempt < 2 && !name; attempt++) {
    emote('curious', 0);
    r = await hear(attempt === 0 ? 'What would you like to call me?' : 'Let\'s try again. What should my name be?');
    if (!r.t) break;
    const n = cleanName(r.t.trim());
    if (!n || n.length < 2) continue;
    const c = await hear(`${n}. Did I get that right?`, 1);
    if (!c.t || yes(c.t) || !no(c.t)) name = n;
  }
  if (name) {
    mem.robotName = name; save();
    hud(`Designation: ${name}`, 4000);
    emote('joy', 3000); SFX.tada(); B.happyBounce();
    await speak(`${name}. I like it very much. From now on, I'm ${name}.`, { important: true });
  } else {
    await speak('No rush. You can name me any time. Just say: your name is, and then the name.', { important: true });
  }

  // He picks its colour, and watches it change.
  let colour = null;
  for (let attempt = 0; attempt < 2 && !colour; attempt++) {
    r = await hear(attempt === 0 ? 'Next question. What colour should I be? Red, blue, green, purple, any colour you like.' : 'Which colour? For example, orange, or pink, or rainbow.');
    if (!r.t) break;
    colour = colourIn(r.t);
  }
  if (colour) {
    emote('focused', 0);
    await speak(`${colour.charAt(0).toUpperCase() + colour.slice(1)}. Stand back.`, { important: true });
    await applyColour(colour);
    emote('joy', 2500);
    const c = await hear('How do I look?', 1);
    if (c.t && has(c.t, 'bad', 'no', 'dont like', 'yucky', 'change')) await speak('Noted. You can change my colour any time. Just say, turn, and a colour.', { important: true });
    else await speak('Splendid. I think it suits me.', { important: true });
  } else {
    await speak('I\'ll keep my teal for now. You can change my colour any time. Just say, turn blue, or turn red.', { important: true });
  }

  // What it calls him.
  r = await hear(`Last question. What should I call you? Sir, captain, boss, or just ${kid}?`);
  const title = r.t ? titleFrom(r.t) : null;
  if (title) { mem.settings.title = title; save(); }
  const said = title === 'name' || !title ? kid : title;
  emote('happy', 0);
  await speak(`Very good, ${said}.`, { important: true });

  // Done: how to talk to it.
  hud('Setup complete', 3000); SFX.tada();
  emote('joy', 3500);
  await speak(`Setup complete. It's very nice to meet you, ${kid}. Whenever you want to talk to me, just hold your finger on my face, like this. I'll be listening.`, { important: true });
  mem.met = true; mem.metAt = Date.now(); save();
  brain.chatting = false; brain.onboarding = false;
}

// For the parent menu: run it again (e.g. on Christmas Eve after testing).
export function resetFirstMeeting() { mem.met = false; mem.robotName = ''; mem.settings.faceColour = [47, 230, 208]; mem.settings.rainbow = false; mem.settings.eyeSize = 1; save(); }
