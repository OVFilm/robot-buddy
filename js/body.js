// Link to the robot body (ESP32) over Web Bluetooth, using the Nordic UART service.
// Messages are short JSON lines. The body stops its motors if heartbeats stop.
import { bus, sleep, clamp } from './bus.js';
import { mem, save } from './memory.js';
import { turntable, turnPulse } from './turntable.js';

const UART = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'; // phone -> robot
const TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'; // robot -> phone

export const body = {
  connected: false,
  name: '',
  distance: null,     // cm, from the ultrasonic sensor
  battery: null,      // volts, if the board reports it
  tool: null,         // which attachment is mounted ('claw', 'forklift', ...)
  armUp: false,
};

let device = null, rxChar = null, hbTimer = null, queue = Promise.resolve();
let rxBuffer = '';

export const hasBluetooth = !!navigator.bluetooth;

export async function connect({ choose = false } = {}) {
  if (!navigator.bluetooth) throw new Error('Web Bluetooth not available in this browser');
  if (!device && !choose && navigator.bluetooth.getDevices) {
    const known = await navigator.bluetooth.getDevices();
    device = known.find((d) => d.name && d.name.startsWith('RobotBuddy')) || null;
  }
  if (!device) {
    device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'RobotBuddy' }],
      optionalServices: [UART],
    });
  }
  device.addEventListener('gattserverdisconnected', onDisconnect);
  const server = await device.gatt.connect();
  const svc = await server.getPrimaryService(UART);
  rxChar = await svc.getCharacteristic(RX);
  const txChar = await svc.getCharacteristic(TX);
  await txChar.startNotifications();
  txChar.addEventListener('characteristicvaluechanged', onData);
  body.connected = true;
  body.name = device.name;
  mem.settings.btKnown = true; save();
  hbTimer = setInterval(() => send({ c: 'hb' }), 400);
  bus.emit('bodyConnected', { name: device.name });
  send({ c: 'speed', max: mem.settings.maxSpeed });
  return true;
}

async function onDisconnect() {
  body.connected = false;
  clearInterval(hbTimer);
  bus.emit('bodyDisconnected');
  // Try to reconnect quietly a few times.
  for (let i = 0; i < 8 && !body.connected; i++) {
    await sleep(1500);
    try { await connect(); } catch (e) { /* keep trying */ }
  }
}

function onData(e) {
  rxBuffer += new TextDecoder().decode(e.target.value);
  let nl;
  while ((nl = rxBuffer.indexOf('\n')) >= 0) {
    const line = rxBuffer.slice(0, nl).trim();
    rxBuffer = rxBuffer.slice(nl + 1);
    if (!line) continue;
    try {
      const m = JSON.parse(line);
      if (m.t === 'dist') { body.distance = m.cm; bus.emit('distance', { cm: m.cm }); }
      else if (m.t === 'bat') { body.battery = m.v; bus.emit('bodyBattery', { v: m.v }); }
      else if (m.t === 'ir') bus.emit('irButton', { key: m.k });
      else if (m.t === 'edge') bus.emit('edge', m);
      else if (m.t === 'hello') bus.emit('bodyHello', m);
    } catch (err) { /* ignore garbage */ }
  }
}

let testHook = null;
export const _testHook = (fn) => { testHook = fn; };
export function send(msg) {
  if (testHook) { testHook(msg); return Promise.resolve(true); }
  if (!body.connected || !rxChar) return Promise.resolve(false);
  const data = new TextEncoder().encode(JSON.stringify(msg) + '\n');
  queue = queue.then(async () => {
    try {
      for (let i = 0; i < data.length; i += 20) {
        await rxChar.writeValueWithoutResponse(data.slice(i, i + 20));
      }
    } catch (e) { /* dropped */ }
  });
  return queue.then(() => true);
}

// ---------- Movement helpers (all safe no-ops when the body isn't connected) ----------
export function drive(left, right, ms = 400) {
  window.__robotDriving = true;
  setTimeout(() => (window.__robotDriving = false), ms + 300);
  return send({ c: 'drive', l: +clamp(left, -1, 1).toFixed(2), r: +clamp(right, -1, 1).toFixed(2), ms });
}
export const stop = () => send({ c: 'stop' });
// Servo channels: neck, lift, act. angle in degrees, speed in degrees per second.
export const servo = (ch, angle, speed = 120) => send({ c: 'servo', ch, a: Math.round(angle), spd: speed });
export const relax = () => send({ c: 'relax' }); // let servos go limp (sleep mode)

export const NECK = { up: 115, level: 90, down: 65 };
export function lookUp() { return servo('neck', NECK.up, 90); }
export function lookLevel() { return servo('neck', NECK.level, 90); }
export function lookDown() { return servo('neck', NECK.down, 90); }

export async function nod(times = 2) {
  for (let i = 0; i < times; i++) {
    await servo('neck', NECK.level + 12, 200); await sleep(220);
    await servo('neck', NECK.level - 8, 200); await sleep(220);
  }
  await lookLevel();
}

export async function shakeHead() {
  for (let i = 0; i < 2; i++) { await drive(0.45, -0.45, 160); await sleep(180); await drive(-0.45, 0.45, 160); await sleep(180); }
}

export async function wiggle() {
  for (let i = 0; i < 3; i++) { await drive(0.35, -0.35, 120); await sleep(130); await drive(-0.35, 0.35, 120); await sleep(130); }
}

export async function spin(dir = 1, ms = 1400) { await drive(0.6 * dir, -0.6 * dir, ms); await sleep(ms); }

export async function dance() {
  const moves = [
    () => wiggle(),
    () => spin(1, 900),
    () => nod(2),
    async () => { await drive(0.5, 0.5, 300); await sleep(320); await drive(-0.5, -0.5, 300); await sleep(320); },
    () => spin(-1, 900),
    async () => { await servo('lift', 140, 300); await sleep(300); await servo('lift', 60, 300); await sleep(300); },
  ];
  for (const m of moves) await m();
}

// Turn toward something seen by the camera (x: -1 left .. 1 right).
// With the turntable connected, the phone turns on it instead of the whole car.
export const canTurn = () => body.connected || turntable.connected;
export function turnToward(x) {
  if (Math.abs(x) < 0.15) return Promise.resolve();
  if (turntable.connected) return turnPulse(x);
  const p = clamp(x * 0.5, -0.45, 0.45);
  return drive(p, -p, 150);
}

// Small happy bounce used for reactions.
export async function happyBounce() { await drive(0.3, 0.3, 120); await sleep(140); await drive(-0.3, -0.3, 120); }
export async function backAway() { await drive(-0.5, -0.5, 500); await sleep(520); }
