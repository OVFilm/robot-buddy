// Small shared helpers: an event bus, saved settings, a log, timing.
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const now = () => performance.now();

const handlers = {};
export const bus = {
  on(ev, fn) { (handlers[ev] ||= new Set()).add(fn); return () => handlers[ev].delete(fn); },
  emit(ev, data) { for (const fn of handlers[ev] || []) { try { fn(data); } catch (e) { log('error in ' + ev + ': ' + e.message); } } },
};

// Settings and Scrappy's memory survive reloads (localStorage, one key per item).
export const store = {
  get(k, d) { try { const v = localStorage.getItem('s4.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('s4.' + k, JSON.stringify(v)); } catch (e) {} },
};

// Defaults for everything a parent can change.
const DEFAULTS = {
  name: 'Scrappy', colour: [47, 230, 208], volume: 0.8, pin: '2512',
  tool: 'blade',                 // blade | trailer | none
  kick: 0.70, crawl: 0.20,       // motor tuning found on the test page
  flip: true, stuck: false,      // turntable direction / reconnect quirk
  dockPitch: -20,                // phone angle on the turntable (degrees, - = looking down); set from the parent menu
  edgeStop: true, startle: true,
  driveSpeed: 0.8, pushSpeed: 0.6,
  bedtime: '19:30', wakeTime: '07:00', danceToMusic: true,
  kidName: 'Kaleb',
};
export const settings = { ...DEFAULTS, ...store.get('settings', {}) };
export function saveSettings(patch) { Object.assign(settings, patch); store.set('settings', settings); bus.emit('settings', settings); }

// A rolling log the parent menu can show.
export const logLines = [];
export function log(msg) {
  const line = new Date().toTimeString().slice(0, 8) + ' ' + msg;
  logLines.push(line); if (logLines.length > 300) logLines.shift();
  console.log('[scrappy]', msg);
  bus.emit('log', line);
}
