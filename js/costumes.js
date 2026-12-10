// The wardrobe. Costumes are made of the same glowing pixels as the face: they fly in from the
// hive and assemble into a hat, a mask, antlers, a pumpkin. It dresses for the season on its own
// (Santa hat in December, pumpkin at Halloween), and Kaleb can ask for any of them, change their
// colour ("make your cape blue"), or invent a combination by asking for another.
// Coordinates: units of the face size U, relative to the face centre, y pointing down.
// The eyes sit at x = ±0.19, y = 0, about 0.21 wide and 0.27 tall.
import { mem, save } from './memory.js';
import { pick, sleep } from './bus.js';
import { hud } from './hud.js';
import { SFX } from './sound.js';
import { COLOURS, colourIn } from './customize.js';

// ---------- shape primitives (each returns an inside-test plus its bounding box) ----------
const poly = (pts) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], inside: (x, y) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  } };
};
const ell = (cx, cy, rx, ry = rx) => ({ box: [cx - rx, cy - ry, cx + rx, cy + ry], inside: (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 });
const ring = (cx, cy, rx, ry, th) => ({ box: [cx - rx - th, cy - ry - th, cx + rx + th, cy + ry + th], inside: (x, y) => {
  const d = Math.hypot((x - cx) / rx, (y - cy) / ry); return Math.abs(d - 1) * Math.min(rx, ry) <= th / 2;
} });
const rect = (x, y, w, h) => ({ box: [x, y, x + w, y + h], inside: (px, py) => px >= x && px <= x + w && py >= y && py <= y + h });
const line = (pts, th) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { box: [Math.min(...xs) - th, Math.min(...ys) - th, Math.max(...xs) + th, Math.max(...ys) + th], inside: (x, y) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= th / 2) return true;
    }
    return false;
  } };
};
const star = (cx, cy, r, n = 5) => poly(Array.from({ length: n * 2 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r * 0.45 : r; return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]; }));
const heart = (cx, cy, s) => ({ box: [cx - s * 1.2, cy - s * 1.1, cx + s * 1.2, cy + s * 1.2], inside: (x, y) => {
  const u = (x - cx) / s, v = -(y - cy) / s + 0.25; return (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0;
} });
const minus = (a, ...holes) => ({ box: a.box, inside: (x, y) => a.inside(x, y) && !holes.some((h) => h.inside(x, y)) });
const mirror = (pts) => pts.map(([x, y]) => [-x, y]);

// Colours
const C = { red: [240, 45, 55], white: [235, 240, 255], green: [60, 210, 90], gold: [255, 205, 60], brown: [190, 120, 60], orange: [255, 140, 30],
  black: [110, 110, 135], purple: [150, 80, 230], blue: [70, 110, 255], pink: [255, 120, 190], yellow: [255, 215, 40], grey: [150, 160, 180], skin: [255, 190, 150] };

// Each part: { s: shape, c: colour, main?: recolourable, fx?: 'flicker'|'twinkle'|'sway', w?: density weight }
export const COSTUMES = {
  santa: { name: 'Santa hat', words: ['santa', 'christmas hat', 'santa hat', 'father christmas'], line: ['Ho ho ho! Merry Christmas!', 'Santa hat! Ho ho ho, I\'m jolly!'], parts: [
    { s: poly([[-0.32, -0.2], [0.32, -0.2], [0.27, -0.26], [0.36, -0.29], [0.2, -0.355], [-0.04, -0.375], [-0.22, -0.33]]), c: C.red, main: true },
    { s: rect(-0.36, -0.235, 0.72, 0.055), c: C.white, w: 1.3 },
    { s: ell(0.39, -0.285, 0.045), c: C.white, w: 1.4 }] },
  elf: { name: 'elf hat', words: ['elf', 'elves', "santa's helper"], line: ['I\'m an elf! Jingle jingle!', 'Elf hat! Let\'s make some toys!'], parts: [
    { s: poly([[-0.3, -0.2], [0.3, -0.2], [0.06, -0.38]]), c: C.green, main: true },
    { s: rect(-0.32, -0.235, 0.64, 0.045), c: C.red, w: 1.2 },
    { s: ell(0.06, -0.385, 0.028), c: C.gold, fx: 'twinkle', w: 1.5 },
    { s: poly([[-0.33, -0.04], [-0.35, 0.06], [-0.52, -0.14]]), c: C.skin },
    { s: poly(mirror([[-0.33, -0.04], [-0.35, 0.06], [-0.52, -0.14]])), c: C.skin }] },
  reindeer: { name: 'reindeer antlers', words: ['reindeer', 'rudolph', 'antlers', 'antler'], line: ['Antlers! I\'m a reindeer! Look at my shiny nose!', 'Rudolph Lumi, reporting for sleigh duty!'], parts: [
    ...[1, -1].flatMap((m) => [
      { s: line([[m * 0.14, -0.17], [m * 0.21, -0.29], [m * 0.3, -0.36]], 0.03), c: C.brown, main: true },
      { s: line([[m * 0.21, -0.29], [m * 0.13, -0.37]], 0.026), c: C.brown, main: true },
      { s: line([[m * 0.26, -0.33], [m * 0.37, -0.3]], 0.026), c: C.brown, main: true }]),
    { s: ell(0, 0.13, 0.045), c: C.red, fx: 'twinkle', w: 1.6 }] },
  snowman: { name: 'snowman outfit', words: ['snowman', 'frosty', 'top hat', 'snow man'], line: ['Brrr! I\'m a snowman!', 'Top hat and a carrot nose! Do you like it?'], parts: [
    { s: rect(-0.15, -0.37, 0.3, 0.16), c: C.black, main: true },
    { s: rect(-0.26, -0.215, 0.52, 0.03), c: C.black, main: true },
    { s: rect(-0.15, -0.25, 0.3, 0.03), c: C.red },
    { s: poly([[0, 0.07], [0, 0.125], [0.15, 0.1]]), c: C.orange, w: 1.4 },
    { s: rect(-0.3, 0.31, 0.6, 0.045), c: C.red },
    { s: rect(0.14, 0.31, 0.06, 0.13), c: C.red, fx: 'sway' }] },
  pumpkin: { name: "jack-o'-lantern", words: ['pumpkin', 'jack o lantern', 'jack-o-lantern', 'jackolantern', 'halloween'], eyes: { shape: 'tri', tint: [255, 190, 50] }, line: ['Boo! Hehe, a friendly pumpkin!', 'I\'m a jack-o\'-lantern! Trick or treat!'], parts: [
    { s: ring(0, 0.03, 0.5, 0.36, 0.016), c: C.orange, main: true },
    { s: ring(0, 0.03, 0.28, 0.355, 0.012), c: C.orange, main: true, w: 0.8 },
    { s: ring(0, 0.03, 0.08, 0.35, 0.012), c: C.orange, main: true, w: 0.6 },
    { s: poly([[-0.03, -0.33], [0.04, -0.33], [0.07, -0.42], [0.02, -0.42]]), c: C.green, w: 1.3 },
    { s: poly([[-0.24, 0.15], [-0.15, 0.19], [-0.08, 0.15], [0, 0.19], [0.08, 0.15], [0.15, 0.19], [0.24, 0.15], [0.17, 0.25], [-0.17, 0.25]]), c: [255, 190, 50], fx: 'flicker' }] },
  witch: { name: 'witch hat', words: ['witch', 'wizard hat witch'], line: ['Abracadabra! Hehe, I\'m a witch!', 'A witch hat! Where\'s my broom?'], parts: [
    { s: ell(0, -0.205, 0.4, 0.035), c: C.purple, main: true },
    { s: poly([[-0.17, -0.2], [0.17, -0.2], [0.06, -0.33], [0.18, -0.4], [0.0, -0.34]]), c: C.purple, main: true },
    { s: rect(-0.16, -0.245, 0.32, 0.03), c: C.green }] },
  superhero: { name: 'superhero mask', words: ['superhero', 'super hero', 'hero', 'mask', 'cape'], line: ['Super Lumi to the rescue!', 'Mask on! I\'m a superhero! Whoosh!'], parts: [
    { s: minus(poly([[-0.37, -0.1], [0.37, -0.1], [0.37, 0.06], [0.05, 0.1], [0, 0.07], [-0.05, 0.1], [-0.37, 0.06]]), ell(-0.19, 0, 0.12, 0.15), ell(0.19, 0, 0.12, 0.15)), c: C.red, main: true },
    { s: poly([[0.37, -0.06], [0.52, -0.02], [0.47, 0.05], [0.37, 0.02]]), c: C.red, main: true, fx: 'sway' },
    { s: poly([[0.02, 0.29], [-0.06, 0.37], [0, 0.37], [-0.03, 0.45], [0.07, 0.35], [0.01, 0.35], [0.05, 0.29]]), c: C.gold, w: 1.4 },
    { s: poly([[-0.36, 0.17], [-0.3, 0.2], [-0.4, 0.45], [-0.55, 0.45]]), c: C.red, main: true, fx: 'sway', w: 0.8 },
    { s: poly(mirror([[-0.36, 0.17], [-0.3, 0.2], [-0.4, 0.45], [-0.55, 0.45]])), c: C.red, main: true, fx: 'sway', w: 0.8 }] },
  pirate: { name: 'pirate hat', words: ['pirate', 'eye patch', 'eyepatch', 'captain hook', 'arr'], eyes: { shutR: true }, line: ['Arr, matey! I\'m a pirate!', 'Eye patch on! Arr! Where\'s the treasure?'], parts: [
    { s: poly([[-0.36, -0.2], [0.36, -0.2], [0.3, -0.28], [0.15, -0.33], [0, -0.36], [-0.15, -0.33], [-0.3, -0.28]]), c: C.black, main: true },
    { s: ell(0, -0.28, 0.03), c: C.white, w: 1.5 },
    { s: line([[-0.05, -0.235], [0.05, -0.215]], 0.012), c: C.white }, { s: line([[0.05, -0.235], [-0.05, -0.215]], 0.012), c: C.white },
    { s: ell(0.19, 0, 0.09, 0.08), c: [90, 90, 105] },
    { s: line([[0.11, -0.05], [-0.37, -0.16]], 0.012), c: [90, 90, 105] }] },
  crown: { name: 'crown', words: ['crown', 'king', 'queen', 'prince', 'princess', 'royal'], line: ['A crown! I\'m the king of the phone!', 'Ooh, fancy! Bow down, hehe.'], parts: [
    { s: poly([[-0.24, -0.18], [0.24, -0.18], [0.26, -0.34], [0.14, -0.25], [0, -0.37], [-0.14, -0.25], [-0.26, -0.34]]), c: C.gold, main: true },
    { s: ell(0, -0.22, 0.025), c: C.red, fx: 'twinkle', w: 2 }, { s: ell(-0.14, -0.21, 0.02), c: C.blue, fx: 'twinkle', w: 2 }, { s: ell(0.14, -0.21, 0.02), c: C.green, fx: 'twinkle', w: 2 }] },
  party: { name: 'party hat', words: ['party hat', 'birthday hat', 'party', 'new year', 'new years', 'birthday'], line: ['Party hat! Woohoo!', 'It\'s a party! Yay!'], parts: [
    { s: poly([[-0.14, -0.19], [0.14, -0.19], [0.02, -0.41]]), c: [255, 80, 200], main: true },
    { s: ell(-0.04, -0.24, 0.02), c: C.yellow, w: 2 }, { s: ell(0.05, -0.29, 0.02), c: C.blue, w: 2 }, { s: ell(0.0, -0.34, 0.017), c: C.green, w: 2 },
    { s: ell(0.02, -0.415, 0.032), c: C.yellow, fx: 'twinkle', w: 1.5 },
    ...[[-0.36, -0.3], [0.33, -0.33], [-0.42, 0.1], [0.44, 0.05], [-0.3, 0.3], [0.32, 0.32]].map(([x, y], i) => ({ s: star(x, y, 0.025), c: [C.yellow, C.pink, C.blue, C.green, C.orange, C.purple][i], fx: 'twinkle', w: 1.5 }))] },
  wizard: { name: 'wizard hat', words: ['wizard', 'magician', 'merlin', 'magic hat'], line: ['Wizard hat! I\'m a magic wizard!', 'Alakazam! Hehe, magic!'], parts: [
    { s: ell(0, -0.205, 0.34, 0.03), c: C.blue, main: true },
    { s: poly([[-0.26, -0.2], [0.26, -0.2], [0.08, -0.42]]), c: C.blue, main: true },
    { s: star(-0.06, -0.27, 0.035), c: C.gold, fx: 'twinkle', w: 2 }, { s: star(0.09, -0.32, 0.025), c: C.gold, fx: 'twinkle', w: 2 }, { s: star(0.02, -0.235, 0.02), c: C.white, fx: 'twinkle', w: 2 }] },
  astronaut: { name: 'space helmet', words: ['astronaut', 'space helmet', 'spaceman', 'space man', 'rocket'], line: ['Space helmet! I\'m going home to space! Just kidding.', 'Astronaut Lumi! Three, two, one, blast off!'], parts: [
    { s: ring(0, 0.02, 0.52, 0.42, 0.028), c: C.white, main: true },
    { s: ring(0, 0.02, 0.46, 0.36, 0.008), c: [140, 200, 255], w: 0.7 },
    { s: line([[0.33, -0.31], [0.4, -0.43]], 0.012), c: C.grey }, { s: ell(0.4, -0.44, 0.022), c: C.red, fx: 'twinkle', w: 1.5 }] },
  hardhat: { name: 'hard hat', words: ['hard hat', 'hardhat', 'construction', 'builder', 'digger', 'worker'], line: ['Hard hat! Let\'s build something!', 'Construction time! Safety first!'], parts: [
    { s: minus(ell(0, -0.2, 0.3, 0.17), rect(-1, -0.2, 2, 1)), c: C.yellow, main: true },
    { s: rect(-0.38, -0.22, 0.76, 0.035), c: C.yellow, main: true },
    { s: rect(-0.025, -0.37, 0.05, 0.15), c: [255, 160, 20] }] },
  trashcrew: { name: 'garbage crew gear', words: ['garbage', 'trash', 'garbage truck', 'garbage man', 'recycling', 'sanitation', 'dump truck'], line: ['Garbage crew gear! Ready for the garbage truck!', 'Bins, bins, bins! Let\'s go!'], parts: [
    { s: minus(ell(0, -0.2, 0.28, 0.15), rect(-1, -0.2, 2, 1)), c: C.orange, main: true },
    { s: rect(-0.02, -0.22, 0.4, 0.03), c: C.orange, main: true },
    { s: rect(-0.3, 0.33, 0.6, 0.025), c: [200, 255, 60], w: 1.2 }, { s: rect(-0.3, 0.38, 0.6, 0.025), c: C.grey, w: 1.2 }] },
  firefighter: { name: 'fire helmet', words: ['firefighter', 'fire fighter', 'fireman', 'fire helmet', 'fire truck', 'firetruck'], line: ['Fire helmet! Weee-ooo, weee-ooo!', 'Firefighter Lumi, ready to help!'], parts: [
    { s: minus(ell(0, -0.2, 0.3, 0.17), rect(-1, -0.2, 2, 1)), c: C.red, main: true },
    { s: poly([[-0.4, -0.22], [0.36, -0.22], [0.42, -0.18], [-0.44, -0.18]]), c: C.red, main: true },
    { s: ell(0, -0.27, 0.05, 0.06), c: C.gold, w: 1.5 }] },
  chef: { name: 'chef hat', words: ['chef', 'cook', 'baker', 'chef hat'], line: ['Chef hat! What should we cook?', 'I\'m a chef! Pizza time!'], parts: [
    { s: ell(-0.12, -0.32, 0.09), c: C.white, main: true }, { s: ell(0, -0.35, 0.1), c: C.white, main: true }, { s: ell(0.12, -0.32, 0.09), c: C.white, main: true },
    { s: rect(-0.17, -0.27, 0.34, 0.07), c: C.white, main: true }] },
  cowboy: { name: 'cowboy hat', words: ['cowboy', 'cowgirl', 'sheriff', 'yeehaw'], line: ['Howdy, partner! Yeehaw!', 'Cowboy hat! Giddy up!'], parts: [
    { s: ell(0, -0.205, 0.44, 0.045), c: C.brown, main: true },
    { s: poly([[-0.18, -0.2], [0.18, -0.2], [0.16, -0.34], [0.06, -0.31], [0, -0.33], [-0.06, -0.31], [-0.16, -0.34]]), c: C.brown, main: true },
    { s: rect(-0.18, -0.245, 0.36, 0.025), c: C.black }] },
  bunny: { name: 'bunny ears', words: ['bunny', 'rabbit', 'easter'], line: ['Bunny ears! Hop hop hop!', 'I\'m a bunny! Where are the carrots?'], parts: [
    { s: ell(-0.13, -0.33, 0.055, 0.14), c: C.white, main: true }, { s: ell(0.13, -0.33, 0.055, 0.14), c: C.white, main: true },
    { s: ell(-0.13, -0.33, 0.025, 0.09), c: C.pink, w: 1.3 }, { s: ell(0.13, -0.33, 0.025, 0.09), c: C.pink, w: 1.3 }] },
  leprechaun: { name: 'leprechaun hat', words: ['leprechaun', 'st patrick', 'saint patrick', 'shamrock'], line: ['A leprechaun hat! I hid the gold! Hehe.', 'Lucky hat! Top of the morning!'], parts: [
    { s: rect(-0.15, -0.37, 0.3, 0.16), c: C.green, main: true }, { s: rect(-0.26, -0.215, 0.52, 0.03), c: C.green, main: true },
    { s: rect(-0.15, -0.25, 0.3, 0.035), c: C.black }, { s: minus(rect(-0.04, -0.255, 0.08, 0.045), rect(-0.02, -0.245, 0.04, 0.025)), c: C.gold, w: 2 }] },
  valentine: { name: 'heart headband', words: ['valentine', 'valentines', 'hearts', 'heart headband'], line: ['Heart headband! I love you!', 'Hearts! Hug time!'], parts: [
    { s: ring(0, 0.02, 0.4, 0.27, 0.014), c: C.pink, w: 0.5 },
    { s: heart(-0.15, -0.33, 0.06), c: C.pink, main: true }, { s: heart(0.15, -0.33, 0.06), c: C.red, main: true }] },
  canada: { name: 'maple leaf', words: ['canada', 'maple leaf', 'canada day', 'canadian'], line: ['Maple leaf! Happy Canada Day!', 'Go Canada! Woohoo!'], parts: [
    { s: poly([[0, -0.42], [0.03, -0.36], [0.07, -0.37], [0.06, -0.32], [0.12, -0.35], [0.11, -0.31], [0.15, -0.3], [0.09, -0.26], [0.1, -0.23], [0.02, -0.25], [0.015, -0.2], [-0.015, -0.2], [-0.02, -0.25], [-0.1, -0.23], [-0.09, -0.26], [-0.15, -0.3], [-0.11, -0.31], [-0.12, -0.35], [-0.06, -0.32], [-0.07, -0.37], [-0.03, -0.36]]), c: C.red, main: true, w: 1.4 }] },
  shades: { name: 'sunglasses', words: ['sunglasses', 'shades', 'glasses'], eyes: { dim: 0.55 }, line: ['Sunglasses! I\'m so cool.', 'Shades on. Hehe, I\'m cool now.'], parts: [
    { s: ring(-0.19, 0, 0.14, 0.12, 0.022), c: [255, 90, 200], main: true }, { s: ring(0.19, 0, 0.14, 0.12, 0.022), c: [255, 90, 200], main: true },
    { s: line([[-0.06, -0.03], [0.06, -0.03]], 0.02), c: [255, 90, 200], main: true },
    { s: line([[-0.33, -0.02], [-0.42, -0.05]], 0.02), c: [255, 90, 200] }, { s: line([[0.33, -0.02], [0.42, -0.05]], 0.02), c: [255, 90, 200] }] },
  dino: { name: 'dinosaur spikes', words: ['dinosaur', 'dino', 't rex', 'trex', 'stegosaurus', 'dragon'], line: ['Dinosaur spikes! RAWR!', 'I\'m a dinosaur! Stomp stomp!'], parts: [
    ...[-0.32, -0.19, -0.06, 0.07, 0.2, 0.33].map((x, i) => ({ s: poly([[x - 0.065, -0.2], [x + 0.065, -0.2], [x, -0.33 + Math.abs(i - 2.5) * 0.02]]), c: C.green, main: true }))] },
};

// Aliases that only make sense with a wardrobe word nearby are handled by the caller.
export function findCostume(t) {
  let best = null, len = 0;
  for (const [id, c] of Object.entries(COSTUMES)) for (const w of c.words) {
    if (t.includes(' ' + w + ' ') && w.length > len) { best = id; len = w.length; }
  }
  return best;
}

// The costume's shapes (for faces that draw it solid instead of as pixels).
export function costumeParts(id, colourOverride) {
  const def = COSTUMES[id]; if (!def) return [];
  return def.parts.map((p) => ({ s: p.s, c: p.main && colourOverride ? colourOverride : p.c, fx: p.fx || null }));
}

// ---------- turning a costume into pixel targets ----------
export function compile(id, colourOverride, N = 680) {
  const def = COSTUMES[id]; if (!def) return null;
  const parts = def.parts.map((p) => {
    const [x0, y0, x1, y1] = p.s.box; let hit = 0;
    for (let i = 0; i < 300; i++) if (p.s.inside(x0 + Math.random() * (x1 - x0), y0 + Math.random() * (y1 - y0))) hit++;
    return { ...p, area: Math.max(1e-4, (x1 - x0) * (y1 - y0) * hit / 300) * (p.w || 1) };
  });
  const total = parts.reduce((a, p) => a + p.area, 0);
  const pts = [];
  parts.forEach((p, pi) => {
    const n = Math.max(10, Math.round(N * p.area / total));
    const [x0, y0, x1, y1] = p.s.box;
    const col = p.main && colourOverride ? colourOverride : p.c;
    for (let k = 0, tries = 0; k < n && tries < n * 60; tries++) {
      const x = x0 + Math.random() * (x1 - x0), y = y0 + Math.random() * (y1 - y0);
      if (p.s.inside(x, y)) { pts.push({ x, y, c: col, fx: p.fx || null, top: y0, h: y1 - y0, pi }); k++; }
    }
  });
  pts.sort(() => Math.random() - 0.5);
  const ys = pts.map((p) => p.y);
  return { id, pts: pts.slice(0, N), eyes: def.eyes || {}, minY: Math.min(...ys), maxY: Math.max(...ys), parts: costumeParts(id, colourOverride) };
}

// ---------- wearing ----------
let face = null;
export function initWardrobe(f) {
  face = f;
  if (!mem.costume) mem.costume = { id: null, colour: null, by: null, on: null };
  const today = new Date().toDateString();
  const seasonal = seasonalCostume(new Date());
  if (mem.costume.by === 'kid' && mem.costume.id) wear(mem.costume.id, mem.costume.colour, false);
  else if (mem.settings.autoCostume !== false && seasonal && !(mem.costume.by === 'kid' && mem.costume.on === today)) {
    mem.costume = { id: seasonal, colour: null, by: 'season', on: today }; wear(seasonal, null, false);
  } else if (mem.costume.by !== 'kid') { mem.costume.id = null; }
  save();
}
function wear(id, colourName, persist = true) {
  const c = colourName && COLOURS[colourName] && COLOURS[colourName] !== 'rainbow' ? COLOURS[colourName] : null;
  face?.setCostume(id ? compile(id, c) : null);
  if (persist) { mem.costume = { id, colour: colourName || null, by: 'kid', on: new Date().toDateString() }; save(); }
}
export const wearing = () => mem.costume?.id || null;
export const costumeName = (id = wearing()) => (id ? COSTUMES[id].name : null);

// Easter Sunday (Anonymous Gregorian algorithm).
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, mo - 1, da);
}
export function seasonalCostume(d) {
  const m = d.getMonth() + 1, day = d.getDate(), y = d.getFullYear();
  const bday = mem.kid?.birthday && new Date(`${mem.kid.birthday} ${y}`);
  if (bday && !isNaN(bday) && bday.getMonth() + 1 === m && bday.getDate() === day) return 'party';
  if (m === 12 && day >= 24 && day <= 25) return 'santa';
  if (m === 12 && day <= 23) return ['santa', 'elf', 'reindeer', 'snowman'][day % 4];
  if ((m === 12 && day === 31) || (m === 1 && day === 1)) return 'party';
  if (m === 1 && day <= 20 && day % 3 === 0) return 'snowman';
  if (m === 2 && day >= 10 && day <= 14) return 'valentine';
  if (m === 3 && day === 17) return 'leprechaun';
  const e = easter(y), diff = Math.round((d - e) / 86400000);
  if (diff >= -3 && diff <= 1) return 'bunny';
  if (m === 7 && day === 1) return 'canada';
  if (m === 10 && day === 31) return 'pumpkin';
  if (m === 10 && day >= 20) return day % 2 ? 'pumpkin' : 'witch';
  return null;
}

// ---------- voice: "put on your santa hat", "be a pirate", "make your cape blue", "take it off" ----------
const WARDROBE = /\b(hat|hats|costume|costumes|outfit|mask|cape|helmet|crown|ears|antlers|glasses|shades|spikes|patch|headband|dress)\b/;
export function detectCostume(t) {
  if (/ (show me|let me see|can i see|hologram|build|draw|make me a|make a|invent|design) /.test(t)) return null;   // that's a hologram, not an outfit
  if (/ (take off|remove|lose|no more|get rid of|stop wearing|take your) /.test(t) && WARDROBE.test(t)) return 'off';
  if (/ (normal face|no costume|no hat|plain face) /.test(t)) return 'off';
  if (/ what (are you|you're|you are) wearing /.test(t) || / (what|which) costumes? /.test(t) || / what can you (dress|be|wear) /.test(t)) return 'list';
  if (wearing() && colourIn(t) && (WARDROBE.test(t) || / (make|turn|paint|colou?r|change) (it|that|this) /.test(t)) && / (make|turn|change|paint|colou?r) /.test(t)) return 'recolour';
  const id = findCostume(t);
  const verb = / (put on|wear|wearing|be a|be an|be the|dress up|dress as|turn into|become|you are a|you're a|costume|try on|pretend to be|look like a) /.test(t);
  if (id && (verb || WARDROBE.test(t))) return 'wear:' + id;
  if (/ (dress up|different (hat|costume)|another (hat|costume)|new (hat|costume)|surprise me with a (hat|costume)|costume time) /.test(t)) return 'wear:random';
  return null;
}
// Returns a reply line, or null if this wasn't about clothes.
export async function tryCostume(t, { speak, emote }) {
  const what = detectCostume(t);
  if (!what) return null;
  if (what === 'off') {
    if (!wearing()) { await speak("I'm not wearing anything! Just my glow."); return true; }
    const was = costumeName(); wear(null); SFX.whoosh?.();  emote('neutral', 1200);
    await speak(pick([`${cap(was)} off! Just me again.`, 'Ta-da! Plain old me.', 'Costume off!'])); return true;
  }
  if (what === 'list') {
    const cur = wearing();
    const some = Object.keys(COSTUMES).sort(() => Math.random() - 0.5).slice(0, 5).map((k) => COSTUMES[k].name).join(', ');
    await speak(`${cur ? `I'm wearing my ${costumeName()}! ` : ''}I have ${Object.keys(COSTUMES).length} costumes! Like ${some}. What should I be?`); return true;
  }
  if (what === 'recolour') {
    const col = colourIn(t); wear(wearing(), col); hud(`Wardrobe: ${col} ${costumeName()}`); emote('happy', 1500);
    await speak(pick([`A ${col} ${costumeName()}! Ooh, fancy!`, `${cap(col)}! Do I look good?`])); return true;
  }
  let id = what.slice(5);
  if (id === 'random') { const ids = Object.keys(COSTUMES).filter((k) => k !== wearing()); id = ids[Math.floor(Math.random() * ids.length)]; }
  const col = colourIn(t);
  hud(`✨ ${COSTUMES[id].name}`, 1600);
  emote('focused', 0);
  await sleep(500);
  wear(id, col);
  SFX.tada?.(); emote('joy', 2200);
  await speak(pick(COSTUMES[id].line));
  return true;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
