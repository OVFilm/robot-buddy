// Things Kaleb can change about the robot just by asking: its colour, its eyes, its name,
// and what it calls him. Every change is instant and visible.
import { mem, save } from './memory.js';
import { speak, emote, getFace } from './brain.js';
import { SFX } from './sound.js';
import { hud } from './hud.js';
import { addr, kidName } from './persona.js';

export const COLOURS = {
  red: [255, 70, 70], orange: [255, 150, 40], yellow: [255, 225, 60], gold: [255, 200, 70], green: [70, 235, 110], lime: [170, 255, 70],
  teal: [47, 230, 208], turquoise: [47, 230, 208], cyan: [60, 220, 255], blue: [70, 150, 255], 'light blue': [120, 200, 255], 'dark blue': [60, 90, 255],
  purple: [170, 110, 255], violet: [170, 110, 255], pink: [255, 110, 190], white: [230, 240, 255], silver: [190, 205, 220], rainbow: 'rainbow',
};
const has = (t, ...p) => p.some((x) => t.includes(' ' + x + ' '));
export function colourIn(t) {
  // Longest names first, so "light blue" wins over "blue".
  return Object.keys(COLOURS).sort((a, b) => b.length - a.length).find((c) => t.includes(' ' + c + ' ')) || null;
}

// Change colour with a little flourish: the pixels scatter and re-form in the new colour.
export async function applyColour(name) {
  const face = getFace();
  const c = COLOURS[name];
  face.dissolve();
  await new Promise((r) => setTimeout(r, 450));
  if (c === 'rainbow') face.setRainbow(true);
  else { face.setRainbow(false); face.setColour(c); }
  mem.settings.faceColour = c === 'rainbow' ? mem.settings.faceColour : c;
  mem.settings.rainbow = c === 'rainbow';
  save();
  import('./life.js').then((L) => L.diary(`you made me ${name}`));
  face.assemble();
  hud(`Colour: ${name}`);
  SFX.tada();
  await new Promise((r) => setTimeout(r, 900));
}

const cleanName = (s) => s.trim().replace(/^(um|uh|like|maybe|how about|i want to call you|i wanna call you|call you|your name is|you are|youre|its|it is|i think|lets call you|name you|named)\s+/g, '').replace(/^(um|uh|like|maybe|how about|call you|your name is|the)\s+/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
export { cleanName };

const TITLES = ['sir', 'boss', 'captain', 'chief', 'commander', 'master', 'buddy', 'champ', 'professor', 'doctor'];
export function titleFrom(t) {
  const words = t.trim().split(' ');
  const found = TITLES.find((x) => has(t, x));
  if (found) return found;
  const kid = (mem.kidName || '').toLowerCase();
  const rest = words.filter((w) => !['just', 'my', 'name', 'call', 'me', 'you', 'can', 'please', kid].includes(w));
  if ((kid && has(t, kid)) || has(t, 'my name', 'just my name')) return rest.length === 0 ? 'name' : null;
  return null;
}

// Does this sound like a request to change the robot? (No side effects.)
export function detectCustomize(t) {
  const col = colourIn(t);
  // Wearing something and he says "make it purple": he means the outfit, not the robot.
  if (mem.costume?.id && / (make|turn|paint|colou?r|change) (it|that|this) /.test(t) && !/ (you|your|eyes|face) /.test(t)) return null;
  if (col && !has(t, 'my favourite', 'my favorite', 'favourite', 'favorite', 'what colour', 'what color', 'is it', 'i see', 'i like', 'i have')
      && (has(t, 'turn', 'change', 'make', 'be', 'go', 'switch', 'become') || has(t, 'your colour', 'your color', 'your eyes'))) return 'colour';
  if (has(t, 'normal colour', 'normal color', 'regular colour', 'regular color', 'colour back', 'color back')) return 'colour';
  if (has(t, 'what colour are you', 'what color are you')) return 'colourQ';
  if (has(t, 'eyes', 'eye') && has(t, 'bigger', 'larger', 'smaller', 'tinier', 'normal', 'big', 'small')) return 'eyes';
  if (/ (your name is|your new name is|ill call you|i will call you|i want to call you|change your name to|i name you|youre called|you are called) .+ $/.test(t)) return 'rename';
  if (/ call me .+ $/.test(t)) return 'title';
  return null;
}

// Returns undefined when it's not a customization request.
export async function tryCustomize(t) {
  const face = getFace();
  // --- Colour: "turn red", "change your colour to blue", "be rainbow", "can you be green"
  const col = colourIn(t);
  if (col && !has(t, 'my favourite', 'my favorite', 'favourite', 'favorite', 'what colour', 'what color', 'is it', 'i see', 'i like', 'i have')
      && (has(t, 'turn', 'change', 'make', 'be', 'go', 'switch', 'become') || has(t, 'your colour', 'your color', 'your eyes'))) {
    emote('focused', 800);
    await applyColour(col);
    emote('happy', 2200);
    await speak(col === 'rainbow' ? 'Rainbow mode, engaged. Rather festive, I must say.' : `${col.charAt(0).toUpperCase() + col.slice(1)}. How's this, ${addr()}?`);
    return false;
  }
  if (has(t, 'normal colour', 'normal color', 'regular colour', 'regular color', 'colour back', 'color back')) {
    await applyColour('teal'); await speak('Back to standard teal.'); return false;
  }
  if (has(t, 'what colour are you', 'what color are you')) {
    const c = mem.settings.rainbow ? 'rainbow' : Object.keys(COLOURS).find((k) => JSON.stringify(COLOURS[k]) === JSON.stringify(mem.settings.faceColour)) || 'teal';
    await speak(`I'm ${c} at the moment. You can change it any time. Just tell me a colour.`); return false;
  }
  // --- Eyes: "make your eyes bigger", "smaller eyes"
  if (has(t, 'eyes', 'eye') && has(t, 'bigger', 'larger', 'smaller', 'tinier', 'normal', 'big', 'small')) {
    const cur = mem.settings.eyeSize || 1;
    const next = has(t, 'normal') ? 1 : has(t, 'bigger', 'larger', 'big') ? Math.min(1.3, cur + 0.12) : Math.max(0.75, cur - 0.12);
    mem.settings.eyeSize = next; save(); face.setEyeSize(next);
    hud(`Eye size: ${Math.round(next * 100)}%`);
    emote(next > cur ? 'surprised' : 'focused', 1500);
    await speak(next === cur ? (next >= 1.3 ? 'That\'s as big as they go, I\'m afraid.' : 'That\'s as small as they go.') : next > cur ? 'Bigger eyes. Excellent for spotting things.' : 'Smaller eyes. Very sleek.');
    return false;
  }
  // --- Rename the robot: "your name is Sparky", "I'll call you Bolt", "change your name to Max"
  const rn = t.match(/ (your name is|your new name is|ill call you|i will call you|i want to call you|change your name to|i name you|youre called|you are called) (.+) $/);
  if (rn) {
    const n = cleanName(rn[2]);
    if (n && n.length > 1) {
      const old = mem.robotName;
      mem.robotName = n; save();
      hud(`Designation: ${n}`);
      emote('joy', 2500); SFX.tada();
      await speak(old ? `${n}. A new name. I like it. Goodbye, ${old}. Hello, ${n}.` : `${n}. I like it very much. From now on, I'm ${n}.`);
      return false;
    }
  }
  // --- What it calls him: "call me captain", "call me boss", "just call me Kaleb"
  const cm = t.match(/ call me (.+) $/);
  if (cm) {
    const title = titleFrom(` ${cm[1]} `) || cleanName(cm[1]).toLowerCase();
    if (title) {
      mem.settings.title = title; save();
      emote('happy', 2000);
      await speak(title === 'name' ? `Very good. ${kidName()} it is.` : `Very good, ${title}.`);
      return false;
    }
  }
  return undefined;
}
