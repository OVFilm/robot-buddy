// Scrappy's brain: where he is (creature off the car, or docked on it), one activity at a time
// (the arbiter), and what he does in each body. Rules that hold everywhere:
//  - a safety stop always wins; whatever Kaleb asks for beats what Scrappy was doing on his own
//  - he never acts out something this body can't do: a key for that gets a curious "boop?"
//  - the remote's arrows only drive while the phone is docked (otherwise they're locked)
import { bus, log, sleep, rand, pick, settings, saveSettings } from './util.js';
import { SFX, chatter, music } from './voice.js';
import { car, send, stop, driveFor, servo, toolAngle, lockArrows, setMode } from './car.js';
import { tt, spin, stopSpin, faceForward, setForward, glance } from './turntable.js';
import { motion, atDockAngle } from './motion.js';
import { cam, startCamera, stopCamera, seesFace } from './camera.js';
import { mind, tickMind, feed, feel, restingExpression, wants, moodForChatter } from './mind.js';

export const state = { place: 'creature', asleep: false, activity: null, started: false, bladeUp: false };
let eyes = null;

// ---------------- The arbiter ----------------
// Priorities: 100 safety, 60 reactions, 40 Kaleb's requests, 10 Scrappy's own ideas.
class Cancelled extends Error {}
let current = null;   // { name, prio, token }
export async function run(name, prio, fn) {
  if (current && current.prio > prio) { if (prio >= 40) busy(); return false; }
  if (current) current.token.cancelled = true;
  const token = { cancelled: false };
  const me = { name, prio, token };
  current = me; state.activity = name; bus.emit('activity', name);
  const ctx = {
    get cancelled() { return token.cancelled; },
    wait: async (ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (token.cancelled) throw new Cancelled(); await sleep(Math.min(50, end - Date.now())); } },
    check: () => { if (token.cancelled) throw new Cancelled(); },
  };
  try { await fn(ctx); } catch (e) { if (!(e instanceof Cancelled)) log(name + ' failed: ' + e.message); }
  finally {
    if (current === me) { current = null; state.activity = null; bus.emit('activity', null); settle(); }
  }
  return true;
}
export const idle = () => !current;
function busy() { eyes.act('shiver', 0.25); SFX.busy(); }

// Talk: droid babble with the eyes "talking".
async function say(mood = moodForChatter(), n = 0) { const ms = chatter(mood, n); eyes.setTalking(true); await sleep(ms); eyes.setTalking(false); }
// Rest the face on the current mood.
export function settle() {
  if (state.asleep) { eyes.set('asleep'); return; }
  const r = restingExpression();
  eyes.set(state.place === 'docked' && r === 'neutral' ? 'focused' : r);
  eyes.autoGaze = state.place !== 'docked';
}
function notThisBody(what) {
  log('not available here: ' + what);
  return run('no', 40, async (c) => { eyes.set('curious', 'question'); SFX.question(); eyes.look(-0.6, 0); await c.wait(300); eyes.look(0.6, 0); await c.wait(300); eyes.look(0, 0); await c.wait(400); });
}

// ---------------- Where am I? ----------------
let undockSince = 0, carDownSince = 0;
function placeStep() {
  if (!state.started) return;
  const docked = state.place === 'docked';
  if (!car.up) carDownSince ||= Date.now(); else carDownSince = 0;
  if (!docked) {
    if (car.up && atDockAngle() && motion.stillFor > 1.5) climbIn();
  } else {
    if (!atDockAngle()) undockSince ||= Date.now(); else undockSince = 0;
    if ((undockSince && Date.now() - undockSince > 800) || (carDownSince && Date.now() - carDownSince > 4000)) climbOut();
  }
}
function climbIn() {
  state.place = 'docked'; undockSince = 0; log('docked on the car: work mode (' + settings.tool + ')');
  bus.emit('place', 'docked');
  setForward();               // the turntable always ends a move facing forward, so this is forward
  lockArrows(false);
  stopCamera();               // docked, the camera only sees the floor: off until a game needs it
  applyTool();
  run('climb in', 60, async (c) => {
    eyes.set('surprised'); SFX.rumble(); await c.wait(500);
    eyes.act('bounce', 0.6); await c.wait(800);
    eyes.set('focused'); eyes.look(0, 0.1); SFX.horn(); await c.wait(500);
  });
}
function climbOut() {
  state.place = 'creature'; carDownSince = 0; log('off the car: creature mode');
  bus.emit('place', 'creature');
  stop(); lockArrows(true); send({ c: 'relax' }); stopSpin(); state.bladeUp = false;
  run('climb out', 60, async (c) => {
    eyes.set('sleepy'); SFX.stretch(); await c.wait(500);
    eyes.act('bounce', 0.5); eyes.set('happy'); await c.wait(600); await say('happy', 3);
  });
  if (!state.asleep) startCamera();
}

// ---------------- Tools (docked) ----------------
export function applyTool() {
  if (!car.up) return;
  setMode({ trailer: settings.tool === 'trailer' ? 1 : 0, push: 0 });
  send({ c: 'speed', max: settings.driveSpeed });
  if (settings.tool === 'blade') bladeDown(true);
}
function bladeDown(quiet = false) {
  const a = toolAngle('front', 'home'); if (a === null) return;
  servo('front', a, 60, 0); state.bladeUp = false;
  // Blade down = push mode: the close-obstacle stop is off (it may see the ball) and speed is capped.
  setMode({ push: 1 }); send({ c: 'speed', max: settings.pushSpeed });
  if (!quiet) SFX.hydraulic(false);
}
function bladeUp() {
  const a = toolAngle('front', 'up'); if (a === null) return;
  servo('front', a, 60, 1); state.bladeUp = true;
  setMode({ push: 0 }); send({ c: 'speed', max: settings.driveSpeed });
  SFX.hydraulic(true);
}

// ---------------- Remote keys ----------------
let lastReverseBeep = 0;
function onKey(k) {
  if (state.asleep && k !== '9') { if (k !== 'ok') run('sleepy', 40, async (c) => { eyes.set('sleepy'); SFX.yawn(); await c.wait(1200); eyes.set('asleep'); }); return; }
  const docked = state.place === 'docked';
  if (['up', 'down', 'left', 'right'].includes(k)) {
    if (!docked) return;     // locked anyway
    feed('play', 0.004);
    eyes.autoGaze = false;
    if (k === 'up') eyes.look(0, 0.1);
    if (k === 'left') eyes.look(-0.8, 0);
    if (k === 'right') eyes.look(0.8, 0);
    if (k === 'down') { eyes.look(0, 0.5); if (Date.now() - lastReverseBeep > 1500) { lastReverseBeep = Date.now(); SFX.reverse(); } }
    return;
  }
  if (k === 'ok') { stop(); eyes.look(0, 0); if (current && current.prio <= 40) current.token.cancelled = true; return; }
  if (k === '9') return goodnightOrWake();
  if (k === '4') return dance();
  if (k === '0') return showFriends();
  if (k === '*') return chooseTool('blade');
  if (k === '#') return chooseTool('trailer');
  if (docked) {
    if (k === '1') return settings.tool === 'blade' ? run('blade up', 40, async (c) => { bladeUp(); eyes.set('proud'); await c.wait(900); }) : notThisBody('blade up');
    if (k === '2') return settings.tool === 'blade' ? run('blade down', 40, async (c) => { bladeDown(); eyes.set('focused'); await c.wait(900); }) : notThisBody('blade down');
    if (k === '3') return settings.tool === 'trailer' ? dumpTrailer() : backAway();
    return notThisBody('key ' + k + ' (a creature game: take Scrappy off the car)');
  }
  if (k === '5') return peekaboo();
  if (k === '6') return followHand();
  if (k === '7') return redLight();
  return notThisBody('key ' + k + ' (a job for the car)');
}
export const press = onKey;   // the picture menu sends the same keys

function chooseTool(tool) {
  if (settings.tool === tool) return run('tool', 40, async (c) => { eyes.set('happy'); SFX.chirp(); await c.wait(500); });
  saveSettings({ tool }); bus.emit('tool', tool);
  log('tool: ' + tool);
  if (state.place === 'docked') applyTool();
  return run('new tool', 40, async (c) => { eyes.set('curious'); SFX.clunk(); await c.wait(400); eyes.set('proud'); SFX.happy(); await c.wait(800); });
}

// ---------------- Jobs (docked) ----------------
function backAway() {
  return run('back away', 40, async (c) => {
    stop(); eyes.set('focused'); eyes.look(0, 0.5); SFX.reverse();
    await driveFor(-0.5, -0.5, 650); await c.wait(300);
    feed('play', 0.05); feel('proud'); eyes.set('proud'); SFX.tada(); eyes.act('bounce', 0.6); await c.wait(1200);
  });
}
function dumpTrailer() {
  return run('dump', 40, async (c) => {
    const up = toolAngle('rear', 'up'), home = toolAngle('rear', 'home');
    if (up === null) { notThisBody('trailer not calibrated'); return; }
    stop(); eyes.set('focused'); SFX.reverse(); await driveFor(-0.4, -0.4, 500); await c.wait(200);
    let raised = false;
    try {
      SFX.hydraulic(true); servo('rear', up, 40, 1); raised = true; await c.wait(2200);
      eyes.set('happy'); await c.wait(800);
    } finally { if (raised) { SFX.hydraulic(false); servo('rear', home, 40, 0); } }   // never leave the bed up
    await c.wait(1800);
    feed('play', 0.06); feel('proud'); eyes.set('proud'); SFX.tada(); await c.wait(1000);
  });
}

// ---------------- Things that happen to the car ----------------
bus.on('carEdge', () => run('edge', 100, async (c) => { eyes.set('scared'); SFX.scared(); await c.wait(1200); eyes.set('happy'); SFX.chirp(); await c.wait(800); }));
bus.on('carBlocked', (why) => {
  if (why === 'obstacle') run('blocked', 60, async (c) => { eyes.set('surprised', 'exclaim'); SFX.surprise(); await c.wait(900); });
});
bus.on('carLifted', (on) => {
  if (!on) { if (state.place === 'docked') run('put down', 60, async (c) => { eyes.set('happy'); SFX.chirp(); await c.wait(700); }); return; }
  stop(); stopSpin();
  run('lifted', 100, async (c) => { eyes.set('surprised'); SFX.wheee(); await c.wait(900); eyes.set('scared'); await c.wait(1500); });
});
bus.on('bump', () => {
  if (state.place === 'docked' && !state.bladeUp) run('bump', 60, async (c) => { SFX.clunk(); eyes.act('shiver', 0.3); eyes.set('focused'); await c.wait(400); });
  else if (state.place === 'creature' && !state.asleep) run('bump', 60, async (c) => { eyes.set('surprised'); SFX.surprise(); await c.wait(700); });
});
bus.on('shaken', () => {
  if (state.asleep) return;
  if (state.place === 'docked') return;   // driving over a rug isn't a shake
  feed('affection', -0.02);
  run('dizzy', 60, async (c) => { eyes.set('dizzy'); SFX.dizzy(); await c.wait(1800); eyes.set('grumpy'); await say('grumble', 4); });
});

// ---------------- Touch ----------------
export function onTap(x, y) {
  if (state.asleep) return wakeUp();
  run('tap', 40, async (c) => {
    eyes.autoGaze = false; eyes.look((x / innerWidth) * 2 - 1, (y / innerHeight) * 2 - 1);
    eyes.doBlink(); SFX.giggle(); eyes.set('happy'); feed('affection', 0.01);
    await c.wait(900); eyes.autoGaze = state.place !== 'docked';
  });
  bus.emit('tap', { x, y });
}
let petting = 0;
export function onPet(amount) {
  if (state.asleep) return;
  petting += amount; feed('affection', amount * 0.0006);
  if (petting > 400) {
    petting = 0;
    run('pet', 40, async (c) => { eyes.set(mind.affection > 0.8 ? 'love' : 'happy'); SFX.purr(); await c.wait(1200); });
  }
}

// ---------------- Creature games ----------------
function needCamera(what) { if (cam.ready) return true; startCamera(); notThisBody(what + ': camera not ready'); return false; }

function peekaboo() {
  if (!needCamera('peekaboo')) return;
  return run('peekaboo', 40, async (c) => {
    eyes.set('curious', 'question'); await say('curious', 3);
    let rounds = 0; const end = Date.now() + 90000;
    while (rounds < 6 && Date.now() < end) {
      // Wait for him to hide (face gone)...
      let t = Date.now();
      while (seesFace() && Date.now() - t < 20000) { eyes.look((cam.face.x - 0.5) * 2, (cam.face.y - 0.5) * 2); await c.wait(100); }
      if (seesFace()) break;
      eyes.set('curious'); eyes.autoGaze = false;
      for (let i = 0; i < 3 && !seesFace(); i++) { eyes.look(pick([-0.8, 0.8]), rand(-0.3, 0.3)); SFX.question(); await c.wait(700); }
      // ...and come back.
      t = Date.now();
      while (!seesFace() && Date.now() - t < 15000) await c.wait(100);
      if (!seesFace()) break;
      rounds++; feed('play', 0.04);
      eyes.set('surprised'); eyes.act('bounce', 0.5); SFX.surprise(); await c.wait(300); eyes.set('laugh'); SFX.giggle(); await c.wait(1200);
      eyes.set('happy');
    }
    if (rounds) { eyes.set('joy'); SFX.tada(); await c.wait(1200); }
    else { eyes.set('sad'); await say('sad', 3); }
  });
}
function followHand() {
  if (!needCamera('follow my hand')) return;
  return run('follow', 40, async (c) => {
    eyes.set('curious'); SFX.question(); eyes.autoGaze = false;
    const end = Date.now() + 45000; let quiet = 0;
    while (Date.now() < end) {
      const m = cam.moveAt;
      if (m) { eyes.look((m.x - 0.5) * 2.2, (m.y - 0.5) * 2); eyes.set('focused'); quiet = 0; feed('play', 0.001); }
      else if (++quiet > 40) break;       // ~4 s without movement: done
      await c.wait(100);
    }
    eyes.set('happy'); SFX.happy(); await c.wait(900);
  });
}
function redLight() {
  if (!needCamera('red light green light')) return;
  return run('red light', 40, async (c) => {
    let kalebWon = false;
    const won = bus.on('tap', () => { kalebWon = true; });
    try {
      eyes.set('happy'); await say('excited', 4);
      const end = Date.now() + 120000;
      while (Date.now() < end && !kalebWon) {
        // Green: eyes away, humming.
        eyes.act('away', 99); eyes.set('neutral', 'music');
        const g = Date.now() + rand(2000, 5000);
        while (Date.now() < g && !kalebWon) { if (Math.random() < 0.3) SFX.chirp(); await c.wait(300); }
        if (kalebWon) break;
        // Red: turn and watch.
        eyes.endAct(); eyes.set('focused', 'exclaim'); SFX.surprise(); await c.wait(500);
        const r = Date.now() + 2500; let caught = false;
        while (Date.now() < r && !kalebWon) { if (cam.movement > 0.06) { caught = true; break; } await c.wait(100); }
        if (caught) { eyes.set('laugh'); SFX.giggle(); await c.wait(1200); eyes.set('wink'); await say('happy', 3); }
        feed('play', 0.02);
      }
      eyes.endAct();
      if (kalebWon) { eyes.set('surprised'); SFX.surprise(); await c.wait(400); eyes.set('joy'); SFX.tada(); feed('play', 0.08); await c.wait(1500); }
    } finally { won(); eyes.endAct(); }
  });
}

// ---------------- Both bodies ----------------
function dance() {
  return run('dance', 40, async (c) => {
    const stopMusic = music(124);
    const docked = state.place === 'docked';
    try {
      eyes.set('joy', 'music');
      for (let i = 0; i < 16; i++) {
        eyes.act(pick(['bounce', 'bounce', 'spin', 'shiver']), 0.6); eyes.look(i % 2 ? 0.7 : -0.7, -0.2);
        if (docked) {
          if (i % 4 === 0 && tt.up) spin(i % 8 ? 1 : -1);
          if (i % 4 === 2) stopSpin();
          if (i % 4 === 1 && !car.lifted) driveFor(i % 8 === 1 ? 0.5 : -0.5, i % 8 === 1 ? -0.5 : 0.5, 250);
          if (settings.tool === 'blade' && i % 2 === 0) { const up = toolAngle('front', 'up'), h = toolAngle('front', 'home'); if (up !== null) servo('front', i % 4 ? h : up, 120, 0); }
        }
        await c.wait(480);
      }
    } finally {
      stopMusic();
      if (docked) { stop(); await stopSpin(); faceForward(); if (settings.tool === 'blade') state.bladeUp ? bladeUp() : bladeDown(true); }
    }
    feed('play', 0.08); feed('energy', -0.02); eyes.set('happy'); SFX.tada(); await c.wait(900);
  });
}
function showFriends() {
  return run('show friends', 40, async (c) => {
    eyes.set('proud'); await say('excited', 5);
    if (state.place === 'docked') {
      if (settings.tool === 'blade') { try { bladeUp(); await c.wait(900); bladeDown(); await c.wait(700); bladeUp(); await c.wait(700); } finally { bladeDown(true); } }
      if (tt.up) await glance(35);
      SFX.horn();
    } else { eyes.set('wink'); SFX.giggle(); await c.wait(800); eyes.act('spin', 1); await c.wait(1100); }
    eyes.set('joy'); SFX.tada(); eyes.act('bounce', 0.8); await c.wait(1200);
  });
}
function goodnightOrWake() { return state.asleep ? wakeUp() : goodnight(); }
function goodnight() {
  return run('goodnight', 40, async (c) => {
    stop(); stopSpin(); send({ c: 'relax' });
    eyes.set('sleepy'); SFX.yawn(); await c.wait(1300);
    await say('sad', 2); eyes.set('asleep'); SFX.sleep();
    state.asleep = true; stopCamera(); eyes.setDim(0.35); log('asleep');
  });
}
function wakeUp() {
  state.asleep = false; eyes.setDim(1); log('awake');
  if (state.place === 'creature') startCamera();
  return run('wake', 60, async (c) => {
    eyes.set('sleepy'); SFX.yawn(); await c.wait(900); eyes.set('happy'); SFX.wake(); eyes.act('bounce', 0.5); await c.wait(700); await say('happy', 3);
  });
}

// ---------------- Scrappy's own ideas (when nothing else is going on) ----------------
let lastIdea = Date.now(), lastFaceHello = 0;
bus.on('faceAppeared', () => {
  if (state.asleep || state.place !== 'creature' || !idle() || Date.now() - lastFaceHello < 60000) return;
  lastFaceHello = Date.now();
  run('hello', 10, async (c) => { eyes.set('surprised'); await c.wait(250); eyes.set('happy'); await say('happy', 4); feed('affection', 0.03); });
});
function ideaStep() {
  if (state.asleep || !idle()) return;
  // Eyes follow Kaleb's face when he's in view (creature only: docked the camera looks at the floor).
  if (state.place === 'creature' && seesFace()) { eyes.autoGaze = false; eyes.look((cam.face.x - 0.5) * 2, (cam.face.y - 0.5) * 1.6); }
  else if (state.place === 'creature') eyes.autoGaze = true;
  if (Date.now() - lastIdea < rand(25000, 50000)) return;
  lastIdea = Date.now();
  const w = wants();
  if (state.place === 'creature') {
    if (w === 'pets') return run('wants pets', 10, async (c) => { eyes.set('sad'); await say('sad', 3); await c.wait(800); settle(); });
    if (w === 'play') return run('wants play', 10, async (c) => { eyes.set('bored'); SFX.yawn(); await c.wait(900); eyes.set('curious', 'question'); SFX.question(); await c.wait(1200); });
    if (w === 'sleep') return run('wants sleep', 10, async (c) => { eyes.set('sleepy'); SFX.yawn(); await c.wait(1500); });
    return run('idle', 10, async (c) => { const e = pick(['curious', 'happy', 'wink', 'thinking']); eyes.set(e); if (Math.random() < 0.5) await say(e === 'happy' ? 'happy' : 'curious', 2); await c.wait(1500); });
  }
  // Docked and idle: a small work-site moment, no face-watching.
  return run('idle', 10, async (c) => { eyes.set('focused'); eyes.look(rand(-0.5, 0.5), 0.1); if (Math.random() < 0.4) SFX.horn(); await c.wait(1200); eyes.look(0, 0.1); });
}

// ---------------- Start ----------------
export function startBrain(e) {
  eyes = e;
  eyes.setColour(settings.colour); eyes.assemble();
  bus.on('ir', onKey);
  bus.on('car', ({ up }) => { if (up && state.place === 'creature') lockArrows(true); if (up && state.place === 'docked') applyTool(); });
  bus.on('settings', (s) => eyes.setColour(s.colour));
  // The tool limits arrive with the car's hello: put the blade down then if it's fitted.
  bus.on('carHello', () => { if (state.place === 'docked' && settings.tool === 'blade' && !state.bladeUp) bladeDown(true); });
  setInterval(placeStep, 250);
  setInterval(ideaStep, 500);
  let lastTick = Date.now();
  setInterval(() => { const m = (Date.now() - lastTick) / 60000; lastTick = Date.now(); tickMind(m, { asleep: state.asleep }); if (idle()) settle(); }, 10000);
  state.started = true;
  run('wake', 60, async (c) => { eyes.set('sleepy'); await c.wait(600); SFX.wake(); eyes.set('happy'); eyes.act('bounce', 0.5); await c.wait(700); await say('happy', 4); });
  startCamera();
  lockArrows(true);
}
