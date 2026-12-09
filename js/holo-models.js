// The hologram library: star models (with moving parts) and attachments (with slots).
// Model units: x forward, y up, z sideways. The engine centres and sizes everything itself.
import { G } from './holo.js';

const cyc = (t, period) => (t % period) / period;                  // 0..1 repeating
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));
const seg = (x, a, b) => ease((x - a) / (b - a));                   // 0→1 between a and b
const ext = (pts, w, every = 2) => G.extrude(pts, -w, w, true, every);
const side = (pts, z, w = 0.04) => G.extrude(pts, z - w, z + w, true, 99);   // thin outline at a z position
const wheelPart = (id, x, y, z, r, w = 0.18, parent = 'body') => ({ id, parent, pivot: [x, y, z], segs: G.wheel([x, y, z], r, w), tags: ['wheel'], anim: (t, a) => (a.name === 'drive' ? { rz: -t * 9 } : {}) });
const DRIVE = { wheels: true };
const amber = [255, 190, 60], red = [255, 80, 70], orange = [255, 140, 40], white = [230, 240, 255], blue = [90, 170, 255], green = [90, 230, 120];

export const MODELS = {};
const M = (id, words, def) => { MODELS[id] = { id, words, ...def }; };

// ---------------- Garbage truck (side loader with a robotic arm) ----------------
M('garbageTruck', ['garbage truck', 'trash truck', 'garbage', 'recycling truck', 'bin lorry', 'rubbish truck', 'refuse truck'], {
  name: 'garbage truck', title: 'Automated side-loader',
  parts: [
    { id: 'body', segs: [...G.box(-0.25, 1.05, 0, 2.3, 1.4, 1.1), ...[-1.1, -0.6, -0.1, 0.4].flatMap((x) => [[x, 0.4, 0.55, x, 1.75, 0.55], [x, 0.4, -0.55, x, 1.75, -0.55]]),
      ...G.box(1.45, 0.85, 0, 0.9, 1.0, 1.05), ...G.poly([[1.5, 1.3, 0.53], [1.85, 1.3, 0.53], [1.9, 0.95, 0.53], [1.5, 0.95, 0.53]], true), ...G.poly([[1.9, 1.25, 0.45], [1.9, 1.25, -0.45], [1.9, 0.95, -0.45], [1.9, 0.95, 0.45]], true),
      ...G.line([-1.4, 0.35, 0.45], [1.9, 0.35, 0.45]), ...G.line([-1.4, 0.35, -0.45], [1.9, 0.35, -0.45])] },
    wheelPart('w1', 1.45, 0.3, 0.55, 0.3), wheelPart('w2', 1.45, 0.3, -0.55, 0.3), wheelPart('w3', -0.55, 0.3, 0.55, 0.3), wheelPart('w4', -0.55, 0.3, -0.55, 0.3), wheelPart('w5', -1.15, 0.3, 0.55, 0.3), wheelPart('w6', -1.15, 0.3, -0.55, 0.3),
    { id: 'arm', parent: 'body', pivot: [0.6, 1.72, 0.58], color: amber, segs: [...G.line([0.6, 1.72, 0.58], [0.6, 0.7, 0.95]), ...G.line([0.5, 1.72, 0.58], [0.5, 0.7, 0.95]), ...G.line([0.45, 0.7, 0.95], [0.75, 0.7, 0.95]), ...G.line([0.45, 0.55, 0.95], [0.75, 0.55, 0.95])],
      anim: (t) => { const c = cyc(t, 7); return { rx: -2.5 * (seg(c, 0.12, 0.42) - seg(c, 0.62, 0.9)) }; } },
    { id: 'bin', parent: 'arm', color: green, segs: [...G.box(0.6, 0.45, 1.13, 0.38, 0.62, 0.36), ...G.line([0.41, 0.78, 0.95], [0.79, 0.78, 0.95])] },
  ],
  fx: [{ part: 'body', n: 50, color: [170, 255, 140], when: (a, t) => { const c = cyc(t, 7); return c > 0.42 && c < 0.62; }, gen: (t, a, out) => { for (let i = 0; i < 50; i++) { const f = ((t * 1.6 + i * 0.137) % 1); out.push([0.6 + Math.sin(i * 7.1) * 0.2, 1.95 - f * 0.6, 0.15 + Math.cos(i * 3.3) * 0.25, 1 - f]); } } }],
  labels: [{ part: 'arm', at: [0.6, 0.62, 0.95], text: 'ROBOTIC ARM' }, { part: 'body', at: [-0.6, 1.75, 0], text: 'HOPPER' }, { part: 'body', at: [1.45, 1.35, 0], text: 'CAB' }],
  slots: { top: { part: 'body', at: [-0.25, 1.75, 0] }, back: { part: 'body', at: [-1.4, 1.05, 0] }, front: { part: 'body', at: [1.9, 0.8, 0] }, sides: { part: 'body', at: [-0.3, 1.05, 0.58], pair: true }, head: { part: 'body', at: [1.45, 1.36, 0] } },
  drive: DRIVE, line: 'Automated side-loader. Watch the arm.',
});

// ---------------- Dump truck ----------------
M('dumpTruck', ['dump truck', 'tipper', 'tipper truck', 'dumper'], {
  name: 'dump truck', title: 'Heavy hauler',
  parts: [
    { id: 'body', segs: [...G.box(1.35, 0.95, 0, 0.85, 1.05, 1.05), ...G.poly([[1.4, 1.4, 0.53], [1.72, 1.4, 0.53], [1.78, 1.0, 0.53], [1.4, 1.0, 0.53]], true), ...G.line([-1.4, 0.45, 0], [1.75, 0.45, 0]), ...G.line([-1.4, 0.45, 0.4], [1.75, 0.45, 0.4]), ...G.line([-1.4, 0.45, -0.4], [1.75, 0.45, -0.4])] },
    wheelPart('w1', 1.35, 0.33, 0.55, 0.33), wheelPart('w2', 1.35, 0.33, -0.55, 0.33), wheelPart('w3', -0.6, 0.33, 0.55, 0.33), wheelPart('w4', -0.6, 0.33, -0.55, 0.33), wheelPart('w5', -1.25, 0.33, 0.55, 0.33), wheelPart('w6', -1.25, 0.33, -0.55, 0.33),
    { id: 'bed', parent: 'body', pivot: [-1.45, 0.55, 0], color: amber, segs: [...ext([[-1.45, 0.55], [0.85, 0.55], [0.95, 1.45], [-1.55, 1.45]], 0.55, 1), ...G.line([0.85, 1.45, 0.55], [0.95, 1.65, 0.55]), ...G.line([0.85, 1.45, -0.55], [0.95, 1.65, -0.55]), ...G.line([0.95, 1.65, 0.55], [0.95, 1.65, -0.55])],
      anim: (t) => { const c = cyc(t, 8); return { rz: 0.75 * (seg(c, 0.2, 0.45) - seg(c, 0.7, 0.92)) }; } },
    { id: 'piston', parent: 'body', color: white, segs: G.line([0.5, 0.5, 0], [0.5, 0.9, 0]), anim: (t) => { const c = cyc(t, 8); return { ty: 0, s: 1 }; } },
  ],
  fx: [{ part: 'body', n: 60, color: [200, 150, 90], when: (a, t) => { const c = cyc(t, 8); return c > 0.4 && c < 0.72; }, gen: (t, a, out) => { for (let i = 0; i < 60; i++) { const f = (t * 1.2 + i * 0.113) % 1; out.push([-1.55 - f * 0.4, 0.55 + 0.3 - f * 0.8, Math.sin(i * 5.3) * 0.4, 1 - f]); } } }],
  labels: [{ part: 'bed', at: [-0.3, 1.45, 0], text: 'DUMP BED' }, { part: 'body', at: [1.35, 1.48, 0], text: 'CAB' }],
  slots: { top: { part: 'bed', at: [-0.3, 1.5, 0] }, back: { part: 'bed', at: [-1.5, 1.0, 0] }, front: { part: 'body', at: [1.78, 0.85, 0] }, sides: { part: 'body', at: [-0.3, 0.9, 0.56], pair: true }, head: { part: 'body', at: [1.35, 1.48, 0] } },
  drive: DRIVE,
});

// ---------------- Excavator ----------------
const track = (z) => side([[-1.2, 0.05], [1.0, 0.05], [1.25, 0.3], [1.0, 0.55], [-1.2, 0.55], [-1.45, 0.3]], z, 0.18);
M('excavator', ['excavator', 'digger', 'backhoe', 'digging machine'], {
  name: 'excavator', title: 'Excavator',
  parts: [
    { id: 'tracks', segs: [...track(0.6), ...track(-0.6), ...[-1, -0.5, 0, 0.5].flatMap((x) => [[x, 0.05, 0.6, x, 0.55, 0.6], [x, 0.05, -0.6, x, 0.55, -0.6]]), ...G.cyl([0, 0.65, 0], 0.4, 0.15, 'y', 12, 4)] },
    { id: 'house', parent: 'tracks', pivot: [0, 0.75, 0], segs: [...G.box(-0.25, 1.0, 0, 1.6, 0.5, 1.0), ...G.box(0.35, 1.55, 0.25, 0.6, 0.6, 0.5), ...G.box(-0.85, 1.0, 0, 0.4, 0.4, 1.0)], anim: (t) => ({ ry: Math.sin(t * 0.45) * 0.5 }) },
    { id: 'boom', parent: 'house', pivot: [0.5, 1.15, -0.15], color: amber, segs: [...ext([[0.5, 1.05], [1.3, 2.2], [1.55, 2.25], [0.65, 1.3]], 0.1, 1)], anim: (t) => ({ rz: Math.sin(t * 1.1) * 0.25 - 0.05 }) },
    { id: 'stick', parent: 'boom', pivot: [1.45, 2.2, -0.15], color: amber, segs: ext([[1.4, 2.25], [2.25, 1.1], [2.35, 1.2], [1.55, 2.3]], 0.08, 1), anim: (t) => ({ rz: Math.sin(t * 1.1 + 1) * 0.35 }) },
    { id: 'bucket', parent: 'stick', pivot: [2.3, 1.15, -0.15], color: amber, segs: [...ext([[2.3, 1.15], [2.65, 0.9], [2.55, 0.55], [2.25, 0.6]], 0.22, 1), ...[0, 1, 2].map((i) => [2.55 - i * 0.12, 0.55, -0.15 + (i - 1) * 0.12, 2.5 - i * 0.12, 0.45, -0.15 + (i - 1) * 0.12])], anim: (t) => ({ rz: Math.sin(t * 1.1 + 2) * 0.55 }) },
  ],
  labels: [{ part: 'boom', at: [1.3, 2.25, -0.15], text: 'BOOM' }, { part: 'bucket', at: [2.6, 0.8, -0.15], text: 'BUCKET' }, { part: 'house', at: [0.35, 1.9, 0.25], text: 'CAB' }],
  slots: { top: { part: 'house', at: [-0.3, 1.25, 0] }, back: { part: 'house', at: [-1.05, 1.0, 0] }, front: { part: 'bucket', at: [2.55, 0.75, -0.15] }, sides: { part: 'house', at: [-0.3, 1.0, 0.52], pair: true }, head: { part: 'house', at: [0.35, 1.85, 0.25] } },
});

// ---------------- Bulldozer ----------------
M('bulldozer', ['bulldozer', 'dozer', 'bull dozer'], {
  name: 'bulldozer', title: 'Bulldozer',
  parts: [
    { id: 'body', segs: [...track(0.55), ...track(-0.55), ...G.box(-0.1, 0.85, 0, 1.6, 0.6, 0.9), ...G.box(-0.4, 1.45, 0, 0.7, 0.65, 0.75), ...G.line([0.6, 1.15, 0], [0.6, 1.5, 0])] },
    { id: 'blade', parent: 'body', pivot: [0.7, 0.6, 0], color: amber, segs: [...ext([[1.35, 0.05], [1.55, 0.25], [1.5, 0.95], [1.35, 1.0], [1.4, 0.3]], 0.75, 1), ...G.line([0.7, 0.6, 0.45], [1.4, 0.55, 0.45]), ...G.line([0.7, 0.6, -0.45], [1.4, 0.55, -0.45])], anim: (t) => ({ rz: (Math.sin(t * 0.9) + 1) * 0.12 }) },
  ],
  labels: [{ part: 'blade', at: [1.5, 0.95, 0], text: 'BLADE' }],
  slots: { top: { part: 'body', at: [-0.4, 1.8, 0] }, back: { part: 'body', at: [-0.9, 0.85, 0] }, front: { part: 'blade', at: [1.5, 0.6, 0] }, sides: { part: 'body', at: [-0.1, 0.85, 0.47], pair: true }, head: { part: 'body', at: [-0.4, 1.8, 0] } },
});

// ---------------- Tower crane ----------------
const mast = [];
for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]]) mast.push([x, 0, z, x, 3.2, z]);
for (let i = 0; i < 8; i++) { const y0 = i * 0.4, y1 = y0 + 0.4; mast.push([-0.2, y0, 0.2, 0.2, y1, 0.2], [0.2, y0, -0.2, -0.2, y1, -0.2], [-0.2, y1, -0.2, -0.2, y1, 0.2], [0.2, y1, -0.2, 0.2, y1, 0.2]); }
M('crane', ['crane', 'tower crane', 'construction crane', 'cranes'], {
  name: 'tower crane', title: 'Tower crane',
  parts: [
    { id: 'mast', segs: [...mast, ...G.box(0, 0.1, 0, 1.0, 0.2, 1.0)] },
    { id: 'jib', parent: 'mast', pivot: [0, 3.3, 0], segs: [...G.lattice(-1.2, 3.3, 3.2, 3.3, -0.12, 0.12, 12), ...G.lattice(-1.2, 3.55, 3.2, 3.3, -0.0, 0.0, 6), ...G.box(-1.05, 3.1, 0, 0.45, 0.45, 0.4), ...G.box(0.35, 3.05, 0.25, 0.3, 0.3, 0.3), ...G.line([0, 3.3, 0], [0, 3.9, 0]), ...G.line([0, 3.9, 0], [3.2, 3.32, 0]), ...G.line([0, 3.9, 0], [-1.2, 3.35, 0])],
      anim: (t) => ({ ry: Math.sin(t * 0.25) * 0.7 }) },
    { id: 'trolley', parent: 'jib', color: amber, segs: G.box(0, 3.22, 0, 0.25, 0.1, 0.3), anim: (t) => { const c = cyc(t, 10); return { tx: 0.9 + 1.8 * (seg(c, 0.05, 0.3) - seg(c, 0.7, 0.95)) }; } },
    { id: 'hook', parent: 'trolley', color: amber, segs: [], anim: (t) => { const c = cyc(t, 10); return { ty: -2.2 * (seg(c, 0.3, 0.45) - seg(c, 0.5, 0.65)) - 0.4 }; } },
    { id: 'cable', parent: 'trolley', color: white, segs: [], anim: () => ({}) },
    { id: 'beam', parent: 'hook', color: orange, segs: [...G.box(0, 2.6, 0, 1.2, 0.12, 0.18), ...G.line([-0.5, 2.67, 0], [0, 3.1, 0]), ...G.line([0.5, 2.67, 0], [0, 3.1, 0])] },
  ],
  fx: [{ part: 'trolley', n: 40, color: white, gen: (t, a, out) => { const c = cyc(t, 10), drop = 2.2 * (seg(c, 0.3, 0.45) - seg(c, 0.5, 0.65)) + 0.4; for (let i = 0; i < 40; i++) out.push([0, 3.2 - (i / 39) * (drop - 0.1), 0, 0.8]); } }],
  labels: [{ part: 'jib', at: [2.6, 3.4, 0], text: 'JIB' }, { part: 'jib', at: [-1.05, 2.85, 0], text: 'COUNTERWEIGHT' }, { part: 'beam', at: [0.6, 2.6, 0], text: 'STEEL BEAM' }],
  slots: { top: { part: 'jib', at: [0, 3.9, 0] }, back: { part: 'jib', at: [-1.2, 3.3, 0] }, front: { part: 'jib', at: [3.2, 3.3, 0] }, sides: { part: 'mast', at: [0, 1.5, 0.22], pair: true }, head: { part: 'jib', at: [0.35, 3.2, 0.25] } },
});

// ---------------- Fire truck ----------------
M('fireTruck', ['fire truck', 'fire engine', 'firetruck', 'fire fighter truck', 'firefighter truck', 'ladder truck'], {
  name: 'fire truck', title: 'Fire engine',
  parts: [
    { id: 'body', color: red, segs: [...G.box(-0.3, 0.85, 0, 2.4, 0.9, 1.05), ...G.box(1.35, 0.95, 0, 0.85, 1.1, 1.05), ...G.poly([[1.4, 1.45, 0.53], [1.72, 1.45, 0.53], [1.78, 1.05, 0.53], [1.4, 1.05, 0.53]], true), ...[-1.2, -0.6, 0, 0.6].map((x) => [x, 0.5, 0.53, x, 1.2, 0.53])] },
    wheelPart('w1', 1.35, 0.3, 0.55, 0.3), wheelPart('w2', 1.35, 0.3, -0.55, 0.3), wheelPart('w3', -0.8, 0.3, 0.55, 0.3), wheelPart('w4', -0.8, 0.3, -0.55, 0.3),
    { id: 'lights', parent: 'body', color: [255, 60, 60], segs: G.box(1.35, 1.56, 0, 0.3, 0.1, 0.6), tags: ['blink'] },
    { id: 'ladder', parent: 'body', pivot: [-1.3, 1.4, 0], color: white, segs: [...G.line([-1.3, 1.4, 0.25], [1.0, 1.4, 0.25]), ...G.line([-1.3, 1.4, -0.25], [1.0, 1.4, -0.25]), ...Array.from({ length: 10 }, (_, i) => [-1.2 + i * 0.24, 1.4, 0.25, -1.2 + i * 0.24, 1.4, -0.25])],
      anim: (t) => { const c = cyc(t, 9); return { rz: 0.7 * (seg(c, 0.1, 0.35) - seg(c, 0.8, 0.97)) }; } },
  ],
  fx: [{ part: 'ladder', n: 70, color: [120, 200, 255], when: (a, t) => { const c = cyc(t, 9); return c > 0.35 && c < 0.8; }, gen: (t, a, out) => { for (let i = 0; i < 70; i++) { const f = (t * 1.5 + i * 0.0731) % 1; out.push([1.0 + f * 1.6, 1.4 + f * 0.7 - f * f * 1.6, Math.sin(i * 4.1) * 0.08 * f, 1 - f * 0.6]); } } }],
  labels: [{ part: 'ladder', at: [1.0, 1.45, 0], text: 'LADDER' }, { part: 'body', at: [-0.3, 0.6, 0.55], text: 'HOSE BAY' }],
  slots: { top: { part: 'body', at: [-0.3, 1.32, 0] }, back: { part: 'body', at: [-1.5, 0.85, 0] }, front: { part: 'body', at: [1.78, 0.85, 0] }, sides: { part: 'body', at: [-0.3, 0.85, 0.55], pair: true }, head: { part: 'body', at: [1.35, 1.55, 0] } },
  drive: DRIVE,
});

// ---------------- Rocket ----------------
const fin = (a) => { const c = Math.cos(a), s = Math.sin(a), p = (r, y) => [c * r, y, s * r]; return G.poly([p(0.35, 0.9), p(0.85, 0.1), p(0.85, -0.15), p(0.35, 0.25)], true); };
M('rocket', ['rocket', 'rocket ship', 'rocketship', 'spaceship', 'space ship', 'space rocket'], {
  name: 'rocket', title: 'Launch vehicle',
  parts: [
    { id: 'body', segs: [...G.cyl([0, 1.6, 0], 0.35, 3.0, 'y', 14, 6), ...G.cone([0, 3.1, 0], 0.35, 0.9, 'y', 14), ...G.ring([0, 2.4, 0.36], 0.14, 'z', 10), ...G.ring([0, 1.0, 0], 0.36, 'y', 14), ...[0, 1, 2, 3].flatMap((i) => fin(i * Math.PI / 2 + Math.PI / 4)), ...G.cone([0, 0.1, 0], 0.22, -0.25, 'y', 10)] },
  ],
  fx: [{ part: 'body', n: 140, color: orange, gen: (t, a, out) => { const big = a.name === 'launch' || a.name === 'fly' ? 1.6 : 0.7; for (let i = 0; i < 140; i++) { const f = (t * 2.4 + i * 0.0517) % 1, r = 0.22 * (1 - f) + 0.05; const an = i * 2.39; out.push([Math.cos(an) * r * (0.5 + Math.sin(t * 13 + i) * 0.3), -0.2 - f * 1.4 * big, Math.sin(an) * r * 0.6, 1 - f]); } } }],
  labels: [{ part: 'body', at: [0, 3.95, 0], text: 'NOSE CONE' }, { part: 'body', at: [0.85, 0.0, 0], text: 'FINS' }, { part: 'body', at: [0, -0.9, 0], text: 'ENGINE' }],
  slots: { top: { part: 'body', at: [0, 4.0, 0] }, back: { part: 'body', at: [-0.36, 1.6, 0] }, front: { part: 'body', at: [0.36, 2.0, 0] }, sides: { part: 'body', at: [0, 1.6, 0.36], pair: true }, head: { part: 'body', at: [0, 3.6, 0] }, bottom: { part: 'body', at: [0, 0, 0] } },
  idleAct: 'launch',
});

// ---------------- T-rex ----------------
M('trex', ['t rex', 'trex', 't-rex', 'tyrannosaurus', 'tyrannosaurus rex', 'dinosaur', 'dino'], {
  name: 'Tyrannosaurus', title: 'Tyrannosaurus rex',
  parts: [
    { id: 'body', segs: [...ext([[-0.7, 1.85], [-0.2, 2.05], [0.45, 2.05], [0.85, 2.3], [1.1, 2.5], [1.05, 2.05], [0.75, 1.6], [0.25, 1.3], [-0.35, 1.3], [-0.75, 1.5]], 0.32, 2)], anim: (t, a) => ({ ty: a.name === 'stomp' ? Math.abs(Math.sin(t * 3)) * 0.06 : Math.sin(t * 1.4) * 0.02 }) },
    { id: 'tail', parent: 'body', pivot: [-0.7, 1.65, 0], segs: ext([[-0.7, 1.85], [-1.4, 1.8], [-2.2, 1.65], [-2.7, 1.55], [-2.2, 1.5], [-1.4, 1.45], [-0.7, 1.5]], 0.16, 2), anim: (t) => ({ ry: Math.sin(t * 1.3) * 0.18 }) },
    { id: 'head', parent: 'body', pivot: [1.05, 2.45, 0], segs: [...ext([[0.95, 2.35], [1.1, 2.75], [1.5, 2.82], [1.95, 2.72], [2.08, 2.55], [1.5, 2.5], [1.05, 2.4]], 0.22, 2), ...G.ring([1.45, 2.68, 0.23], 0.05, 'z', 8), ...G.ring([1.45, 2.68, -0.23], 0.05, 'z', 8), ...G.poly([[1.3, 2.5, 0.2], [1.38, 2.44, 0.2], [1.46, 2.5, 0.2], [1.54, 2.44, 0.2], [1.62, 2.5, 0.2], [1.7, 2.44, 0.2], [1.78, 2.5, 0.2], [1.86, 2.44, 0.2]])],
      anim: (t, a) => ({ rz: Math.sin(t * 0.9) * 0.06 + (a.name === 'roar' ? 0.15 : 0) }) },
    { id: 'jaw', parent: 'head', pivot: [1.15, 2.45, 0], segs: ext([[1.15, 2.42], [1.95, 2.47], [1.9, 2.34], [1.2, 2.28]], 0.2, 2), anim: (t, a) => ({ rz: a.name === 'roar' ? -0.45 * Math.abs(Math.sin((t - a.t0) * 2)) : -Math.max(0, Math.sin(t * 0.7)) * 0.18 }) },
    ...[0.25, -0.25].map((z, i) => ({ id: 'leg' + i, parent: 'body', pivot: [0.1, 1.45, z], segs: side([[0.1, 1.55], [0.45, 1.4], [0.45, 0.9], [0.15, 0.35], [0.5, 0.05], [0.0, 0.0], [-0.1, 0.35], [0.15, 0.9], [-0.15, 1.35]], z, 0.09),
      anim: (t, a) => ({ rz: a.name === 'stomp' || a.name === 'drive' ? Math.sin(t * 3 + i * Math.PI) * 0.35 : 0 }) })),
    ...[0.3, -0.3].map((z, i) => ({ id: 'arm' + i, parent: 'body', pivot: [0.75, 1.75, z], segs: G.poly([[0.75, 1.75, z], [0.95, 1.55, z], [1.08, 1.6, z], [1.05, 1.52, z]]), anim: (t) => ({ rz: Math.sin(t * 2 + i) * 0.15 }) })),
  ],
  labels: [{ part: 'head', at: [1.9, 2.75, 0], text: 'BITE FORCE: VERY HIGH' }, { part: 'arm0', at: [1.05, 1.55, 0.3], text: 'TINY ARMS' }],
  slots: { shoulders: { part: 'body', at: [0.5, 2.08, 0.28], pair: true }, sides: { part: 'body', at: [0.0, 1.75, 0.32], pair: true }, back: { part: 'body', at: [-0.1, 2.08, 0] }, top: { part: 'body', at: [-0.1, 2.08, 0] }, head: { part: 'head', at: [1.5, 2.85, 0] }, mouth: { part: 'jaw', at: [1.9, 2.42, 0] }, hand: { part: 'arm0', at: [1.08, 1.58, 0.3] }, front: { part: 'head', at: [2.1, 2.6, 0] }, bottom: { part: 'body', at: [0, 0, 0] } },
  idleAct: 'stomp', line: 'Tyrannosaurus rex. Sixty-six million years old, give or take.',
});

// ---------------- Shark ----------------
M('shark', ['shark', 'great white', 'sharks'], {
  name: 'shark', title: 'Great white shark',
  parts: [
    { id: 'body', segs: [...ext([[1.6, 0.0], [1.2, 0.3], [0.4, 0.42], [-0.6, 0.32], [-1.2, 0.12], [-1.2, -0.08], [-0.6, -0.25], [0.4, -0.35], [1.2, -0.22]], 0.3, 2), ...ext([[0.2, 0.4], [-0.15, 1.0], [-0.35, 0.36]], 0.04, 1), ...G.poly([[1.25, -0.1, 0.25], [1.4, -0.14, 0.2]]), ...G.ring([1.25, 0.12, 0.27], 0.05, 'z', 8)], anim: (t) => ({ ty: Math.sin(t * 1.2) * 0.06 }) },
    { id: 'tail', parent: 'body', pivot: [-1.2, 0.02, 0], segs: ext([[-1.2, 0.1], [-1.75, 0.75], [-1.6, 0.05], [-1.7, -0.5], [-1.2, -0.06]], 0.04, 1), anim: (t) => ({ ry: Math.sin(t * 2.6) * 0.4 }) },
    ...[0.3, -0.3].map((z, i) => ({ id: 'fin' + i, parent: 'body', pivot: [0.5, -0.25, z], segs: G.poly([[0.6, -0.25, z], [0.1, -0.7, z * 2.2], [0.25, -0.3, z]], true), anim: (t) => ({ rx: Math.sin(t * 2 + i) * 0.1 }) })),
  ],
  labels: [{ part: 'body', at: [-0.15, 1.0, 0], text: 'DORSAL FIN' }, { part: 'body', at: [1.5, -0.1, 0], text: '300 TEETH' }],
  slots: { back: { part: 'body', at: [-0.2, 0.45, 0] }, top: { part: 'body', at: [0.6, 0.42, 0] }, sides: { part: 'body', at: [0.2, 0.0, 0.3], pair: true }, mouth: { part: 'body', at: [1.5, -0.12, 0] }, head: { part: 'body', at: [1.1, 0.35, 0] }, front: { part: 'body', at: [1.6, 0, 0] } },
});

// ---------------- Solar system ----------------
const PLANETS = [[0.75, 0.06, 1.6, blue], [1.05, 0.08, 1.2, [255, 180, 120]], [1.4, 0.09, 1.0, [90, 200, 255]], [1.75, 0.07, 0.8, [255, 110, 80]], [2.3, 0.2, 0.45, [255, 200, 150]], [2.9, 0.16, 0.35, [240, 220, 160]]];
M('solarSystem', ['solar system', 'planets', 'the planets', 'space', 'outer space', 'sun'], {
  name: 'solar system', title: 'Solar system',
  parts: [
    { id: 'sun', color: [255, 210, 80], segs: G.sphere([0, 0, 0], 0.42, 16) },
    ...PLANETS.map(([r], i) => ({ id: 'orbit' + i, color: [90, 120, 160], segs: G.ring([0, 0, 0], r, 'y', 40) })),
    ...PLANETS.map(([r, pr, sp, col], i) => ({ id: 'p' + i, color: col, segs: [...G.sphere([0, 0, 0], pr, 10), ...(i === 5 ? G.ring([0, 0, 0], pr * 1.9, 'y', 20) : [])], anim: (t) => { const a = t * sp * 0.6 + i * 1.7; return { tx: Math.cos(a) * r, tz: Math.sin(a) * r }; } })),
  ],
  labels: [{ part: 'sun', at: [0, 0.5, 0], text: 'THE SUN' }, { part: 'p2', at: [0, 0.15, 0], text: 'EARTH' }, { part: 'p4', at: [0, 0.25, 0], text: 'JUPITER' }, { part: 'p5', at: [0, 0.2, 0], text: 'SATURN' }],
  view: { pitch: 0.5 }, slots: {},
});

// ---------------- Helicopter ----------------
M('helicopter', ['helicopter', 'chopper', 'heli'], {
  name: 'helicopter', title: 'Helicopter',
  parts: [
    { id: 'body', segs: [...ext([[0.9, 0.6], [0.7, 1.1], [0.1, 1.2], [-0.4, 1.05], [-0.5, 0.65], [0.0, 0.45], [0.7, 0.45]], 0.35, 2), ...G.poly([[-0.45, 0.95, 0], [-1.9, 1.0, 0], [-1.9, 0.85, 0], [-0.45, 0.75, 0]], true), ...G.poly([[-1.75, 0.9, 0], [-2.05, 1.35, 0], [-1.95, 0.9, 0]]),
      ...G.line([-0.3, 0.2, 0.4], [0.7, 0.2, 0.4]), ...G.line([-0.3, 0.2, -0.4], [0.7, 0.2, -0.4]), ...G.line([0, 0.45, 0.3], [0, 0.2, 0.4]), ...G.line([0, 0.45, -0.3], [0, 0.2, -0.4]), ...G.line([0.1, 1.2, 0], [0.1, 1.35, 0])], anim: (t, a) => ({ ty: a.name === 'fly' ? 0 : Math.sin(t * 1.5) * 0.05 }) },
    { id: 'rotor', parent: 'body', pivot: [0.1, 1.38, 0], segs: [...G.line([-1.5, 1.38, 0], [1.7, 1.38, 0]), ...G.line([0.1, 1.38, -1.6], [0.1, 1.38, 1.6])], tags: ['rotor'], anim: (t) => ({ ry: t * 14 }) },
    { id: 'tailRotor', parent: 'body', pivot: [-1.95, 1.0, 0.05], segs: [...G.line([-1.95, 0.7, 0.05], [-1.95, 1.3, 0.05]), ...G.line([-2.25, 1.0, 0.05], [-1.65, 1.0, 0.05])], anim: (t) => ({ rz: t * 18 }) },
  ],
  labels: [{ part: 'rotor', at: [1.4, 1.42, 0], text: 'MAIN ROTOR' }, { part: 'tailRotor', at: [-1.95, 1.35, 0.05], text: 'TAIL ROTOR' }],
  slots: { top: { part: 'body', at: [-0.3, 1.15, 0] }, front: { part: 'body', at: [0.9, 0.6, 0] }, back: { part: 'body', at: [-1.9, 0.95, 0] }, sides: { part: 'body', at: [0.2, 0.75, 0.36], pair: true }, bottom: { part: 'body', at: [0.2, 0.2, 0] }, head: { part: 'body', at: [0.6, 1.1, 0] } },
  idleAct: 'fly',
});

// ---------------- Airplane ----------------
M('airplane', ['airplane', 'aeroplane', 'plane', 'jet', 'jet plane', 'aircraft'], {
  name: 'airplane', title: 'Jet airliner',
  parts: [
    { id: 'body', segs: [...G.cyl([0, 0, 0], 0.28, 3.2, 'x', 12, 6), ...G.cone([1.6, 0, 0], 0.28, 0.5, 'x', 12), ...G.cone([-1.6, 0, 0], 0.28, -0.45, 'x', 12),
      ...G.poly([[0.4, -0.05, 0.25], [-0.4, -0.05, 2.0], [-0.75, -0.05, 2.0], [-0.35, -0.05, 0.25]], true), ...G.poly([[0.4, -0.05, -0.25], [-0.4, -0.05, -2.0], [-0.75, -0.05, -2.0], [-0.35, -0.05, -0.25]], true),
      ...G.poly([[-1.5, 0.2, 0], [-2.0, 0.95, 0], [-2.2, 0.95, 0], [-2.0, 0.15, 0]], true), ...G.poly([[-1.65, 0.05, 0.1], [-2.0, 0.05, 0.85], [-2.15, 0.05, 0.85], [-2.0, 0.05, 0.1]], true), ...G.poly([[-1.65, 0.05, -0.1], [-2.0, 0.05, -0.85], [-2.15, 0.05, -0.85], [-2.0, 0.05, -0.1]], true),
      ...G.cyl([0.0, -0.25, 1.0], 0.13, 0.55, 'x', 10, 2), ...G.cyl([0.0, -0.25, -1.0], 0.13, 0.55, 'x', 10, 2), ...Array.from({ length: 9 }, (_, i) => G.ring([1.1 - i * 0.28, 0.1, 0.27], 0.05, 'z', 6)).flat()], anim: (t) => ({ rx: Math.sin(t * 0.8) * 0.08, ty: Math.sin(t * 0.6) * 0.05 }) },
  ],
  fx: [{ part: 'body', n: 60, color: [200, 220, 255], gen: (t, a, out) => { for (let i = 0; i < 60; i++) { const f = (t * 2 + i * 0.033) % 1, z = i % 2 ? 1 : -1; out.push([-0.3 - f * 1.5, -0.25, z, 1 - f]); } } }],
  labels: [{ part: 'body', at: [-0.55, 0, 2.0], text: 'WING' }, { part: 'body', at: [-2.1, 0.95, 0], text: 'TAIL FIN' }, { part: 'body', at: [0, -0.4, 1.0], text: 'JET ENGINE' }],
  slots: { top: { part: 'body', at: [0, 0.28, 0] }, back: { part: 'body', at: [-2.0, 0.1, 0] }, front: { part: 'body', at: [2.1, 0, 0] }, sides: { part: 'body', at: [-0.5, 0, 1.9], pair: true }, bottom: { part: 'body', at: [0, -0.3, 0] }, head: { part: 'body', at: [1.3, 0.28, 0] } },
});

// ---------------- Submarine ----------------
M('submarine', ['submarine', 'sub', 'u boat'], {
  name: 'submarine', title: 'Submarine',
  parts: [
    { id: 'body', segs: [...ext([[1.7, 0], [1.4, 0.35], [-1.3, 0.35], [-1.8, 0.12], [-1.8, -0.12], [-1.3, -0.35], [1.4, -0.35]], 0.35, 2), ...G.box(0.3, 0.6, 0, 0.8, 0.5, 0.25), ...G.line([0.5, 0.85, 0], [0.5, 1.3, 0]), ...G.line([0.5, 1.3, 0], [0.75, 1.3, 0]), ...[0.9, 0.5, 0.1, -0.3].map((x) => G.ring([x, 0.05, 0.36], 0.09, 'z', 8)).flat(),
      ...G.poly([[-1.7, 0.1, 0], [-2.0, 0.55, 0], [-1.85, 0.08, 0]]), ...G.poly([[-1.7, -0.1, 0], [-2.0, -0.55, 0], [-1.85, -0.08, 0]])], anim: (t) => ({ ty: Math.sin(t * 0.9) * 0.05 }) },
    { id: 'prop', parent: 'body', pivot: [-1.9, 0, 0], segs: [...G.line([-1.9, -0.3, 0], [-1.9, 0.3, 0]), ...G.line([-1.9, 0, -0.3], [-1.9, 0, 0.3])], anim: (t) => ({ rx: t * 10 }) },
  ],
  fx: [{ part: 'body', n: 40, color: [140, 210, 255], gen: (t, a, out) => { for (let i = 0; i < 40; i++) { const f = (t * 0.6 + i * 0.07) % 1; out.push([-2.1 - f * 0.3 + Math.sin(i) * 0.1, f * 1.4 - 0.2, Math.cos(i * 2) * 0.2, 1 - f]); } } }],
  labels: [{ part: 'body', at: [0.62, 1.3, 0], text: 'PERISCOPE' }, { part: 'body', at: [0.3, 0.9, 0], text: 'CONNING TOWER' }],
  slots: { top: { part: 'body', at: [-0.5, 0.35, 0] }, front: { part: 'body', at: [1.7, 0, 0] }, back: { part: 'body', at: [-1.8, 0, 0] }, sides: { part: 'body', at: [0, 0, 0.36], pair: true }, head: { part: 'body', at: [0.3, 0.85, 0] } },
});

// ---------------- The robot itself ----------------
M('robot', ['yourself', 'you', 'robot', 'robot car', 'your body', 'robot buddy'], {
  name: 'robot', title: 'Robot Buddy, Mark I',
  parts: [
    { id: 'body', segs: [...G.box(0, 0.45, 0, 2.0, 0.25, 1.2), ...G.box(0, 0.8, 0, 1.8, 0.05, 1.1), ...G.box(1.0, 0.75, 0, 0.18, 0.15, 0.5), ...G.ring([1.1, 0.75, 0.13], 0.06, 'x', 8), ...G.ring([1.1, 0.75, -0.13], 0.06, 'x', 8), ...G.box(-0.6, 1.0, 0, 0.15, 0.4, 0.15)] },
    wheelPart('w1', 0.75, 0.32, 0.7, 0.32, 0.22), wheelPart('w2', 0.75, 0.32, -0.7, 0.32, 0.22), wheelPart('w3', -0.75, 0.32, 0.7, 0.32, 0.22), wheelPart('w4', -0.75, 0.32, -0.7, 0.32, 0.22),
    { id: 'phone', parent: 'body', pivot: [-0.6, 1.2, 0], segs: [...G.box(-0.55, 1.75, 0, 0.08, 0.85, 1.6), ...G.ring([-0.5, 1.8, 0.35], 0.14, 'x', 10), ...G.ring([-0.5, 1.8, -0.35], 0.14, 'x', 10)], anim: (t) => ({ rz: Math.sin(t * 0.8) * 0.04 }) },
  ],
  labels: [{ part: 'phone', at: [-0.5, 2.25, 0], text: 'BRAIN' }, { part: 'body', at: [1.15, 0.95, 0], text: 'SONAR EARS' }],
  slots: { top: { part: 'phone', at: [-0.55, 2.2, 0] }, back: { part: 'body', at: [-1.0, 0.6, 0] }, front: { part: 'body', at: [1.1, 0.6, 0] }, sides: { part: 'body', at: [0, 0.6, 0.62], pair: true }, head: { part: 'phone', at: [-0.55, 2.2, 0] } },
  drive: DRIVE,
});

// ======================= Attachments (unit size, mounted at the origin, pointing +x / up +y / out +z) =======================
export const PARTS = {};
const A = (id, words, def) => { PARTS[id] = { id, words, ...def }; };
A('laser', ['laser', 'lasers', 'laser beam', 'laser beams', 'laser cannon', 'laser beam launcher', 'laser beam launchers', 'laser launcher', 'laser launchers', 'blaster', 'blasters', 'ray gun', 'zapper'], {
  name: 'laser launcher', plural: 'laser launchers', slot: 'shoulders', pair: true, size: 0.36, fireable: true,
  parts: [{ id: 'gun', color: [255, 120, 120], segs: [...G.box(0.2, 0.25, 0, 0.55, 0.4, 0.45), ...G.cyl([1.0, 0.3, 0], 0.13, 1.2, 'x', 10, 4), ...G.ring([1.62, 0.3, 0], 0.2, 'x', 12)] }],
  fx: [{ part: 'gun', n: 50, color: [255, 60, 60], when: (a) => a.name === 'fire', gen: (t, a, out) => { const k = (t - a.t0) * 6; for (let i = 0; i < 50; i++) { const f = i / 49; out.push([1.7 + ((f * 5 + k) % 5), 0.3, 0, 0.9]); } } }],
});
A('booster', ['booster', 'boosters', 'rocket booster', 'rocket boosters', 'rocket engine', 'rocket engines', 'jet engine', 'jet engines', 'thruster', 'thrusters', 'rockets'], {
  name: 'rocket booster', plural: 'rocket boosters', slot: 'back', pair: false, size: 0.4,
  parts: [{ id: 'tube', color: white, segs: [...G.cyl([-0.6, 0, 0], 0.28, 1.2, 'x', 12, 4), ...G.cone([-1.2, 0, 0], 0.2, -0.3, 'x', 10), ...G.cone([0, 0, 0], 0.28, 0.35, 'x', 10)] }],
  fx: [{ part: 'tube', n: 60, color: orange, gen: (t, a, out) => { const big = a.name === 'fly' || a.name === 'launch' ? 1.8 : 0.8; for (let i = 0; i < 60; i++) { const f = (t * 3 + i * 0.061) % 1, an = i * 2.4, r = 0.2 * (1 - f); out.push([-1.55 - f * big, Math.cos(an) * r, Math.sin(an) * r, 1 - f]); } } }],
});
A('wings', ['wings', 'wing', 'bird wings', 'dragon wings', 'angel wings', 'bat wings'], {
  name: 'wings', plural: 'wings', slot: 'sides', pair: true, size: 0.55,
  parts: [{ id: 'wing', pivot: [0, 0, 0], color: [180, 230, 255], segs: [...G.poly([[0.3, 0, 0], [0.6, 0.35, 1.0], [0.2, 0.55, 1.9], [-0.3, 0.2, 1.7], [-0.6, -0.1, 1.0], [-0.4, 0, 0]], true), ...G.line([0, 0, 0.1], [0.2, 0.5, 1.8]), ...G.line([0, 0, 0.1], [-0.4, 0.15, 1.6])], anim: (t, a) => ({ rx: Math.sin(t * (a.name === 'fly' ? 9 : 2.5)) * (a.name === 'fly' ? 0.5 : 0.15) }) }],
});
A('claw', ['claw', 'claws', 'grabber', 'gripper', 'robot arm', 'robotic arm', 'pincer', 'pincers', 'hand', 'robot hand'], {
  name: 'robot claw', plural: 'robot claws', slot: 'front', size: 0.4,
  parts: [
    { id: 'arm', color: amber, segs: [...G.cyl([0.5, 0, 0], 0.1, 1.0, 'x', 8, 3), ...G.box(1.05, 0, 0, 0.2, 0.35, 0.3)] },
    { id: 'f1', parent: 'arm', pivot: [1.15, 0.12, 0], color: amber, segs: G.poly([[1.15, 0.12, 0], [1.6, 0.35, 0], [1.85, 0.12, 0]]), anim: (t) => ({ rz: Math.sin(t * 2.5) * 0.25 }) },
    { id: 'f2', parent: 'arm', pivot: [1.15, -0.12, 0], color: amber, segs: G.poly([[1.15, -0.12, 0], [1.6, -0.35, 0], [1.85, -0.12, 0]]), anim: (t) => ({ rz: -Math.sin(t * 2.5) * 0.25 }) },
  ],
});
A('drill', ['drill', 'drills', 'drill bit', 'tunnel drill'], {
  name: 'drill', plural: 'drills', slot: 'front', size: 0.4,
  parts: [{ id: 'bit', pivot: [0, 0, 0], color: [200, 210, 230], segs: [...G.cone([0, 0, 0], 0.4, 1.6, 'x', 12), ...Array.from({ length: 16 }, (_, i) => { const f = i / 16, f2 = (i + 1) / 16, a = f * 18, b = f2 * 18; return [f * 1.6, Math.cos(a) * 0.4 * (1 - f), Math.sin(a) * 0.4 * (1 - f), f2 * 1.6, Math.cos(b) * 0.4 * (1 - f2), Math.sin(b) * 0.4 * (1 - f2)]; })], anim: (t) => ({ rx: t * 12 }) }],
});
A('propeller', ['propeller', 'propellers', 'rotor', 'helicopter blades', 'fan'], {
  name: 'propeller', plural: 'propellers', slot: 'top', size: 0.5,
  parts: [{ id: 'hub', pivot: [0, 0, 0], color: white, segs: [...G.line([0, 0, 0], [0, 0.4, 0]), ...G.line([-1.3, 0.4, 0], [1.3, 0.4, 0]), ...G.line([0, 0.4, -1.3], [0, 0.4, 1.3]), ...G.ring([0, 0.4, 0], 0.15, 'y', 8)], anim: (t) => ({ ry: t * 15 }) }],
});
A('jetpack', ['jetpack', 'jet pack', 'rocket pack'], {
  name: 'jetpack', plural: 'jetpacks', slot: 'back', size: 0.45,
  parts: [{ id: 'pack', color: white, segs: [...G.cyl([-0.3, 0, 0.3], 0.22, 1.1, 'y', 10, 3), ...G.cyl([-0.3, 0, -0.3], 0.22, 1.1, 'y', 10, 3), ...G.box(-0.1, 0, 0, 0.2, 0.8, 0.5)] }],
  fx: [{ part: 'pack', n: 60, color: orange, gen: (t, a, out) => { for (let i = 0; i < 60; i++) { const f = (t * 3 + i * 0.07) % 1, z = i % 2 ? 0.3 : -0.3; out.push([-0.3 + Math.sin(i * 3) * 0.08 * (1 - f), -0.6 - f * (a.name === 'fly' ? 1.6 : 0.8), z + Math.cos(i * 5) * 0.08 * (1 - f), 1 - f]); } } }],
});
A('shield', ['shield', 'force field', 'forcefield', 'energy shield', 'armor', 'armour'], {
  name: 'energy shield', plural: 'shields', slot: 'front', size: 0.55,
  parts: [{ id: 'hex', color: [120, 220, 255], segs: [...G.poly(Array.from({ length: 6 }, (_, i) => { const a = i / 6 * Math.PI * 2; return [0.1, Math.cos(a) * 1.0, Math.sin(a) * 1.0]; }), true), ...G.poly(Array.from({ length: 6 }, (_, i) => { const a = i / 6 * Math.PI * 2; return [0.1, Math.cos(a) * 0.55, Math.sin(a) * 0.55]; }), true)], anim: (t) => ({ s: 1 + Math.sin(t * 4) * 0.04 }) }],
});
A('antenna', ['antenna', 'antennas', 'antennae', 'radar', 'satellite dish'], {
  name: 'antenna', plural: 'antennas', slot: 'top', size: 0.4,
  parts: [{ id: 'mast', color: white, segs: [...G.line([0, 0, 0], [0, 1.4, 0]), ...G.sphere([0, 1.5, 0], 0.12, 8), ...G.ring([0, 0.9, 0], 0.25, 'y', 8)] }],
});
A('spikes', ['spikes', 'spike', 'spiky', 'spines'], {
  name: 'spikes', plural: 'spikes', slot: 'back', size: 0.6,
  parts: [{ id: 'row', color: [255, 160, 90], segs: [-0.8, -0.4, 0, 0.4, 0.8].flatMap((x, i) => G.poly([[x - 0.2, 0, 0], [x, 0.6 - Math.abs(i - 2) * 0.08, 0], [x + 0.2, 0, 0]])) }],
});
A('horns', ['horns', 'horn', 'unicorn horn'], {
  name: 'horns', plural: 'horns', slot: 'head', pair: false, size: 0.35,
  parts: [{ id: 'h', color: white, segs: [...G.poly([[0, 0, 0.3], [0.2, 0.6, 0.45], [0.5, 1.0, 0.5]]), ...G.poly([[0, 0, -0.3], [0.2, 0.6, -0.45], [0.5, 1.0, -0.5]])] }],
});
A('magnet', ['magnet', 'magnets', 'giant magnet', 'super magnet'], {
  name: 'giant magnet', plural: 'magnets', slot: 'front', size: 0.4,
  parts: [{ id: 'm', color: red, segs: [...G.poly([[0, 0.5, 0], [0.8, 0.5, 0], [1.1, 0.25, 0], [1.1, -0.25, 0], [0.8, -0.5, 0], [0, -0.5, 0]]), ...G.poly([[0, 0.25, 0], [0.75, 0.25, 0], [0.85, 0, 0], [0.75, -0.25, 0], [0, -0.25, 0]])] }],
  fx: [{ part: 'm', n: 24, color: [180, 200, 255], gen: (t, a, out) => { for (let i = 0; i < 24; i++) { const f = (t + i / 24) % 1; out.push([-f * 0.8, (i % 2 ? 0.38 : -0.38), Math.sin(i) * 0.2, 1 - f]); } } }],
});
A('bin', ['bin', 'trash can', 'garbage can', 'trash bin', 'recycling bin', 'bucket'], {
  name: 'garbage bin', plural: 'garbage bins', slot: 'back', size: 0.35,
  parts: [{ id: 'b', color: green, segs: [...G.box(0, 0.5, 0, 0.7, 1.0, 0.7), ...G.line([-0.4, 1.05, 0], [0.4, 1.05, 0]), ...G.line([-0.15, 1.15, 0], [0.15, 1.15, 0])] }],
});
A('lights', ['siren', 'sirens', 'flashing lights', 'police lights', 'lights'], {
  name: 'flashing lights', plural: 'flashing lights', slot: 'top', size: 0.3,
  parts: [{ id: 'l', color: red, segs: [...G.box(0, 0.15, 0.25, 0.4, 0.3, 0.4)] }, { id: 'l2', color: blue, segs: G.box(0, 0.15, -0.25, 0.4, 0.3, 0.4) }],
});
A('wheels', ['wheels', 'wheel', 'tires', 'tyres', 'monster truck wheels', 'tracks'], {
  name: 'wheels', plural: 'wheels', slot: 'bottom', size: 0.35,
  parts: [{ id: 'axle', segs: G.line([0, 0, -1.2], [0, 0, 1.2]) }, ...[1.2, -1.2].map((z, i) => ({ id: 'wh' + i, parent: 'axle', pivot: [0, 0, z], segs: G.wheel([0, 0, z], 0.6, 0.35), anim: (t, a) => (a.name === 'drive' ? { rz: -t * 9 } : {}) }))],
});
A('ladder', ['ladder', 'ladders'], {
  name: 'ladder', plural: 'ladders', slot: 'top', size: 0.6,
  parts: [{ id: 'l', color: white, segs: [...G.line([-1, 0, 0.3], [1, 0, 0.3]), ...G.line([-1, 0, -0.3], [1, 0, -0.3]), ...Array.from({ length: 8 }, (_, i) => [-0.9 + i * 0.26, 0, 0.3, -0.9 + i * 0.26, 0, -0.3])] }],
});
A('craneArm', ['crane arm', 'crane', 'boom', 'hook'], {
  name: 'crane arm', plural: 'crane arms', slot: 'top', size: 0.6,
  parts: [{ id: 'jib', pivot: [0, 0, 0], color: amber, segs: [...G.line([0, 0, 0], [0, 0.6, 0]), ...G.lattice(0, 0.6, 1.8, 1.1, -0.08, 0.08, 6), ...G.line([1.8, 1.1, 0], [1.8, 0.3, 0]), ...G.poly([[1.75, 0.3, 0], [1.8, 0.2, 0], [1.9, 0.25, 0]])], anim: (t) => ({ ry: Math.sin(t * 0.6) * 0.6 }) }],
});
export const ALL_MODEL_WORDS = Object.values(MODELS).flatMap((m) => m.words.map((w) => [w, m.id]));
export const ALL_PART_WORDS = Object.values(PARTS).flatMap((p) => p.words.map((w) => [w, p.id]));
