// The SelfyStand 360 turntable (QM-AIPAI). Protocol worked out from its own app: service 0xCE00,
// characteristic 0xCE01, hello FF FC, then 3-byte commands accepted only in a rolling order of
// 8 slots. One speed, no position feedback, so the head's heading comes from the phone's gyro
// (motion.js). Same code as the test page, which passed N1 (back to forward within 2°).
import { bus, log, sleep, settings } from './util.js';
import { motion } from './motion.js';

const SVC = 0xce00, CHR = 0xce01, HELLO = [0xff, 0xfc];
const SLOTS = [['a7106b', 'ccw'], ['0604b9', 'stop'], ['f9e834', 'cw'], ['26829e', 'cw'], ['72f4ad', 'cw'], ['e1882e', 'stop'], ['588a8a', 'stop'], ['7a9493', 'ccw']]
  .map(([h, act]) => ({ bytes: Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16))), act }));
const bt = navigator.bluetooth;

export const tt = { dev: null, chr: null, up: false, at: -1, moving: 'stop', q: Promise.resolve(), looping: false, sign: 0, rate: 60 };

async function open() {
  const server = tt.dev.gatt.connected ? tt.dev.gatt : await tt.dev.gatt.connect();
  tt.chr = await (await server.getPrimaryService(SVC)).getCharacteristic(CHR);
  try { await tt.chr.startNotifications(); } catch (e) {}
  await tt.chr.writeValueWithResponse(Uint8Array.from(HELLO)); tt.at = -1; await sleep(60);
  tt.up = true; tt.moving = '?';
  log('turntable connected');
  bus.emit('tt', { up: true });
  await act('stop', true);
}
function gone() {
  if (!tt.up && tt.looping) return;
  tt.up = false; tt.chr = null; log('turntable disconnected'); bus.emit('tt', { up: false }); loop();
}
async function listen(dev) {
  if (!dev.watchAdvertisements || dev.__watching) return;
  dev.__watching = true;
  dev.addEventListener('advertisementreceived', async () => {
    if (tt.up || dev.__opening) return;
    dev.__opening = true; try { await open(); } catch (e) {} dev.__opening = false;
  });
  try { await dev.watchAdvertisements(); } catch (e) { dev.__watching = false; }
}
async function loop() {
  if (tt.looping) return; tt.looping = true;
  listen(tt.dev);
  let wait = 2000;
  while (!tt.up) { await sleep(wait); if (tt.up || tt.dev.__opening) continue; try { await open(); } catch (e) { wait = Math.min(wait * 1.5, 8000); } }
  tt.looping = false;
}
function attach(dev) { tt.dev = dev; dev.removeEventListener('gattserverdisconnected', gone); dev.addEventListener('gattserverdisconnected', gone); }
export async function connectTurntable(pick = false) {
  if (!bt) return false;
  try {
    if (!pick && bt.getDevices) {
      const d = (await bt.getDevices()).find((x) => x.name && /^QM-/i.test(x.name));
      if (!d) return false;
      attach(d); loop(); return true;
    }
    attach(await bt.requestDevice({ filters: [{ namePrefix: 'QM-' }], optionalServices: [SVC] }));
    await open(); return true;
  } catch (e) { log('turntable: ' + e.message + ' (close Apai Genie and nRF Connect)'); if (tt.dev && !pick) loop(); return false; }
}

function cost(a, want) { if (a === want) return 0; if (want === 'stop') return a === 'stop' ? 0 : a === tt.moving ? 1 : 6; return a === 'stop' ? 2 : 6; }
function plan(want) {
  let best = null;
  for (let j = tt.at + 1; j < SLOTS.length; j++) { if (SLOTS[j].act !== want) continue; let c = 0; for (let k = tt.at + 1; k < j; k++) c += 1 + cost(SLOTS[k].act, want); best = { reset: false, from: tt.at + 1, to: j, c }; break; }
  for (let j = 0; j < SLOTS.length; j++) { if (SLOTS[j].act !== want) continue; let c = 2; for (let k = 0; k < j; k++) c += 1 + cost(SLOTS[k].act, want); if (!best || c < best.c) best = { reset: true, from: 0, to: j, c }; break; }
  return best;
}
function act(want, force = false) {
  tt.q = tt.q.then(async () => {
    if (!tt.up || !tt.chr) return;
    if (tt.moving === want && !force) return;
    const p = plan(want); if (!p) return;
    try {
      if (p.reset) {
        if (settings.stuck) { try { tt.dev.gatt.disconnect(); } catch (e) {} await sleep(300); const s = await tt.dev.gatt.connect(); tt.chr = await (await s.getPrimaryService(SVC)).getCharacteristic(CHR); }
        await tt.chr.writeValueWithResponse(Uint8Array.from(HELLO)); tt.at = -1; await sleep(60);
      }
      for (let k = p.from; k <= p.to; k++) { await tt.chr.writeValueWithResponse(SLOTS[k].bytes); tt.at = k; }
      tt.moving = want;
    } catch (e) { log('turntable command dropped: ' + e.message); }
  });
  return tt.q;
}
// x > 0 = turn the head to Scrappy's right.
const dirFor = (x) => ((x > 0) !== settings.flip ? 'cw' : 'ccw');
export const spin = (x) => act(dirFor(x));
export const stopSpin = () => act('stop');

// Heading: 0 = facing the front of the car, + = turned to the right (once the sign is learned).
const wrap = (h) => ((h % 360) + 540) % 360 - 180;
export const headHeading = () => wrap(motion.yaw - motion.yawZero) * (tt.sign || 1);
export function setForward() { motion.yawZero = motion.yaw; }

// Turn by about `deg` (+ right). Learns which way the gyro moves for a "right" turn the first time.
export async function turnBy(deg) {
  if (!tt.up || Math.abs(deg) < 4) return;
  const start = motion.yaw, x = Math.sign(deg);
  await spin(x);
  const t0 = Date.now();
  if (!tt.sign) { await sleep(400); const d = motion.yaw - start; if (Math.abs(d) > 3) tt.sign = Math.sign(d) * x; }
  const sgn = tt.sign || 1;
  while (Date.now() - t0 < 8000) {
    const done = (motion.yaw - start) * sgn * x, lead = Math.max(motion.turnRate, 20) * 0.25;
    if (done >= Math.abs(deg) - lead) break;
    await sleep(20);
  }
  await stopSpin(); await sleep(350);
}
// Back to forward, the short way, up to three watched passes (as N1 on the test page).
export async function faceForward() {
  if (!tt.up) return;
  for (let pass = 0; pass < 3 && Math.abs(headHeading()) > 8; pass++) await turnBy(-headHeading());
}
// Look left and right a little (a "look around"), always ending back at forward.
export async function glance(deg = 40) { if (!tt.up) return; await turnBy(deg); await sleep(400); await turnBy(-2 * deg); await sleep(400); await faceForward(); }
