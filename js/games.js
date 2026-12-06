// Games and tool activities.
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
  await speak('Let\'s play peekaboo! Cover my eyes!');
  for (let round = 0; round < 4 && !stopped(); round++) {
    const c = await waitFor('covered', 15000);
    if (!c) { await speak('Where did you go?'); break; }
    face.set('curious', 'question');
    beep('curious', 3);
    const u = await waitFor('uncovered', 12000);
    if (!u) break;
    face.set('laugh');
    SFX.giggle();
    await speak(pick(['Peekaboo!', 'There you are!', 'Boo! Hehe!', 'I see you!']), { noBeeps: true });
    B.happyBounce();
    await sleep(800);
  }
  emote('joy', 2000);
  await speak('That was fun!');
}

// ---------- Freeze dance ----------
async function freezeDance(stopped) {
  await speak('Freeze dance! Dance when the music plays, and freeze when it stops!');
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
      await speak(pick(['I saw you wiggle!', 'You moved! Hehe!', 'Gotcha!']));
    } else {
      emote('surprised', 1500); beep('excited', 4);
      await speak(pick(['Wow, like a statue!', 'Perfect freeze!', 'You didn\'t move at all!']));
    }
  }
  emote('proud', 2500);
  await speak('Great dancing!');
}

// ---------- Colour game ----------
const COLOR_LINES = {
  red: 'That\'s red, like a fire truck!', orange: 'Orange! Like my trash cubes!', yellow: 'Yellow, like a school bus!',
  green: 'Green! Like a garbage truck!', blue: 'Blue, like the sky!', purple: 'Purple! Fancy!', pink: 'That\'s pink!',
  white: 'That looks white!', black: 'That\'s black!', grey: 'Grey, like a robot!', brown: 'Brown, like dirt!',
};
async function colourGame(stopped) {
  await speak('Hold something up in front of my eyes and I\'ll tell you what colour it is!');
  for (let round = 0; round < 6 && !stopped(); round++) {
    face.set('focused');
    await sleep(2500);
    const c = centerColor();
    if (!c) break;
    face.set('happy');
    beep('happy', 3);
    await speak(COLOR_LINES[c] || `That's ${c}!`, { noBeeps: true });
    if (!mem.favColor) {
      await speak('Show me another one!');
    } else if (c === mem.favColor) {
      emote('love', 1500); await speak('That\'s your favourite colour!');
    }
    await sleep(1500);
  }
  await speak('I love colours!');
}

// ---------- Hide and seek ----------
async function hideAndSeek(stopped) {
  await speak(`Hide and seek! You hide, ${kid()}, and I'll find you! I'm closing my eyes!`);
  face.set('asleep');
  for (let i = 1; i <= 10 && !stopped(); i++) { await speak(String(i), { noBeeps: true, rate: 1.1 }); await sleep(300); }
  face.set('focused');
  await speak('Ready or not, here I come!');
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
    await speak(`Found you, ${kid()}!`);
  } else {
    emote('sad', 2500);
    await speak('I give up! Come out, come out!');
  }
}

// ---------- Guard mode ----------
async function guard(stopped) {
  await speak('Guard mode! Nobody touches your stuff!');
  face.set('focused');
  const end = performance.now() + 5 * 60 * 1000;
  while (performance.now() < end && !stopped()) {
    if (vision.motion > 0.05 || vision.face) {
      emote('angry', 2500, 'exclaim');
      SFX.scared();
      B.drive(0.5, 0.5, 250);
      await speak(pick(['Intruder alert! Intruder alert!', 'Halt! Who goes there?', 'Hands off!']));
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
  await speak('I need my wheels for that one! My body isn\'t connected.');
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
  await speak('Garbage patrol! Beep beep! Let\'s find some trash!');
  if (tool === 'forklift') {
    const P = TOOL_POSE.forklift;
    await B.servo('lift', P.liftDown, 120);
    const bin = await seek([30], 0.45, 25000, stopped);
    if (!bin) { await speak('I can\'t find the dumpster.'); return; }
    await B.drive(0.25, 0.25, 600); await sleep(700);
    await B.servo('lift', P.liftUp, 60); await sleep(1200);
    emote('proud', 1500); await speak('Got the dumpster!');
    const zone = await seek([31], 0.4, 25000, stopped);
    if (!zone) { await speak('Where is the dump?'); return; }
    await B.servo('lift', P.tipFwd, 60); await sleep(1500);
    emote('joy', 2000); SFX.tada(); await speak('Dumped it! Yay!');
    await B.servo('lift', P.liftDown, 60);
    SFX.beepBeep(); await B.drive(-0.35, -0.35, 1500); await sleep(1600);
  } else {
    const P = TOOL_POSE.claw;
    for (let n = 0; n < 3 && !stopped(); n++) {
      await B.servo('act', P.open, 150);
      await B.servo('lift', P.liftDown, 120);
      const cube = await seek([10, 11, 12, 13, 14, 15, 16, 17, 18, 19], 0.4, 25000, stopped);
      if (!cube) { await speak('No more trash! The street is clean!'); break; }
      await B.drive(0.2, 0.2, 350); await sleep(400);
      await B.servo('act', P.closed, 120); await sleep(600);
      await B.servo('lift', P.liftUp, 80); await sleep(900);
      emote('joy', 1500); SFX.munch(); await speak(pick(['Got one!', 'Yoink!', 'Trash collected!']));
      const bin = await seek([30], 0.45, 20000, stopped);
      if (bin) {
        await B.servo('act', P.open, 150); await sleep(600);
        await speak('In the dumpster!');
        brain.hunger = Math.max(0, brain.hunger - 0.4);
      } else {
        await B.servo('lift', P.liftDown, 80); await B.servo('act', P.open, 150);
      }
      SFX.beepBeep(); await B.drive(-0.35, -0.35, 800); await sleep(900);
    }
  }
  emote('proud', 2500);
  await speak(`Good job, team! ${kid()}, we make a great garbage crew!`);
}

async function bulldozer(stopped) {
  if (!(await needBody())) return;
  const P = TOOL_POSE.blade;
  await speak('Bulldozer mode! Vroom vroom!');
  for (let i = 0; i < 3 && !stopped(); i++) {
    await B.servo('lift', P.liftDown, 100);
    face.set('focused');
    await B.drive(0.5, 0.5, 1500); await sleep(1600);
    await B.servo('lift', P.liftUp, 100);
    SFX.beepBeep(); await B.drive(-0.4, -0.4, 1200); await sleep(1300);
    await B.drive(0.4, -0.4, 300); await sleep(400);
  }
  emote('proud', 2000); await speak('Construction complete!');
}

async function drawPicture(stopped) {
  if (!(await needBody())) return;
  const P = TOOL_POSE.pen;
  await speak('I\'m going to draw you a picture! Put some paper under me!');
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
  await speak(pick(['Ta-da! It\'s a masterpiece!', 'It\'s a picture of you! Kind of!', 'I call it: robot art!']));
}

async function catapult(stopped) {
  if (!(await needBody())) return;
  const P = TOOL_POSE.catapult;
  await B.servo('act', P.cocked, 100);
  await speak('Load my catapult! Then show me the target!');
  await sleep(4000);
  const target = await seek([32], 0.15, 20000, stopped);
  if (!target) await speak('I\'ll just fire straight ahead!');
  await speak('Three, two, one...', { noBeeps: true });
  await B.servo('act', P.fire, 999);
  SFX.surprise();
  await sleep(500);
  emote('joy', 2000); await speak('Fire! Did I hit it?');
  await B.servo('act', P.cocked, 80);
}

async function boxing(stopped) {
  if (!(await needBody())) return;
  const P = TOOL_POSE.punch;
  await speak('Boxing time! Set up some cups for me to knock over!');
  await sleep(3000);
  for (let i = 0; i < 4 && !stopped(); i++) {
    face.set('angry');
    await B.drive(0.3, 0.3, 300); await sleep(320);
    await B.servo('act', P.hit, 999); await sleep(250);
    await B.servo('act', P.back, 400);
    beep('excited', 3);
    await B.drive(-0.3, -0.3, 300); await sleep(500);
  }
  emote('proud', 2500); await speak('I am the champion!');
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
