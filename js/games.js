// Games and tool activities.
import { addr, P } from './persona.js';
import { hud } from './hud.js';
import * as Life from './life.js';
import { bus, sleep, rand, pick, clamp } from './bus.js';
import { mem, bump } from './memory.js';
import { SFX, playMusic } from './sound.js';
import { vision, centerColor } from './vision.js';
import { brain, emote, speak, beep, act, baseline } from './brain.js';
import * as B from './body.js';

let face = null;
export function attachFaceToGames(f) { face = f; }
const kid = () => mem.kidName || 'friend';

// Servo positions for each attachment (degrees). Tune in the parent menu later.
export const TOOL_POSE = {
  claw:     { liftDown: 60, liftUp: 140, open: 40, closed: 110 },
  forklift: { liftDown: 55, liftUp: 120, tipFwd: 150 },
  blade:    { liftDown: 60, liftUp: 110 },
  pen:      { liftDown: 70, liftUp: 100 },
  catapult: { cocked: 30, fire: 150 },
  punch:    { back: 40, hit: 150 },
};

let stopFlag = false;
let gameToken = 0;
bus.on('stopGame', () => { stopFlag = true; gameToken++; });

async function startGame(name, fn) {
  try { Life.diary(`we played ${({ peekaboo: 'peekaboo', freeze: 'freeze dance', colour: 'the colour game', hide: 'hide and seek', guard: 'sentry mode', garbage: 'garbage patrol', bulldozer: 'bulldozer', draw: 'drawing', catapult: 'catapult', boxing: 'boxing' })[name] || name}`); Life.satisfy('play', 0.5); Life.bondUp(3); } catch (e) {}
  if (brain.game) { stopFlag = true; gameToken++; await sleep(300); }
  stopFlag = false;
  const token = ++gameToken;
  brain.game = name;
  bump('games');
  await act(async () => {
    try { await fn(() => stopFlag || gameToken !== token); } catch (e) { console.warn('game', name, e); }
  }, { urgent: true });
  // Only tidy up if a newer game hasn't started in the meantime.
  if (gameToken === token) {
    brain.game = null;
    brain.busy = false;
    face.set(baseline());
  }
}

function waitFor(type, ms) {
  return new Promise((resolve) => {
    const off = bus.on(type, (d) => { off(); clearTimeout(t); resolve(d || true); });
    const t = setTimeout(() => { off(); resolve(null); }, ms);
  });
}

// ---------- Peekaboo ----------
async function peekaboo(stopped) {
  emote('happy', 0);
  await speak('Peekaboo. Cover my eyes when you\'re ready.');
  for (let round = 0; round < 4 && !stopped(); round++) {
    const c = await waitFor('covered', 15000);
    if (!c) { await speak('Hmm. I seem to have lost you.'); break; }
    face.set('curious', 'question');
    beep('curious', 3);
    const u = await waitFor('uncovered', 12000);
    if (!u) break;
    face.set('laugh');
    SFX.giggle();
    await speak(pick(['Peekaboo.', 'There you are.', 'Found you.', 'Visual contact re-established.']), { noBeeps: true });
    B.happyBounce();
    await sleep(800);
  }
  emote('joy', 2000);
  await speak('Most enjoyable.');
}

// ---------- Freeze dance ----------
async function freezeDance(stopped) {
  await speak('Freeze dance. Dance while the music plays, and freeze the instant it stops. I\'ll be watching for movement.');
  let caught = 0;
  for (let round = 0; round < 5 && !stopped(); round++) {
    const stopMusic = playMusic(128);
    face.set('joy', 'music');
    const danceUntil = performance.now() + rand(4000, 9000);
    B.wiggle();
    while (performance.now() < danceUntil && !stopped()) { face.look(rand(-1, 1), rand(-0.4, 0.4)); await sleep(350); }
    stopMusic();
    face.set('focused');
    face.look(0, 0);
    await speak('Freeze!', { noBeeps: true });
    await sleep(600);
    // Watch for movement with the camera.
    let moved = 0;
    for (let i = 0; i < 12; i++) { if (vision.motion > 0.035) moved++; await sleep(150); }
    if (moved > 4) {
      caught++;
      emote('laugh', 1500); SFX.giggle();
      await speak(pick(['Movement detected. I saw that.', 'A wiggle! Caught on camera.', 'Motion sensors say you moved.']));
    } else {
      emote('surprised', 1500); beep('excited', 4);
      await speak(pick(['Zero movement. Remarkable.', 'Perfectly still. Statue-grade.', 'Not a single pixel moved. Impressive.']));
    }
  }
  emote('proud', 2500);
  await speak('Excellent dancing, if I may say so.');
}

// ---------- Colour game ----------
const COLOR_LINES = {
  red: 'Red. Same as a fire truck.', orange: 'Orange. Like a traffic cone.', yellow: 'Yellow. School bus yellow, specifically.',
  green: 'Green. Garbage truck green.', blue: 'Blue. Like a clear sky.', purple: 'Purple. A rather regal choice.', pink: 'Pink.',
  white: 'That reads as white.', black: 'Black. Or very dark.', grey: 'Grey. My personal favourite.', brown: 'Brown. Like tree bark.',
};
async function colourGame(stopped) {
  await speak('Colour analysis ready. Hold something up in front of my camera.');
  for (let round = 0; round < 6 && !stopped(); round++) {
    face.set('focused');
    await sleep(2500);
    const c = centerColor();
    if (!c) break;
    face.set('happy');
    hud(`Colour analysis: ${c}`);
    await speak(COLOR_LINES[c] || `That's ${c}!`, { noBeeps: true });
    if (!mem.favColor) {
      await speak('Next item, please.');
    } else if (c === mem.favColor) {
      emote('love', 1500); await speak('Your favourite colour, I believe.');
    }
    await sleep(1500);
  }
  await speak('Colour analysis complete.');
}

// ---------- Hide and seek ----------
async function hideAndSeek(stopped) {
  await speak(`Hide and seek. You hide, ${kid()}, and I'll begin the search. Counting now.`);
  face.set('asleep');
  for (let i = 1; i <= 10 && !stopped(); i++) { await speak(String(i), { noBeeps: true, rate: 1.1 }); await sleep(300); }
  face.set('focused');
  await speak('Ready or not, search initiated.');
  const end = performance.now() + 60000;
  let found = false;
  while (performance.now() < end && !stopped()) {
    if (vision.face) { found = true; break; }
    face.look(rand(-1, 1), rand(-0.3, 0.3));
    if (B.body.connected) { await B.drive(0.35, -0.35, 350); }
    if (Math.random() < 0.25) beep('curious', 3);
    await sleep(900);
  }
  if (found) {
    emote('laugh', 2500); SFX.tada(); B.happyBounce();
    await speak(`Target located. Found you, ${kid()}.`);
  } else {
    emote('sad', 2500);
    await speak('I concede. You win this round. Come on out.');
  }
}

// ---------- Guard mode ----------
async function guard(stopped) {
  await speak('Sentry mode engaged. I\'ll watch your things.');
  face.set('focused');
  const end = performance.now() + 5 * 60 * 1000;
  while (performance.now() < end && !stopped()) {
    if (vision.motion > 0.05 || vision.face) {
      emote('angry', 2500, 'exclaim');
      SFX.scared();
      B.drive(0.5, 0.5, 250);
      await speak(pick(['Intruder alert. Movement in the protected zone.', 'Halt. Please identify yourself.', 'Those belong to my engineer. Hands off.']));
      await sleep(3000);
      face.set('focused');
    }
    await sleep(300);
  }
}

// ---------- Tool activities (need the robot body) ----------
const needBody = async () => {
  if (B.body.connected) return true;
  emote('sad', 2000);
  await speak('That requires the drive system, and it isn\'t connected right now.');
  return false;
};

// Find a marker by turning slowly, then drive up to it.
async function seek(ids, closeSize = 0.35, timeout = 25000, stopped = () => false) {
  const end = performance.now() + timeout;
  let target = null;
  const off = bus.on('markerTrack', (m) => { if (ids.includes(m.id)) target = { ...m, at: performance.now() }; });
  try {
    while (performance.now() < end && !stopped()) {
      const fresh = target && performance.now() - target.at < 600;
      if (!fresh) {
        face.set('curious');
        await B.drive(0.3, -0.3, 250); await sleep(450);
        continue;
      }
      face.set('focused');
      face.look(target.x, target.y);
      if (target.size >= closeSize || (B.body.distance != null && B.body.distance < 8)) { await B.stop(); return target; }
      const turn = clamp(target.x * 0.4, -0.3, 0.3);
      await B.drive(0.3 + turn, 0.3 - turn, 250);
      await sleep(260);
    }
    return null;
  } finally { off(); B.stop(); }
}

async function garbagePatrol(stopped) {
  if (!(await needBody())) return;
  const tool = B.body.tool || 'claw';
  await speak('Garbage patrol initiated. Scanning for debris.');
  if (tool === 'forklift') {
    const P = TOOL_POSE.forklift;
    await B.servo('lift', P.liftDown, 120);
    const bin = await seek([30], 0.45, 25000, stopped);
    if (!bin) { await speak('I can\'t locate the dumpster.'); return; }
    await B.drive(0.25, 0.25, 600); await sleep(700);
    await B.servo('lift', P.liftUp, 60); await sleep(1200);
    emote('proud', 1500); await speak('Dumpster secured.');
    const zone = await seek([31], 0.4, 25000, stopped);
    if (!zone) { await speak('I can\'t find the dump zone.'); return; }
    await B.servo('lift', P.tipFwd, 60); await sleep(1500);
    emote('joy', 2000); SFX.tada(); await speak('Load delivered.');
    await B.servo('lift', P.liftDown, 60);
    SFX.beepBeep(); await B.drive(-0.35, -0.35, 1500); await sleep(1600);
  } else {
    const P = TOOL_POSE.claw;
    for (let n = 0; n < 3 && !stopped(); n++) {
      await B.servo('act', P.open, 150);
      await B.servo('lift', P.liftDown, 120);
      const cube = await seek([10, 11, 12, 13, 14, 15, 16, 17, 18, 19], 0.4, 25000, stopped);
      if (!cube) { await speak('No debris remaining. Sector clean.'); break; }
      await B.drive(0.2, 0.2, 350); await sleep(400);
      await B.servo('act', P.closed, 120); await sleep(600);
      await B.servo('lift', P.liftUp, 80); await sleep(900);
      emote('joy', 1500); SFX.munch(); await speak(pick(['Collected.', 'Got it.', 'Debris secured.']));
      const bin = await seek([30], 0.45, 20000, stopped);
      if (bin) {
        await B.servo('act', P.open, 150); await sleep(600);
        await speak('Deposited.');
        brain.hunger = Math.max(0, brain.hunger - 0.4);
      } else {
        await B.servo('lift', P.liftDown, 80); await B.servo('act', P.open, 150);
      }
      SFX.beepBeep(); await B.drive(-0.35, -0.35, 800); await sleep(900);
    }
  }
  emote('proud', 2500);
  await speak(`Mission complete. Fine teamwork, ${kid()}.`);
}

async function bulldozer(stopped) {
  if (!(await needBody())) return;
  const P = TOOL_POSE.blade;
  await speak('Construction mode. Clearing the site.');
  for (let i = 0; i < 3 && !stopped(); i++) {
    await B.servo('lift', P.liftDown, 100);
    face.set('focused');
    await B.drive(0.5, 0.5, 1500); await sleep(1600);
    await B.servo('lift', P.liftUp, 100);
    SFX.beepBeep(); await B.drive(-0.4, -0.4, 1200); await sleep(1300);
    await B.drive(0.4, -0.4, 300); await sleep(400);
  }
  emote('proud', 2000); await speak('Site cleared. Construction complete.');
}

async function drawPicture(stopped) {
  if (!(await needBody())) return;
  const P = TOOL_POSE.pen;
  await speak('Pen plotter ready. Please place some paper underneath me.');
  await sleep(3000);
  await B.servo('lift', P.liftDown, 60); await sleep(600);
  face.set('focused');
  const shape = pick(['spiral', 'loops', 'zigzag']);
  if (shape === 'spiral') {
    for (let i = 0; i < 10; i++) { await B.drive(0.5, 0.15 + i * 0.03, 400); await sleep(420); }
  } else if (shape === 'loops') {
    for (let i = 0; i < 4; i++) { await B.drive(0.5, 0.1, 900); await sleep(950); await B.drive(0.4, 0.4, 300); await sleep(320); }
  } else {
    for (let i = 0; i < 6; i++) { await B.drive(0.5, 0.2, 350); await sleep(370); await B.drive(0.2, 0.5, 350); await sleep(370); }
  }
  await B.servo('lift', P.liftUp, 60);
  emote('proud', 2500); SFX.tada();
  await speak(pick(['Drawing complete. I call it: Untitled, Number One.', 'Finished. It\'s modern art. Very modern.', 'Done. Frame-worthy, I think.']));
}

async function catapult(stopped) {
  if (!(await needBody())) return;
  const P = TOOL_POSE.catapult;
  await B.servo('act', P.cocked, 100);
  await speak('Load the catapult, then show me the target.');
  await sleep(4000);
  const target = await seek([32], 0.15, 20000, stopped);
  if (!target) await speak('No target found. Firing straight ahead.');
  await speak('Three, two, one...', { noBeeps: true });
  await B.servo('act', P.fire, 999);
  SFX.surprise();
  await sleep(500);
  emote('joy', 2000); await speak('Launched. Did we hit it?');
  await B.servo('act', P.cocked, 80);
}

async function boxing(stopped) {
  if (!(await needBody())) return;
  const P = TOOL_POSE.punch;
  await speak('Punch test. Set up some cups for me to knock over.');
  await sleep(3000);
  for (let i = 0; i < 4 && !stopped(); i++) {
    face.set('angry');
    await B.drive(0.3, 0.3, 300); await sleep(320);
    await B.servo('act', P.hit, 999); await sleep(250);
    await B.servo('act', P.back, 400);
    beep('excited', 3);
    await B.drive(-0.3, -0.3, 300); await sleep(500);
  }
  emote('proud', 2500); await speak('Test complete. Undefeated.');
}

// ---------- Command routing ----------
const GAMES = {
  peekaboo, freeze: freezeDance, colour: colourGame, hide: hideAndSeek, guard,
  garbage: garbagePatrol, bulldoze: bulldozer, draw: drawPicture, catapult, box: boxing,
};
export function startGames() {
  bus.on('gameCommand', ({ cmd }) => {
    // Tool-specific "play" picks the game for whatever tool is mounted.
    if (cmd === 'play') {
      const map = { claw: 'garbage', forklift: 'garbage', blade: 'bulldoze', pen: 'draw', catapult: 'catapult', punch: 'box' };
      cmd = map[B.body.tool] || pick(['peekaboo', 'freeze', 'colour']);
    }
    if (GAMES[cmd]) startGame(cmd, GAMES[cmd]);
  });
}
export const GAME_NAMES = Object.keys(GAMES);
