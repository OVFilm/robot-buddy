// Persistent memory: names, settings, stats. Stored in localStorage with a backup copy.
const KEY = 'robotBuddy.memory.v1';

const DEFAULTS = {
  robotName: '',
  kidName: '',
  born: null,
  favColor: '',
  settings: {
    volume: 0.8,
    voicePitch: 1.25,
    voiceRate: 1.05,
    voiceName: '',    // chosen text-to-speech voice ('' = best British voice available)
    title: 'name',    // what Lumi calls him: his name, or a nickname (buddy / captain / partner ...)
    town: '',         // for weather
    camera: true,
    mic: true,
    bedtime: '19:30',
    wakeTime: '06:30',
    maxSpeed: 0.7,
    sleepAfterMin: 6,
    btAuto: true,
    voiceStyle: 'words', // words | mix (words + soft tones) | beeps
  },
  stats: { pets: 0, games: 0, feeds: 0, wakes: 0, parrots: 0 },
  family: [], // [{name, descriptors: []}] — used by face recognition
};

function merge(base, extra) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const k in extra) {
    if (extra[k] && typeof extra[k] === 'object' && !Array.isArray(extra[k]) && base[k] && typeof base[k] === 'object') {
      out[k] = merge(base[k], extra[k]);
    } else out[k] = extra[k];
  }
  return out;
}

function load() {
  for (const k of [KEY, KEY + '.bak']) {
    try {
      const raw = localStorage.getItem(k);
      if (raw) return merge(DEFAULTS, JSON.parse(raw));
    } catch (e) { /* try backup */ }
  }
  return structuredClone(DEFAULTS);
}

export const mem = load();
// Personality v2 (calm assistant): move old droid voice settings to the new defaults once.
if ((mem.personaVersion || 1) < 2) {
  mem.settings.voicePitch = 1.0;
  mem.settings.voiceRate = 1.0;
  mem.settings.voiceStyle = 'words';
  if (!mem.settings.title || mem.settings.title === 'sir') mem.settings.title = 'name';
  mem.personaVersion = 2;
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {}
}

// Lumi (v3): a lighter, younger, friendlier voice.
if ((mem.personaVersion || 1) < 3) {
  mem.settings.voicePitch = 1.25;
  mem.settings.voiceRate = 1.05;
  mem.settings.voiceStyle = 'words';
  mem.personaVersion = 3;
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {}
}

let saveTimer = null;
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const raw = JSON.stringify(mem);
    try {
      localStorage.setItem(KEY, raw);
      localStorage.setItem(KEY + '.bak', raw);
    } catch (e) { console.warn('save failed', e); }
  }, 300);
}

export function bump(stat, n = 1) {
  mem.stats[stat] = (mem.stats[stat] || 0) + n;
  save();
}

export function resetMemory() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(KEY + '.bak');
  location.reload();
}

export function exportMemory() { return JSON.stringify(mem, null, 2); }

// Ask the browser not to evict our storage.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
