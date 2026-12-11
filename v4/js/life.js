// What Scrappy remembers (ported and trimmed from the earlier build's life.js):
//  - the days he's spent with Kaleb, and a friendship that grows with them
//  - when Kaleb was last seen (for "you're back!" welcomes) and what time he usually shows up
//  - which games Kaleb plays most (his favourite gets suggested) and his best scores
//  - the faces he's been taught (Kaleb, family) as face fingerprints, kept on the phone only
import { bus, store } from './util.js';

const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const L = {
  born: Date.now(), days: [], lastSeen: 0, hours: Array(24).fill(0),
  plays: {}, best: {}, faces: [], level: 0,
  ...store.get('life', {}),
};
const save = () => store.set('life', L);

// Friendship levels, by days spent together. Each new level gets a celebration.
export const LEVELS = [
  { days: 0, name: 'new friends', icon: '🙂' },
  { days: 3, name: 'friends', icon: '😊' },
  { days: 10, name: 'good friends', icon: '💛' },
  { days: 25, name: 'best friends', icon: '💖' },
];

// Kaleb was seen. Returns { firstToday, awayMs, levelUp } so the brain can greet him properly.
export function seenKaleb() {
  const now = new Date(), d = day(now);
  const awayMs = L.lastSeen ? Date.now() - L.lastSeen : Infinity;
  L.lastSeen = Date.now(); L.hours[now.getHours()]++;
  const firstToday = L.days[L.days.length - 1] !== d;
  if (firstToday) { L.days.push(d); L.days = L.days.slice(-400); }
  let levelUp = null;
  const next = LEVELS[L.level + 1];
  if (next && L.days.length >= next.days) { L.level++; levelUp = next; }
  save();
  return { firstToday, awayMs, levelUp };
}
export const daysTogether = () => L.days.length;
export const friendship = () => LEVELS[L.level];

// Games: count plays, keep best scores, know the favourite.
export function played(game, score = null) {
  L.plays[game] = (L.plays[game] || 0) + 1;
  let best = false;
  if (score !== null && score > (L.best[game] || 0)) { L.best[game] = score; best = true; }
  save();
  return best;
}
export function favourite() {
  let top = null, n = 0;
  for (const [g, c] of Object.entries(L.plays)) if (c > n) { n = c; top = g; }
  return n >= 3 ? top : null;
}

// Faces taught in the parent menu.
export function addFace(name, descriptors) {
  let p = L.faces.find((f) => f.name.toLowerCase() === name.toLowerCase());
  if (!p) { p = { name, d: [] }; L.faces.push(p); }
  p.d = [...p.d, ...descriptors].slice(-12);
  save(); bus.emit('faces', L.faces);
}
export function forgetFaces() { L.faces = []; save(); }
export function whoIs(desc) {
  let best = null, bestDist = 1;
  for (const p of L.faces) for (const ref of p.d) {
    let s = 0; for (let i = 0; i < ref.length; i++) s += (ref[i] - desc[i]) ** 2;
    const dist = Math.sqrt(s); if (dist < bestDist) { bestDist = dist; best = p.name; }
  }
  return bestDist < 0.5 ? best : null;
}
// Start again (parent menu).
export function resetLife() { Object.assign(L, { born: Date.now(), days: [], lastSeen: 0, hours: Array(24).fill(0), plays: {}, best: {}, level: 0 }); save(); }
