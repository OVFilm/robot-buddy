// Link to the car (ESP32, firmware v4) over Bluetooth Nordic UART. Same connection code the test
// page proved on Dec 11: remembered devices reconnect after a reload by listening for adverts,
// and it keeps trying forever with a back-off. Everything the car says goes out on the bus.
import { bus, log, sleep, settings } from './util.js';

const UART = '6e400001-b5a3-f393-e0a9-e50e24dcca9e', RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e', TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
const bt = navigator.bluetooth;
export const btOk = !!bt, btRemembers = !!(bt && bt.getDevices);

export const car = {
  dev: null, rx: null, up: false, looping: false, hb: null, buf: '', q: Promise.resolve(),
  dist: -1, lifted: false, fw: null, build: null, servos: {}, lastHello: 0, upSince: 0,
};

export function send(o) {
  if (!car.up || !car.rx) return;
  const data = new TextEncoder().encode(JSON.stringify(o) + '\n');
  car.q = car.q.then(async () => { try { for (let i = 0; i < data.length; i += 20) await car.rx.writeValueWithoutResponse(data.slice(i, i + 20)); } catch (e) {} });
}

async function open() {
  const server = await car.dev.gatt.connect();
  const svc = await server.getPrimaryService(UART);
  car.rx = await svc.getCharacteristic(RX);
  const tx = await svc.getCharacteristic(TX);
  tx.removeEventListener('characteristicvaluechanged', onData);
  tx.addEventListener('characteristicvaluechanged', onData);
  await tx.startNotifications();
  car.up = true; car.upSince = Date.now(); car.buf = '';
  clearInterval(car.hb); car.hb = setInterval(() => send({ c: 'hb' }), 400);
  send({ c: 'speed', max: 1 });
  send({ c: 'mode', bench: 0, push: 0, trailer: settings.tool === 'trailer' ? 1 : 0 });
  send({ c: 'tune', kick: settings.kick, run: settings.crawl });
  send({ c: 'edge', on: settings.edgeStop ? 1 : 0 });
  log('car connected: ' + car.dev.name);
  bus.emit('car', { up: true });
}
function gone() {
  if (!car.up && car.looping) return;
  car.up = false; clearInterval(car.hb); car.hb = null;
  log('car disconnected');
  bus.emit('car', { up: false });
  loop();
}
async function listen(dev) {
  if (!dev.watchAdvertisements || dev.__watching) return;
  dev.__watching = true;
  dev.addEventListener('advertisementreceived', async () => {
    if (car.up || dev.__opening) return;
    dev.__opening = true;
    try { await open(); } catch (e) { log('car: ' + e.message); }
    dev.__opening = false;
  });
  try { await dev.watchAdvertisements(); } catch (e) { dev.__watching = false; }
}
async function loop() {
  if (car.looping) return; car.looping = true;
  listen(car.dev);
  let wait = 1500;
  while (!car.up) {
    await sleep(wait);
    if (car.up || car.dev.__opening) continue;
    try { await open(); } catch (e) { wait = Math.min(wait * 1.5, 6000); }
  }
  car.looping = false;
}
function attach(dev) {
  car.dev = dev;
  dev.removeEventListener('gattserverdisconnected', gone);
  dev.addEventListener('gattserverdisconnected', gone);
}
// pick = show Chrome's device picker (needs a tap). Without it, reconnect to the remembered car.
export async function connectCar(pick = false) {
  if (!bt) return false;
  try {
    if (!pick && btRemembers) {
      const d = (await bt.getDevices()).find((x) => x.name && x.name.startsWith('RobotBuddy'));
      if (!d) return false;
      attach(d); loop(); return true;
    }
    attach(await bt.requestDevice({ filters: [{ namePrefix: 'RobotBuddy' }], optionalServices: [UART] }));
    await open(); return true;
  } catch (e) { log('car: ' + e.message); if (car.dev && !pick) loop(); return false; }
}

function onData(e) {
  car.buf += new TextDecoder().decode(e.target.value);
  let nl;
  while ((nl = car.buf.indexOf('\n')) >= 0) {
    const line = car.buf.slice(0, nl).trim(); car.buf = car.buf.slice(nl + 1);
    if (!line) continue;
    let m; try { m = JSON.parse(line); } catch (err) { continue; }
    switch (m.t) {
      case 'dist': car.dist = m.cm; break;
      case 'lifted': car.lifted = !!m.on; bus.emit('carLifted', car.lifted); break;
      case 'edge': bus.emit('carEdge'); break;
      case 'blocked': bus.emit('carBlocked', m.why); break;
      case 'ir': bus.emit('ir', m.k); break;
      case 'servo': car.servos[m.ch] = { ...(car.servos[m.ch] || {}), a: m.a }; break;
      case 'hello':
        if (car.lastHello && m.up < car.lastHello) log('car board reset: ' + m.reset);
        car.lastHello = m.up; car.fw = m.fw; car.build = m.build;
        for (const s of m.servos || []) car.servos[s.ch] = s;
        if (m.reset === 'BROWNOUT') log('car: last reset was a brownout (5 V dipped)');
        bus.emit('carHello', m);
        break;
    }
    bus.emit('carMsg', m);
  }
}

// ---- Driving and tools ----
let driveTimer = null;
// Hold a drive until stop() (re-sent every 200 ms, so a lost link stops the car within 1.2 s).
export function drive(l, r) {
  const go = () => send({ c: 'drive', l: +l.toFixed(2), r: +r.toFixed(2), ms: 300 });
  go(); clearInterval(driveTimer); driveTimer = setInterval(go, 200);
}
export function stop() { clearInterval(driveTimer); driveTimer = null; send({ c: 'stop' }); }
// Drive for a set time, then stop. Resolves when done.
export async function driveFor(l, r, ms) { drive(l, r); await sleep(ms); stop(); }

export function servo(ch, a, spd = 90, hold = 0) { send({ c: 'servo', ch, a: Math.round(a), spd, hold }); }
// Tool positions come from the calibration saved on the car (test page): home, and "up".
export function toolAngle(ch, where) {
  const s = car.servos[ch]; if (!s) return null;
  if (where === 'home') return s.home;
  if (where === 'up') return s.up && s.up < 900 ? s.up : s.max;
  return null;
}
export const lockArrows = (on) => send({ c: 'lock', arrows: on ? 1 : 0 });
export const setMode = (o) => send({ c: 'mode', ...o });
