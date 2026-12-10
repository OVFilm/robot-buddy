// Hologram engine. Models are 3D wireframes made of parts (lines in 3D) that can move: a crane's
// jib swings, a truck's arm lifts a bin, a T-rex's jaw opens. Each frame the wireframe is posed,
// turned slowly (and shifted with where Kaleb is standing, so it looks 3D), projected, and handed to
// the face as target points for its glowing pixels. Attachments (lasers, boosters, a hamburger…)
// plug into slots on the base model, so any combination can be assembled.

// ---------- tiny 4x4 matrices ----------
const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[i * 4 + k] * b[k * 4 + j]; o[i * 4 + j] = s; } return o; }
const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
const S = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
const RX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1]; };
const RY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1]; };
const RZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
const ap = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
function local(pose, pivot) {
  // move to pivot, rotate/scale, move back, then translate
  const [px, py, pz] = pivot || [0, 0, 0];
  let m = T(px + (pose.tx || 0), py + (pose.ty || 0), pz + (pose.tz || 0));
  if (pose.ry) m = mul(m, RY(pose.ry));
  if (pose.rz) m = mul(m, RZ(pose.rz));
  if (pose.rx) m = mul(m, RX(pose.rx));
  if (pose.s && pose.s !== 1) m = mul(m, S(pose.s));
  return mul(m, T(-px, -py, -pz));
}

// ---------- geometry builders (all return arrays of segments [ax,ay,az,bx,by,bz]) ----------
export const G = {
  line: (a, b) => [[...a, ...b]],
  poly(pts, closed = false) { const o = []; for (let i = 0; i < pts.length - 1; i++) o.push([...pts[i], ...pts[i + 1]]); if (closed && pts.length > 2) o.push([...pts[pts.length - 1], ...pts[0]]); return o; },
  box(cx, cy, cz, w, h, d) {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    return [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].map(([a, b]) => [...v[a], ...v[b]]);
  },
  // circle in the plane perpendicular to axis ('x' | 'y' | 'z')
  ring(c, r, axis = 'y', n = 16, a0 = 0, a1 = Math.PI * 2) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, u = Math.cos(a) * r, v = Math.sin(a) * r; pts.push(axis === 'x' ? [c[0], c[1] + u, c[2] + v] : axis === 'y' ? [c[0] + u, c[1], c[2] + v] : [c[0] + u, c[1] + v, c[2]]); }
    return G.poly(pts);
  },
  cyl(c, r, len, axis = 'x', n = 12, spokes = 4) {
    const off = (d) => (axis === 'x' ? [c[0] + d, c[1], c[2]] : axis === 'y' ? [c[0], c[1] + d, c[2]] : [c[0], c[1], c[2] + d]);
    const a = off(-len / 2), b = off(len / 2), o = [...G.ring(a, r, axis, n), ...G.ring(b, r, axis, n)];
    for (let i = 0; i < spokes; i++) { const t = i / spokes * Math.PI * 2, u = Math.cos(t) * r, v = Math.sin(t) * r; const p = (q) => (axis === 'x' ? [q[0], q[1] + u, q[2] + v] : axis === 'y' ? [q[0] + u, q[1], q[2] + v] : [q[0] + u, q[1] + v, q[2]]); o.push([...p(a), ...p(b)]); }
    return o;
  },
  cone(base, r, h, axis = 'y', n = 12) {
    const tip = axis === 'x' ? [base[0] + h, base[1], base[2]] : axis === 'y' ? [base[0], base[1] + h, base[2]] : [base[0], base[1], base[2] + h];
    const o = G.ring(base, r, axis, n);
    for (let i = 0; i < 4; i++) { const t = i / 4 * Math.PI * 2, u = Math.cos(t) * r, v = Math.sin(t) * r; const p = axis === 'x' ? [base[0], base[1] + u, base[2] + v] : axis === 'y' ? [base[0] + u, base[1], base[2] + v] : [base[0] + u, base[1] + v, base[2]]; o.push([...p, ...tip]); }
    return o;
  },
  sphere(c, r, n = 14) { return [...G.ring(c, r, 'y', n), ...G.ring(c, r, 'x', n), ...G.ring(c, r, 'z', n), ...G.ring([c[0], c[1] + r * 0.55, c[2]], r * 0.83, 'y', n), ...G.ring([c[0], c[1] - r * 0.55, c[2]], r * 0.83, 'y', n)]; },
  wheel(c, r, w, n = 14) { return [...G.ring([c[0], c[1], c[2] - w / 2], r, 'z', n), ...G.ring([c[0], c[1], c[2] + w / 2], r, 'z', n), ...G.ring([c[0], c[1], c[2] + w / 2], r * 0.45, 'z', 8), [c[0] - r * 0.45, c[1], c[2] + w / 2, c[0] + r * 0.45, c[1], c[2] + w / 2], [c[0], c[1] - r * 0.45, c[2] + w / 2, c[0], c[1] + r * 0.45, c[2] + w / 2]]; },
  // a flat outline (x,y) given thickness along z: both faces plus a few connecting edges
  extrude(pts, z0, z1, closed = true, every = 3) {
    const a = pts.map(([x, y]) => [x, y, z0]), b = pts.map(([x, y]) => [x, y, z1]), o = [...G.poly(a, closed), ...G.poly(b, closed)];
    for (let i = 0; i < pts.length; i += every) o.push([...a[i], ...b[i]]);
    return o;
  },
  lattice(x0, y0, x1, y1, z0, z1, n) {   // a crane-style truss between two points, n bays
    const o = [];
    for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; o.push([x, y, z0, x, y, z1]); if (i < n) { const t2 = (i + 1) / n, x2 = x0 + (x1 - x0) * t2, y2 = y0 + (y1 - y0) * t2; o.push([x, y, z0, x2, y2, z1]); } }
    o.push([x0, y0, z0, x1, y1, z0], [x0, y0, z1, x1, y1, z1]);
    return o;
  },
};

// ---------- compiling a model into something the face can draw ----------
// model: { parts: [{ id, segs, parent?, pivot?, anim?(t, act) -> pose, color?, tags? }], fx?: [{ part, n, gen(t, act, out), color, when? }], labels?: [{ part, at, text }], spin? }
export function compile(model, budget = 1900) {
  const parts = model.parts, idx = new Map(parts.map((p, i) => [p.id, i]));
  // rest-pose bounding box, for centring and sizing
  const rest = poseAll(model, 0, { name: 'idle', t0: 0 }, idx);
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  parts.forEach((p, i) => p.segs.forEach((s) => { for (const q of [ap(rest[i], s[0], s[1], s[2]), ap(rest[i], s[3], s[4], s[5])]) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q[k]); mx[k] = Math.max(mx[k], q[k]); } }));
  const ctr = mn.map((v, k) => (v + mx[k]) / 2), half = Math.max(mx[0] - mn[0], mx[1] - mn[1], (mx[2] - mn[2]) * 0.8) / 2 || 1;
  const norm = mul(S(1 / half), T(-ctr[0], -ctr[1], -ctr[2]));
  // spread the pixels along all the lines, in proportion to length
  const fxN = (model.fx || []).reduce((a, f) => a + f.n, 0);
  const segs = [];
  parts.forEach((p, pi) => p.segs.forEach((s) => { const a = ap(rest[pi], s[0], s[1], s[2]), b = ap(rest[pi], s[3], s[4], s[5]); segs.push({ pi, s, len: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / half }); }));
  const total = segs.reduce((a, s) => a + s.len, 0) || 1, lineN = Math.max(200, budget - fxN);
  const samples = [];
  let acc = 0;
  for (const sg of segs) { const want = sg.len / total * lineN; const n = Math.max(1, Math.round(acc + want) - Math.round(acc)); acc += want; for (let i = 0; i < n; i++) samples.push({ sg, t: (i + 0.5) / n }); }
  return { model, idx, norm, samples, fxN, n: samples.length + fxN, half, box: { mn, mx } };
}
function poseAll(model, t, act, idx) {
  const M = [];
  model.parts.forEach((p, i) => {
    const pose = p.anim ? p.anim(t, act) || {} : {};
    const m = local(pose, p.pivot);
    M[i] = p.parent != null ? mul(M[idx.get(p.parent)], m) : m;
  });
  return M;
}

// Pose, turn and project for this moment. view: { yaw, pitch } (radians). Writes into out arrays.
export function frame(c, t, act, view, out) {
  const M = poseAll(c.model, t, act, c.idx).map((m) => mul(c.norm, m));
  const g = act.global ? act.global(t) : null;
  const glob = mul(mul(RX(view.pitch || 0), RY(view.yaw || 0)), g || I());
  const W = M.map((m) => mul(glob, m));
  const cam = 3.2, n = c.n;
  if (!out.x || out.x.length < n) { out.x = new Float32Array(n); out.y = new Float32Array(n); out.a = new Float32Array(n); out.c = new Array(n); }
  const sc = view.scale || 1;
  const proj = (q, k, col, bright = 1) => { const f = cam / (cam + q[2]) * sc; out.x[k] = q[0] * f; out.y[k] = -q[1] * f; out.a[k] = Math.max(0.25, Math.min(1, 0.75 - q[2] * 0.35)) * bright; out.c[k] = col; };
  let k = 0;
  const parts = c.model.parts;
  for (const smp of c.samples) {
    const { pi, s } = smp.sg, m = W[pi], tt = smp.t;
    proj(ap(m, s[0] + (s[3] - s[0]) * tt, s[1] + (s[4] - s[1]) * tt, s[2] + (s[5] - s[2]) * tt), k++, parts[pi].color || null);
  }
  const tmp = [];
  for (const f of c.model.fx || []) {
    const on = !f.when || f.when(act, t);
    tmp.length = 0;
    if (on) f.gen(t, act, tmp);
    const m = W[c.idx.get(f.part)] || glob;
    for (let i = 0; i < f.n; i++) {
      const q = tmp[i];
      if (q) proj(ap(m, q[0], q[1], q[2]), k++, f.color, q[3] ?? 1);
      else { out.x[k] = NaN; k++; }
    }
  }
  out.n = k;
  out.labels = (c.model.labels || []).map((l) => { const q = ap(W[c.idx.get(l.part)] || glob, ...l.at); const f = cam / (cam + q[2]); return { x: q[0] * f, y: -q[1] * f, text: l.text }; });
  return out;
}

// ---------- assembling: base model + attachments in slots ----------
// slots on a model: { name: { part, at:[x,y,z], ry?, rz?, size? } } in the model's own units.
// Missing slots are made up from the model's bounding box.
export function assemble(base, attachments, colour) {
  const parts = base.parts.map((p) => ({ ...p, color: p.color || colour || null }));
  const fx = [...(base.fx || [])], labels = [...(base.labels || [])];
  const c0 = compile(base, 400);
  const { mn, mx } = c0.box, mid = mn.map((v, k) => (v + mx[k]) / 2), size = Math.max(mx[0] - mn[0], mx[1] - mn[1]);
  const auto = {
    top: { at: [mid[0], mx[1], mid[2]] }, back: { at: [mn[0], mid[1], mid[2]] }, front: { at: [mx[0], mid[1], mid[2]] },
    bottom: { at: [mid[0], mn[1], mid[2]] }, sides: { at: [mid[0], mid[1], mx[2]], pair: true }, head: { at: [mx[0], mx[1], mid[2]] }, hand: { at: [mx[0], mid[1], mx[2]] },
  };
  const slots = { ...auto, ...(base.slots || {}) };
  for (const s of Object.values(slots)) if (s.pair === undefined && /sides|shoulders|wings/.test(s.name || '')) s.pair = true;
  let ai = 0;
  for (const a of attachments) {
    const ALIAS = { shoulders: 'sides', mouth: 'front', hand: 'sides', head: 'top' };
    const want = a.slot || a.def.slot;
    const slotName = want && slots[want] ? want : want && slots[ALIAS[want]] ? ALIAS[want] : 'top';
    const slot = slots[slotName];
    const copies = a.pair ?? (slot.pair || (a.def.pair && slot.pairable !== false)) ? [1, -1] : [1];
    for (const side of copies) {
      const id = `att${ai++}`, sc = (slot.size || 1) * size * (a.def.size || 0.32) / 2;
      // A pair on a centre slot (lasers on top) sits either side of the middle instead of overlapping.
      const centred = Math.abs(slot.at[2] - mid[2]) < 1e-3, spread = (mx[2] - mn[2]) * 0.28;
      const zAt = copies.length > 1 && centred ? mid[2] + side * spread : side === 1 ? slot.at[2] : 2 * mid[2] - slot.at[2];
      const mount = { id, segs: [], parent: slot.part && base.parts.some((p) => p.id === slot.part) ? slot.part : null,
        anim: () => ({ tx: slot.at[0], ty: slot.at[1], tz: zAt, ry: slot.ry || 0, rz: slot.rz || 0, s: sc }) };
      parts.push(mount);
      const sub = a.def.parts || [];
      for (const p of sub) parts.push({ ...p, id: `${id}:${p.id}`, parent: p.parent ? `${id}:${p.parent}` : id, color: p.color || a.colour || null, segs: side === 1 ? p.segs : p.segs.map((s) => [s[0], s[1], -s[2], s[3], s[4], -s[5]]) });
      for (const f of a.def.fx || []) fx.push({ ...f, part: `${id}:${f.part}` });
    }
  }
  return { name: base.name, parts, fx, labels, slots };
}
export { mul, T, S, RX, RY, RZ, ap };
