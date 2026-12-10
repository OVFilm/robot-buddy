// Big picture buttons for Kaleb (no reading needed). Tap the screen (not Lumi) to bring them up;
// they tuck away on their own. During a game there's one big red stop hand instead.
import { bus } from './bus.js';
import { COSTUMES } from './costumes.js';
import { COLOURS } from './customize.js';
import * as G from './droid.js';
import { sounds } from './babble.js';

const COSTUME_ICONS = {
  santa: '🎅', elf: '🧝', reindeer: '🦌', snowman: '⛄', pumpkin: '🎃', witch: '🧙', superhero: '🦸', pirate: '🏴‍☠️', crown: '👑', party: '🥳',
  wizard: '🪄', astronaut: '🧑‍🚀', hardhat: '👷', trashcrew: '🚛', firefighter: '🧑‍🚒', chef: '🧑‍🍳', cowboy: '🤠', bunny: '🐰',
  leprechaun: '☘️', valentine: '💖', canada: '🍁', shades: '😎', dino: '🦖',
};
const HOLOS = [['garbageTruck', '🚛'], ['dumpTruck', '🚚'], ['excavator', '🏗️'], ['bulldozer', '🚜'], ['crane', '🏗️'], ['fireTruck', '🚒'],
  ['rocket', '🚀'], ['trex', '🦖'], ['shark', '🦈'], ['solarSystem', '🪐'], ['helicopter', '🚁'], ['airplane', '✈️'], ['submarine', '🌊']];
const SWATCH = ['red', 'orange', 'yellow', 'green', 'teal', 'light blue', 'blue', 'purple', 'pink', 'white', 'rainbow'];

const HOME = [
  { icon: '🙈', bg: '#3b82f6', go: () => openMenu('hide'), menu: true },
  { icon: '🚦', bg: '#ef4444', go: G.redLight },
  { icon: '🏃', bg: '#f59e0b', go: G.chase },
  { icon: '👀', bg: '#8b5cf6', go: G.peekaboo },
  { icon: '💃', bg: '#ec4899', go: () => G.danceParty() },
  { icon: '🧊', bg: '#06b6d4', go: G.freezeDance },
  { icon: '🎩', bg: '#10b981', go: () => openMenu('costume'), menu: true },
  { icon: '🎨', bg: '#f97316', go: () => openMenu('colour'), menu: true },
  { icon: '✨', bg: '#6366f1', go: () => openMenu('holo'), menu: true },
  { icon: '😴', bg: '#334155', go: () => G.goToSleep() },
];

let tray, grid, stopBtn, hideTimer = null;
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
function btn(icon, bg, fn, small) {
  const b = el('button', 'dbtn' + (small ? ' small' : ''));
  if (icon.startsWith('#') || icon.startsWith('rgb') || icon === 'rainbow') { b.classList.add('swatch'); b.style.background = icon === 'rainbow' ? 'conic-gradient(red, orange, yellow, lime, cyan, blue, violet, red)' : icon; }
  else { b.textContent = icon; if (bg) b.style.background = bg; }
  b.addEventListener('click', (e) => { e.stopPropagation(); sounds.boop(); fn(); });
  return b;
}

export function openTray() {
  if (G.D.game) return;
  showHome();
  tray.classList.remove('hidden');
  bump();
}
export function closeTray() { tray.classList.add('hidden'); grid.classList.add('hidden'); clearTimeout(hideTimer); }
function bump(ms = 15000) { clearTimeout(hideTimer); hideTimer = setTimeout(closeTray, ms); }
function run(fn) { closeTray(); Promise.resolve().then(fn).catch((e) => console.warn('game', e)); }

function showHome() {
  grid.classList.add('hidden');
  tray.innerHTML = '';
  for (const h of HOME) tray.appendChild(btn(h.icon, h.bg, () => (h.menu ? h.go() : run(h.go))));
}
function openMenu(kind) {
  bump(25000);
  grid.innerHTML = '';
  grid.appendChild(btn('⬅️', '#475569', () => { grid.classList.add('hidden'); tray.classList.remove('hidden'); bump(); }));
  if (kind === 'hide') {
    grid.appendChild(btn('🙈', '#3b82f6', () => run(G.hideAndSeek)));   // he hides, Lumi seeks
    grid.appendChild(btn('🔍', '#22c55e', () => run(G.findLumi)));       // Lumi hides, he finds
  } else if (kind === 'costume') {
    grid.appendChild(btn('🚫', '#64748b', () => run(() => G.wearCostume(null))));
    for (const id of Object.keys(COSTUMES)) grid.appendChild(btn(COSTUME_ICONS[id] || '🎩', '#1e293b', () => run(() => G.wearCostume(id))));
  } else if (kind === 'colour') {
    for (const n of SWATCH) { const c = COLOURS[n]; grid.appendChild(btn(c === 'rainbow' ? 'rainbow' : `rgb(${c.join(',')})`, null, () => run(() => G.setColour(n)))); }
  } else if (kind === 'holo') {
    for (const [id, icon] of HOLOS) grid.appendChild(btn(icon, '#1e293b', () => run(() => G.hologram(id))));
  }
  tray.classList.add('hidden');
  grid.classList.remove('hidden');
}

export function startDroidUI() {
  // The old talking-mode buttons aren't used in droid mode.
  document.getElementById('chin')?.classList.add('hidden');
  tray = el('div', 'dtray hidden'); grid = el('div', 'dgrid hidden');
  stopBtn = el('button', 'dstop hidden', '✋');
  stopBtn.addEventListener('click', (e) => { e.stopPropagation(); G.stopEverything(); });
  document.body.append(tray, grid, stopBtn);
  // Taps on the panels shouldn't reach Lumi underneath.
  for (const x of [tray, grid]) x.addEventListener('pointerdown', (e) => { e.stopPropagation(); bump(); });
  bus.on('droidTray', ({ open }) => (open ? openTray() : closeTray()));
  bus.on('droidGame', ({ game }) => { stopBtn.classList.toggle('hidden', !game); if (game) closeTray(); });
}
