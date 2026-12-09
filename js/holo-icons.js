// About 5,000 everyday things as line drawings (Tabler Icons, MIT licence), turned into flat
// holograms with a little depth. Used for anything that has no full 3D model: a hamburger, a guitar,
// a cactus. Loaded the first time it's needed (about 4 MB, cached on the phone for offline use).
import { G } from './holo.js';
let geo = null, index = null, loading = null;
const base = (p) => new URL('../' + p, import.meta.url).href;
export async function loadIcons() {
  if (geo) return true;
  loading ||= Promise.all([fetch(base('models/icons/icons-geo.json')).then((r) => r.json()), fetch(base('models/icons/icons-index.json')).then((r) => r.json())])
    .then(([g, i]) => { geo = g; index = i; return true; }).catch((e) => { console.warn('icons', e); loading = null; return false; });
  return loading;
}
const sing = (w) => w.replace(/ies$/, 'y').replace(/(ch|sh|x|ss)es$/, '$1').replace(/s$/, '');
// Best icon for a word or short phrase: exact name, then name parts, then tags.
export function findIcon(phrase) {
  if (!index) return null;
  const w = phrase.toLowerCase().trim().replace(/^(a|an|the|some|my|big|giant|huge|little|small|tiny)\s+/, '').replace(/\s+/g, '-');
  const cands = [w, sing(w), w.split('-').pop(), sing(w.split('-').pop())];
  for (const c of cands) if (geo[c]) return c;
  for (const c of cands) { const hits = Object.keys(index).filter((n) => n.split('-')[0] === c && !n.includes('off')).sort((a, b) => a.length - b.length); if (hits.length) return hits[0]; }
  const tagHit = (c) => Object.keys(index).find((n) => !n.includes('-off') && index[n].split('|').slice(1).some((t) => t === c || t === c.replace(/-/g, ' ')));
  for (const c of cands) { const n = tagHit(c); if (n) return n; }
  return null;
}
export function iconModel(name, colour) {
  const polys = geo[name].split(';').map((s) => { const a = s.split(',').map(Number), pts = []; for (let i = 0; i < a.length; i += 2) pts.push([(a[i] - 120) / 100, -(a[i + 1] - 120) / 100]); return pts; });
  const segs = [];
  for (const p of polys) { for (const z of [0.1, -0.1]) segs.push(...G.poly(p.map(([x, y]) => [x, y, z]))); for (let i = 0; i < p.length; i += 7) segs.push([p[i][0], p[i][1], 0.1, p[i][0], p[i][1], -0.1]); }
  return { id: 'icon:' + name, name: name.replace(/-/g, ' '), parts: [{ id: 'icon', segs, color: colour || null, anim: (t) => ({ ty: Math.sin(t * 1.6) * 0.04 }) }], slots: {} };
}
export const iconsReady = () => !!geo;
export const iconCategory = (name) => (index?.[name] || '').split('|')[0];
