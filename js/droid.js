// Droid mode: Lumi as a little creature-droid. It doesn't hold conversations. It reacts to
// everything (faces, touches, claps, being picked up), gets up to silly antics on its own,
// speaks Lumi-speak with a few real words, and plays games picked from big picture buttons
// or a handful of voice words. Everything it does, it really does: no pretend abilities.
import { bus, sleep, rand, pick, clamp } from './bus.js';
import { mem, save, bump } from './memory.js';
import { vision } from './vision.js';
import { isBedtime } from './senses.js';
import { playMusic } from './sound.js';
import * as B from './body.js';
import { turntable, turnPulse, spinTurn, stopTurn, wobble } from './turntable.js';
import { babble, sounds, word, kid, chatter, play, attachBabbleFace } from './babble.js';
import { COSTUMES, compile } from './costumes.js';
import { show as showHolo, hide as hideHolo } from './holo-talk.js';
import { COLOURS } from './customize.js';
import { hud } from './hud.js';

let face = null;
export const D = {
  awake: false, asleep: false, bedtime: false,
  game: null, gameId: 0,
  lastInteract: Date.now(), lastSeen: 0, lastGreet: 0,
  nextAntic: Date.now() + 20000, antic: false,
};
let stopMusic = null;

// ---------- small helpers ----------
const now = () => Date.now();
const interacted = () => { D.lastInteract = now(); };
const alive = (id) => D.gameId === id && D.game;
const wheelsOK = () => B.body.connected && mem.settings.droidWheels !== false;
const faceVisible = () => !!vision.face;
function mood(m, overlay) { face?.set(m, overlay); }

// Wheels: always slow, short, and never forward toward something close. The car itself also
// stops at table edges and if the phone goes quiet.
async function scoot(l, r, ms) {
  if (!wheelsOK()) return false;
  const fwd = l + r > 0.1;
  if (fwd && B.body.distance != null && B.body.distance > 0 && B.body.distance < 30) return false;
  const k = clamp(mem.settings.droidSpeed ?? 0.6, 0.3, 1);
  ms = Math.round(ms);
  B.drive(l * k, r * k, ms);
  await sleep(ms + 60);
  return true;
}
// Turning: the quiet turntable if it's there, otherwise a little wheel spin.
async function turn(dir, ms = 300) {
  if (turntable.connected) { await turnPulse(dir, ms); return true; }
  return scoot(0.6 * dir, -0.6 * dir, ms);
}
function stopMoving() {
  try { B.stop(); } catch (e) {}
  if (turntable.connected) stopTurn(true).catch(() => {});
}

export function stopEverything() {
  D.gameId++; D.game = null; D.antic = false;
  stopMoving();
  if (stopMusic) { stopMusic(); stopMusic = null; }
  face?.endAct(); face?.setTalking(false);
  try { speechSynthesis.cancel(); } catch (e) {}
  hideHolo();
  if (!D.asleep) mood('neutral');
  bus.emit('droidGame', { game: null });
}

// ---------- waking and sleeping ----------
export async function wake({ quiet = false } = {}) {
  D.awake = true; D.asleep = false; interacted();
  face.assemble(); face.setDim(1); face.autoGaze = true;
  mood('happy');
  if (!quiet) {
    sounds.yawn(); await sleep(1100);
    face.act('bounce', 1.2); sounds.trill(); await sleep(500);
    await chatter('excited', 4);
    if (mem.kidName && Math.random() < 0.7) await word(`Hi ${kid()}!`);
  }
  D.nextAntic = now() + rand(20000, 35000);
}
export async function goToSleep({ bedtime = false } = {}) {
  stopEverything();
  D.asleep = true; D.bedtime = bedtime;
  mood('sleepy'); sounds.yawn(); await sleep(1000);
  if (bedtime) await word('Night night.');
  mood('asleep'); face.setDim(bedtime ? 0.3 : 0.5);
  stopMoving();
}

// ---------- reactions ----------
let lastTurn = 0, tapTimes = [];
function onFaceTrack(f) {
  D.lastSeen = now();
  if (D.asleep || !f) return;
  face.look(f.x, f.y);
  // Keep him in view: little turntable nudges (wheels stay still unless the parent turned that on).
  const t = now();
  if (Math.abs(f.x) > 0.4 && t - lastTurn > 1300 && !D.antic && (!D.game || D.game === 'peekaboo' || D.game === 'dance')) {
    lastTurn = t;
    if (turntable.connected) turnPulse(f.x * 0.8).catch(() => {});
    else if (wheelsOK() && mem.settings.wheelsFollow) B.turnToward(f.x);
  }
}
async function onFaceAppeared() {
  const away = now() - D.lastSeen;
  D.lastSeen = now();
  if (D.asleep || D.game || D.antic) return;
  if (away > 90000 && now() - D.lastGreet > 120000) {
    D.lastGreet = now(); interacted();
    mood('joy'); face.act('bounce', 1.2); sounds.whee(); await sleep(700);
    await chatter('excited', 4);
    if (mem.kidName && Math.random() < 0.6) await word(pick([`${kid()}!`, `Hi ${kid()}!`, `Yay, ${kid()}!`]));
    if (turntable.connected) wobble(2).catch(() => {});
    mood('happy');
  } else if (Math.random() < 0.3) { sounds.boop(); }
}

async function onTap({ x, y }) {
  interacted();
  const px = (x + 1) / 2 * innerWidth, py = (y + 1) / 2 * innerHeight;
  if (D.game && gameTap) { gameTap(px, py); return; }
  if (D.asleep) {
    if (D.bedtime && isBedtime(mem.settings)) {   // at bedtime: a sleepy peek, then back to sleep
      mood('sleepy'); sounds.yawn(); await sleep(1500); mood('asleep'); return;
    }
    await wake(); return;
  }
  if (!face.hit(px, py)) { bus.emit('droidTray', { open: true }); return; }
  // Poked Lumi.
  tapTimes = tapTimes.filter((t) => now() - t < 2500); tapTimes.push(now());
  if (tapTimes.length >= 5) { tapTimes = []; await dizzy(); return; }
  if (D.antic) return;
  mood(pick(['laugh', 'joy', 'surprised']));
  pick([sounds.giggle, sounds.giggle, sounds.boing, sounds.pop, sounds.laugh])();
  await sleep(700); if (!D.game) mood('happy');
}
async function dizzy() {
  D.antic = true; mood('dizzy'); sounds.whoa(); face.act('tail', 1.4);
  await sleep(1500); face.act('shiver', 0.8); await chatter('scared', 3);
  mood('laugh'); await play('giggle'); mood('happy'); D.antic = false;
}
async function onPet() {
  interacted();
  if (D.asleep || D.game) return;
  mood('love', 'hearts'); sounds.purr(); await sleep(1500); mood('happy');
}

// ---------- antics (what it does on its own) ----------
const ANTICS = {
  async sneeze() { mood('surprised'); await chatter('curious', 2); face.act('shiver', 0.6); await sleep(500); face.act('bounce', 0.6); await play('sneeze'); mood('laugh'); await play('giggle'); },
  async tailChase() {
    mood('joy'); sounds.whee(); face.act('tail', 3);
    if (turntable.connected) { await spinTurn(1); await sleep(2600); await stopTurn(); }
    else await sleep(2800);
    mood('dizzy'); await play('whoa'); face.act('shiver', 0.8); await sleep(800);
  },
  async zoomies() {
    mood('joy'); face.act('zoom', 3.2); sounds.zoom(); await sleep(900); sounds.whee();
    if (!(await scoot(0.6, 0.6, 350))) await sleep(350);
    await scoot(-0.6, -0.6, 350);
    await sleep(1400); mood('happy'); await chatter('excited', 3);
  },
  async hiccups() {
    mood('surprised');
    for (let i = 0; i < 4; i++) { sounds.hiccup(); face.act('bounce', 0.25); await sleep(rand(700, 1300)); }
    mood('laugh'); await play('giggle');
  },
  async nap() {
    mood('sleepy'); await play('yawn'); mood('asleep'); face.setDim(0.6);
    for (let i = 0; i < 3; i++) { if (faceVisible() && i > 0) break; await play('snore'); await sleep(600); }
    face.setDim(1); mood('surprised'); sounds.gasp(); face.act('bounce', 0.5); await sleep(500);
    await turn(-1, 200); await turn(1, 200);
    mood('happy'); await chatter('curious', 3);
  },
  async sing() { mood('happy', 'music'); await play('sing'); if (Math.random() < 0.5) await play('sing'); mood('happy'); },
  async faint() {
    mood('scared'); await chatter('scared', 4); mood('dizzy');
    face.act('faint', 3.2, { dir: pick([1, -1]) }); await sleep(500); await play('thud'); await sleep(2300);
    face.act('bounce', 0.6); await play('boing'); mood('laugh'); await play('giggle');
  },
  async raspberry() { if (!faceVisible()) return ANTICS.sing(); mood('wink'); face.act('close', 1.4); await play('raspberry'); mood('laugh'); await play('laugh'); },
  async lookAround() {
    mood('curious', 'question');
    await turn(-1, 350); await sleep(500); await chatter('curious', 2);
    await turn(1, 700); await sleep(500); await turn(-1, 350);
    mood('happy');
  },
  async peekEdge() {
    face.act('hide', 1.6); sounds.zoom(); await sleep(1600);
    face.act('peek', 1.8, { side: pick([1, -1]) }); await play('giggle'); await sleep(900);
    face.endAct(); await play('boing'); mood('happy');
  },
  async wiggle() { mood('joy'); face.act('bounce', 1.6); sounds.trill(); if (turntable.connected) await wobble(3); else await sleep(1200); mood('happy'); },
  async scoot() { if (!wheelsOK()) return ANTICS.wiggle(); mood('joy'); sounds.whee(); await scoot(0.55, 0.55, 450); await sleep(300); await scoot(-0.55, -0.55, 450); await chatter('happy', 3); },
  async bored() { mood('bored'); await chatter('grumpy', 4); await sleep(600); if (mem.kidName) await word(`${kid()}?`); mood('curious', 'question'); await sleep(1500); },
};
const ANTIC_WEIGHTS = [['sneeze', 2], ['tailChase', 2], ['zoomies', 2], ['hiccups', 1], ['nap', 1], ['sing', 2], ['faint', 1], ['raspberry', 1], ['lookAround', 2], ['peekEdge', 2], ['wiggle', 2], ['scoot', 1]];
function pickAntic() {
  if (now() - D.lastInteract > 5 * 60000 && Math.random() < 0.4) return 'bored';
  const total = ANTIC_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [k, w] of ANTIC_WEIGHTS) { r -= w; if (r <= 0) return k; }
  return 'sing';
}
export async function doAntic(name = pickAntic()) {
  if (D.antic || D.game || D.asleep) return;
  D.antic = true;
  try { await ANTICS[name](); } catch (e) { console.warn('antic', name, e); }
  D.antic = false;
  if (!D.game && !D.asleep) mood('happy');
}

// Every second: time for an antic? time for bed? been alone too long?
function tick() {
  if (!D.awake || D.game) return;
  const t = now();
  const alone = t - Math.max(D.lastSeen, D.lastInteract);
  if (!D.asleep) {
    // Bedtime: settle down once nobody's played for a couple of minutes.
    if (isBedtime(mem.settings) && t - D.lastInteract > 120000 && !D.antic) { goToSleep({ bedtime: true }); return; }
    // All alone for ages: doze off (any face, touch or word wakes it).
    if (alone > 10 * 60000 && !D.antic) { goToSleep(); return; }
    if (t > D.nextAntic && !D.antic) {
      doAntic();
      // Antics now and then; less often when nobody's around.
      const lonely = alone > 3 * 60000;
      D.nextAntic = t + (lonely ? rand(60000, 120000) : rand(18000, 45000));
    }
  } else if (!D.bedtime && faceVisible() && t - D.lastSeen < 1500 && alone < 2000) {
    wake();   // napping (not bedtime) and he shows up
  }
}

// ---------- games ----------
let gameTap = null;
function startGame(name) {
  stopEverything();
  if (D.asleep) { D.asleep = false; face.setDim(1); }
  D.awake = true; D.game = name; interacted(); bump('games');
  bus.emit('droidGame', { game: name });
  return D.gameId;
}
function endGame(id) {
  if (D.gameId !== id) return;
  D.game = null; gameTap = null; face.endAct(); stopMoving();
  if (stopMusic) { stopMusic(); stopMusic = null; }
  mood('happy'); interacted();
  D.nextAntic = now() + rand(25000, 40000);
  bus.emit('droidGame', { game: null, ended: true });
}
const needCamera = async () => { if (vision.faceReady) return true; mood('sad'); await chatter('sad', 3); hud('This game needs the camera', 3000); return false; };

async function celebrate(text) {
  mood('joy', 'hearts'); face.act('bounce', 1.6); sounds.tada();
  if (turntable.connected) wobble(3).catch(() => {});
  await sleep(500);
  if (text) await word(text);
  await play('laugh');
}

// Hide and seek, he hides: Lumi counts with its eyes shut, then searches the room with the
// camera (turning on the turntable, rolling a little if the wheels are on).
export async function hideAndSeek() {
  const id = startGame('hideseek');
  if (!(await needCamera())) return endGame(id);
  await word(`You hide, ${kid()}! I'll count!`);
  if (!alive(id)) return;
  face.act('away', 30);
  for (let i = 1; i <= 10 && alive(id); i++) { sounds.count(i); await word(String(i), { rate: 1.3 }); await sleep(250); }
  if (!alive(id)) return;
  face.endAct();
  await word('Ready or not, here I come!');
  mood('curious', 'question');
  const t0 = now(); let dir = 1, step = 0, sadSaid = false;
  // Don't "find" him the instant it opens its eyes if he's still standing right there: give him a moment.
  await sleep(1200);
  while (alive(id)) {
    if (vision.face && vision.faceSince && now() - vision.faceSince > 400) {
      stopMoving();
      mood('surprised', 'exclaim'); face.act('close', 1.2); sounds.gasp(); await sleep(500);
      await celebrate(`Found you, ${kid()}!`);
      return endGame(id);
    }
    const t = now() - t0;
    if (t > 75000 && !sadSaid) { sadSaid = true; mood('sad'); await word(`Where are you, ${kid()}?`); mood('curious', 'question'); }
    if (t > 150000) { mood('happy'); await word('You win! You\'re the best hider!'); sounds.tada(); return endGame(id); }
    step++;
    // Look around in steps: a turn, a pause to let the camera look, sometimes a little roll.
    if (step % 5 === 0 && wheelsOK() && (B.body.distance == null || B.body.distance > 60)) await scoot(0.55, 0.55, 500);
    else { await turn(dir, 450); if (step % 6 === 0) dir = -dir; }
    if (Math.random() < 0.3) babble('curious', 2);
    await sleep(900);
  }
}

// Find Lumi: Lumi hides off the edge of the screen and peeks out; tap it while it's peeking.
export async function findLumi() {
  const id = startGame('findlumi');
  await word(`My turn to hide! Tap me when you see me!`);
  let found = 0, peeking = false, side = 1;
  // Easy for little hands: a tap anywhere on the side Lumi is peeking from counts.
  gameTap = async (px, py) => {
    if (peeking && (face.hit(px, py) || (side > 0 ? px > innerWidth * 0.6 : px < innerWidth * 0.4))) {
      peeking = false; found++;
      face.act('bounce', 0.8); mood('laugh'); sounds.boing();
    } else { sounds.giggle(); }
  };
  while (alive(id) && found < 3) {
    face.act('hide', 60); mood('happy'); sounds.zoom();
    await sleep(rand(2500, 5000)); if (!alive(id)) return;
    side = pick([1, -1]);
    peeking = true; face.act('peek', 2.6, { side, y: rand(0.25, 0.55) }); sounds.giggle();
    const before = found;
    for (let i = 0; i < 26 && alive(id) && found === before; i++) await sleep(100);
    peeking = false;
    if (found > before) { await chatter('excited', 3); if (found < 3) await word('Again!'); }
  }
  if (!alive(id)) return;
  face.endAct(); await celebrate('You found me! You win!');
  endGame(id);
}

// Red light, green light: on green Lumi turns away and sings; on red it turns back and watches
// for movement with the camera. Tap Lumi to win.
export async function redLight() {
  const id = startGame('redlight');
  if (!(await needCamera())) return endGame(id);
  let won = false;
  gameTap = () => { won = true; };
  await word('Red light, green light! Sneak up and touch me to win!');
  const t0 = now();
  while (alive(id) && !won && now() - t0 < 180000) {
    // Green light.
    face.act('away', 30); mood('happy', 'music');
    await word('Green light!');
    sounds.sing();
    const green = rand(2500, 5500), g0 = now();
    while (alive(id) && !won && now() - g0 < green) await sleep(100);
    if (!alive(id) || won) break;
    // Red light: turn round, settle, then watch.
    face.endAct(); mood('surprised', 'exclaim');
    await word('Red light!');
    await sleep(500);
    let base = 0; for (let i = 0; i < 4; i++) { base += vision.motion; await sleep(100); } base /= 4;
    const sens = clamp(mem.settings.redLightSense ?? 1, 0.4, 2.5);
    const limit = Math.max(0.015, base * 2.5) / sens;
    mood('focused');
    let caught = false; const r0 = now(), red = rand(2500, 4000);
    while (alive(id) && !won && now() - r0 < red) {
      if (vision.motion > limit) { caught = true; break; }
      await sleep(100);
    }
    if (!alive(id) || won) break;
    if (caught) { mood('laugh'); await play('giggle'); await word('I saw you move! Go back to the start!'); await sleep(2500); }
    else { mood('happy'); await chatter('happy', 2); }
  }
  if (!alive(id)) return;
  gameTap = null;
  if (won) {
    mood('dizzy'); face.act('faint', 2.5); await play('thud');
    await sleep(1500); face.endAct(); await celebrate(`You got me! You win, ${kid()}!`);
  } else { await word('Phew! That was fun!'); }
  endGame(id);
}

// Chase me: with the wheels, the car scoots around and he catches it by touching the screen.
// Without the wheels, Lumi darts around the screen and he taps it three times.
export async function chase() {
  const id = startGame('chase');
  let caught = 0;
  const onScreen = !wheelsOK();
  gameTap = (px, py) => {
    if (!onScreen) { caught = 3; stopMoving(); return; }
    if (face.hit(px, py)) { caught++; sounds.boing(); mood('surprised'); } else sounds.giggle();
  };
  await word('Catch me if you can!');
  sounds.zoom();
  const t0 = now();
  while (alive(id) && caught < 3 && now() - t0 < 60000) {
    mood('joy');
    if (onScreen) {
      face.act('at', 0.9, { x: rand(0.15, 0.85), y: rand(0.25, 0.75), s: 900, k: 6 });
      if (Math.random() < 0.35) sounds.giggle();
      await sleep(rand(600, 1000));
    } else {
      face.act('zoom', 2);
      const ok = await scoot(0.7, 0.7, rand(500, 900));
      if (!alive(id) || caught) break;
      if (!ok) await scoot(-0.5, -0.5, 400);   // something in the way: back up
      await scoot(pick([0.7, -0.7]), 0, rand(300, 600));
      if (!alive(id) || caught) break;
      pick([sounds.giggle, sounds.raspberry, sounds.whee])();
      await sleep(rand(600, 1200));
    }
  }
  if (!alive(id)) return;
  stopMoving(); gameTap = null;
  if (caught >= 3) {
    mood('dizzy'); face.act('faint', 2.6); await play('thud'); await sleep(1600);
    face.endAct(); await celebrate('You caught me!');
  } else { mood('laugh'); await word('Too fast for you! Hehe!'); }
  endGame(id);
}

// Peekaboo: he hides his face (or covers the camera) and pops back out. Lumi also does its own.
export async function peekaboo() {
  const id = startGame('peekaboo');
  if (!(await needCamera())) return endGame(id);
  await word('Peekaboo! Hide your face!');
  let gone = false, goneAt = 0, rounds = 0, lastOwn = now();
  const t0 = now();
  while (alive(id) && now() - t0 < 90000 && rounds < 8) {
    const hidden = !vision.face || vision.covered;
    if (hidden && !gone) { gone = true; goneAt = now(); mood('curious', 'question'); babble('curious', 2); }
    else if (!hidden && gone) {
      gone = false;
      if (now() - goneAt > 700) {
        rounds++; mood('laugh'); face.act('bounce', 0.8);
        await word('Peekaboo!'); await play(pick(['giggle', 'laugh']));
        lastOwn = now();
      }
    } else if (!hidden && now() - lastOwn > 7000) {
      // He's just watching: Lumi takes a turn hiding.
      lastOwn = now();
      face.act('hide', 1.8); await sleep(1800); if (!alive(id)) return;
      face.act('close', 1.2); await word('Peekaboo!'); await play('giggle'); rounds++;
    }
    await sleep(120);
  }
  if (!alive(id)) return;
  mood('happy'); await chatter('happy', 3);
  endGame(id);
}

// Dance party: music, bouncing, turntable wiggles, and a little wheel shimmy if the wheels are on.
export async function danceParty(seconds = 30) {
  const id = startGame('dance');
  stopMusic = playMusic(126);
  const moves = ['bounce', 'zoom', 'tail', 'bounce', 'close'];
  const t0 = now(); let i = 0;
  while (alive(id) && now() - t0 < seconds * 1000) {
    const m = moves[i++ % moves.length];
    mood(pick(['joy', 'happy', 'laugh']), 'music'); face.act(m, 1.9);
    if (turntable.connected) wobble(2).catch(() => {});
    else if (wheelsOK() && i % 2) { await scoot(0.5, -0.5, 250); await scoot(-0.5, 0.5, 250); }
    if (Math.random() < 0.4) sounds.whee();
    await sleep(1900);
  }
  if (!alive(id)) return;
  if (stopMusic) { stopMusic(); stopMusic = null; }
  await celebrate();
  endGame(id);
}

// Freeze dance: dance while the music plays; when it stops, freeze! Lumi watches with the camera.
export async function freezeDance() {
  const id = startGame('freeze');
  if (!(await needCamera())) return endGame(id);
  await word('Freeze dance! Dance when the music plays, freeze when it stops!');
  for (let round = 0; round < 5 && alive(id); round++) {
    stopMusic = playMusic(132);
    const t0 = now(), len = rand(5000, 10000);
    while (alive(id) && now() - t0 < len) { mood('joy', 'music'); face.act(pick(['bounce', 'zoom']), 1.5); await sleep(1500); }
    if (!alive(id)) return;
    stopMusic(); stopMusic = null; face.endAct(); mood('surprised', 'exclaim');
    await word('Freeze!');
    await sleep(600);
    let base = 0; for (let i = 0; i < 4; i++) { base += vision.motion; await sleep(100); } base /= 4;
    const limit = Math.max(0.015, base * 2.5) / clamp(mem.settings.redLightSense ?? 1, 0.4, 2.5);
    mood('focused'); let moved = false; const f0 = now();
    while (alive(id) && now() - f0 < 3000) { if (vision.motion > limit) { moved = true; break; } await sleep(100); }
    if (!alive(id)) return;
    if (moved) { mood('laugh'); await play('giggle'); await word('You moved! Hehe!'); }
    else { mood('proud'); await word('Great freezing!'); sounds.ding(); }
    await sleep(500);
  }
  if (!alive(id)) return;
  await celebrate('That was so fun!');
  endGame(id);
}

// ---------- things he picks from the buttons ----------
export async function wearCostume(id) {
  interacted();
  if (!id) { face.setCostume(null); mem.costume = null; save(); sounds.pop(); await chatter('happy', 2); return; }
  if (!COSTUMES[id]) return;
  face.setCostume(compile(id)); mem.costume = { id, colour: null, by: 'kid', on: new Date().toDateString() }; save();
  mood('joy'); face.act('bounce', 0.8); sounds.tada(); await sleep(600); await chatter('excited', 3); mood('happy');
}
export async function setColour(name) {
  interacted();
  const c = COLOURS[name]; if (!c) return;
  face.dissolve(); sounds.zoom(); await sleep(450);
  if (c === 'rainbow') face.setRainbow(true); else { face.setRainbow(false); face.setColour(c); mem.settings.faceColour = c; }
  mem.settings.rainbow = c === 'rainbow'; save();
  face.assemble(); mood('joy'); await sleep(500); sounds.whee(); await chatter('excited', 3); mood('happy');
}
export async function hologram(modelId) {
  interacted();
  if (showHolo({ base: { kind: 'model', id: modelId } }, { seconds: 20 })) { mood('curious'); sounds.trill(); await sleep(800); await chatter('excited', 3); mood('happy'); }
}

// ---------- voice words ----------
async function onKeyword({ meaning }) {
  interacted();
  hud(`Heard: ${meaning === 'name' ? (mem.robotName || 'Lumi') : meaning}`, 1500);
  if (meaning === 'stop') { stopEverything(); mood('surprised'); sounds.boop(); await sleep(400); mood('happy'); return; }
  if (meaning === 'sleep') { goToSleep({ bedtime: isBedtime(mem.settings) }); return; }
  if (meaning === 'wake') { if (D.asleep) await wake(); else { sounds.trill(); await chatter('happy', 2); } return; }
  if (D.asleep) { if (meaning === 'name') await wake(); return; }
  if (meaning === 'name') {
    if (D.game) return;
    mood('curious'); face.act('bounce', 0.6); sounds.trill(); await sleep(300);
    await chatter(pick(['happy', 'curious', 'excited']), 3); bus.emit('droidTray', { open: true }); return;
  }
  if (meaning === 'hideseek') return hideAndSeek();
  if (meaning === 'dance') return danceParty();
  if (meaning === 'peekaboo') return peekaboo();
  if (meaning === 'come') return comeHere();
}
// Come here: turn toward his face and roll up to him (stops about an arm's length away).
async function comeHere() {
  if (D.game) return;
  D.antic = true;
  mood('joy'); sounds.whee();
  if (!wheelsOK()) { face.act('close', 1.6); await chatter('excited', 3); D.antic = false; return; }
  const t0 = now();
  while (now() - t0 < 4000) {
    if (vision.face && Math.abs(vision.face.x) > 0.3) { await B.turnToward(vision.face.x); await sleep(200); continue; }
    if (B.body.distance != null && B.body.distance > 0 && B.body.distance < 40) break;
    if (!(await scoot(0.55, 0.55, 350))) break;
  }
  stopMoving(); await chatter('happy', 3); D.antic = false;
}

// ---------- start ----------
export function startDroid(f) {
  face = f; attachBabbleFace(f);
  bus.on('faceTrack', onFaceTrack);
  bus.on('faceAppeared', onFaceAppeared);
  bus.on('tap', onTap);
  bus.on('pet', onPet);
  bus.on('keyword', onKeyword);
  bus.on('covered', () => { if (D.asleep || D.game) return; interacted(); mood('surprised'); sounds.gasp(); });
  bus.on('uncovered', async () => { if (D.asleep || D.game) return; mood('laugh'); await play('giggle'); mood('happy'); });
  bus.on('shaken', () => { if (!D.asleep && !D.game) dizzy(); });
  bus.on('pickedUp', async () => { if (D.asleep || D.game) return; interacted(); mood('joy'); await play('whee'); mood('happy'); });
  bus.on('tipped', async () => { if (D.asleep) return; mood('scared'); await play('uhoh'); });
  bus.on('upright', () => { if (!D.asleep && !D.game) mood('happy'); });
  let lastStartle = 0;
  bus.on('clap', async () => {
    if (D.game === 'dance' || D.game === 'freeze' || D.antic) return;
    if (D.asleep && !D.bedtime) return wake();
    if (D.asleep || now() - lastStartle < 4000) return;
    lastStartle = now(); interacted();
    mood('surprised', 'exclaim'); face.act('shiver', 0.5); sounds.gasp(); await sleep(700); mood('curious'); await chatter('curious', 2); mood('happy');
  });
  // The car stopped at a table edge (its floor sensors saw nothing under it).
  bus.on('edge', async () => {
    stopMoving(); mood('scared'); face.act('shiver', 1); await play('whoa'); await chatter('scared', 3); if (!D.game) mood('happy');
  });
  setInterval(tick, 1000);
}
