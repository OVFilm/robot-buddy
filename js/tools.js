// Phone tools for the chief engineer, and the invention log.
// The robot lives in the phone, so it can use the phone's hardware: screen light, tilt sensor
// (spirit level), clock (stopwatch), microphone (sound meter), camera (scavenger hunt, invention photos).
import { mem, save } from './memory.js';
import { bus, sleep } from './bus.js';
import { speak, emote, getFace, brain } from './brain.js';
import { SFX } from './sound.js';
import { hud } from './hud.js';
import { vision, getVideo, centerColor } from './vision.js';
import { addr, kidName, P } from './persona.js';
import * as Life from './life.js';

const has = (t, ...p) => p.some((x) => t.includes(' ' + x + ' '));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- Tool panel (full screen, over the face) ----------
const css = document.createElement('style');
css.textContent = `
#tool { position: fixed; inset: 0; z-index: 20; display: none; flex-direction: column; align-items: center; justify-content: center; background: rgba(0,0,0,.88); color: #bffcf3; font-family: ui-monospace, 'Roboto Mono', Menlo, monospace; text-align: center; }
#tool.on { display: flex; }
#tool .t-title { font: 600 14px ui-monospace, monospace; letter-spacing: .08em; color: #7ff3e4; opacity: .85; margin-bottom: 14px; }
#tool .t-big { font: 700 min(22vw, 26vh) / 1 ui-monospace, 'Roboto Mono', monospace; color: #e8fffb; text-shadow: 0 0 24px rgba(47,230,208,.6); font-variant-numeric: tabular-nums; }
#tool .t-sub { font-size: 15px; margin-top: 12px; opacity: .85; }
#tool .t-close { position: absolute; top: 14px; right: 16px; width: 48px; height: 48px; border-radius: 50%; border: 1px solid rgba(47,230,208,.5); background: rgba(0,0,0,.5); color: #7ff3e4; font: 700 22px system-ui; }
#tool.light { background: #fffaf0; }
#tool.light .t-close { color: #555; border-color: #ccc; background: #fff; }
#tool .lvl { position: relative; width: min(64vmin, 360px); height: min(64vmin, 360px); border-radius: 50%; border: 2px solid rgba(47,230,208,.6); }
#tool .lvl::before, #tool .lvl::after { content: ''; position: absolute; background: rgba(47,230,208,.35); }
#tool .lvl::before { left: 50%; top: 0; bottom: 0; width: 1px; } #tool .lvl::after { top: 50%; left: 0; right: 0; height: 1px; }
#tool .ring0 { position: absolute; left: 50%; top: 50%; width: 22%; height: 22%; transform: translate(-50%,-50%); border-radius: 50%; border: 1px dashed rgba(127,243,228,.7); }
#tool .bub { position: absolute; left: 50%; top: 50%; width: 18%; height: 18%; margin: -9% 0 0 -9%; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #eafffb, #2fe6d0 60%, #0f8f80); box-shadow: 0 0 20px rgba(47,230,208,.8); }
#tool .bub.ok { background: radial-gradient(circle at 35% 35%, #fff, #7dff9c 60%, #1c9c45); box-shadow: 0 0 26px rgba(125,255,156,.9); }
#tool .meter { width: min(80vw, 520px); height: 34px; border: 1px solid rgba(47,230,208,.6); border-radius: 18px; overflow: hidden; margin-top: 18px; }
#tool .meter i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #2fe6d0, #ffd84a 70%, #ff5c5c); transition: width .08s; }
#tool img { max-width: 70vw; max-height: 58vh; border-radius: 12px; border: 1px solid rgba(47,230,208,.5); box-shadow: 0 0 30px rgba(47,230,208,.25); }
#tool .gal { display: flex; gap: 12px; overflow-x: auto; max-width: 92vw; padding: 6px; }
#tool .gal figure { margin: 0; flex: 0 0 auto; width: 150px; } #tool .gal img { width: 150px; height: 110px; object-fit: cover; max-width: none; }
#tool .gal figcaption { font-size: 12px; margin-top: 4px; }
#tool .swatch { width: min(40vmin, 220px); height: min(40vmin, 220px); border-radius: 24px; margin: 8px auto; box-shadow: 0 0 40px currentColor; }
#flash { position: fixed; inset: 0; background: #fff; z-index: 30; opacity: 0; pointer-events: none; transition: opacity .25s; }
`;
document.head.appendChild(css);
const el = document.createElement('div'); el.id = 'tool'; document.body.appendChild(el);
const flashEl = document.createElement('div'); flashEl.id = 'flash'; document.body.appendChild(flashEl);
let onClose = null;
function open(html, { light = false, close } = {}) {
  el.innerHTML = `<button class="t-close" aria-label="Close">✕</button>${html}`;
  el.classList.add('on'); el.classList.toggle('light', light);
  onClose = close || null;
  el.querySelector('.t-close').onclick = (e) => { e.stopPropagation(); closeTool(); };
  brain.busyTool = true;
}
export function closeTool() {
  if (!el.classList.contains('on')) return;
  el.classList.remove('on', 'light'); el.innerHTML = '';
  brain.busyTool = false;
  const f = onClose; onClose = null; f && f();
}
export const toolOpen = () => el.classList.contains('on');

// ---------- Screen light ----------
async function lightOn() {
  open('<div class="t-title" style="color:#888">SCREEN LIGHT · TAP ✕ TO TURN OFF</div>', { light: true, close: () => speak('Lights off.') });
  getFace().setDim(0.15);
  await speak('Lights on.');
  setTimeout(() => getFace().setDim(1), 300);
  return false;
}

// ---------- Spirit level ----------
let levelHandler = null;
async function spiritLevel() {
  open(`<div class="t-title">SPIRIT LEVEL</div><div class="lvl"><div class="ring0"></div><div class="bub" id="bub"></div></div><div class="t-sub" id="lvlTxt">Lay me flat on the thing you're checking.</div>`,
    { close: () => { removeEventListener('devicemotion', levelHandler); levelHandler = null; } });
  await speak('Spirit level ready. Lay me flat on whatever you\'re checking, or hold my edge against it.');
  let okSince = 0, announced = 0;
  levelHandler = (e) => {
    const g = e.accelerationIncludingGravity; if (!g || g.x == null) return;
    const bub = document.getElementById('bub'), txt = document.getElementById('lvlTxt'); if (!bub) return;
    const flat = Math.abs(g.z) > Math.max(Math.abs(g.x), Math.abs(g.y));
    let ax, ay, worst;
    if (flat) { ax = Math.atan2(g.x, Math.abs(g.z)) * 57.3; ay = Math.atan2(g.y, Math.abs(g.z)) * 57.3; worst = Math.max(Math.abs(ax), Math.abs(ay)); }
    else { const roll = Math.atan2(g.x, g.y) * 57.3; const d = ((roll % 90) + 135) % 90 - 45; ax = d; ay = 0; worst = Math.abs(d); }
    bub.style.transform = `translate(${Math.max(-40, Math.min(40, -ax * 2))}%, ${Math.max(-40, Math.min(40, ay * 2))}%)`;
    const ok = worst < 1;
    bub.classList.toggle('ok', ok);
    txt.textContent = ok ? 'LEVEL' : `${worst.toFixed(1)}° off`;
    const now = performance.now();
    if (ok) { if (!okSince) okSince = now; if (now - okSince > 900 && now - announced > 6000) { announced = now; SFX.happy(); speak('Perfectly level.', { react: true }); } }
    else okSince = 0;
  };
  addEventListener('devicemotion', levelHandler);
  return false;
}

// ---------- Stopwatch ----------
let swRaf = 0;
async function stopwatch() {
  open(`<div class="t-title">STOPWATCH · TAP ANYWHERE TO STOP</div><div class="t-big" id="swT">0.0</div><div class="t-sub" id="swSub">Get ready…</div>`, { close: () => cancelAnimationFrame(swRaf) });
  await speak('Stopwatch ready. On your marks.', { important: true });
  await speak('Get set.', { important: true, noBeeps: true });
  await sleep(300);
  SFX.tada();
  hud('Timer running');
  const t0 = performance.now();
  document.getElementById('swSub').textContent = 'GO!';
  speak('Go!', { important: true, noBeeps: true });
  const tick = () => { const e = document.getElementById('swT'); if (!e) return; e.textContent = ((performance.now() - t0) / 1000).toFixed(1); swRaf = requestAnimationFrame(tick); };
  tick();
  await new Promise((resolve) => {
    const stop = (ev) => { ev.stopPropagation(); el.removeEventListener('pointerdown', stop); resolve(); };
    setTimeout(() => el.addEventListener('pointerdown', stop), 400);
  });
  cancelAnimationFrame(swRaf);
  const secs = (performance.now() - t0) / 1000;
  document.getElementById('swSub').textContent = 'Stopped';
  mem.stats.bestTime = mem.stats.bestTime ? Math.min(mem.stats.bestTime, secs) : secs; save();
  Life.diary(`I timed you: ${secs.toFixed(1)} seconds`);
  emote('proud', 2500);
  await speak(`${secs.toFixed(1)} seconds. ${secs < 5 ? 'Remarkably quick.' : secs < 20 ? 'Very respectable.' : 'Steady and determined.'}`, { important: true });
  await sleep(1500); closeTool();
  return false;
}

// ---------- Sound meter ----------
async function soundMeter() {
  open(`<div class="t-title">SOUND METER</div><div class="t-big" id="dbT">--</div><div class="meter"><i id="dbBar"></i></div><div class="t-sub" id="dbSub">Get ready…</div>`);
  await speak('Sound meter ready. When I say go, make the loudest sound you can.', { important: true });
  await sleep(300);
  await speak('Three, two, one, go!', { important: true, noBeeps: true });
  let peak = 0;
  const off = bus.on('micLevel', (rms) => {
    const db = Math.max(30, Math.min(110, 20 * Math.log10(Math.max(1e-4, rms)) + 92));
    peak = Math.max(peak, db);
    const t = document.getElementById('dbT'), b = document.getElementById('dbBar');
    if (t) t.textContent = Math.round(db); if (b) b.style.width = `${(db - 30) / 80 * 100}%`;
  });
  document.getElementById('dbSub').textContent = 'GO!';
  await sleep(4000);
  off && off();
  const p = Math.round(peak);
  document.getElementById('dbSub').textContent = `Peak: ${p}`;
  hud(`Peak volume: ${p}`);
  const cmp = p >= 95 ? 'Louder than a garbage truck. Impressive lungs.' : p >= 85 ? 'About as loud as a lawnmower.' : p >= 72 ? 'About as loud as a vacuum cleaner.' : p >= 55 ? 'About as loud as people talking.' : 'Practically a whisper. Was that a stealth test?';
  emote(p >= 85 ? 'surprised' : 'happy', 2500);
  await speak(`Peak reading: ${p}. ${cmp}`, { important: true });
  await sleep(1500); closeTool();
  return false;
}

// ---------- Scavenger hunt (colours, with the camera) ----------
const HUNT = ['red', 'blue', 'green', 'yellow', 'orange', 'purple', 'white', 'pink'];
const SW = { red: '#ff4646', blue: '#4696ff', green: '#46eb6e', yellow: '#ffe13c', orange: '#ff9628', purple: '#aa6eff', white: '#f0f4ff', pink: '#ff6ebe' };
async function scavengerHunt() {
  if (!vision.ready) return say('My camera isn\'t on, so I can\'t play that one. A grown-up can turn it on in my settings.');
  const rounds = [...HUNT].sort(() => Math.random() - 0.5).slice(0, 4);
  let found = 0, stopped = false;
  open(`<div class="t-title">SCAVENGER HUNT</div><div class="swatch" id="sw"></div><div class="t-sub" id="huntTxt"></div>`, { close: () => { stopped = true; } });
  await speak(`Scavenger hunt. I'll name a colour. Find something that colour and hold it up to my camera.`, { important: true });
  for (let i = 0; i < rounds.length && !stopped; i++) {
    const c = rounds[i];
    const swEl = document.getElementById('sw'), tx = document.getElementById('huntTxt'); if (!swEl) break;
    swEl.style.background = SW[c]; swEl.style.color = SW[c]; tx.textContent = `Find something ${c.toUpperCase()}`;
    await speak(`${i === 0 ? 'First' : i === rounds.length - 1 ? 'Last one' : 'Next'}: find something ${c}. Go!`, { important: true });
    const t0 = performance.now(); let hits = 0, ok = false;
    while (!stopped && performance.now() - t0 < 45000) {
      await sleep(450);
      const seen = centerColor();
      hits = seen === c ? hits + 1 : 0;
      if (hits >= 2) { ok = true; break; }
    }
    if (stopped) break;
    if (ok) { found++; SFX.tada(); emote('joy', 2000); hud(`${cap(c)} confirmed`); await speak(`${cap(c)} confirmed. ${Math.round((performance.now() - t0) / 1000)} seconds.`, { important: true }); }
    else { emote('focused', 1500); await speak(`Time's up for ${c}. A tricky one.`, { important: true }); }
  }
  if (!stopped) { emote('proud', 3000); await speak(`Hunt complete. You found ${found} out of ${rounds.length}. ${found === rounds.length ? 'A perfect score.' : 'Well played.'}`, { important: true }); closeTool(); }
  return false;
}

// ---------- Invention log ----------
const DB = 'robotBuddy', STORE = 'inventions';
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function dbPut(rec) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(rec); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
export async function allInventions() { try { const d = await db(); return await new Promise((res) => { const q = d.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => res(q.result.sort((a, b) => a.at - b.at)); q.onerror = () => res([]); }); } catch (e) { return []; } }
export async function deleteInvention(id) { const d = await db(); const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(id); mem.inventions = (mem.inventions || []).filter((x) => x.id !== id); save(); }

function snapshot() {
  const v = getVideo();
  if (!v || !v.videoWidth) return null;
  const w = 480, h = Math.round(v.videoHeight / v.videoWidth * w);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (vision.flipX !== false) { g.translate(w, 0); g.scale(-1, 1); }   // un-mirror the selfie camera
  g.drawImage(v, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.72);
}

let draft = null;
async function logInvention(askFn) {
  emote('focused', 0);
  hud('Invention archive: open');
  let img = null;
  if (vision.ready) {
    open(`<div class="t-title">INVENTION ARCHIVE</div><div class="t-big" id="cd">3</div><div class="t-sub">Hold it up to my camera</div>`);
    await speak('Excellent. Hold it up in front of my camera.', { important: true });
    for (const n of [3, 2, 1]) { const e = document.getElementById('cd'); if (e) e.textContent = n; SFX.chirp(); await sleep(800); }
    img = snapshot();
    flashEl.style.opacity = 1; setTimeout(() => (flashEl.style.opacity = 0), 120);
    if (img) el.innerHTML = `<div class="t-title">INVENTION ARCHIVE</div><img src="${img}" alt="">`;
    await sleep(500);
  }
  draft = { id: 'inv' + Date.now(), at: Date.now(), img };
  return askFn(img ? 'Captured. What is this invention called?' : 'Logging a new invention. What is it called?', 'curious', { type: 'invName' });
}
export async function inventionAnswer(p, t, raw, askFn) {
  if (!draft) return undefined;
  if (p.type === 'invName') {
    draft.name = raw.trim().replace(/^(it'?s called|its called|it is called|the name is|its|it is|um|uh)\s+/i, '').split(/\s+/).slice(0, 4).join(' ') || 'Untitled';
    draft.name = draft.name.replace(/^./, (c) => c.toUpperCase());
    return askFn(`${draft.name}. And what does it do?`, 'curious', { type: 'invDoes' });
  }
  if (p.type === 'invDoes') {
    draft.does = raw.trim().replace(/^(it|it can|it will)\s+/i, '').slice(0, 120);
    try { await dbPut(draft); } catch (e) { /* storage full or unavailable */ }
    mem.inventions = mem.inventions || [];
    mem.inventions.push({ id: draft.id, name: draft.name, does: draft.does, at: draft.at });
    save();
    const n = mem.inventions.length, name = draft.name;
    Life.diary(`you showed me your invention, the ${name}`); Life.bondUp(5);
    draft = null;
    closeTool();
    emote('proud', 3000); SFX.tada();
    hud(`Archived: ${name} (#${n})`);
    await speak(`Logged in the invention archive. ${name}, invented by ${kidName()}. That makes ${n} invention${n === 1 ? '' : 's'} on file.`, { important: true });
    return false;
  }
  return undefined;
}
async function showInventions(t) {
  const list = mem.inventions || [];
  if (!list.length) return say(`The invention archive is empty, ${addr()}. Show me something you've built, and say: remember my invention.`);
  const recs = await allInventions();
  const byId = Object.fromEntries(recs.map((r) => [r.id, r]));
  const named = list.find((x) => has(t, ...x.name.toLowerCase().split(' ').filter((w) => w.length > 2)));
  if (named) {
    const r = byId[named.id];
    open(`<div class="t-title">INVENTION ARCHIVE · ${named.name.toUpperCase()}</div>${r && r.img ? `<img src="${r.img}" alt="">` : ''}<div class="t-sub"></div>`);
    el.querySelector('.t-sub').textContent = named.does ? `It ${named.does}` : '';
    await speak(`${named.name}. Invented on ${new Date(named.at).toLocaleDateString('en-CA', { month: 'long', day: 'numeric' })}.${named.does ? ' It ' + named.does + '.' : ''}`, { important: true });
    return false;
  }
  open(`<div class="t-title">INVENTION ARCHIVE · ${list.length} ON FILE</div><div class="gal">${list.slice().reverse().map((x) => `<figure>${byId[x.id]?.img ? `<img src="${byId[x.id].img}" alt="">` : '<div style="width:150px;height:110px;border:1px dashed #2fe6d0;border-radius:12px"></div>'}<figcaption></figcaption></figure>`).join('')}</div>`);
  el.querySelectorAll('figcaption').forEach((f, i) => (f.textContent = list.slice().reverse()[i].name));
  await speak(`You have ${list.length} invention${list.length === 1 ? '' : 's'} on file. The most recent is ${list[list.length - 1].name}.`, { important: true });
  return false;
}

async function say(text) { await speak(text, { important: true }); return false; }

// ---------- Voice entry point ----------
// Does this sound like a request for a tool? (No side effects.)
export function detectTool(t) {
  if (has(t, 'lights on', 'light on', 'flashlight', 'torch', 'turn on the light', 'turn on a light', 'its dark', 'too dark', 'i cant see')) return 'light';
  if (has(t, 'spirit level', 'is it straight', 'is this straight')) return 'level';
  if (has(t, 'stopwatch', 'stop watch', 'time me', 'how fast can i')) return 'stopwatch';
  if (has(t, 'sound meter', 'how loud', 'loudest', 'decibel', 'volume meter')) return 'sound';
  if (has(t, 'scavenger hunt', 'scavenger', 'treasure hunt', 'colour hunt', 'color hunt')) return 'hunt';
  if (has(t, 'my inventions', 'invention archive', 'remember my invention', 'take a picture', 'take a photo', 'new invention')) return 'inventions';
  if (has(t, 'toolkit', 'what tools')) return 'toolkit';
  return null;
}
export async function tryTool(t, raw, askFn) {
  if (toolOpen() && has(t, 'close', 'done', 'stop', 'exit', 'lights off', 'turn off')) { closeTool(); return false; }
  if (has(t, 'lights on', 'light on', 'flashlight', 'torch', 'turn on the light', 'turn on a light', 'its dark', 'too dark', 'i cant see')) return lightOn();
  if (has(t, 'spirit level', 'level', 'is it straight', 'is this straight', 'straight', 'tilted')) return spiritLevel();
  if (has(t, 'stopwatch', 'stop watch', 'time me', 'race', 'how fast can i')) return stopwatch();
  if (has(t, 'sound meter', 'how loud', 'loudest', 'decibel', 'volume meter')) return soundMeter();
  if (has(t, 'scavenger hunt', 'scavenger', 'treasure hunt', 'colour hunt', 'color hunt')) return scavengerHunt();
  if (has(t, 'my inventions', 'invention archive', 'inventions', 'show me the', 'show me my') && (has(t, 'show', 'how many', 'what', 'list') || has(t, 'inventions'))) {
    if (has(t, 'invention', 'inventions', 'archive') || (mem.inventions || []).some((x) => has(t, ...x.name.toLowerCase().split(' ').filter((w) => w.length > 2)))) return showInventions(t);
  }
  if (has(t, 'my invention', 'i built', 'look what i', 'look at this', 'take a picture', 'take a photo', 'remember this', 'save this', 'new invention')) return logInvention(askFn);
  if (has(t, 'toolkit', 'tools', 'what tools')) return say('My toolkit: a screen light, a spirit level, a stopwatch, a sound meter, a scavenger hunt, and the invention archive. Just ask for any of them.');
  return undefined;
}
