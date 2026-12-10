// The first time the robot ever wakes up (Christmas morning): it comes online in front of Kaleb,
// he names it, picks its colour and says what to call him.
// It listens first: if he asks for something mid-question ("change to red"), it does it and comes back;
// "what?" repeats; "I don't know" moves on; "no, it's Bolt" is taken as a correction; anything already
// answered out of order isn't asked again.
import { mem, save } from './memory.js';
import { brain, speak, emote, getFace } from './brain.js';
import { listen, canListen } from './voice.js';
import { pauseMic } from './senses.js';
import { vision } from './vision.js';
import { SFX } from './sound.js';
import { hud } from './hud.js';
import { sleep } from './bus.js';
import * as B from './body.js';
import { colourIn, applyColour, cleanName, titleFrom, detectCustomize, tryCustomize } from './customize.js';
import { metaIntent, requestIntent, correction } from './intents.js';

const norm = (t) => ' ' + (t || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const has = (t, ...p) => p.some((x) => t.includes(' ' + x + ' '));
const isYes = (t) => has(t, 'yes', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'uh huh', 'right', 'correct', 'thats me', 'thats right', 'it is', 'i am', 'perfect', 'good', 'great', 'awesome', 'cool', 'love it', 'nice');
const isNo = (t) => has(t, 'no', 'nope', 'nah', 'not', 'wrong', 'dont');
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// Words that are never a name or a title.
const NOT_A_NAME = new Set('yes yeah yep yup no nope nah ok okay um uh hmm hi hello hey what why how who sure maybe i dont know idk nothing something huh the a an it is'.split(' '));
const notAName = (t) => t.trim().split(' ').every((w) => NOT_A_NAME.has(w));

// What's been settled so far (any of these can happen out of order).
const done = { name: false, colour: false, title: false };

async function heard(ms = 8000) {
  pauseMic(true); emote('curious', 0);
  const r = await listen(ms);
  pauseMic(false);
  if (r.error === 'network') return { offline: true };
  if (!r.text) return { silent: true };
  const raw = r.alts?.[0] || r.text;
  return { raw, t: norm(raw) };
}

// Handle anything that isn't an answer. Returns 'answered', 'handled' (then re-ask), 'skip', 'repeat', or null.
async function offScript(t, slot) {
  const meta = metaIntent(t);
  if (meta === 'repeat' || meta === 'help') return 'repeat';
  if (meta === 'skip') return 'skip';
  const c = detectCustomize(t);
  if (c) {
    // He changed something himself. If it's the very thing we were asking, that counts as the answer.
    await tryCustomize(t);
    if (c === 'colour') done.colour = true;
    if (c === 'rename') done.name = true;
    if (c === 'title') done.title = true;
    if ((slot === 'colour' && c === 'colour') || (slot === 'name' && c === 'rename') || (slot === 'title' && c === 'title')) return 'answered';
    return 'handled';
  }
  const req = requestIntent(t);
  if (req) {
    await speak(pick(['Ooh, yes! Just a second, I\'m still unpacking!', 'In one second! Let me finish landing first.']), { important: true });
    return 'handled';
  }
  return null;
}

// Ask one question flexibly. parse(t, raw) returns a value or null.
async function askSlot(slot, question, parse, { lead = '', hint, retries = 2, confirm } = {}) {
  let q = lead + question, misses = 0;
  while (!done[slot]) {
    await speak(q, { important: true });
    const r = await heard();
    if (r.offline) return { offline: true };
    if (r.silent) {
      if (++misses > retries) return null;
      q = pick(['Take your time. ', 'Still there? ']) + question;
      continue;
    }
    const o = await offScript(r.t, slot);
    if (o === 'answered') return { already: true };
    if (o === 'repeat') { q = question; continue; }
    if (o === 'skip') return null;
    if (o === 'handled') { if (done[slot]) return { already: true }; q = pick(['Now, back to my question. ', 'Where was I? Ah yes. ']) + question; continue; }
    // Just a colour, when we asked something else: he wants that colour. Do it, then come back.
    if (slot !== 'colour' && colourIn(r.t) && r.t.trim().split(' ').length <= 2) {
      await applyColour(colourIn(r.t)); done.colour = true;
      await speak(`${colourIn(r.t).charAt(0).toUpperCase() + colourIn(r.t).slice(1)}! Pretty!`, { important: true });
      q = 'Now, back to my question. ' + question; continue;
    }
    let v = notAName(r.t) ? null : parse(r.t, r.raw);
    if (v && confirm) {
      // Check, and accept corrections like "no, it's Bolt".
      let check = await confirm(v), guard = 0;
      while (check && check.corrected && guard++ < 3) { v = check.corrected; check = await confirm(v); }
      if (check && check.rejected) { if (++misses > retries) return null; q = 'Let\'s try that again. ' + question; continue; }
    }
    if (v) return { value: v };
    if (++misses > retries) return null;
    q = (hint || 'Sorry, I didn\'t quite get that.') + ' ' + question;
  }
  return { already: true };
}

export async function firstMeeting() {
  const face = getFace();
  done.name = done.colour = done.title = false;
  brain.state = 'awake'; brain.chatting = true; brain.onboarding = true;
  face.setDim(1); face.autoGaze = false; face.set('neutral');
  const finish = () => { mem.met = true; mem.metAt = Date.now(); save(); brain.chatting = false; brain.onboarding = false; };
  const bail = () => { brain.chatting = false; brain.onboarding = false; };
  // Coming online: the swarm wakes up and slowly finds its shape.
  hud('Initializing…', 2400); SFX.hum();
  await sleep(1600);
  hud('✨', 1200);
  face.assemble(); SFX.wake();
  await sleep(1800);
  hud('', 100);
  face.set('surprised'); await sleep(450); face.doBlink(); await sleep(500);
  face.set('curious'); face.look(-0.8, 0); await sleep(800); face.look(0.8, -0.1); await sleep(800); face.look(0, 0);
  B.lookLevel();
  face.autoGaze = true;
  
  emote('happy', 0);
  const kid = mem.kidName || 'friend';
  await speak('Whoa! Hi! Is this... Earth? I just landed in this phone! It is SO cozy in here.', { important: true });

  if (!canListen) {
    await speak(`You must be ${kid}! I came from really, really far away to be your best friend. A grown-up can give me a name in my settings.`, { important: true });
    return finish();
  }

  // Is it him? Any answer moves things along; a request gets handled; a "no" gets a friendly reply.
  for (let i = 0; i < 3; i++) {
    await speak(i === 0 ? `Are you ${kid}? The one everybody told me about?` : `Wait, wait. Are you ${kid}?`, { important: true });
    const r = await heard();
    if (r.offline) { await speak('Hmm, my ears are still waking up. Let\'s try again in a little bit!'); return bail(); }
    if (!r.t) break;
    const o = await offScript(r.t, 'hello');
    if (o === 'repeat') continue;
    if (!o && isNo(r.t) && !isYes(r.t)) await speak(`Oh! Well, I'm looking for ${kid}. But hi! It's nice to meet you too!`, { important: true });
    break;
  }
  emote('joy', 2500); SFX.happy();
  await speak('Yay! I heard you are the best builder and inventor on the whole planet. Can we be best friends?', { important: true });

  // 1) He names it.
  if (!done.name) {
    const res = await askSlot('name', 'What would you like to call me?',
      (t) => { if (titleFrom(t) && !has(t, 'call you', 'your name')) return null; const n = cleanName(t.trim()); return n && n.length >= 2 ? n : null; },
      {
        lead: 'Oh! But I have a problem. I don\'t have an Earth name yet! ',
        hint: 'Any name you like! You pick!',
        confirm: async (n) => {
          await speak(`${n}? Did I say it right?`, { important: true });
          const c = await heard(6000);
          if (!c.t || isYes(c.t)) return null;              // silence or yes: accept
          const fix = correction(c.t);
          if (fix) { const n2 = cleanName(fix); if (n2 && n2.length >= 2) return { corrected: n2 }; }
          if (isNo(c.t)) return { rejected: true };
          return null;
        },
      });
    if (res && res.offline) return bail();
    if (res && res.value) {
      mem.robotName = res.value; save(); done.name = true;
      hud(`${res.value} ✨`, 4000);
      emote('joy', 3000); SFX.tada(); B.happyBounce();
      await speak(`${res.value}! I LOVE it! I'm ${res.value}! Hehe, ${res.value}, ${res.value}, ${res.value}.`, { important: true });
    } else if (!done.name) {
      await speak('That\'s okay! You can name me any time. Just say: your name is, and then the name.', { important: true });
    }
  }

  // 2) He picks its colour, and watches it change.
  if (!done.colour) {
    const res = await askSlot('colour', 'What colour should I glow?', (t) => colourIn(t),
      { lead: 'Ooh, next! I can glow any colour. ', hint: 'Try a colour, like blue, green, purple, or rainbow.' });
    if (res && res.offline) return bail();
    if (res && res.value) {
      done.colour = true;
      emote('focused', 0);
      await speak(`${res.value.charAt(0).toUpperCase() + res.value.slice(1)}! Okay, watch this...`, { important: true });
      await applyColour(res.value);
      emote('joy', 2500);
      await speak('Ta-da! How do I look?', { important: true });
      const c = await heard(6000);
      const other = c.t && colourIn(c.t);
      if (other && other !== res.value) { await applyColour(other); await speak(`${other.charAt(0).toUpperCase() + other.slice(1)} instead! Ooh, even better.`, { important: true }); }
      else if (c.t && has(c.t, 'bad', 'dont like', 'yucky', 'ugly', 'change', 'no')) await speak('Hehe, okay! You can change my colour any time. Just say, turn, and a colour.', { important: true });
      else await speak('I feel so shiny!', { important: true });
    } else if (!done.colour) {
      await speak('I\'ll stay blue for now. You can change my glow any time. Just say, turn green!', { important: true });
    }
  }

  // 3) What it calls him.
  if (!done.title) {
    const res = await askSlot('title', `What should I call you? ${kid}, or a nickname, like buddy or captain?`,
      (t) => titleFrom(t) || (t.trim().split(' ').length <= 3 ? cleanName(t.trim()).toLowerCase() || null : null),
      { lead: 'Last question! ', hint: `You could say ${kid}, or buddy, or captain, or partner.` });
    if (res && res.offline) return bail();
    const title = res && res.value;
    if (title) { mem.settings.title = title; save(); done.title = true; emote('happy', 0); await speak(`Okay, ${title === 'name' ? kid : title}! Hehe, I like it.`, { important: true }); }
    else if (!done.title) await speak(`I'll call you ${kid}! You can always say: call me captain.`, { important: true });
  }

  // Done: how to talk to it.
  hud('Best friends ✨', 3000); SFX.tada();
  emote('joy', 3500);
  await speak(`Yay! Hi, ${kid}! I'm so happy I landed in YOUR phone. Whenever you want me, just say hey ${mem.robotName || 'Lumi'}, and I'll come zooming over!`, { important: true });
  finish();
}

// For the parent menu: run it again (e.g. on Christmas Eve after testing).
export function resetFirstMeeting() { mem.met = false; mem.robotName = ''; mem.settings.faceColour = [47, 230, 208]; mem.settings.rainbow = false; mem.settings.eyeSize = 1; save(); }
