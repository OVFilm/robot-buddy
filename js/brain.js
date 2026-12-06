// The personality: moods, needs, reactions, idle life, sleep and commands.
import { bus, sleep, rand, pick, clamp } from './bus.js';
import { mem, save, bump } from './memory.js';
import { SFX, chatter } from './sound.js';
import { say, parrot, speaking } from './voice.js';
import { vision } from './vision.js';
import { battery, isBedtime, pauseMic } from './senses.js';
import * as B from './body.js';
import { talk, shouldChat, chatActivity } from './chat.js';

export const brain = {
  state: 'off',          // off | awake | asleep | night
  busy: false,           // an action or game is running
  game: null,            // name of the running game, if any
  energy: 1,
  hunger: 0.3,
  boredom: 0,
  happy: 0.3,            // -1..1 overall mood
  lastInteract: performance.now(),
  lastGreet: {},
  pokes: [],
  chatting: false,       // in a conversation with Kaleb
};

let face = null;
export function attachFace(f) { face = f; }

const kid = () => mem.kidName || 'friend';
const me = () => mem.robotName || 'Robot';
const vibrate = (p) => navigator.vibrate && navigator.vibrate(p);


// ---------- Droid-style talking ----------
// Mostly expressive beeps, with short words mixed in (setting: beeps | mix | words).
const EXPR_MOOD = { happy: 'happy', joy: 'excited', love: 'happy', laugh: 'excited', proud: 'happy', sad: 'sad', scared: 'scared', angry: 'angry', grumpy: 'grumble', curious: 'curious', surprised: 'excited', hungry: 'sad', sleepy: 'sad', bored: 'grumble', focused: 'neutral', dizzy: 'curious' };
// One voice at a time: lines wait their turn instead of cutting each other off.
// Reactions (opts.react) are simply skipped if it's already talking.
let speechChain = Promise.resolve(), speechDepth = 0;
export function isSpeaking() { return speechDepth > 0; }
export function speak(text, opts = {}) {
  if (opts.react && speechDepth > 0) return Promise.resolve(false);
  if (speechDepth >= 2 && !opts.important) return Promise.resolve(false);
  speechDepth++;
  const run = speechChain.then(() => speakNow(text, opts)).catch(() => {}).finally(() => { speechDepth--; });
  speechChain = run;
  return run;
}
async function speakNow(text, opts) {
  const style = mem.settings.voiceStyle || 'mix';
  const mood = opts.mood || EXPR_MOOD[face.expr] || 'neutral';
  if (style === 'beeps') { await sleep(chatter(mood, 3 + Math.min(10, Math.round(text.length / 6)))); return; }
  if (style === 'mix' && !opts.noBeeps) await sleep(chatter(mood) + 120);
  await say(text, opts);
  if (style === 'mix' && Math.random() < 0.3) chatter(mood, 2 + Math.floor(Math.random() * 3));
}
export function beep(mood = 'neutral', n = 0) { return chatter(mood, n); }

// ---------- Expression helpers ----------
export function baseline() {
  if (brain.state === 'asleep' || brain.state === 'night') return 'asleep';
  if (brain.energy < 0.2) return 'sleepy';
  if (brain.hunger > 0.85) return 'hungry';
  if (brain.boredom > 0.8) return 'bored';
  if (brain.happy > 0.55) return 'happy';
  return 'neutral';
}

let emoteTimer = null;
export function emote(name, ms = 2500, overlay) {
  face.set(name, overlay);
  clearTimeout(emoteTimer);
  if (ms > 0) emoteTimer = setTimeout(() => face.set(baseline()), ms);
}

function interacted(amount = 0.15) {
  brain.lastInteract = performance.now();
  brain.boredom = Math.max(0, brain.boredom - 0.5);
  brain.happy = clamp(brain.happy + amount, -1, 1);
}

// Run one action at a time. Urgent ones (safety reactions) jump the queue.
export async function act(fn, { urgent = false } = {}) {
  if (brain.busy && !urgent) return false;
  const wasBusy = brain.busy;
  brain.busy = true;
  try { await fn(); } catch (e) { console.warn('action failed', e); }
  if (!wasBusy) brain.busy = false;
  return true;
}

// ---------- Waking and sleeping ----------
export async function wakeUp(firstTime = false) {
  brain.state = 'awake';
  face.setDim(1);
  face.autoGaze = true;
  bump('wakes');
  SFX.wake();
  face.set('surprised');
  await sleep(500);
  face.doBlink();
  await sleep(400);
  B.lookLevel();
  if (firstTime) return;
  emote('happy', 3000);
  const h = new Date().getHours();
  const greet = h < 12 ? 'Good morning' : h < 17 ? 'Hi' : 'Good evening';
  await speak(`${greet}, ${kid()}!`);
  interacted(0.2);
}

export async function goToSleep(night = false) {
  if (brain.state === 'asleep' || brain.state === 'night') return;
  bus.emit('stopGame');
  brain.game = null;
  B.stop();
  face.set('sleepy');
  SFX.yawn();
  await sleep(900);
  if (night) await speak(`Goodnight, ${kid()}. See you tomorrow.`, { rate: 0.9 });
  else if (Math.random() < 0.5) await speak(pick(['I\'m so sleepy...', 'Nap time...', 'Just resting my eyes...']), { rate: 0.85 });
  face.set('asleep');
  face.setDim(night ? 0.22 : 0.4);
  face.autoGaze = false;
  face.look(0, 0.3);
  SFX.sleep();
  B.lookDown();
  setTimeout(() => B.relax(), 1200);
  brain.state = night ? 'night' : 'asleep';
}

function wakeIfSleeping() {
  if (brain.state === 'asleep') { wakeUp(); return true; }
  if (brain.state === 'night') {
    // Brief stir at night, then back to sleep.
    face.set('sleepy'); face.setDim(0.35);
    setTimeout(() => { if (brain.state === 'night') { face.set('asleep'); face.setDim(0.22); } }, 2500);
    return true;
  }
  return false;
}

// ---------- Reactions to the senses ----------
function onPet() {
  if (wakeIfSleeping()) return;
  interacted(0.25);
  bump('pets');
  emote(Math.random() < 0.3 ? 'love' : 'happy', 2200, Math.random() < 0.5 ? 'blush' : undefined);
  SFX.purr();
  vibrate([30, 40, 30, 40, 30]);
  if (Math.random() < 0.25 && !speaking) speak(pick(['Hehe, that tickles!', 'I like that!', 'Mmm, more please!', `Thanks, ${kid()}!`]), { react: true });
}

function onTap(pos) {
  if (wakeIfSleeping()) return;
  interacted(0.05);
  const now = performance.now();
  brain.pokes = brain.pokes.filter((t) => now - t < 4000);
  brain.pokes.push(now);
  if (pos) face.look(pos.x, pos.y);
  if (brain.pokes.length >= 5) {
    brain.pokes = [];
    emote('grumpy', 2500);
    SFX.angry();
    speak(pick(['Hey! Stop poking me!', 'Boop boop boop! Okay, enough!', 'That\'s my face!']), { react: true });
  } else if (brain.pokes.length >= 3) {
    emote('surprised', 900); beep('excited', 4);
  } else {
    emote('surprised', 600); beep(Math.random() < 0.5 ? 'curious' : 'happy', 2);
  }
}

async function onPickedUp() {
  B.stop();
  if (brain.state === 'night' || !mayReact('pickedUp')) return;
  if (brain.state === 'asleep') await wakeUp();
  act(async () => {
    emote('scared', 3000);
    SFX.scared();
    await speak(pick(['Whoa! Put me down!', 'Woah, I\'m flying!', 'Hey! Where are we going?']), { react: true });
  });
}

function onShaken() {
  B.stop();
  if (brain.state !== 'awake') { wakeUp(); return; }
  if (!mayReact('shaken')) return;
  act(async () => {
    emote('dizzy', 3500);
    SFX.dizzy();
    vibrate(300);
    await sleep(600);
    await speak('Woooah... everything is spinning...', { rate: 0.85, react: true });
  });
}

// Sensor reactions are rationed so they never pile up: one every few seconds, none during
// games or conversations, and while the phone is in a hand (no robot body) motion is mostly ignored.
let lastReaction = 0;
function mayReact(kind) {
  const now = performance.now();
  const onBody = B.body.connected;
  if (brain.game || brain.chatting) return false;
  if (!onBody && (kind === 'tipped' || kind === 'pickedUp')) return false;
  const gap = { shaken: 8000, pickedUp: 8000, tipped: 4000, covered: onBody ? 6000 : 15000 }[kind] || 6000;
  if (now - lastReaction < gap) return false;
  if (brain.busy && kind !== 'tipped') return false;
  lastReaction = now;
  return true;
}

let tippedTimer = null;
function onTipped() {
  B.stop();
  if (!mayReact('tipped')) return;
  if (brain.state !== 'awake') wakeUp();
  const cry = () => { if (!B.body.connected) { clearInterval(tippedTimer); tippedTimer = null; return; } emote('scared', 0, 'tears'); SFX.scared(); speak(`Help! I fell over! ${kid()}, can you help me?`, { react: true }); };
  cry();
  clearInterval(tippedTimer);
  tippedTimer = setInterval(cry, 9000);
}
function onUpright() {
  if (!tippedTimer) return;
  clearInterval(tippedTimer); tippedTimer = null;
  emote('joy', 2500);
  SFX.happy();
  speak('Phew! Thank you!', { react: true });
}

function onFaceAppeared(f) {
  if (brain.state === 'asleep' && !isBedtime(mem.settings)) { wakeUp(); return; }
  if (brain.state !== 'awake' || brain.busy) return;
  interacted(0.05);
  emote('curious', 900);
  SFX.chirp();
}

function onRecognized({ name }) {
  if (brain.state !== 'awake' || !name) return;
  const now = Date.now();
  if (now - (brain.lastGreet[name] || 0) < 3 * 60 * 1000) return;
  brain.lastGreet[name] = now;
  act(async () => {
    emote('joy', 2500);
    SFX.happy();
    B.happyBounce();
    await speak(pick([`Hi ${name}!`, `${name}! I missed you!`, `Hey ${name}, it's me, ${me()}!`]));
  }).then(() => { if (name === mem.kidName && Math.random() < 0.6) setTimeout(() => { if (!brain.busy && !brain.game) talk({ robotFirst: true }); }, 1500); });
}

let lastTurn = 0, lastMirror = 0;
function onFaceTrack(f) {
  if (brain.state !== 'awake') return;
  face.autoGaze = false;
  face.look(f.x, f.y);
  clearTimeout(onFaceTrack.t);
  onFaceTrack.t = setTimeout(() => (face.autoGaze = true), 1500);
  const now = performance.now();
  // Turn the body toward the person if they're off to the side.
  if (!brain.busy && B.body.connected && Math.abs(f.x) > 0.55 && now - lastTurn > 1500) {
    lastTurn = now; B.turnToward(f.x);
  }
  // Smile back when he smiles.
  if (!brain.busy && f.expression === 'happy' && now - lastMirror > 15000) {
    lastMirror = now; emote('joy', 2000); SFX.giggle();
  }
  if (!brain.busy && f.expression === 'surprised' && now - lastMirror > 15000) {
    lastMirror = now; emote('surprised', 1500);
  }
}

function onClap() {
  if (brain.state === 'night') return;
  if (wakeIfSleeping()) return;
  if (brain.busy) return;
  interacted(0.05);
  emote('surprised', 1200, 'exclaim');
  SFX.surprise();
  B.happyBounce();
}

let coveredReacted = false;
function onCovered() {
  coveredReacted = false;
  if (brain.state !== 'awake' || !mayReact('covered')) return;
  coveredReacted = true;
  emote('curious', 0, 'question');
  speak(pick(['Hey! Who turned off the lights?', 'Where did everybody go?']), { react: true });
}
function onUncovered() {
  if (!coveredReacted || brain.game || brain.chatting || brain.state !== 'awake') return;
  coveredReacted = false;
  emote('laugh', 2000); SFX.giggle();
  speak('Peekaboo! There you are!', { react: true });
}

function onDark() {
  if (isBedtime(mem.settings) && brain.state !== 'night') goToSleep(true);
}
function onLight() {
  if (brain.state === 'night' && !isBedtime(mem.settings)) wakeUp();
}

let lastBatteryTalk = 0;
function onBattery(b) {
  if (brain.state !== 'awake') return;
  const now = Date.now();
  if (b.charging && now - lastBatteryTalk > 60000) {
    lastBatteryTalk = now; emote('happy', 2000); speak('Mmm, yummy electricity!');
  }
}

// Mission cards, tools and cubes shown to the camera.
const CARDS = { 1: 'garbage', 2: 'dance', 3: 'guard', 4: 'sleep' };
const TOOLS = { 20: 'claw', 21: 'forklift', 22: 'blade', 23: 'pen', 24: 'catapult', 25: 'punch' };
const TOOL_INTRO = {
  claw: 'Ooh, my claw! I can grab things now!',
  forklift: 'My forklift! Let\'s lift the dumpster!',
  blade: 'A bulldozer blade! Time to push some rubble!',
  pen: 'A pen! I\'m going to draw you a picture!',
  catapult: 'A catapult! Ready, aim, fire!',
  punch: 'My punching arm! Let\'s box!',
};
function onMarker(m) {
  if (brain.state !== 'awake') { if (brain.state === 'asleep') wakeUp(); return; }
  if (CARDS[m.id]) { bus.emit('command', { cmd: CARDS[m.id], from: 'card' }); return; }
  if (TOOLS[m.id] && !brain.busy) {
    const tool = TOOLS[m.id];
    B.body.tool = tool;
    act(async () => { emote('joy', 2500); SFX.tada(); await speak(TOOL_INTRO[tool]); });
    return;
  }
  // A trash cube held right up to the face gets eaten.
  if (m.id >= 10 && m.id <= 19 && m.size > 0.22 && !brain.busy && brain.game !== 'garbage') {
    act(feedRoutine);
    return;
  }
  if (m.id >= 10 && m.id <= 19 && !brain.busy && brain.game !== 'garbage') {
    act(async () => {
      emote('hungry', 2000);
      await speak(brain.hunger > 0.5 ? 'Trash! Yum yum! Bring it to my mouth!' : 'Ooh, I see some trash!');
    });
  }
}

// IR remote buttons: driving happens on the robot itself; extra buttons trigger fun.
const IR_ACTIONS = { 1: 'dance', 2: 'parrot', 3: 'joke', 4: 'feed', 5: 'peekaboo', 6: 'colour', 7: 'freeze', 8: 'beep', 9: 'sing', 0: 'sleep', ok: 'hello', '*': 'spin', '#': 'stop' };
function onIr({ key }) {
  if (['up', 'down', 'left', 'right'].includes(key)) { interacted(0.02); if (brain.state === 'asleep') wakeUp(); return; }
  const cmd = IR_ACTIONS[key];
  if (cmd) bus.emit('command', { cmd, from: 'remote' });
}

// ---------- Commands (voice, remote, cards, buttons) ----------
const JOKES = [
  ['Why did the garbage truck go to school?', 'To get a little smarter about trash! Hehe!'],
  ['What do robots eat for snacks?', 'Micro-chips!'],
  ['Why was the robot so tired?', 'Because it had a hard drive!'],
  ['What do you call a dinosaur that is sleeping?', 'A dino-snore!'],
  ['Knock knock! Who\'s there? Beep. Beep who?', 'Beep beep, I\'m backing up! Hehe!'],
  ['Why did the cookie go to the doctor?', 'Because it felt crummy!'],
];

export async function doCommand(cmd) {
  if (brain.state !== 'awake' && !['sleep', 'stop'].includes(cmd)) await wakeUp();
  interacted(0.1);
  const run = (fn) => act(fn);
  switch (cmd) {
    case 'hello': return run(async () => { emote('joy', 2500); SFX.happy(); B.happyBounce(); await speak(`Hi ${kid()}! I'm ${me()}!`); });
    case 'name': return run(async () => { emote('proud', 2500); await speak(`My name is ${me()}! And you're ${kid()}!`); });
    case 'love': return run(async () => { emote('love', 3500); SFX.happy(); vibrate([40, 60, 40]); await speak(pick([`I love you too, ${kid()}!`, 'You\'re my best friend!'])); });
    case 'dance': return run(danceRoutine);
    case 'spin': return run(async () => { emote('joy', 2000); SFX.happy(); await B.spin(1, 1400); await speak('Wheee!'); });
    case 'sleep': return goToSleep(isBedtime(mem.settings));
    case 'parrot': return run(parrotRoutine);
    case 'feed': return run(feedRoutine);
    case 'joke': return run(async () => { const j = pick(JOKES); emote('curious', 0); await speak(j[0]); await sleep(900); emote('laugh', 2500); SFX.giggle(); await speak(j[1]); });
    case 'sing': return run(async () => { emote('happy', 0, 'music'); SFX.hum(); await sleep(1500); await speak('La la la, I\'m a robot, beep boop la la!', { rate: 0.95 }); face.set(baseline()); });
    case 'beep': return run(async () => { emote('focused', 2500); B.drive(-0.4, -0.4, 1500); SFX.beepBeep(); await sleep(1600); await speak('Beep beep beep! Backing up!'); });
    case 'happy': return run(async () => { emote('joy', 2500); SFX.happy(); B.happyBounce(); });
    case 'sneeze': return run(sneeze);
    case 'riddle': case 'story': case 'fact': case 'wyr': case 'invent': case 'pretend': case 'chat': return chatActivity(cmd);
    case 'stop': B.stop(); brain.game = null; bus.emit('stopGame'); emote('neutral', 0); return;
    case 'come': return run(async () => { emote('happy', 2000); await speak('Coming!'); await followFace(5000); });
    default: bus.emit('gameCommand', { cmd }); // games module handles the rest
  }
}

async function danceRoutine() {
  emote('joy', 0, 'music');
  const { playMusic } = await import('./sound.js');
  const stopMusic = playMusic(124);
  const end = performance.now() + 9000;
  B.dance();
  while (performance.now() < end) {
    face.look(rand(-1, 1), rand(-0.5, 0.5));
    if (Math.random() < 0.3) face.doBlink();
    await sleep(400);
  }
  stopMusic();
  emote('proud', 2500);
  await speak('Ta-da!');
  bump('games');
}

async function parrotRoutine() {
  emote('curious', 0);
  await speak('Say something! I\'ll copy you!');
  pauseMic(true);
  face.set('focused');
  const ok = await parrot(3);
  pauseMic(false);
  if (!ok) await speak('Oops, my ears aren\'t working.');
  emote('laugh', 2000); SFX.giggle();
  bump('parrots');
}

async function feedRoutine() {
  emote('surprised', 600);
  await sleep(400);
  emote('joy', 0);
  SFX.munch();
  await sleep(900);
  SFX.burp();
  brain.hunger = 0;
  bump('feeds');
  await speak(pick(['Yum! Garbage is my favourite!', 'Mmm, crunchy trash!', 'Delicious! Thank you!']));
  emote('happy', 2000);
}

async function sneeze() {
  emote('surprised', 0);
  await sleep(400);
  SFX.sneeze();
  await sleep(350);
  emote('joy', 0);
  B.drive(-0.5, -0.5, 150);
  await sleep(700);
  await speak('Excuse me!');
  face.set(baseline());
}

async function followFace(ms) {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    const f = vision.face;
    if (f) {
      const turn = clamp(f.x * 0.5, -0.4, 0.4);
      const fwd = f.size < 0.25 ? 0.45 : 0;
      if (B.body.distance != null && B.body.distance < 15) { B.stop(); break; }
      B.drive(fwd + turn, fwd - turn, 250);
    }
    await sleep(220);
  }
  B.stop();
}

// ---------- Idle life ----------
const IDLE = [
  { w: 3, fn: async () => { face.look(rand(-1, 1), rand(-0.6, 0.4)); await sleep(800); face.look(rand(-1, 1), rand(-0.6, 0.4)); } },
  { w: 1, fn: async () => { emote('happy', 0, 'music'); SFX.hum(); await sleep(1600); face.set(baseline()); } },
  { w: 1, fn: async () => { emote('curious', 1500); SFX.question(); B.turnToward(rand(-1, 1)); } },
  { w: 0.4, fn: sneeze },
  { w: 0.4, fn: async () => { for (let i = 0; i < 3; i++) { SFX.hiccup(); face.set('surprised'); B.drive(0.2, 0.2, 60); await sleep(250); face.set(baseline()); await sleep(1100); } } },
  { w: 0.8, fn: async () => { B.lookUp(); face.look(0, -0.8); await sleep(1200); B.lookLevel(); face.look(0, 0); } },
  { w: 0.6, fn: async () => { emote('happy', 1200); B.wiggle(); } },
  // Goofy droid habits.
  { w: 1.2, fn: async () => { emote('grumpy', 1800); face.look(rand(-1, 1), 0.3); await sleep(beep('grumble')); } }, // mutters to itself
  { w: 0.5, fn: async () => { face.set('sleepy'); await sleep(1500); face.set('asleep'); SFX.snore(); await sleep(1800); emote('surprised', 1500, 'exclaim'); B.happyBounce(); await sleep(beep('scared', 4)); await speak('I wasn\'t sleeping!', { noBeeps: true }); } },
  { w: 0.5, fn: async () => { emote('joy', 0); await sleep(beep('excited')); await B.spin(1, 2200); emote('dizzy', 2000); SFX.dizzy(); } }, // chases its tail
  { w: 0.4, fn: async () => { emote('focused', 0); await B.drive(0.3, 0.3, 300); await sleep(350); emote('surprised', 0); SFX.boop(); await sleep(300); emote('grumpy', 1500); await sleep(beep('angry', 4)); await speak('Who put that there?!', { noBeeps: true }); } }, // pretends to bump into something
  { w: 0.6, fn: async () => { face.look(-1, 0); await sleep(700); face.look(1, 0); await sleep(700); emote('curious', 1500, 'question'); await sleep(beep('curious')); } }, // hears something
  { w: 0.5, fn: async () => { if (vision.face) { emote('happy', 2500); await speak(pick([`${kid()}, wanna play?`, 'Let\'s play a game!', 'I\'m bored... play with me!'])); } } },
];
function pickIdle() {
  const total = IDLE.reduce((s, i) => s + i.w, 0);
  let r = Math.random() * total;
  for (const i of IDLE) { r -= i.w; if (r <= 0) return i.fn; }
  return IDLE[0].fn;
}

let nextIdle = performance.now() + 8000;
let lastNeedTalk = 0;
function tick() {
  const now = performance.now();
  const s = mem.settings;
  // Needs drift slowly over time.
  brain.hunger = clamp(brain.hunger + 1 / (25 * 60), 0, 1);
  brain.boredom = clamp(brain.boredom + (vision.face ? 1 / 240 : 1 / 120), 0, 1);
  brain.happy = clamp(brain.happy * 0.999 - (brain.boredom > 0.8 ? 0.001 : 0), -1, 1);
  brain.energy = battery.charging ? 1 : clamp(battery.level * 1.25, 0, 1);

  if (brain.state === 'awake' && !brain.busy && !brain.game && !brain.chatting) {
    const idleFor = (now - brain.lastInteract) / 60000;
    const sleepAfter = isBedtime(s) ? 1.5 : s.sleepAfterMin;
    if (idleFor > sleepAfter && !vision.face) { goToSleep(isBedtime(s)); return; }

    if (now > nextIdle && now > (brain.quietUntil || 0)) {
      nextIdle = now + rand(9000, 22000);
      // When Kaleb is right there, the robot often starts a conversation instead of fidgeting.
      if (shouldChat() && Math.random() < 0.45) talk({ robotFirst: true });
      else act(pickIdle());
    }
    // Talk about needs now and then.
    if (now - lastNeedTalk > 120000) {
      if (brain.hunger > 0.75) { lastNeedTalk = now; act(async () => { emote('hungry', 2500); await speak(pick([`I'm hungry! ${kid()}, can you find me some trash?`, 'My tummy is rumbling... I need garbage!'])); }); }
      else if (brain.energy < 0.2) { lastNeedTalk = now; act(async () => { emote('sleepy', 2500); SFX.yawn(); await speak('I\'m getting tired... I need to charge up soon.'); }); }
    }
    if (!brain.busy && face.expr !== baseline() && !emoteTimer) face.set(baseline());
  }

  if (brain.state === 'asleep' || brain.state === 'night') {
    if (Math.random() < 0.04) SFX.snore();
    if (brain.state === 'night' && !isBedtime(s) && !vision.dark) wakeUp();
  }
}

export function startBrain() {
  bus.on('pet', onPet);
  bus.on('tap', onTap);
  bus.on('pickedUp', onPickedUp);
  bus.on('shaken', onShaken);
  bus.on('tipped', onTipped);
  bus.on('upright', onUpright);
  bus.on('faceAppeared', onFaceAppeared);
  bus.on('recognized', onRecognized);
  bus.on('faceTrack', onFaceTrack);
  bus.on('faceGone', () => { face.autoGaze = true; });
  bus.on('clap', onClap);
  bus.on('covered', onCovered);
  bus.on('uncovered', onUncovered);
  bus.on('dark', onDark);
  bus.on('light', onLight);
  bus.on('battery', onBattery);
  bus.on('marker', onMarker);
  bus.on('irButton', onIr);
  bus.on('command', ({ cmd }) => doCommand(cmd));
  bus.on('talkRequest', async () => { if (brain.state !== 'awake') await wakeUp(); interacted(0.1); talk(); });
  bus.on('talking', ({ on }) => face.setTalking(on));
  bus.on('bodyConnected', () => { if (brain.state === 'awake') act(async () => { emote('joy', 2000); SFX.tada(); await speak('I can feel my wheels!'); }); });
  bus.on('bodyDisconnected', () => { if (brain.state === 'awake') { emote('sad', 2000); } });
  setInterval(tick, 1000);
}
