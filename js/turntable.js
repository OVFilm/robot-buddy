// The 360° phone turntable (SelfyStand / "QM-AIPAI(BLE)") as the robot's neck.
//
// How it talks (worked out from a Bluetooth recording of its own app):
//   service 0xCE00, characteristic 0xCE01 (write with response).
//   Write FF FC = "hello", which resets its command counter.
//   After that it only accepts its 3-byte commands IN ORDER — each recorded
//   command works only in its own slot. Known slots (from replay tests):
//     0 CCW, 1 stop, 2 CW, 3 CW, 4 CW, 5 stop, 6 stop, 7 CCW
//   So to do something we either carry on along the list to the next slot that
//   does it, or say hello again and start from slot 0 — whichever wiggles least.
import { bus, sleep, clamp } from './bus.js';
import { mem, save } from './memory.js';

const SVC = 0xce00, CHR = 0xce01;
const HELLO = [0xff, 0xfc];
const SLOTS = [
  ['a7106b', 'ccw'], ['0604b9', 'stop'], ['f9e834', 'cw'], ['26829e', 'cw'],
  ['72f4ad', 'cw'], ['e1882e', 'stop'], ['588a8a', 'stop'], ['7a9493', 'ccw'],
].map(([hex, act]) => ({ bytes: Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16))), act }));

export const turntable = { connected: false, name: '', moving: 'stop' };

let device = null, chr = null, at = -1;            // at = last slot sent (-1 right after hello)
let queue = Promise.resolve();

const settings = () => mem.settings;

export async function connectTurntable({ choose = false } = {}) {
  if (!navigator.bluetooth) throw new Error('Web Bluetooth not available in this browser');
  if (!device && !choose && navigator.bluetooth.getDevices) {
    const known = await navigator.bluetooth.getDevices();
    device = known.find((d) => d.name && /^QM-/i.test(d.name)) || null;
  }
  if (!device || choose) {
    device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'QM-' }],
      optionalServices: [SVC],
    });
  }
  device.removeEventListener('gattserverdisconnected', onGone);
  device.addEventListener('gattserverdisconnected', onGone);
  await openLink();
  turntable.connected = true;
  turntable.name = device.name;
  settings().turntableKnown = true; save();
  bus.emit('turntableConnected', { name: device.name });
  await stopTurn(true);
  return true;
}

async function openLink() {
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
  const svc = await server.getPrimaryService(SVC);
  chr = await svc.getCharacteristic(CHR);
  try { await chr.startNotifications(); } catch (e) { /* not needed */ }
  await hello();
}

async function hello() {
  await chr.writeValueWithResponse(Uint8Array.from(HELLO));
  at = -1;
  await sleep(60);
}

// Start again from slot 0: say hello, or (if the parent menu says the turntable
// ignores hello) drop the link and reconnect, which also resets it.
async function reset() {
  if (settings().turntableReconnect) {
    try { device.gatt.disconnect(); } catch (e) { /* already gone */ }
    await sleep(300);
    await openLink();
  } else {
    await hello();
  }
}

async function onGone() {
  turntable.connected = false; turntable.moving = 'stop'; chr = null;
  bus.emit('turntableDisconnected');
  for (let i = 0; i < 6 && !turntable.connected; i++) {
    await sleep(2000);
    try { await openLink(); turntable.connected = true; bus.emit('turntableConnected', { name: device.name }); } catch (e) { /* keep trying */ }
  }
}

// How bad is it to pass through slot `act` on the way to `want`?
function cost(act, want) {
  if (act === want) return 0;
  const cur = turntable.moving;
  if (want === 'stop') return act === 'stop' ? 0 : act === cur ? 1 : 6;   // a moment longer is fine; reversing isn't
  return act === 'stop' ? 2 : 6;              // briefly spinning the wrong way
}
function plan(want) {
  // Option A: carry on along the list from where we are.
  let best = null;
  for (let j = at + 1; j < SLOTS.length; j++) {
    if (SLOTS[j].act !== want) continue;
    let c = 0; for (let k = at + 1; k < j; k++) c += 1 + cost(SLOTS[k].act, want);
    best = { reset: false, from: at + 1, to: j, c };
    break;
  }
  // Option B: reset and start from slot 0.
  for (let j = 0; j < SLOTS.length; j++) {
    if (SLOTS[j].act !== want) continue;
    let c = 2; for (let k = 0; k < j; k++) c += 1 + cost(SLOTS[k].act, want);
    if (!best || c < best.c) best = { reset: true, from: 0, to: j, c };
    break;
  }
  return best;
}

function act(want, force = false) {
  queue = queue.then(async () => {
    if (!turntable.connected || !chr) return;
    if (turntable.moving === want && !force) return;
    const p = plan(want);
    if (!p) return;
    try {
      if (p.reset) await reset();
      for (let k = p.from; k <= p.to; k++) { await chr.writeValueWithResponse(SLOTS[k].bytes); at = k; }
      turntable.moving = want;
    } catch (e) { /* dropped; next command will try again */ }
  });
  return queue;
}

// Which way is "right" depends on how the phone sits; the parent menu can flip it.
const dirFor = (x) => ((x > 0) !== !!settings().turntableFlip ? 'cw' : 'ccw');

export const stopTurn = (force = false) => act('stop', force);
export const spinTurn = (x) => act(dirFor(x));

// Turn for a moment toward x (-1 left .. 1 right), then stop.
let pulseId = 0;
export async function turnPulse(x, ms) {
  const id = ++pulseId;
  const dur = ms ?? clamp(Math.abs(x) * 450, 120, 450);
  await spinTurn(x);
  await sleep(dur);
  if (id === pulseId) await stopTurn();
}

// A quick left-right wobble (happy wiggle).
export async function wobble(times = 2) {
  for (let i = 0; i < times; i++) { await turnPulse(i % 2 ? 1 : -1, 160); await sleep(60); }
}

// Quick self-test from the parent menu: left, stop, right, stop.
export async function testTurntable() {
  await spinTurn(-1); await sleep(1200);
  await stopTurn(); await sleep(800);
  await spinTurn(1); await sleep(1200);
  await stopTurn(); await sleep(800);
  await spinTurn(-1); await sleep(1200);
  await stopTurn();
}

// Reconnect quietly at startup if it was used before.
export async function startTurntable() {
  if (!settings().turntableKnown || !navigator.bluetooth?.getDevices) return;
  try { await connectTurntable(); } catch (e) { /* not around right now */ }
}
