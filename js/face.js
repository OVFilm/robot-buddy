// The robot's face: a swarm of glowing pixels that drifts like a hive and assembles into eyes.
// Each pixel keeps its own spot in an eye, so expressions are the same pixels flowing into new
// shapes. No mouth: a voice waveform forms while it talks, a ring while it listens or thinks.
// Same interface as before: set(name, overlay), look(x, y), doBlink(), setTalking(on), setDim(v).
import { clamp, rand } from './bus.js';

const lerp = (a, b, t) => a + (b - a) * t;
const TEAL = [47, 230, 208];

// Per-eye shape parameters. tint: null = use the robot's own colour.
// w,h size · lidT/lidB eyelids (0 open, 0.5 shut) · tilt top-lid slant (+ angry, - sad) · happy crescent
// shape eye|heart|spiral · y offset · scaleL/R · brow {y, tilt, onlyR} · faceTilt (rad) · glow
const E0 = { w: 1, h: 1, lidT: 0.06, lidB: 0.04, tilt: 0, happy: 0, shape: 'eye', y: 0, brow: null, tint: null, glow: 1 };
export const EXPRESSIONS = {
  neutral: {},
  happy: { w: 1.05, lidT: 0.02, lidB: 0, happy: 0.85, y: -0.01, glow: 1.12 },
  joy: { w: 1.12, h: 1.05, lidT: 0, lidB: 0, happy: 1, y: -0.03, brow: { y: -0.05, tilt: -0.25 }, glow: 1.3 },
  proud: { w: 1.05, lidT: 0.18, lidB: 0, happy: 0.6, brow: { y: -0.03, tilt: -0.2 }, glow: 1.15 },
  laugh: { w: 1.12, lidT: 0, lidB: 0, happy: 1, y: -0.02, glow: 1.3, bounce: true },
  love: { w: 1.05, h: 1.05, lidT: 0, lidB: 0, shape: 'heart', tint: [255, 105, 170], glow: 1.3 },
  curious: { h: 1.05, lidT: 0.04, lidB: 0.03, scaleL: 0.86, scaleR: 1.12, brow: { y: -0.02, tilt: 0, onlyR: true }, faceTilt: 0.09, glow: 1.05 },
  thinking: { h: 0.95, lidT: 0.12, lidB: 0.04, tilt: 0.15, scaleL: 0.95, scaleR: 1.04, brow: { y: -0.03, tilt: 0.1, onlyR: true }, tint: [110, 220, 255], glow: 1.05 },
  surprised: { w: 1.08, h: 1.2, lidT: 0, lidB: 0, y: -0.02, brow: { y: -0.09, tilt: 0 }, glow: 1.35 },
  scared: { w: 0.88, h: 1.12, lidT: 0, lidB: 0.08, brow: { y: -0.07, tilt: -0.5 }, tint: [150, 200, 255], glow: 1.1, shake: true },
  sad: { w: 0.95, h: 0.85, lidT: 0.22, lidB: 0.02, tilt: -0.6, y: 0.03, brow: { y: 0, tilt: -0.55 }, tint: [90, 170, 255], glow: 0.75 },
  hungry: { w: 0.98, h: 0.9, lidT: 0.18, tilt: -0.35, brow: { y: 0, tilt: -0.35 }, glow: 0.9 },
  focused: { w: 1.05, h: 0.75, lidT: 0.24, lidB: 0.12, tilt: 0.5, brow: { y: 0.04, tilt: 0.45 }, glow: 1.05 },
  angry: { h: 0.85, lidT: 0.3, lidB: 0.05, tilt: 0.9, y: 0.01, brow: { y: 0.06, tilt: 0.8 }, tint: [255, 170, 70], glow: 1.1 },
  grumpy: { h: 0.8, lidT: 0.34, lidB: 0.08, tilt: 0.5, brow: { y: 0.05, tilt: 0.45 }, glow: 0.9 },
  bored: { h: 0.85, lidT: 0.34, lidB: 0.12, y: 0.03, glow: 0.75 },
  sleepy: { w: 1.05, h: 0.9, lidT: 0.36, lidB: 0.06, tilt: -0.15, y: 0.04, glow: 0.6 },
  asleep: { w: 1.05, h: 0.9, lidT: 0.5, lidB: 0.5, y: 0.08, glow: 0.35 },
  dizzy: { lidT: 0, lidB: 0, shape: 'spiral', tint: [170, 140, 255], glow: 1.1 },
  wink: { w: 1.05, lidT: 0.02, lidB: 0, happy: 0.85, y: -0.01, winkL: true, glow: 1.15 },
};

// 5x7 pixel glyphs for overlays.
const GLYPHS = {
  question: ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  exclaim: ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  zzz: ['11111', '00010', '00100', '01000', '11111', '00000', '00000'],
  music: ['00111', '00101', '00100', '00100', '11100', '11100', '00000'],
};

export class Face {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.expr = 'neutral';
    this.E = { ...E0 };
    this.overlay = null;
    this.gaze = { x: 0, y: 0 };
    this.gazeT = { x: 0, y: 0 };
    this.autoGaze = true;
    this.blink = 0; this.blinkT = 0;
    this.talking = false; this.amp = 0; this.ampT = 0; this.nextSyl = 0;
    this.listening = false; this.thinking = false; this.level = 0; this.levelIn = null;
    this.dim = 1; this.dimT = 1;
    this.formed = 0; this.formedT = 0;     // starts as a swarm until it wakes
    this.colour = [...TEAL]; this.tint = [...TEAL]; this.glow = 1;
    this.eyeSize = 1;
    this.tilt = 0; this.T = 0;
    this.nextBlink = 2; this.nextSaccade = 0.5; this.nextGlance = 5;
    this.touch = null;
    this.quality = 1; this.slowFrames = 0;
    this.cos = null; this.cosOffAt = 0; this.cosShift = 0; this.cosScale = 1;
    this.holo = null; this.holoOut = {}; this.holoOffAt = 0; this.mini = 0; this.holoScan = 0;
    this.resize();
    this.build();
    addEventListener('resize', () => this.resize());
    // Pixels scatter from a finger (purely visual; the app's own touch handling is separate).
    const pt = (e) => ({ x: e.clientX, y: e.clientY });
    canvas.addEventListener('pointerdown', (e) => { this.touch = pt(e); });
    canvas.addEventListener('pointermove', (e) => { if (this.touch) this.touch = pt(e); });
    const off = () => { this.touch = null; };
    canvas.addEventListener('pointerup', off); canvas.addEventListener('pointercancel', off); canvas.addEventListener('pointerleave', off);
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---------- public API ----------
  set(name, overlay) {
    this.expr = name;
    this.E = { ...E0, ...(EXPRESSIONS[name] || {}) };
    if (overlay !== undefined) this.overlay = overlay;
    else if (name === 'asleep') this.overlay = 'zzz';
    else this.overlay = null;
  }
  // Whole-face moves belong to the other faces; here they're quietly ignored.
  act() {} endAct() {} hit() { return true; }
  look(x, y) { this.gazeT.x = clamp(x, -1, 1); this.gazeT.y = clamp(y, -1, 1); }
  doBlink() { if (this.blinkT <= 0) this.blinkT = 0.26; }
  setTalking(on) { this.talking = on; }
  setDim(v) { this.dimT = clamp(v, 0.15, 1); }
  setListening(on) { this.listening = on; }
  setThinking(on) { this.thinking = on; }
  setLevel(v) { this.levelIn = v; }
  setColour(rgb) { this.colour = rgb.slice(0, 3); }
  setEyeSize(f) { this.eyeSize = clamp(f, 0.75, 1.3); }
  setRainbow(on) { this.rainbow = on; }
  dissolve() { this.formedT = 0; }
  assemble() { this.formedT = 1; }
  get assembled() { return this.formed > 0.9; }
  // Hologram: { tick(T) -> {x, y, a, c, n, labels} } in units of the hologram's radius. null = back to eyes.
  setHolo(h) {
    if (!h) { this.holo = null; this.holoOffAt = this.T + 2.5; return; }
    if (!this.holo) for (const p of this.P) if (p.role === 'holo' && p.off) { const c = this.eyeCentre(); p.x = c.x + rand(-1, 1) * this.U * 0.3; p.y = c.y + rand(-1, 1) * this.U * 0.2; p.vx = p.vy = 0; }
    this.holo = h; this.holoT0 = this.T;
  }
  // Costume: compiled pixel targets from costumes.js (null = none). Pixels fly in from the hive.
  setCostume(c) {
    const was = this.cos;
    this.cos = c;
    if (!c) { this.cosOffAt = this.T + 2.5; return; }
    const ctr = this.centre();
    for (const p of this.P) if (p.role === 'cos' && (!was || p.off)) {
      const a = rand(0, 6.283), r = rand(0.5, 0.9) * this.U;
      p.x = ctr.x + Math.cos(a) * r; p.y = ctr.y + Math.sin(a) * r * 0.7; p.vx = p.vy = 0; p.th = Math.random() * 0.3;
    }
  }

  // ---------- setup ----------
  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.W = innerWidth; this.H = innerHeight;
    this.U = Math.min(this.W, this.H * 1.6) * 0.62 + Math.min(this.W, this.H) * 0.38;
    this.cv.width = this.W * this.dpr; this.cv.height = this.H * this.dpr;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }
  build() {
    const P = (this.P = []);
    const add = (role, extra) => {
      const a = rand(0, 6.283), r = rand(0.1, 0.6) * this.U;
      P.push({ role, x: this.W / 2 + Math.cos(a) * r, y: this.H * 0.45 + Math.sin(a) * r * 0.7, vx: 0, vy: 0,
        th: Math.random(), ph: Math.random() * 1000, sz: rand(0.85, 1.2), free: true,
        orbit: rand(0.3, 0.6), spin: rand(0.6, 1.4) * (Math.random() < 0.5 ? -1 : 1), ...extra });
    };
    const n = 23;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const u = (i + 0.5) / n * 2 - 1, v = (j + 0.5) / n * 2 - 1;
      if (u ** 4 + v ** 4 <= 1) { add('eyeL', { u, v }); add('eyeR', { u, v }); }
    }
    for (let i = 0; i < 40; i++) { const s = (i % 20) / 19 * 2 - 1, row = i < 20 ? 0 : 1; add('browL', { s, row }); add('browR', { s, row }); }
    for (let i = 0; i < 130; i++) add('wave', { s: i / 129 * 2 - 1 });
    for (let i = 0; i < 190; i++) add('ring', { k: i / 190 });
    for (let i = 0; i < 70; i++) add('glyph', { gi: i });
    for (let i = 0; i < 300; i++) add('amb', { amb: i });
    for (let i = 0; i < 680; i++) add('cos', { ci: i, off: true });
    for (let i = 0; i < 1150; i++) add('holo', { off: true });
    // The hologram borrows pixels from the hive, the costume layer and its own reserve, in a mixed order.
    const pool = P.filter((p) => p.role === 'holo' || p.role === 'amb' || p.role === 'cos').sort(() => Math.random() - 0.5);
    pool.forEach((p, i) => { p.hi = i; });
  }

  // ---------- shapes ----------
  centre() {
    // Slow drift of the whole face over minutes so nothing burns into the screen.
    return { x: this.W / 2 + Math.sin(this.T / 47) * this.W * 0.02, y: this.H * 0.43 + Math.sin(this.T / 61) * this.H * 0.015 + this.cosShift };
  }
  eyeCentre() {
    const c = this.centre(), m = this.mini;
    if (m < 0.001) return c;
    return { x: lerp(c.x, this.W * 0.09 + this.U * 0.05, m), y: lerp(c.y, this.H * 0.13 + 10, m) };
  }
  eyeBox(side) {
    const E = this.E, c = this.eyeCentre(), U = this.U * (1 - this.mini * 0.72);
    const scale = (side < 0 ? (E.scaleL || 1) : (E.scaleR || 1)) * this.eyeSize * this.cosScale * (1 + Math.sin(this.T * 1.6) * 0.012) * (1 + side * this.gaze.x * 0.07);
    let bounce = E.bounce ? Math.abs(Math.sin(this.T * 9)) * U * 0.012 : 0;
    let shake = E.shake ? Math.sin(this.T * 40) * U * 0.003 : 0;
    return { hw: U * 0.105 * E.w * scale, hh: U * 0.135 * E.h * scale,
      cx: c.x + side * U * 0.19 * this.cosScale * Math.max(1, this.eyeSize * 0.95) + this.gaze.x * U * 0.07 + shake, cy: c.y + E.y * U + this.gaze.y * U * 0.05 - bounce };
  }
  eyeTarget(p, side, out) {
    const E = this.E, { hw, hh, cx, cy } = this.eyeBox(side);
    const { u, v } = p; let x, y;
    if (E.shape === 'heart') {
      const r = Math.min(1, Math.hypot(u, v) / 1.08), t = Math.atan2(u, -v);
      const hx = 16 * Math.sin(t) ** 3, hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      const beat = 1 + Math.max(0, Math.sin(this.T * 7)) * 0.06;
      x = cx + r * hx / 16 * hw * 1.15 * beat; y = cy + r * hy / 16 * hh * 0.95 * beat;
    } else if (E.shape === 'spiral') {
      const r = Math.min(1, Math.hypot(u, v) / 1.1), a = r * 9 + this.T * 4 * side + p.th * 0.6;
      x = cx + Math.cos(a) * r * hw; y = cy + Math.sin(a) * r * hh * 0.9;
    } else if (this.cos?.eyes.shape === 'tri' && E.shape === 'eye' && !E.happy) {
      // Jack-o'-lantern triangle eyes (blink squashes them).
      const k = (v + 1) / 2, sh = 1 - this.blink * 0.85;
      x = cx + u * hw * 1.1 * k; y = cy + v * hh * 0.85 * sh;
    } else {
      const e = Math.pow(Math.max(0, 1 - Math.abs(u) ** 4), 0.25);
      let top = cy - hh * e, bot = cy + hh * e;
      const inward = side < 0 ? u : -u;
      const b = (E.winkL && side < 0) || (this.cos?.eyes.shutR && side > 0) ? 1 : this.blink;
      const lidT = lerp(E.lidT, 0.5, b), lidB = lerp(E.lidB, 0.5, b);
      top = Math.max(top, cy - hh + 2 * hh * lidT + E.tilt * hh * 0.45 * inward * (1 - b));
      bot = Math.min(bot, cy + hh - 2 * hh * lidB);
      if (E.happy > 0 && b < 0.9) {
        const arcTop = cy - hh * 0.3 + hh * 0.55 * u * u, th = hh * (0.42 - 0.15 * u * u);
        top = lerp(top, arcTop, E.happy); bot = lerp(bot, arcTop + th, E.happy);
      }
      const minT = this.U * 0.009;
      if (bot < top + minT) { const m = (top + bot) / 2; top = m - minT / 2; bot = m + minT / 2; }
      x = cx + u * hw; y = lerp(top, bot, (v + 1) / 2);
    }
    this.rot(x, y, out);
  }
  browTarget(p, side, out) {
    const br = this.E.brow;
    if (!br || (br.onlyR && side < 0) || this.E.shape !== 'eye') return false;
    const { hw, hh, cx, cy } = this.eyeBox(side);
    const inward = side < 0 ? p.s : -p.s;
    this.rot(cx + p.s * hw * 0.85, cy - hh * 1.32 + br.y * this.U + br.tilt * hh * 0.32 * inward + p.row * this.U * 0.008 - this.amp * this.U * 0.006, out);
    return true;
  }
  waveTarget(p, out) {
    if (!this.talking && this.amp < 0.03) return false;
    const s = p.s, sc = 1 - this.mini * 0.72, a = this.amp * this.U * 0.05 * (1 - s * s) * sc, T = this.T, c = this.eyeCentre();
    this.rot(c.x + s * this.U * 0.2 * sc, c.y + this.U * 0.25 * sc + Math.sin(s * 11 + T * 17) * a * 0.7 + Math.sin(s * 23 - T * 29) * a * 0.35 + Math.sin(s * 5 + T * 6) * a * 0.25, out);
    return true;
  }
  ringTarget(p, out) {
    if (!this.listening && !this.thinking) return false;
    const c = this.eyeCentre(), R = this.U * (0.44 + this.level * 0.035 + Math.sin(this.T * 2) * 0.004) * (1 - this.mini * 0.72);
    const a = this.thinking ? this.T * 4.2 + p.k * Math.PI * 0.9 : p.k * Math.PI * 2 + this.T * 0.6;
    const wob = this.listening ? Math.sin(p.k * 40 + this.T * 8) * this.level * this.U * 0.012 : 0;
    out.x = c.x + Math.cos(a) * (R + wob); out.y = c.y + this.U * 0.02 + Math.sin(a) * (R + wob) * 0.82;
    return true;
  }
  glyphTarget(p, out) {
    const ov = this.overlay, U = this.U, R = this.eyeBox(1);
    if (ov === 'tears') {
      // A slow drip from the bottom of each eye.
      const side = p.gi % 2 ? 1 : -1, b = this.eyeBox(side), fall = ((this.T * 0.5 + p.gi * 0.137) % 1);
      if (p.gi > 24) return false;
      out.x = b.cx + side * -b.hw * 0.35 + Math.sin(p.gi) * U * 0.01; out.y = b.cy + b.hh * 0.9 + fall * U * 0.22; return true;
    }
    if (ov === 'blush') {
      if (p.gi > 40) return false;
      const side = p.gi % 2 ? 1 : -1, b = this.eyeBox(side), a = p.gi * 2.4, r = (p.gi % 7) / 7;
      out.x = b.cx + side * b.hw * 0.4 + Math.cos(a) * r * U * 0.045; out.y = b.cy + b.hh * 1.15 + Math.sin(a) * r * U * 0.02; return true;
    }
    const g = GLYPHS[ov];
    if (!g) return false;
    const cells = [];
    g.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '1') cells.push([i, j]); }));
    if (p.gi >= cells.length) return false;
    const [i, j] = cells[p.gi], px = U * 0.022;
    let gx = R.cx + R.hw * 1.25, gy = R.cy - R.hh * 1.65;
    if (ov === 'zzz') { const f = (this.T * 0.35) % 1; gx += f * U * 0.08; gy -= f * U * 0.12; }
    out.x = gx + i * px + Math.sin(this.T * 2 + p.ph) * U * 0.001; out.y = gy + j * px + Math.sin(this.T * 1.5) * U * 0.004;
    return true;
  }
  cosTarget(p, out) {
    const cs = this.cos; if (!cs || this.holo || p.ci >= cs.pts.length) return false;
    const q = cs.pts[p.ci], c = this.centre(), U = this.U * this.cosScale;
    let x = q.x, y = q.y;
    if (q.fx === 'sway') x += Math.sin(this.T * 2.2 + q.y * 9) * 0.025 * Math.max(0, (q.y - q.top) / (q.h || 1));
    const bounce = this.E.bounce ? -Math.abs(Math.sin(this.T * 9)) * 0.012 : 0;
    this.rot(c.x + x * U + this.gaze.x * this.U * 0.025, c.y + (y + bounce) * U + this.gaze.y * this.U * 0.015, out);
    return true;
  }
  rot(x, y, out) {
    const c = this.centre(), cs = Math.cos(this.tilt), sn = Math.sin(this.tilt);
    out.x = c.x + (x - c.x) * cs - (y - c.y) * sn; out.y = c.y + (x - c.x) * sn + (y - c.y) * cs;
  }

  // ---------- simulation ----------
  swarm(p) {
    const c = this.centre(), dx = p.x - c.x, dy = (p.y - c.y) / 0.75, d = Math.hypot(dx, dy) || 1;
    const asleep = this.expr === 'asleep';
    const want = this.U * p.orbit * (asleep ? 0.75 : 1);
    const pull = (want - d) * 0.054;
    p.vx += (dx / d) * pull * 0.016 * 60; p.vy += (dy / d) * pull * 0.016 * 60 * 0.75;
    const sw = 0.3 * p.spin * (asleep ? 0.3 : 1);
    p.vx += (-dy / d) * sw * 0.016 * 60 * 0.06; p.vy += (dx / d) * sw * 0.016 * 60 * 0.045;
    const n = Math.sin(p.x * 0.011 + this.T * 0.7 + p.ph) + Math.cos(p.y * 0.013 - this.T * 0.5);
    p.vx += Math.cos(n * 2.2) * 0.04; p.vy += Math.sin(n * 2.2) * 0.04;
    p.vx *= 0.94; p.vy *= 0.94;
  }
  step() {
    const tmp = this._tmp || (this._tmp = { x: 0, y: 0 });
    const ambLimit = Math.round(300 * this.quality);
    const touch = this.touch, R = this.U * 0.11;
    for (const p of this.P) {
      const ho = this.holoOut, inHolo = this.holo && p.hi != null && p.hi < (ho.n || 0) && !Number.isNaN(ho.x[p.hi]);
      if (p.role === 'amb' && p.amb >= ambLimit && !inHolo) { p.off = true; continue; }
      if (p.role === 'cos' && !inHolo) {
        const need = this.cos ? p.ci < this.cos.pts.length : this.T < this.cosOffAt;
        if (!need) { p.off = true; continue; }
      }
      if (p.role === 'holo' && !inHolo && !(this.holo || this.T < this.holoOffAt)) { p.off = true; continue; }
      p.inHolo = inHolo;
      if (inHolo) {
        const k = p.hi, hs = this.holoScale, hc = this.holoCentre;
        tmp.x = hc.x + ho.x[k] * hs; tmp.y = hc.y + ho.y[k] * hs;
        const w = this.U * 0.0012;
        p.vx = (p.vx + (tmp.x + Math.sin(this.T * 2 + p.ph) * w - p.x) * 0.14) * 0.72; p.vy = (p.vy + (tmp.y - p.y) * 0.14) * 0.72;
        p.free = false; p.off = false; p.x += p.vx; p.y += p.vy;
        continue;
      }
      p.off = false;
      let has = false;
      if (p.th < this.formed) {
        switch (p.role) {
          case 'eyeL': this.eyeTarget(p, -1, tmp); has = true; break;
          case 'eyeR': this.eyeTarget(p, 1, tmp); has = true; break;
          case 'browL': has = this.browTarget(p, -1, tmp); break;
          case 'browR': has = this.browTarget(p, 1, tmp); break;
          case 'wave': has = this.waveTarget(p, tmp); break;
          case 'ring': has = this.ringTarget(p, tmp); break;
          case 'glyph': has = this.overlay ? this.glyphTarget(p, tmp) : false; break;
          case 'cos': has = this.cosTarget(p, tmp); break;
        }
      }
      if (has) {
        const w = this.U * 0.0016, eye = p.role === 'eyeL' || p.role === 'eyeR';
        const tx = tmp.x + Math.sin(this.T * 1.7 + p.ph) * w, ty = tmp.y + Math.cos(this.T * 1.3 + p.ph * 1.3) * w;
        const k = eye && this.blinkT > 0 ? 0.38 : 0.16;
        p.vx = (p.vx + (tx - p.x) * k) * 0.72; p.vy = (p.vy + (ty - p.y) * k) * 0.72;
        p.free = false;
      } else { this.swarm(p); p.free = true; }
      if (touch) {
        const dx = p.x - touch.x, dy = p.y - touch.y, d2 = dx * dx + dy * dy;
        if (d2 < R * R) { const d = Math.sqrt(d2) || 1, f = (1 - d / R) * 6; p.vx += dx / d * f; p.vy += dy / d * f; }
      }
      p.x += p.vx; p.y += p.vy;
    }
  }
  life(dt) {
    const E = this.E, T = this.T;
    // Blinks (sometimes double), never while asleep or in odd shapes.
    if (T > this.nextBlink && this.blinkT <= 0 && E.shape === 'eye' && E.lidT < 0.4) { this.doBlink(); this.nextBlink = T + (Math.random() < 0.18 ? 0.35 : rand(2.4, 5.5)); }
    if (this.blinkT > 0) { this.blinkT -= dt; const ph = 1 - this.blinkT / 0.26; this.blink = ph < 0.45 ? ph / 0.45 : Math.max(0, 1 - (ph - 0.45) / 0.55); }
    else this.blink = 0;
    // Idle saccades and the odd longer glance, when nothing is directing the gaze.
    if (this.autoGaze && T > this.nextSaccade && this.expr !== 'asleep') {
      if (T > this.nextGlance) { this.gazeT.x = rand(-0.9, 0.9); this.gazeT.y = rand(-0.5, 0.4); this.nextGlance = T + rand(4, 9); this.nextSaccade = T + rand(0.9, 1.6); }
      else { this.gazeT.x = clamp(this.gazeT.x * 0.4 + rand(-0.18, 0.18), -1, 1); this.gazeT.y = clamp(this.gazeT.y * 0.4 + rand(-0.12, 0.12), -1, 1); this.nextSaccade = T + rand(0.5, 2.2); }
    }
    let gx = this.gazeT.x, gy = this.gazeT.y;
    if (this.thinking) { gx = 0.45; gy = -0.55; }
    if (this.expr === 'asleep') { gx *= 0.3; gy = 0.1; }
    this.gaze.x = lerp(this.gaze.x, gx, 0.25); this.gaze.y = lerp(this.gaze.y, gy, 0.25);
    this.tilt = lerp(this.tilt, (E.faceTilt || 0) + (this.listening ? 0.05 : 0), 0.06);
    if (this.rainbow) { const h = (T * 40) % 360, f = (n) => { const k = (n + h / 30) % 12; return 255 * (0.62 - 0.38 * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; this.colour = [f(0), f(8), f(4)]; }
    const target = E.tint || this.cos?.eyes.tint || this.colour;
    // Make room for the costume: slide the face down / shrink it a little so a hat fits on screen.
    let shiftT = 0, scaleT = 1;
    if (this.cos) {
      scaleT = this.cos.eyes.scale || 0.9;
      const span = (this.cos.maxY - this.cos.minY) * this.U * scaleT, room = this.H - 16;
      if (span > room) scaleT *= room / span;
      const top = this.H * 0.43 + this.cos.minY * this.U * scaleT, bot = this.H * 0.43 + Math.max(this.cos.maxY, 0.3) * this.U * scaleT;
      if (top < 16) shiftT = Math.min(16 - top, Math.max(0, this.H - 8 - bot));
    }
    if (this.holo) { try { this.holoOut = this.holo.tick(this.T - this.holoT0, this.holoOut) || this.holoOut; } catch (e) { console.warn('hologram', e); this.holo = null; } }
    this.mini = lerp(this.mini, this.holo ? 1 : 0, 0.06);
    this.holoScale = Math.min(this.U * 0.42, this.H * 0.4); this.holoCentre = { x: this.W / 2 + this.W * 0.04, y: this.H * 0.52 };
    this.holoScan = (this.holoScan + dt * 0.35) % 1.3;
    this.cosShift = lerp(this.cosShift, shiftT, 0.05); this.cosScale = lerp(this.cosScale, scaleT, 0.05);
    this.tint = this.tint.map((c, i) => lerp(c, target[i], 0.06));
    this.glow = lerp(this.glow, E.glow * (this.talking ? 1.08 : 1), 0.08);
    this.dim = lerp(this.dim, this.dimT, 0.03);
    // Voice: syllable-like pulses while talking.
    if (this.talking && T > this.nextSyl) { this.ampT = this.ampT > 0.4 ? rand(0.08, 0.3) : rand(0.55, 1); this.nextSyl = T + rand(0.07, 0.15) + (Math.random() < 0.08 ? 0.25 : 0); }
    this.amp = lerp(this.amp, this.talking ? this.ampT : 0, 0.25);
    // Listening level: the microphone when available, otherwise a gentle simulated pulse.
    if (this.listening) this.level = lerp(this.level, this.levelIn != null ? this.levelIn : (Math.random() < 0.08 ? rand(0.3, 1) : this.level * 0.9), 0.2);
    else this.level = lerp(this.level, 0, 0.1);
    this.formed = lerp(this.formed, this.formedT, this.formedT > this.formed ? 0.022 : 0.06);
  }
  draw() {
    const { ctx, W, H } = this;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    const tr = this.tint, base = this.colour, dim = this.dim, glowOn = this.quality > 0.6;
    const px = this.U * 0.105 * 2 / 23 * 0.62 * this.eyeSize;
    const asleep = this.expr === 'asleep';
    for (const p of this.P) {
      if (p.off) continue;
      let a, sz, ga;
      if (p.free) { a = (asleep ? 0.2 : 0.4) * (0.55 + 0.45 * Math.sin(this.T * 2 + p.ph)) * (p.role === 'cos' && !this.cos ? Math.max(0, (this.cosOffAt - this.T) / 2.5) : 1); sz = px * 0.7 * p.sz; ga = 0.1; }
      else if (p.role === 'ring') { a = this.listening ? 0.45 + this.level * 0.4 : 0.6; sz = px * 0.7; ga = 0.12; }
      else if (p.role === 'wave') { a = 0.8; sz = px * 0.75; ga = 0.12; }
      else if (p.role === 'glyph') { a = 0.85; sz = px * 0.9; ga = 0.1; }
      else if (p.inHolo) {
        const k = p.hi, ho = this.holoOut; a = 0.78 * (ho.a[k] || 0.8); sz = px * 0.72; ga = 0.09;
        const sy = this.holoCentre.y - this.holoScale * 1.1 + this.holoScan * this.holoScale * 2.2, d = (p.y - sy) / (this.U * 0.02);
        a *= 1 + 0.9 * Math.exp(-d * d);
      }
      else if (p.role === 'cos') {
        const q = this.cos?.pts[p.ci]; a = 0.7; sz = px * 0.85; ga = 0.08;
        if (q?.fx === 'flicker') a *= 0.6 + 0.4 * Math.abs(Math.sin(this.T * 11 + p.ph) * Math.sin(this.T * 4.3 + p.ph * 2));
        if (q?.fx === 'twinkle') a *= 0.55 + 0.45 * Math.sin(this.T * 5 + p.ph);
      }
      else if (p.role === 'browL' || p.role === 'browR') { a = 0.7 * this.glow; sz = px * 0.8; ga = 0.06; }
      else { a = 0.62 * this.glow * (0.9 + 0.1 * Math.sin(this.T * 3 + p.ph)) * (this.cos?.eyes.dim || 1); sz = px * p.sz * (1 - this.mini * 0.6); ga = 0.045; }
      a = clamp(a * dim, 0, 1);
      const col = p.inHolo ? (this.holoOut.c[p.hi] || tr) : p.role === 'cos' && !p.free && this.cos ? (this.cos.pts[p.ci]?.c || tr) : p.free ? base : (p.role === 'glyph' && this.overlay === 'blush' ? [255, 120, 170] : p.role === 'glyph' && this.overlay === 'tears' ? [120, 190, 255] : tr);
      const m = p.free ? 0.35 : 1;
      const r = lerp(base[0], col[0], m) | 0, g = lerp(base[1], col[1], m) | 0, b = lerp(base[2], col[2], m) | 0;
      if (glowOn) { ctx.fillStyle = `rgba(${r},${g},${b},${ga * dim})`; ctx.fillRect(p.x - sz * 1.4, p.y - sz * 1.4, sz * 2.8, sz * 2.8); }
      ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
      ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
  }
  drawLabels() {
    const ho = this.holoOut; if (!this.holo || !ho.labels || this.T - this.holoT0 < 1.6) return;
    const { ctx } = this, hs = this.holoScale, hc = this.holoCentre, fade = Math.min(1, (this.T - this.holoT0 - 1.6) / 0.8);
    const c = this.colour.map((v) => v | 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.font = `600 ${Math.max(10, Math.round(this.U * 0.024))}px ui-monospace, 'Roboto Mono', monospace`;
    ho.labels.forEach((l, i) => {
      const x = hc.x + l.x * hs, y = hc.y + l.y * hs, dx = (x > hc.x ? 1 : -1) * this.U * 0.09, ty = y - this.U * 0.06;
      ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${0.55 * fade})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx * 0.6, ty); ctx.lineTo(x + dx, ty); ctx.stroke();
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${0.9 * fade})`;
      ctx.textAlign = dx > 0 ? 'left' : 'right'; ctx.fillText(l.text, x + dx + (dx > 0 ? 4 : -4), ty + 4);
      ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 6.3); ctx.fill();
    });
  }
  frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.T += dt;
    // Adaptive quality: if the phone is struggling (camera + vision running), thin out the hive.
    if (dt > 0.028) { if (++this.slowFrames > 45) { this.quality = Math.max(0.35, this.quality - 0.15); this.slowFrames = 0; } }
    else this.slowFrames = Math.max(0, this.slowFrames - 1);
    this.life(dt); this.step(); this.draw(); this.drawLabels();
    requestAnimationFrame((t) => this.frame(t));
  }
}
