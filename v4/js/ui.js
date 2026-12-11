// Touch on the face, the kid's picture menu, and the parent menu (four corners in order + PIN).
import { bus, log, logLines, settings, saveSettings } from './util.js';
import { car, connectCar, btOk, btRemembers, send } from './car.js';
import { tt, connectTurntable, setForward, faceForward, headHeading } from './turntable.js';
import { motion, atDockAngle } from './motion.js';
import { cam, teachFace } from './camera.js';
import { ears, battery as bat } from './senses.js';
import { L, forgetFaces, resetLife, daysTogether, friendship, favourite } from './life.js';
import { mind } from './mind.js';
import { state, onTap, onPet, press, applyTool } from './brain.js';

const $ = (id) => document.getElementById(id);

// ---------------- Touch on the face ----------------
// Tap = attention; stroke = petting; a hold on the small badge = picture menu. A resting palm
// anywhere else just counts as petting, so it can't open anything by accident.
export function startTouch() {
  const face = $('face');
  let down = null, moved = 0, last = null;
  face.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: Date.now() }; moved = 0; last = down; corner(e.clientX, e.clientY); });
  face.addEventListener('pointermove', (e) => {
    if (!down) return;
    const d = Math.hypot(e.clientX - last.x, e.clientY - last.y); moved += d; last = { x: e.clientX, y: e.clientY };
    if (moved > 60) onPet(d);
  });
  const up = (e) => {
    if (!down) return;
    const held = Date.now() - down.t;
    if (moved < 25 && held < 450) onTap(e.clientX, e.clientY);
    else if (moved < 25 && held >= 450) onPet(held / 2);
    down = null;
  };
  face.addEventListener('pointerup', up); face.addEventListener('pointercancel', () => { down = null; });

  // Picture menu badge: hold for 1 s.
  const badge = $('badge'); let hold = null;
  badge.addEventListener('pointerdown', (e) => { e.stopPropagation(); hold = setTimeout(openPictures, 1000); badge.classList.add('holding'); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => badge.addEventListener(ev, () => { clearTimeout(hold); badge.classList.remove('holding'); }));
}

// ---------------- Picture menu ----------------
let picTimer = null;
function openPictures() {
  const m = $('pictures'); m.hidden = false;
  const docked = state.place === 'docked';
  // Show only what this body can do.
  m.querySelectorAll('[data-k]').forEach((b) => { b.hidden = (b.dataset.where === 'car' && !docked) || (b.dataset.where === 'creature' && docked); });
  clearTimeout(picTimer); picTimer = setTimeout(closePictures, 10000);
}
function closePictures() { $('pictures').hidden = true; clearTimeout(picTimer); }
export function startPictures() {
  $('pictures').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); closePictures(); if (b) press(b.dataset.k); });
}

// ---------------- Parent menu: corners TL, TR, BR, BL within 5 s, then the PIN ----------------
const ORDER = ['tl', 'tr', 'br', 'bl'];
let seq = [], seqT = 0;
function corner(x, y) {
  const m = 70, w = innerWidth, h = innerHeight;
  const c = x < m && y < m ? 'tl' : x > w - m && y < m ? 'tr' : x > w - m && y > h - m ? 'br' : x < m && y > h - m ? 'bl' : null;
  if (!c) { seq = []; return; }
  if (Date.now() - seqT > 5000) seq = [];
  seqT = Date.now();
  seq.push(c);
  if (seq.join() !== ORDER.slice(0, seq.length).join()) seq = c === 'tl' ? ['tl'] : [];
  if (seq.length === 4) { seq = []; askPin(); }
}
function askPin() {
  const p = $('pin'); p.hidden = false; let entered = '';
  const show = () => { $('pinDots').textContent = '●'.repeat(entered.length) + '○'.repeat(4 - entered.length); };
  show();
  p.onclick = (e) => {
    const k = e.target.dataset.pin; if (k === undefined) return;
    if (k === 'x') { p.hidden = true; return; }
    entered += k; show();
    if (entered.length === 4) { p.hidden = true; if (entered === settings.pin) openParent(); else log('wrong PIN'); }
  };
}

function openParent() { $('parent').hidden = false; refresh(); clearInterval(refreshTimer); refreshTimer = setInterval(refresh, 1000); }
let refreshTimer = null;
function closeParent() { $('parent').hidden = true; clearInterval(refreshTimer); }

function row(ok, label, detail) { return `<div class="chk ${ok === true ? 'ok' : ok === false ? 'bad' : 'warn'}"><span>${ok === true ? '✔' : ok === false ? '✖' : '•'}</span><b>${label}</b><i>${detail || ''}</i></div>`; }
let battery = null;
navigator.getBattery?.().then((b) => { battery = b; });
function refresh() {
  const docked = state.place === 'docked';
  const front = car.servos.front, cal = front && front.home !== undefined;
  $('checklist').innerHTML = [
    row(btOk && btRemembers, 'Bluetooth', !btOk ? 'missing: use Chrome on Android' : btRemembers ? 'ok, remembers devices' : 'turn on the two Chrome flags (see the plan)'),
    row(car.up, 'Car', car.up ? `connected · firmware v${car.fw ?? '?'} ${car.build ?? ''}` : 'not connected'),
    row(tt.up, 'Turntable', tt.up ? `connected · head ${headHeading().toFixed(0)}° from forward` : 'not connected'),
    row(docked ? true : null, 'Place', docked ? `docked on the car · tool: ${settings.tool}` : `off the car (creature) · phone angle ${motion.pitch.toFixed(0)}°, dock angle ${settings.dockPitch}°${atDockAngle() ? ' (at dock angle)' : ''}`),
    row(settings.tool !== 'blade' || cal ? true : false, 'Blade limits', cal ? `home ${front.home}°, up ${front.up < 900 ? front.up : front.max}°` : 'set them on the test page first'),
    row(cam.ready ? true : null, 'Camera', cam.on ? (cam.ready ? 'on' : 'starting') : state.asleep ? 'off (asleep)' : docked ? 'off (docked)' : 'off'),
    row(battery ? battery.level > 0.3 || battery.charging : null, 'Phone battery', battery ? `${Math.round(battery.level * 100)}%${battery.charging ? ', charging' : ''}` : 'unknown'),
    row(ears.on ? true : null, 'Ears', ears.on ? `listening (loudness only)${ears.music ? ' · hears music' : ''}` : state.asleep ? 'off (asleep)' : 'off: allow the microphone'),
    row(null, 'Friendship', `${friendship().icon} ${friendship().name} · ${daysTogether()} days together${favourite() ? ' · favourite game: ' + favourite() : ''}`),
    row(null, 'Scrappy', `${state.asleep ? 'asleep' : 'awake'} · energy ${pct(mind.energy)}, play ${pct(mind.play)}, affection ${pct(mind.affection)}${state.activity ? ' · doing: ' + state.activity : ''}`),
  ].join('');
  $('facesList').textContent = L.faces.length ? 'Knows: ' + L.faces.map((f) => f.name).join(', ') : 'No faces taught yet (until then, any face counts as ' + settings.kidName + ')';
  $('log').textContent = logLines.slice(-40).join('\n');
}
const pct = (v) => Math.round(v * 100) + '%';

export function startParent() {
  $('pClose').onclick = closeParent;
  $('pCar').onclick = () => connectCar(true);
  $('pTT').onclick = () => connectTurntable(true);
  $('pDock').onclick = () => { saveSettings({ dockPitch: Math.round(motion.pitch) }); log('dock angle set to ' + Math.round(motion.pitch) + '°'); };
  $('pForward').onclick = () => { setForward(); log('head forward set'); };
  $('pFaceFwd').onclick = () => faceForward();
  $('pRelax').onclick = () => send({ c: 'relax' });
  $('pName').value = settings.name; $('pName').onchange = () => saveSettings({ name: $('pName').value.trim() || 'Scrappy' });
  $('pVol').value = settings.volume; $('pVol').oninput = () => saveSettings({ volume: +$('pVol').value });
  $('pFlip').checked = settings.flip; $('pFlip').onchange = () => saveSettings({ flip: $('pFlip').checked });
  $('pStuck').checked = settings.stuck; $('pStuck').onchange = () => saveSettings({ stuck: $('pStuck').checked });
  $('pEdge').checked = settings.edgeStop; $('pEdge').onchange = () => { saveSettings({ edgeStop: $('pEdge').checked }); send({ c: 'edge', on: settings.edgeStop ? 1 : 0 }); };
  $('pTool').value = settings.tool; $('pTool').onchange = () => { saveSettings({ tool: $('pTool').value }); if (state.place === 'docked') applyTool(); };
  $('pPin').onchange = () => { if (/^\d{4}$/.test($('pPin').value)) { saveSettings({ pin: $('pPin').value }); log('PIN changed'); } $('pPin').value = ''; };
  $('pFaceName').value = settings.kidName;
  $('pTeach').onclick = async () => {
    const name = $('pFaceName').value.trim() || settings.kidName;
    $('teachMsg').textContent = `Hold the phone so ${name}'s face fills the middle of the camera, about 50 cm away…`;
    try { const n = await teachFace(name); $('teachMsg').textContent = `Learned ${name} (${n} looks). Teach again in different light to make it stronger.`; }
    catch (e) { $('teachMsg').textContent = 'Couldn\'t learn it: ' + e.message; }
  };
  $('pForget').onclick = () => { forgetFaces(); $('teachMsg').textContent = 'Forgot all faces.'; };
  $('pResetLife').onclick = () => { if (confirmTwice()) { resetLife(); log('memories started over'); } };
  $('pBed').value = settings.bedtime; $('pBed').onchange = () => saveSettings({ bedtime: $('pBed').value });
  $('pWake').value = settings.wakeTime; $('pWake').onchange = () => saveSettings({ wakeTime: $('pWake').value });
  $('pStartle').checked = settings.startle; $('pStartle').onchange = () => saveSettings({ startle: $('pStartle').checked });
  $('pDance').checked = settings.danceToMusic; $('pDance').onchange = () => saveSettings({ danceToMusic: $('pDance').checked });
  $('pKid').value = settings.kidName; $('pKid').onchange = () => saveSettings({ kidName: $('pKid').value.trim() || 'Kaleb' });
  // Eye colours Kaleb can pick from (a parent picks here for now).
  const COLOURS = [[47, 230, 208], [80, 170, 255], [120, 255, 120], [255, 200, 60], [255, 120, 40], [255, 90, 170], [180, 120, 255], [255, 255, 255]];
  $('pColours').innerHTML = COLOURS.map((c, i) => `<button data-c="${i}" style="background:rgb(${c})"></button>`).join('');
  $('pColours').onclick = (e) => { const i = e.target.dataset.c; if (i !== undefined) saveSettings({ colour: COLOURS[i] }); };
}

// A second tap within 3 s confirms (no browser dialogs: they can freeze the page on the phone).
let armed = 0;
function confirmTwice() { if (Date.now() - armed < 3000) { armed = 0; return true; } armed = Date.now(); log('tap again within 3 s to confirm'); return false; }
