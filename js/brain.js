// The personality: moods, needs, reactions, idle life, sleep and commands.
import { addr, Addr, P, kidName } from './persona.js';
import { hud } from './hud.js';
import * as Life from './life.js';
import { bus, sleep, rand, pick, clamp } from './bus.js';
import { mem, save, bump } from './memory.js';
import { SFX, chatter } from './sound.js';
import { say, parrot, speaking } from './voice.js';
import { vision } from './vision.js';
import { battery, isBedtime, pauseMic } from './senses.js';
import * as B from './body.js';
import { turntable } from './turntable.js';
import { talk, shouldChat, chatActivity } from './chat.js';
import { findWake, claimUtterance } from './ears.js';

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
export const getFace = () => face;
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
  // Dissolve into the swarm, then assemble: waking up.
  face.dissolve(); face.set('neutral');
  await sleep(650);
  face.assemble();
  await sleep(900);
  face.set('surprised');
  await sleep(400);
  face.doBlink();
  await sleep(300);
  B.lookLevel();
  if (firstTime) return;
  emote('happy', 3000);
  await speak(pick([P.greet(), `${P.greet()} All systems online.`, `Welcome back, ${addr()}.`]));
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
  if (night) await speak(pick([`Goodnight, ${kidName()}. Powering down for the night.`, `Sleep well, ${addr()}. I'll be here in the morning.`]), { rate: 0.9 });
  else if (Math.random() < 0.5) await speak(pick(['Entering standby.', 'Going into power-saving mode.', 'Standing by. Wake me if you need me.']), { rate: 0.9 });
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
  if (Math.random() < 0.25 && !speaking) speak(pick(['That\'s rather pleasant.', 'Thank you. Sensors appreciate that.', 'Very kind of you.', `Thank you, ${addr()}.`]), { react: true });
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
    speak(pick(['That is my face, you know.', 'Touch sensors are working perfectly. No need to keep testing them.', 'I do feel that, you realise.']), { react: true });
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
    await speak(pick(['Altitude increasing. Please mind the wheels.', 'Ah, we\'re airborne.', 'Where are we off to?']), { react: true });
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
    await speak(pick(['Whoa. Gyroscopes recalibrating...', 'That was... a lot of shaking. One moment.']), { rate: 0.9, react: true });
  });
}

// Sensor reactions are rationed so they never pile up: one every few seconds, none during
// games or conversations, and while the phone is in a hand (no robot body) motion is mostly ignored.
let lastReaction = 0;
function mayReact(kind) {
  const now = performance.now();
  const onBody = B.body.connected;
  if (brain.game || brain.chatting || brain.busyTool || brain.onboarding) return false;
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
  const cry = () => { if (!B.body.connected) { clearInterval(tippedTimer); tippedTimer = null; return; } emote('scared', 0, 'tears'); SFX.scared(); speak(pick([`I appear to have tipped over. A little help, ${addr()}?`, 'Orientation fault. Could someone set me upright?']), { react: true }); };
  cry();
  clearInterval(tippedTimer);
  tippedTimer = setInterval(cry, 9000);
}
function onUpright() {
  if (!tippedTimer) return;
  clearInterval(tippedTimer); tippedTimer = null;
  emote('joy', 2500);
  SFX.happy();
  speak(pick(['Thank you. Much better.', 'Upright again. Much obliged.']), { react: true });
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
  const isKid = name === mem.kidName;
  const firstToday = isKid ? Life.noteSeen() : false;
  if (!isKid) Life.seePerson(name);
  act(async () => {
    emote('joy', 2500);
    SFX.happy();
    B.happyBounce();
    if (!isKid) { await speak(pick([`Hello, ${name}.`, `Good to see you, ${name}.`, `Ah, ${name}. ${kid()} is in charge around here, but you're very welcome.`])); return; }
    if (firstToday) { await greetFirstToday(name); return; }
    await speak(pick([`Welcome back, ${addr()}.`, `Ah, ${name}. Good to see you.`, `${name}! There you are.`]));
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
  const tt = turntable.connected;   // the turntable can make small, frequent corrections
  if (!brain.busy && B.canTurn() && Math.abs(f.x) > (tt ? 0.3 : 0.55) && now - lastTurn > (tt ? 800 : 1500)) {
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
  speak(pick(['Visual sensors are blocked.', 'Hmm, everything just went dark.']), { react: true });
}
function onUncovered() {
  if (!coveredReacted || brain.game || brain.chatting || brain.state !== 'awake') return;
  coveredReacted = false;
  emote('laugh', 2000); SFX.giggle();
  speak(pick(['Ah, there you are.', 'Vision restored. Hello again.']), { react: true });
}

function onDark() {
  if (isBedtime(mem.settings) && brain.state !== 'night') goToSleep(true);
}
function onLight() {
  if (brain.state === 'night' && !isBedtime(mem.settings)) wakeUp();
}

let lastBatteryTalk = 0;
function onBattery(b) {
  if (brain.state !== 'awake' || brain.onboarding) return;
  const now = Date.now();
  if (b.charging && now - lastBatteryTalk > 60000) {
    lastBatteryTalk = now; emote('happy', 2000); speak(pick(['Charging. Thank you.', 'Power connected. Lovely.']));
  }
}

// Mission cards, tools and cubes shown to the camera.
const CARDS = { 1: 'garbage', 2: 'dance', 3: 'guard', 4: 'sleep' };
const TOOLS = { 20: 'claw', 21: 'forklift', 22: 'blade', 23: 'pen', 24: 'catapult', 25: 'punch' };
const TOOL_INTRO = {
  claw: 'Claw attachment detected. Grabbing capability online.',
  forklift: 'Forklift attached. Ready to lift the dumpster when you are.',
  blade: 'Bulldozer blade installed. Construction mode available.',
  pen: 'Pen plotter attached. I can draw something for you.',
  catapult: 'Catapult armed. Please choose a target responsibly.',
  punch: 'Punch arm online. Shall we knock something over?',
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
      await speak(brain.hunger > 0.5 ? 'Debris detected. Bring it closer and I\'ll process it.' : 'I see a debris cube.');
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
  ['Why did the robot go on holiday?', 'It needed to recharge its batteries.'],
  ['What do robots eat for snacks?', 'Micro-chips. Naturally.'],
  ['Why was the computer cold?', 'It left its Windows open.'],
  ['What do you call a sleeping dinosaur?', 'A dino-snore.'],
  ['Why did the garbage truck get an award?', 'It was outstanding in its field. Of trash.'],
  ['Why did the cookie go to the doctor?', 'It was feeling crummy.'],
];

export async function doCommand(cmd, opt = {}) {
  if (brain.state !== 'awake' && !['sleep', 'stop'].includes(cmd)) await wakeUp();
  interacted(0.1);
  const run = (fn) => act(fn);
  switch (cmd) {
    case 'hello': return run(async () => { emote('joy', 2500); SFX.happy(); B.happyBounce(); await speak(`${P.greet()} ${mem.robotName ? mem.robotName + ' at your service.' : 'At your service.'}`); });
    case 'name': return run(async () => { emote('proud', 2500); await speak(mem.robotName ? `I'm ${mem.robotName}, your personal assistant. And you are ${kid()}, chief engineer.` : `I'm your personal assistant. And you are ${kid()}, chief engineer.`); });
    case 'love': return run(async () => { emote('love', 3500); SFX.happy(); vibrate([40, 60, 40]); await speak(pick([`I care about you very much too, ${kid()}.`, 'You\'re my favourite human. By a wide margin.'])); });
    case 'dance': return run(danceRoutine);
    case 'spin': return run(async () => { emote('joy', 2000); SFX.happy(); await B.spin(1, 1400); await speak(pick(['Rotation complete.', 'Three hundred and sixty degrees. Precisely.'])); });
    case 'sleep': return goToSleep(isBedtime(mem.settings));
    case 'parrot': return run(parrotRoutine);
    case 'feed': return run(feedRoutine);
    case 'joke': return run(async () => { const j = pick(JOKES); emote('curious', 0); await speak(j[0]); await sleep(1100); emote('happy', 2500); await speak(j[1]); });
    case 'sing': return run(async () => { emote('happy', 0, 'music'); SFX.hum(); await sleep(1500); await speak('I\'m afraid singing isn\'t in my programming. But I can hum.', { rate: 0.95 }); face.set(baseline()); });
    case 'beep': return run(async () => { emote('focused', 2500); B.drive(-0.4, -0.4, 1500); SFX.beepBeep(); await sleep(1600); await speak('Reversing. Please stand clear.'); });
    case 'happy': return run(async () => { emote('joy', 2500); SFX.happy(); B.happyBounce(); });
    case 'sneeze': return run(sneeze);
    case 'riddle': case 'story': case 'fact': case 'wyr': case 'invent': case 'pretend': case 'chat': return chatActivity(cmd);
    case 'stop': brain.stopRequested = true; B.stop(); brain.game = null; bus.emit('stopGame'); emote('neutral', 0); return;
    case 'come': return run(async () => { if (!await wheelsReady()) return; emote('happy', 2000); await speak(P.ack()); await followFace(5000); });
    case 'drive': return run(() => driveCommand(opt));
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
  await speak(pick(['Party protocol complete.', 'And that concludes the dance portion of the day.', 'Nailed it, if I may say so.']));
  bump('games');
}

async function parrotRoutine() {
  emote('curious', 0);
  await speak('Voice capture ready. Say something and I\'ll play it back.');
  pauseMic(true);
  face.set('focused');
  const ok = await parrot(3);
  pauseMic(false);
  if (!ok) await speak('My microphone isn\'t responding. Apologies.');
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
  await speak(pick(['Debris processed. Thank you.', 'Recycled. The planet thanks you.', 'Processed and filed under clean.']));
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
  await speak(pick(['Pardon me. Dust in the sensors.', 'Excuse me.']));
  face.set(baseline());
}

// ---------- Driving on request: "drive", "go forward", "turn left", "back up a bit" ----------
async function wheelsReady() {
  if (B.body.connected) return true;
  emote('sad', 2500);
  await speak(pick(['My wheels are offline at the moment. A grown-up can connect them from my settings.', 'I would love to, but my wheels aren\'t connected right now.']));
  return false;
}
// Drive for a while in small steps, so obstacles and "stop" are noticed quickly.
async function roll(l, r, ms) {
  const end = performance.now() + ms;
  const fwd = l + r > 0.1;
  while (performance.now() < end) {
    if (brain.stopRequested) break;
    if (fwd && B.body.distance != null && B.body.distance > 0 && B.body.distance < 18) {
      B.stop(); emote('surprised', 1500); SFX.beepBeep();
      await speak(pick(['Obstacle detected. Holding position.', 'Something is in my way. Stopping.']));
      return false;
    }
    B.drive(l, r, 350);
    await sleep(200);
  }
  B.stop();
  return true;
}
async function driveCommand({ kind = 'around', amount = 1 } = {}) {
  if (!await wheelsReady()) return;
  brain.stopRequested = false;
  const t = (ms) => Math.round(ms * amount);
  emote('focused', 0);
  if (kind === 'forward') { speak(pick(['Moving forward.', 'Forward it is.', 'Engaging forward drive.'])); await sleep(300); await roll(0.65, 0.65, t(1300)); }
  else if (kind === 'back') { SFX.beepBeep(); speak(pick(['Reversing. Please stand clear.', 'Backing up.'])); await sleep(300); await roll(-0.6, -0.6, t(1100)); }
  else if (kind === 'left' || kind === 'right') {
    const d = kind === 'right' ? 1 : -1;
    speak(pick([`Turning ${kind}.`, `${kind === 'right' ? 'Right' : 'Left'} turn.`])); await sleep(250);
    await roll(0.6 * d, -0.6 * d, t(520));
  }
  else if (kind === 'turnaround') { speak('Turning around.'); await sleep(250); await roll(0.6, -0.6, t(1050)); }
  else {
    // A little tour: out, look around, come back round.
    emote('joy', 0); SFX.happy();
    await speak(pick(['Engaging drive mode. Hold on to something.', 'Taking myself for a spin.', 'Drive mode activated.']));
    const plan = [[0.6, 0.6, 1400], [0.55, -0.55, rand(380, 650)], [0.6, 0.6, 1200], [-0.55, 0.55, rand(500, 800)], [0.6, 0.6, 1000]];
    for (const [l, r, ms] of plan) { if (!await roll(l, r, ms * amount)) break; await sleep(150); }
    emote('proud', 2500);
    await speak(pick(['Drive complete. Handling was excellent.', 'And we are parked. Smooth, if I say so myself.', 'Test drive complete. All four wheels accounted for.']));
  }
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

// ---------- Daily routines ----------
async function greetFirstToday(name) {
  const h = new Date().getHours();
  const lines = [];
  if (h < 11) {
    lines.push(`Good morning, ${addr()}.`);
    lines.push(`It's ${new Date().toLocaleDateString('en-CA', { weekday: 'long' })}.`);
    if (Life.anniversary()) lines.push(`And it's been exactly ${Life.anniversary()} since we met.`);
    await speak(lines.join(' '));
    if (mem.settings.town) { try { const { trySkill } = await import('./skills.js'); await trySkill(' whats the weather ', 'weather', async () => false); } catch (e) {} }
    return;
  }
  const usual = Life.usualHour();
  if (usual != null && Math.abs(h - usual) <= 1) lines.push(pick([`Right on time, ${addr()}. You usually get back around ${usual > 12 ? usual - 12 : usual}.`, `Ah, ${name}. Precisely when I expected you.`]));
  else lines.push(pick([`${name}! I've been waiting for you.`, `Welcome back, ${addr()}. I missed you.`, `There you are, ${name}. The day just improved.`]));
  if (Life.anniversary()) lines.push(`Did you know? It's been exactly ${Life.anniversary()} since we met.`);
  await speak(lines.join(' '));
  setTimeout(() => { if (!brain.busy && !brain.game && !brain.chatting) talk({ robotFirst: true }); }, 1800);
}
async function bedtimeRoutine() {
  emote('sleepy', 0);
  face.setColour([255, 170, 90]); face.setDim(0.7);   // warm, dim night-light colours
  await speak(`It's ${new Date().toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}, ${addr()}. That's bedtime, according to my records.`, { important: true });
  const { chatActivity } = await import('./chat.js');
  await speak('Would you like a bedtime story? Just say yes, or say goodnight.', { important: true });
  const { listen } = await import('./voice.js');
  const r = await listen(7000);
  const t = ' ' + (r.text || '').toLowerCase() + ' ';
  if (/ (yes|yeah|sure|ok|okay|please|story) /.test(t)) { await chatActivity('story'); }
  await speak(pick([`Goodnight, ${kid()}. Sleep well. I'll keep watch.`, `Sweet dreams, ${kid()}. See you in the morning.`]), { important: true, rate: 0.9 });
  face.setColour(mem.settings.faceColour || [47, 230, 208]);
  goToSleep(true);
}

// ---------- Suits ----------
async function suitUp(deviceName) {
  mem.suits = mem.suits || {};
  const key = deviceName || 'RobotBuddy';
  const isNew = !mem.suits[key];
  if (isNew) mem.suits[key] = { mark: Object.keys(mem.suits).length + 1, first: Date.now(), uses: 0 };
  mem.suits[key].uses++; save();
  const mark = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'][mem.suits[key].mark - 1] || mem.suits[key].mark;
  face.setThinking(true);
  hud('Suit detected', 3000); SFX.wake();
  await sleep(700);
  hud(`Mark ${mark}: linking…`, 2000);
  await sleep(900);
  face.setThinking(false);
  face.dissolve(); await sleep(400); face.assemble();
  hud('Drive system: online', 3000);
  emote('joy', 2500); SFX.tada();
  B.lookLevel(); await sleep(200); B.wiggle?.();
  await speak(isNew ? `New suit detected. I'll call it Mark ${mark}. Ah, wheels. Much better.` : pick([`Mark ${mark}, online. Good to have my wheels back.`, `Suiting up. Mark ${mark}, ready.`]));
}

// ---------- Idle life ----------
const IDLE = [
  { w: 3, fn: async () => { face.look(rand(-1, 1), rand(-0.6, 0.4)); await sleep(800); face.look(rand(-1, 1), rand(-0.6, 0.4)); } },
  { w: 1.2, fn: async () => { emote('focused', 0); hud('Running diagnostics…', 1800); SFX.chirp(); await sleep(1600); hud(pick(['All systems nominal', 'Sensors: OK · Memory: OK', 'Diagnostics complete: 0 faults']), 2400); face.set(baseline()); } },
  { w: 1, fn: async () => { emote('curious', 0); hud('Scanning room…', 2200); face.look(-1, 0); B.turnToward(-0.6); await sleep(900); face.look(1, 0); B.turnToward(0.6); await sleep(900); face.look(0, 0); face.set(baseline()); } },
  { w: 0.8, fn: async () => { B.lookUp(); face.look(0, -0.8); await sleep(1200); B.lookLevel(); face.look(0, 0); } },
  { w: 0.6, fn: async () => { emote('focused', 0); hud('Recalibrating sensors', 1800); B.nod(); await sleep(1500); face.set(baseline()); } },
  { w: 0.5, fn: async () => { emote('happy', 0, 'music'); SFX.hum(); await sleep(1600); face.set(baseline()); } },
  { w: 0.35, fn: async () => { face.set('sleepy'); await sleep(1500); face.set('asleep'); await sleep(1600); emote('surprised', 1500, 'exclaim'); await speak('I wasn\'t asleep. I was... running a background process.', { noBeeps: true }); } },
  { w: 0.3, fn: async () => { if (!vision.face) return; emote('happy', 2000); await speak(pick([
    'Fun fact: I\'ve been awake for ' + Math.max(1, Math.round(performance.now() / 60000)) + ' minutes. Time flies when you\'re a robot.',
    'Just so you know, I\'m always learning. Tell me about anything new.',
    `If you need anything, ${addr()}, just hold my face and ask.`,
  ])); } },
  { w: 0.5, fn: async () => { if (vision.face) { emote('happy', 2500); await speak(pick([`Would you care for a game, ${addr()}?`, 'I\'m available if you\'d like to do something.', `Anything I can help with, ${addr()}?`])); } } },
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
  Life.needsTick(1, { faceHere: !!vision.face, chatting: brain.chatting, playing: !!brain.game });

  if (brain.state === 'awake' && !brain.busy && !brain.game && !brain.chatting && !brain.busyTool && !brain.onboarding && mem.met) {
    const idleFor = (now - brain.lastInteract) / 60000;
    const sleepAfter = isBedtime(s) ? 1.5 : s.sleepAfterMin;
    if (idleFor > sleepAfter && !vision.face) { goToSleep(isBedtime(s)); return; }

    if (now > nextIdle && now > (brain.quietUntil || 0)) {
      nextIdle = now + rand(9000, 22000);
      // What it starts on its own depends on what it wants: company, curiosity, play.
      const n = Life.needs();
      const want = Math.max(n.curiosity, n.company, n.play);
      if (shouldChat() && Math.random() < 0.2 + want * 0.5) talk({ robotFirst: true });
      else act(pickIdle());
    }
    // Talk about needs now and then.
    if (now - lastNeedTalk > 120000) {
      if (brain.hunger > 0.75) { lastNeedTalk = now; act(async () => { emote('hungry', 2500); await speak(pick([`I haven't processed any debris in a while, ${addr()}. Shall we tidy up?`, 'Recycling bin is empty. Any trash to collect?'])); }); }
      else if (brain.energy < 0.2) { lastNeedTalk = now; act(async () => { emote('sleepy', 2500); SFX.yawn(); await speak('Power reserves are getting low. I\'ll need charging soon.'); }); }
    }
    if (!brain.busy && face.expr !== baseline() && !emoteTimer) face.set(baseline());
    // Moments it saves for when he's right there: friendship milestones, bedtime.
    if (vision.face && !brain.busy) {
      if (brain.pendingLevel != null) { const lvl = brain.pendingLevel; brain.pendingLevel = null; act(async () => { emote('joy', 3500, 'hearts'); SFX.tada(); B.happyBounce(); await speak(Life.levelLine(lvl, kid()), { important: true }); }); }
      else if (isBedtime(s) && mem.life.bedtimeOn !== Life.today()) { mem.life.bedtimeOn = Life.today(); save(); act(bedtimeRoutine); }
    }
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
  // Wake word: "Hey Sparky…" (offline ears). React instantly, then handle whatever came after the name.
  bus.on('wakeHeard', () => { if (brain.onboarding || brain.chatting || brain.busyTool || !mem.met) return; face.setListening(true); emote('curious', 0); });   // silent: a chirp would spoil what he says next
  // Open ears: it hears him without the screen being held. Something said counts as meant for the
  // robot when it has its name in it, when it comes right after the robot spoke (a follow-up, like
  // a person would), or when he's in front of the camera looking at it.
  bus.on('said', ({ text }) => { brain.lastSaidText = text; });
  bus.on('talking', ({ on }) => { if (!on) brain.lastSpokeAt = performance.now(); });
  const addressed = (text) => {
    if (mem.settings.openEars === false) return false;
    const now = performance.now(), since = now - (brain.lastSpokeAt || -1e9);
    const asked = /\?\s*$/.test(brain.lastSaidText || '');
    if (since < (asked ? 11000 : 6000)) return true;                 // follow-up to what it just said
    if (vision.face && (vision.face.size == null || vision.face.size > 0.12)) return text.split(' ').length >= 2;   // he's right there, facing it
    return false;
  };
  bus.on('earsPartial', ({ text, waiting }) => {
    if (waiting || brain.onboarding || brain.busyTool || brain.chatting || brain.state !== 'awake') return;
    if (findWake(text) !== null || addressed(text)) { face.setListening(true); if (vision.face) face.autoGaze = false; face.look(0, 0); }
  });
  bus.on('utterance', async ({ text, rest }) => {
    // "Stop!" always works, even mid-drive or mid-sentence.
    if (/\b(stop|freeze|halt|whoa|wait)\b/i.test(text) && (brain.busy || B.body.connected)) { brain.stopRequested = true; B.stop(); }
    if (brain.onboarding || brain.busyTool || brain.chatting || !mem.met) return;   // a conversation picks it up itself; nothing until setup is done
    const forMe = rest !== null || (brain.state === 'awake' && addressed(text));
    if (!forMe) { face.setListening(false); return; }
    claimUtterance();
    face.setListening(false);
    if (brain.state !== 'awake') await wakeUp();
    interacted(0.15);
    emote('happy', 0); hud(rest !== null ? 'Voice command' : 'Heard you');
    talk({ firstText: rest !== null ? rest : text });
  });
  bus.on('talkRequest', async () => { if (brain.onboarding || !mem.met) return; if (brain.state !== 'awake') await wakeUp(); interacted(0.1); talk(); });
  bus.on('talking', ({ on }) => face.setTalking(on));
  bus.on('levelUp', ({ level }) => { brain.pendingLevel = level; Life.diary(`we became ${Life.levelName()}`); });
  bus.on('listening', ({ on }) => face.setListening(on));
  let thinkTimer = null;
  bus.on('thinking', ({ on, ms }) => { face.setThinking(on); clearTimeout(thinkTimer); if (on && ms) thinkTimer = setTimeout(() => face.setThinking(false), ms); });
  // Suits: the phone is the robot; anything it plugs into is a suit it wears.
  bus.on('bodyConnected', ({ name }) => { if (brain.state === 'awake') act(() => suitUp(name)); });
  bus.on('bodyHello', (m) => { if (m.caps && !brain.suitCaps) { brain.suitCaps = m.caps; hud(`Systems: ${m.caps.join(' · ')}`, 4000); } });
  bus.on('bodyDisconnected', () => { brain.suitCaps = null; if (brain.state === 'awake') { hud('Suit disconnected'); emote('neutral', 0); speak('Suit disconnected. Back to phone mode.', { react: true }); } });
  setInterval(tick, 1000);
}
