// Heads-up display: short assistant-style readouts in the corner of the screen
// ("Scanning...", "Identity confirmed: Kaleb", "Battery 82%") and a ring while it listens.
import { bus } from './bus.js';

const box = document.getElementById('hud');
const ring = document.getElementById('hudRing');
const lines = [];

export function hud(text, ms = 3200) {
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'hudLine';
  el.textContent = '› ' + text;
  box.appendChild(el);
  lines.push(el);
  while (lines.length > 4) lines.shift().remove();
  // Lines like "Accessing knowledge base…" mean it's working something out: show the thinking ring.
  if (/…$/.test(text) && !/^Listening/.test(text)) bus.emit('thinking', { on: true, ms: Math.min(ms, 1800) });
  setTimeout(() => { el.classList.add('fade'); setTimeout(() => { el.remove(); const i = lines.indexOf(el); if (i >= 0) lines.splice(i, 1); }, 600); }, ms);
}
export function hudRing(on) { ring?.classList.toggle('on', !!on); }

const MARKER_NAMES = { 1: 'Mission card: Garbage Patrol', 2: 'Mission card: Party Protocol', 3: 'Mission card: Sentry Mode', 4: 'Mission card: Sleep Mode',
  20: 'Attachment: claw', 21: 'Attachment: forklift', 22: 'Attachment: bulldozer blade', 23: 'Attachment: pen plotter', 24: 'Attachment: catapult', 25: 'Attachment: punch arm',
  30: 'Object: dumpster', 31: 'Location: dump zone', 32: 'Target acquired' };

export function startHud() {
  bus.on('listening', ({ on }) => { hudRing(on); if (on) hud('Listening…', 2000); });
  bus.on('heard', ({ text, error }) => { if (error === 'network') hud('Speech link offline (needs internet)', 4000); });
  bus.on('faceAppeared', () => hud('Face detected', 1800));
  bus.on('recognized', ({ name }) => hud(`Identity confirmed: ${name}`));
  bus.on('marker', (m) => { const n = MARKER_NAMES[m.id] || (m.id >= 10 && m.id <= 19 ? `Debris cube #${m.id - 9}` : null); if (n) hud(n); });
  bus.on('battery', (b) => { if (b.level != null) hud(`Battery ${Math.round(b.level * 100)}%${b.charging ? ' · charging' : ''}`, 2600); });
  bus.on('bodyConnected', () => hud('Drive system online'));
  bus.on('bodyDisconnected', () => hud('Drive system offline'));
  bus.on('tipped', () => hud('Warning: orientation fault'));
  bus.on('edge', () => hud('Edge detected · stopping'));
}
