// Scrappy controller: the phone is the remote control for the car. No autonomy and no robot
// personality: the car does exactly what Kaleb tells it to. The car's own firmware still does
// the safety stops (table edge, picked up, link lost, something too close when no plow is on).
import { bus, log, logLines, settings, saveSettings, sleep, clamp, store } from '../v4/js/util.js';
import { car, connectCar, send, servo, toolAngle } from '../v4/js/car.js';
import { audio, SFX } from '../v4/js/voice.js';

const $ = (id) => document.getElementById(id);
const C = { slow: 0.55, fast: 1.0, turn: 0.7, tilt: false, engine: true, buzz: true, customCh: 'front', fastOn: false, tool: 'none', ...store.get('drive', {}) };
const saveC = () => store.set('drive', C);

// ---------------- Connection ----------------
function showLink() {
  const l = $('link');
  l.textContent = car.up ? '🔌 Car ✔' : car.dev ? '🔌 Car…' : '🔌 Car';
  l.className = car.up ? 'up' : 'down';
}
bus.on('car', ({ up }) => { showLink(); if (up) { applyTool(); $('connect').hidden = true; } else stopDriving(); });
$('link').onclick = () => { if (!car.up) connectCar(true); };
$('cGo').onclick = async () => { audio(); fullscreen(); if (await connectCar(true)) $('connect').hidden = true; };
$('sPick').onclick = () => connectCar(true);

// ---------------- Attachments ----------------
// Each attachment sets the car's mode and the buttons on the right.
const TOOLS = {
  none: { mode: { push: 0, trailer: 0 }, buttons: [] },
  plow: { mode: { push: 1, trailer: 0 }, buttons: [] },   // push mode: driving into things is the point
  dump: { mode: { push: 0, trailer: 1 }, buttons: ['tip', 'lower'] },
  custom: { mode: { push: 0, trailer: 0 }, buttons: ['a', 'b', 'slider'] },
};
function applyTool() {
  const t = TOOLS[C.tool] || TOOLS.none;
  send({ c: 'mode', ...t.mode });
  send({ c: 'speed', max: 1 });
  send({ c: 'tune', kick: settings.kick, run: settings.crawl });
  send({ c: 'edge', on: settings.edgeStop ? 1 : 0 });
}
function pickTool(tool) {
  C.tool = tool; saveC();
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
  buildPanel(); applyTool();
  log('attachment: ' + tool);
}
document.querySelectorAll('.tool').forEach((b) => (b.onclick = () => { audio(); pickTool(b.dataset.tool); }));

function buildPanel() {
  const p = $('panel'); p.innerHTML = '';
  const add = (html, fn) => { const b = document.createElement('button'); b.className = 'big'; b.innerHTML = html; b.onclick = fn; p.appendChild(b); return b; };
  if (C.tool === 'plow') { const d = document.createElement('div'); d.style.cssText = 'font-size:22vh;opacity:.25'; d.textContent = '🚜'; p.appendChild(d); }
  if (C.tool === 'dump') { add('🫗<small>Dump</small>', dump); add('⬇️<small>Lower</small>', lowerBed); }
  if (C.tool === 'custom') {
    add('🅰️<small>Position A</small>', () => toolTo(C.customCh, 'home'));
    add('🅱️<small>Position B</small>', () => toolTo(C.customCh, 'up'));
    const s = document.createElement('input'); s.type = 'range'; s.className = 'servo'; s.min = 0; s.max = 180; s.value = 90;
    let pend = null;
    s.oninput = () => { clearTimeout(pend); pend = setTimeout(() => servo(C.customCh, +s.value, 90, 1), 60); };
    p.appendChild(s);
  }
  if (C.tool === 'none') { const d = document.createElement('div'); d.style.cssText = 'font-size:22vh;opacity:.25'; d.textContent = '🚗'; p.appendChild(d); }
}
function toolTo(ch, where) {
  const a = toolAngle(ch, where);
  if (a === null) { banner('Set this servo\'s limits on the test page first'); return; }
  servo(ch, a, 90, 1);
}

// Dump: wheels stop, the bed tips slowly, two shakes, back down. Driving is locked meanwhile.
let dumping = false;
async function dump() {
  if (dumping) return;
  const up = toolAngle('rear', 'up'), home = toolAngle('rear', 'home');
  if (up === null || home === null) { banner('Set the trailer limits on the test page first'); return; }
  dumping = true; stopDriving(); send({ c: 'stop' });
  try {
    banner('Dumping!', 0); SFX.hydraulic(true);
    servo('rear', up, 45, 1); await sleep(Math.abs(up - home) / 45 * 1000 + 400);
    const back = up + (home > up ? 10 : -10);
    for (let i = 0; i < 2; i++) { servo('rear', back, 120, 1); await sleep(250); servo('rear', up, 120, 1); await sleep(250); buzz(60); }
    await sleep(500); SFX.hydraulic(false);
    servo('rear', home, 45, 0); await sleep(Math.abs(up - home) / 45 * 1000 + 300);
    SFX.horn();
  } finally { dumping = false; hideBanner(); }
}
function lowerBed() { const h = toolAngle('rear', 'home'); if (h !== null) servo('rear', h, 60, 0); }

// ---------------- Driving ----------------
// Joystick: up/down = forward/back, left/right = turn. Mixed for the two sides of the car.
const stick = { x: 0, y: 0, active: false, id: null };
let sendTimer = null, lastSend = 0;
function wheels() {
  let x = stick.x, y = stick.y;
  if (C.tilt) x = tiltX;
  const dead = (v) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88);
  x = dead(x); y = dead(y);
  const sp = C.fastOn ? C.fast : C.slow;
  let l = y + x * C.turn, r = y - x * C.turn;
  const m = Math.max(1, Math.abs(l), Math.abs(r)); l /= m; r /= m;
  return [l * sp, r * sp];
}
function driveTick() {
  if (dumping) return;
  const [l, r] = wheels();
  if (Math.abs(l) < 0.02 && Math.abs(r) < 0.02) { if (Date.now() - lastSend < 1000) send({ c: 'stop' }); return; }
  send({ c: 'drive', l: +l.toFixed(2), r: +r.toFixed(2), ms: 300, rc: 1 }); lastSend = Date.now();
  engine(Math.max(Math.abs(l), Math.abs(r)));
  if (l < -0.05 && r < -0.05) reversing();
}
function startDriving() { clearInterval(sendTimer); sendTimer = setInterval(driveTick, 120); driveTick(); }
function stopDriving() {
  clearInterval(sendTimer); sendTimer = null; stick.x = stick.y = 0; stick.active = false; stick.id = null;
  $('knob').style.transform = ''; send({ c: 'stop' }); engine(0);
}
const base = $('stickBase'), knob = $('knob');
function moveStick(e) {
  const b = base.getBoundingClientRect(), R = b.width / 2;
  let dx = e.clientX - (b.left + R), dy = e.clientY - (b.top + R);
  const d = Math.hypot(dx, dy), max = R * 0.72;
  if (d > max) { dx *= max / d; dy *= max / d; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  stick.x = dx / max; stick.y = -dy / max;
}
$('stickZone').addEventListener('pointerdown', (e) => { if (stick.active) return; audio(); stick.active = true; stick.id = e.pointerId; $('stickZone').setPointerCapture(e.pointerId); moveStick(e); startDriving(); });
$('stickZone').addEventListener('pointermove', (e) => { if (stick.active && e.pointerId === stick.id) moveStick(e); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => $('stickZone').addEventListener(ev, (e) => { if (e.pointerId === stick.id) stopDriving(); }));
$('stop').onclick = () => { stopDriving(); send({ c: 'stop' }); buzz(80); };
$('speed').onclick = () => { C.fastOn = !C.fastOn; saveC(); $('speed').textContent = C.fastOn ? '🐇' : '🐢'; };
$('horn').addEventListener('pointerdown', () => { audio(); SFX.horn(); buzz(120); });

// Tilt steering (optional): roll the phone like a steering wheel.
let tiltX = 0;
window.addEventListener('devicemotion', (e) => { const g = e.accelerationIncludingGravity; if (g && g.y !== null) tiltX = clamp((g.y || 0) / 5, -1, 1); });

// ---------------- Sounds and feel, from the phone ----------------
let eng = null;
function engine(level) {
  if (!C.engine) level = 0;
  const a = audio();
  if (!eng) {
    const o = a.createOscillator(), o2 = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 600; g.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(a.destination); o.start(); o2.start();
    eng = { o, o2, g };
  }
  const t = a.currentTime;
  eng.o.frequency.setTargetAtTime(45 + level * 70, t, 0.1); eng.o2.frequency.setTargetAtTime(22 + level * 35, t, 0.1);
  eng.g.gain.setTargetAtTime(level > 0 ? (0.03 + level * 0.05) * settings.volume : 0, t, 0.15);
  if (level > 0.3 && Math.random() < 0.15) buzz(25);
}
let lastBeep = 0;
function reversing() { if (Date.now() - lastBeep > 1500) { lastBeep = Date.now(); SFX.reverse(); } }
const buzz = (ms) => { if (C.buzz) try { navigator.vibrate?.(ms); } catch (e) {} };

// ---------------- Messages from the car ----------------
let bannerT = null;
function banner(text, ms = 2200) { const b = $('banner'); b.textContent = text; b.hidden = false; clearTimeout(bannerT); if (ms) bannerT = setTimeout(hideBanner, ms); }
function hideBanner() { $('banner').hidden = true; }
bus.on('carBlocked', (why) => {
  const t = { obstacle: '✋ Something is in front!', edge: '⚠️ Edge! Back up', lifted: '🙌 Put me down to drive' }[why];
  if (t) { banner(t); buzz(150); }
});
bus.on('carEdge', () => { banner('⚠️ Edge! I stopped'); SFX.uhoh(); buzz(300); });
bus.on('carLifted', (on) => { if (on) { stopDriving(); banner('🙌 Put me down to drive', 0); } else hideBanner(); });

// ---------------- Settings (hold the gear for 2 s, so a 5-year-old doesn't wander in) ----------------
let gearT = null;
$('gear').addEventListener('pointerdown', () => { $('gear').classList.add('holding'); gearT = setTimeout(openSettings, 2000); });
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => $('gear').addEventListener(ev, () => { clearTimeout(gearT); $('gear').classList.remove('holding'); }));
function slider(id, get, set, fmt = (v) => (+v).toFixed(2)) {
  const el = $(id), out = $('v' + id.slice(1)); el.value = get(); if (out) out.textContent = fmt(el.value);
  el.oninput = () => { set(+el.value); if (out) out.textContent = fmt(el.value); };
}
function openSettings() {
  $('settings').hidden = false; stopDriving();
  $('sStatus').textContent = car.up ? `Car connected (firmware v${car.fw ?? '?'} ${car.build ?? ''})${car.build && car.build < 'dec11-e' ? ' · upload the new firmware for full-speed reverse' : ''}` : 'Car not connected';
  $('log').textContent = logLines.slice(-40).join('\n');
}
$('sClose').onclick = () => { $('settings').hidden = true; };
slider('sSlow', () => C.slow, (v) => { C.slow = v; saveC(); });
slider('sFast', () => C.fast, (v) => { C.fast = v; saveC(); });
slider('sTurn', () => C.turn, (v) => { C.turn = v; saveC(); });
slider('sKick', () => settings.kick, (v) => { saveSettings({ kick: v }); send({ c: 'tune', kick: v, run: settings.crawl }); });
slider('sCrawl', () => settings.crawl, (v) => { saveSettings({ crawl: v }); send({ c: 'tune', kick: settings.kick, run: v }); });
$('sVol').value = settings.volume; $('sVol').oninput = () => saveSettings({ volume: +$('sVol').value });
for (const [id, k] of [['sTilt', 'tilt'], ['sEngine', 'engine'], ['sBuzz', 'buzz']]) { $(id).checked = C[k]; $(id).onchange = () => { C[k] = $(id).checked; saveC(); }; }
$('sEdge').checked = settings.edgeStop; $('sEdge').onchange = () => { saveSettings({ edgeStop: $('sEdge').checked }); send({ c: 'edge', on: settings.edgeStop ? 1 : 0 }); };
$('sCh').value = C.customCh; $('sCh').onchange = () => { C.customCh = $('sCh').value; saveC(); };

// ---------------- Start ----------------
let wakeLock = null;
async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); else stopDriving(); });
async function fullscreen() { try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch (e) {} }
document.addEventListener('pointerdown', () => { audio(); keepAwake(); }, { once: true });
$('speed').textContent = C.fastOn ? '🐇' : '🐢';
pickTool(C.tool);
showLink();
(async () => { const ok = await connectCar(false); if (!ok) $('connect').hidden = false; showLink(); })();
setInterval(showLink, 2000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
