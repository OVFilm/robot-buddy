// Solid droid eyes (Cozmo-style): two glowing rounded shapes whose lids, size, tilt and
// position carry all the feeling. (v4 copy: expressions inlined.) Uses the same expression list as the pixel face, so either
// face can be dropped in. API: set(name, overlay), look(x, y), doBlink(), setTalking(on),
// setDim(v), setColour(rgb), assemble(), dissolve(), act(name, secs).
const EXPRESSIONS = {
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

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
function hsl(h) { const f = (n) => { const k = (n + h / 30) % 12; return 255 * (0.55 - 0.45 * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return [f(0), f(8), f(4)]; }
const BASE = { w: 1, h: 1, lidT: 0.06, lidB: 0.04, tilt: 0, happy: 0, y: 0, scaleL: 1, scaleR: 1, faceTilt: 0, glow: 1, heart: 0, spiral: 0, winkL: 0 };
const NUM = Object.keys(BASE);

function target(name) {
  const e = EXPRESSIONS[name] || {};
  const t = { ...BASE };
  for (const k of NUM) if (typeof e[k] === 'number') t[k] = e[k];
  t.heart = e.shape === 'heart' ? 1 : 0;
  t.spiral = e.shape === 'spiral' ? 1 : 0;
  t.winkL = e.winkL ? 1 : 0;
  t.tint = e.tint || null; t.shake = !!e.shake; t.bounce = !!e.bounce;
  return t;
}

export class SolidEyes {
  constructor(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.off = document.createElement('canvas'); this.octx = this.off.getContext('2d');
    this.expr = 'neutral'; this.T = target('neutral'); this.E = { ...this.T };
    this.overlay = null;
    this.colour = [47, 230, 208]; this.col = [...this.colour];
    this.gaze = { x: 0, y: 0 }; this.gazeT = { x: 0, y: 0 }; this.autoGaze = true;
    this.blink = 0; this.blinkT = 0; this.nextBlink = 2; this.nextSaccade = 0.5; this.nextGlance = 5;
    this.talking = false; this.amp = 0; this.dim = 1; this.dimT = 1; this.formed = 0; this.formedT = 0;
    this.t = 0; this.pose = null; this.squash = 0; this.eyeSize = 1;
    this.holo = null; this.holoOut = {}; this.mini = 0; this.holoScan = 0; this.cos = null; this.cosLayer = null;
    this.pos = { x: 0, y: 0, k: 1 };
    this.bodyK = 1; this.bodyT = 1;   // 1 = whole little droid on screen (off the car), 0 = just his face (docked: the car is his body)   // where the pair of eyes sits (offset from centre) and how big
    this.resize(); addEventListener('resize', () => this.resize());
    this.last = performance.now();
    requestAnimationFrame((n) => this.frame(n));
  }
  setBody(on) { this.bodyT = on ? 1 : 0; }
  set(name, overlay) { this.expr = name; this.T = target(name); this.overlay = overlay !== undefined ? overlay : (name === 'asleep' ? 'zzz' : null); if (name === 'surprised' || name === 'joy') this.squash = 1; }
  look(x, y) { this.gazeT.x = clamp(x, -1, 1); this.gazeT.y = clamp(y, -1, 1); }
  doBlink() { if (this.blinkT <= 0) this.blinkT = 0.2; }
  setTalking(on) { this.talking = on; }
  setDim(v) { this.dimT = clamp(v, 0.15, 1); }
  setColour(rgb) { if (rgb) this.colour = rgb.slice(0, 3); }
  setListening() {} setThinking() {} setLevel() {}
  setEyeSize(f) { this.eyeSize = clamp(f || 1, 0.75, 1.3); }
  setRainbow(on) { this.rainbow = on; }
  // Hologram: { tick(T) -> {x, y, a, c, n, labels} }. The eyes shrink off to the side while it's up.
  setHolo(h) { this.holo = h; this.holoT0 = this.t; this.holoOut = {}; }
  // Costume: compiled points from costumes.js, drawn as glowing dots around the eyes.
  setCostume(c) { this.cos = c; this.cosLayer = null; }
  assemble() { this.formedT = 1; }
  dissolve() { this.formedT = 0; }
  // Whole-face moves: bounce, shiver, spin (dizzy roll), scan (look all around), droop, pop.
  act(name, secs = 1.5, opt = {}) { this.pose = { name, t0: this.t, until: this.t + secs, ...opt }; }
  endAct() { this.pose = null; }
  // Was this screen point on (or near) the eyes?
  hit(px, py) { const b = this.box; return !!b && px > b.x0 - 40 && px < b.x1 + 40 && py > b.y0 - 40 && py < b.y1 + 40; }
  // Used by games to place things relative to the eyes.
  get x() { return this.box ? (this.box.x0 + this.box.x1) / 2 : this.W / 2; }
  get y() { return this.box ? (this.box.y0 + this.box.y1) / 2 : this.H / 2; }
  get s() { return 0.4; }
  resize() {
    const d = devicePixelRatio || 1;
    this.W = innerWidth; this.H = innerHeight;
    this.cv.width = this.W * d; this.cv.height = this.H * d;
    this.cv.style.width = this.W + 'px'; this.cv.style.height = this.H + 'px';
    this.ctx.setTransform(d, 0, 0, d, 0, 0);
    this.off.width = this.W * d; this.off.height = this.H * d; this.octx.setTransform(d, 0, 0, d, 0, 0);
    this.U = Math.min(this.W, this.H * 1.6) * 0.62 + Math.min(this.W, this.H) * 0.38;
    this.cosLayer = null;
  }
  // The costume, drawn once as glowing dots (re-drawn when it changes or the screen turns).
  rasterCostume() {
    // Solid shapes, to match the eyes: each part filled in its colour with a soft lighter edge.
    const c = this.cos, U = this.U, d = Math.min(devicePixelRatio || 1, 2), S = Math.ceil(U * 1.2), N = Math.ceil(S * d);
    const cv = document.createElement('canvas'); cv.width = cv.height = N;
    const x = cv.getContext('2d'), img = x.createImageData(N, N), px = img.data;
    const k = 1 / (U * d);
    for (const part of c.parts || []) {
      const [bx0, by0, bx1, by1] = part.s.box;
      const i0 = Math.max(0, Math.floor((bx0 * U + S / 2) * d)), i1 = Math.min(N - 1, Math.ceil((bx1 * U + S / 2) * d));
      const j0 = Math.max(0, Math.floor((by0 * U + S / 2) * d)), j1 = Math.min(N - 1, Math.ceil((by1 * U + S / 2) * d));
      const [r, g, b] = part.c;
      for (let j = j0; j <= j1; j++) {
        const y = (j + 0.5) * k - S / 2 / U;
        for (let i = i0; i <= i1; i++) {
          if (!part.s.inside((i + 0.5) * k - S / 2 / U, y)) continue;
          const o = (j * N + i) * 4; px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255;
        }
      }
    }
    x.putImageData(img, 0, 0);
    this.cosLayer = { cv, S };
  }

  life(dt) {
    const t = this.t;
    // Ease every shape number toward the target expression (snappy, like Cozmo).
    for (const k of NUM) this.E[k] = lerp(this.E[k], this.T[k], k === 'heart' || k === 'spiral' ? 0.25 : 0.2);
    const tint = this.T.tint || this.colour;
    for (let i = 0; i < 3; i++) this.col[i] = lerp(this.col[i], tint[i], 0.12);
    if (t > this.nextBlink && this.blinkT <= 0 && this.expr !== 'asleep') { this.doBlink(); this.nextBlink = t + (Math.random() < 0.2 ? 0.3 : rand(2.5, 5.5)); }
    if (this.blinkT > 0) { this.blinkT -= dt; const ph = 1 - this.blinkT / 0.2; this.blink = ph < 0.5 ? ph * 2 : 2 - ph * 2; } else this.blink = 0;
    if (this.autoGaze && t > this.nextSaccade && this.expr !== 'asleep') {
      if (t > this.nextGlance) { this.gazeT.x = rand(-0.9, 0.9); this.gazeT.y = rand(-0.5, 0.5); this.nextGlance = t + rand(3, 7); this.nextSaccade = t + rand(0.8, 1.6); }
      else { this.gazeT.x = clamp(this.gazeT.x * 0.3 + rand(-0.15, 0.15), -1, 1); this.gazeT.y = clamp(this.gazeT.y * 0.3 + rand(-0.1, 0.1), -1, 1); this.nextSaccade = t + rand(0.6, 2); }
    }
    let gx = this.gazeT.x, gy = this.gazeT.y;
    const P = this.pose && t < this.pose.until ? this.pose : (this.pose = null);
    if (P && P.name === 'scan') { const q = t - P.t0; gx = Math.sin(q * 2.2); gy = -0.1; }
    // Eyes jump to where they look (saccades), they don't drift.
    this.gaze.x = lerp(this.gaze.x, gx, 0.35); this.gaze.y = lerp(this.gaze.y, gy, 0.35);
    // Where the eyes go for whole-face moves (fractions of the screen), and how big.
    let px = 0, py = 0, pk = 1, pr = 0.12;
    if (P) {
      const q = t - P.t0;
      if (P.name === 'zoom') { px = Math.sin(q * 5) * 0.32; py = Math.sin(q * 10) * 0.06; pk = 0.75; pr = 0.3; }
      else if (P.name === 'hide') { if (this.bodyK < 0.5) { py = 1.2; pr = 0.15; } }
      else if (P.name === 'peek') { px = (P.side > 0 ? 0.47 : -0.47); py = (P.y ?? 0.45) - 0.41; pk = 0.8; pr = 0.25; }
      else if (P.name === 'faint') { py = 0.25; pk = 0.85; }
      else if (P.name === 'close') { pk = 1.3; }
      else if (P.name === 'far') { pk = 0.55; }
      else if (P.name === 'at') { px = P.x - 0.5; py = P.y - 0.41; pk = 0.6; pr = 0.3; }
      else if (P.name === 'away') { px = 0.12; pk = 0.85; }
    }
    if (this.holo) { px = -0.3; py = -0.05; pk = 0.55; }
    else if (this.cos) { pk *= 0.78; py += 0.11 + Math.max(0, (-(this.cos.minY ?? -0.38) - 0.38) * 0.7); }   // room for the hat (more for tall ones)
    this.pos.x = lerp(this.pos.x, px, pr); this.pos.y = lerp(this.pos.y, py, pr); this.pos.k = lerp(this.pos.k, pk, 0.12);
    if (P && P.name === 'zoom') this.gazeT.x = clamp(Math.cos((t - P.t0) * 5) * 2, -1, 1);
    if (this.holo) { try { this.holoOut = this.holo.tick(t - this.holoT0, this.holoOut) || this.holoOut; } catch (e) { console.warn('hologram', e); this.holo = null; } }
    this.holoScan = (this.holoScan + dt * 0.35) % 1.3;
    if (this.rainbow && Math.floor(t * 8) !== this.lastHue) { this.lastHue = Math.floor(t * 8); const h = (t * 50) % 360; this.colour = hsl(h); }
    this.amp = lerp(this.amp, this.talking ? (Math.sin(t * 22) * 0.5 + 0.5) * rand(0.5, 1) : 0, 0.3);
    this.squash = Math.max(0, this.squash - dt * 3);
    this.dim = lerp(this.dim, this.dimT, 0.05);
    this.formed = lerp(this.formed, this.formedT, 0.06);
    this.bodyK = lerp(this.bodyK, this.bodyT, 0.045);
  }

  drawEye(c, cx, cy, w, h, side) {
    const E = this.E;
    const r = Math.min(w, h) * 0.32;
    c.save();
    c.fillStyle = '#fff';
    if (E.spiral > 0.5) {
      c.translate(cx, cy); c.rotate(this.t * 6 * side);
      c.strokeStyle = '#fff'; c.lineWidth = w * 0.12; c.lineCap = 'round'; c.beginPath();
      for (let a = 0; a < 14; a += 0.15) { const rr = (a / 14) * w * 0.5; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      c.stroke(); c.restore(); return;
    }
    if (E.heart > 0.5) {
      const s = Math.min(w, h) * 0.55 * (1 + Math.sin(this.t * 8) * 0.06);
      c.translate(cx, cy); c.beginPath(); c.moveTo(0, s * 0.85);
      c.bezierCurveTo(-s * 1.3, -s * 0.1, -s * 0.6, -s * 1.05, 0, -s * 0.4);
      c.bezierCurveTo(s * 0.6, -s * 1.05, s * 1.3, -s * 0.1, 0, s * 0.85); c.fill(); c.restore(); return;
    }
    c.beginPath(); c.roundRect(cx - w / 2, cy - h / 2, w, h, r); c.fill();
    // Lids and the happy curve are cut out of the shape.
    c.globalCompositeOperation = 'destination-out';
    const wink = side < 0 ? E.winkL : 0;
    const away = (this.pose && this.pose.name === 'away') || this.coverEyes ? 1 : 0;
    const patch = side > 0 && this.cos?.eyes?.shutR ? 1 : 0;
    const shut = Math.max(this.blink, this.expr === 'asleep' ? 1 : 0, wink, away, patch);
    const top = cy - h / 2, bot = cy + h / 2;
    const lidT = clamp(E.lidT + (0.5 - E.lidT) * shut, 0, 0.465), lidB = clamp(E.lidB + (0.5 - E.lidB) * shut, 0, 0.465);   // shut eyes leave a glowing line
    const inner = side < 0 ? 1 : -1;            // which way is toward the nose
    const yIn = top + lidT * h + E.tilt * 0.22 * h, yOut = top + lidT * h - E.tilt * 0.22 * h;
    const xIn = cx + inner * w * 0.6, xOut = cx - inner * w * 0.6;
    c.beginPath(); c.moveTo(xOut, top - h); c.lineTo(xIn, top - h); c.lineTo(xIn, yIn); c.lineTo(xOut, yOut); c.closePath(); c.fill();
    c.fillRect(cx - w, bot - lidB * h, w * 2, h);
    if (E.happy > 0.02) {
      // Happy = the bottom of the eye pushed up, with a gentle curve right across the eye (like
      // cheeks rising). The curve is wider than the eye, so it never leaves a notch or "pupil".
      const cut = bot - h * 0.3 * E.happy;
      c.fillRect(cx - w, cut, w * 2, h);
      c.beginPath(); c.ellipse(cx, cut, w * 0.75, h * 0.12 * E.happy, 0, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }

  // His body: an original little work-site droid. Head with a screen for the eyes, an antenna
  // light, a chunky body with a hazard stripe, two arms and tank treads. Drawn under the eyes.
  // Docked, it zooms out of view (b -> 0): the car is his body then, so only the face stays.
  drawBody(c, x0, oy, b, P, q) {
    const H = this.H, t = this.t, [er, eg, eb] = this.col.map((v) => v | 0);
    const name = P ? P.name : '', ex = this.expr;
    c.save();
    // Zoom toward the face as the body goes away.
    const hy = H * 0.3 + oy, zoom = 1 + (1 - b) * 1.6;
    c.globalAlpha = Math.min(1, b * 1.4) * Math.max(0.2, this.dim);
    c.translate(x0, hy); c.scale(zoom, zoom); c.translate(-x0, -hy);
    const bob = Math.sin(t * 2) * H * 0.006;
    const metal = '#3a4350', dark = '#1c222a', yellow = '#f2b632';
    const rr = (x, y, w, h, r, fill) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill(); };
    // Treads.
    const ty = H * 0.83 + oy;
    rr(x0 - H * 0.28, ty, H * 0.56, H * 0.12, H * 0.06, dark);
    const spin = (name === 'zoom' || name === 'spin' || name === 'bounce' || this.overlay === 'music') ? t * 8 : 0;
    for (let i = 0; i < 4; i++) {
      const wx = x0 - H * 0.195 + i * H * 0.13, wy = ty + H * 0.06;
      c.beginPath(); c.arc(wx, wy, H * 0.042, 0, Math.PI * 2); c.fillStyle = metal; c.fill();
      c.strokeStyle = dark; c.lineWidth = H * 0.008; c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx + Math.cos(spin) * H * 0.038, wy + Math.sin(spin) * H * 0.038); c.stroke();
    }
    // Body with a hazard stripe.
    const by = H * 0.54 + oy + bob, bw = H * 0.42, bh = H * 0.28;
    rr(x0 - bw / 2, by, bw, bh, H * 0.05, yellow);
    c.save(); c.beginPath(); c.rect(x0 - bw / 2, by + bh * 0.58, bw, bh * 0.2); c.clip();
    c.fillStyle = dark; for (let i = -6; i < 10; i++) { c.beginPath(); const sx = x0 - bw / 2 + i * H * 0.05; c.moveTo(sx, by + bh * 0.78); c.lineTo(sx + H * 0.025, by + bh * 0.78); c.lineTo(sx + H * 0.06, by + bh * 0.58); c.lineTo(sx + H * 0.035, by + bh * 0.58); c.fill(); }
    c.restore();
    // A small status light on his chest, in his eye colour.
    c.beginPath(); c.arc(x0, by + bh * 0.3, H * 0.024, 0, Math.PI * 2); c.fillStyle = `rgb(${er},${eg},${eb})`; c.shadowColor = c.fillStyle; c.shadowBlur = H * 0.03; c.fill(); c.shadowBlur = 0;
    // Neck and head (a screen in a frame), antenna with a blinking light.
    rr(x0 - H * 0.045, H * 0.46 + oy + bob, H * 0.09, H * 0.09, H * 0.02, metal);
    const hw = H * 0.62, hh = H * 0.34;
    rr(x0 - hw / 2, hy - hh / 2, hw, hh, H * 0.08, metal);
    rr(x0 - hw / 2 + H * 0.028, hy - hh / 2 + H * 0.028, hw - H * 0.056, hh - H * 0.056, H * 0.06, '#000');
    c.strokeStyle = `rgba(${er},${eg},${eb},0.35)`; c.lineWidth = H * 0.006; c.beginPath(); c.roundRect(x0 - hw / 2 + H * 0.028, hy - hh / 2 + H * 0.028, hw - H * 0.056, hh - H * 0.056, H * 0.06); c.stroke();
    c.strokeStyle = metal; c.lineWidth = H * 0.015; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, hy - hh / 2); c.lineTo(x0 + H * 0.025, hy - hh / 2 - H * 0.07); c.stroke();
    const on = Math.sin(t * 3) > 0.2 || ex === 'joy';
    c.beginPath(); c.arc(x0 + H * 0.025, hy - hh / 2 - H * 0.085, H * 0.02, 0, Math.PI * 2); c.fillStyle = on ? '#ff8a2a' : '#5a2c10'; c.fill();
    // Arms (drawn last so they can cover his screen for peekaboo).
    const cover = name === 'hide';
    const happy = ex === 'joy' || ex === 'laugh' || ex === 'proud';
    c.strokeStyle = metal; c.lineCap = 'round';
    for (const side of [-1, 1]) {
      const sx = x0 + side * bw * 0.5, sy = by + bh * 0.18, len = H * 0.19;
      if (cover) {
        // Hands up over the screen.
        const hx = x0 + side * hw * 0.2;
        c.lineWidth = H * 0.05; c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + side * H * 0.08, hy + H * 0.12, hx, hy + H * 0.06); c.stroke();
        rr(hx - H * 0.11, hy - H * 0.11, H * 0.22, H * 0.2, H * 0.07, '#4a5563');
        continue;
      }
      let ang = 0.3;                                          // radians out from hanging straight down
      if (happy) ang = side > 0 ? 2.5 + Math.sin(t * 9) * 0.35 : 0.5;
      if (ex === 'surprised' || ex === 'scared') ang = 2.1;
      if (name === 'bounce' || this.overlay === 'music') ang = 1.3 + Math.sin(t * 8 + side * 1.5) * 0.8;
      if (name === 'shiver') ang = 0.4 + Math.sin(t * 50) * 0.08;
      c.save(); c.translate(sx, sy); c.rotate(-side * ang);
      c.lineWidth = H * 0.048; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, len); c.stroke();
      c.lineWidth = H * 0.02; c.beginPath(); c.moveTo(-H * 0.026, len + H * 0.045); c.lineTo(-H * 0.02, len); c.lineTo(H * 0.02, len); c.lineTo(H * 0.026, len + H * 0.045); c.stroke();
      c.restore();
    }
    c.restore();
    this.coverEyes = cover && b > 0.5;
  }

  draw() {
    const { ctx, octx, W, H, E } = this;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    octx.clearRect(0, 0, W, H);
    const P = this.pose, q = P ? this.t - P.t0 : 0;
    let ox = 0, oy = 0, rot = E.faceTilt;
    if (P?.name === 'bounce') oy -= Math.abs(Math.sin(q * 9)) * H * 0.08;
    if (P?.name === 'shiver' || this.T.shake) ox += Math.sin(this.t * 60) * 3;
    if (P?.name === 'spin' || P?.name === 'tail') rot += q * 9;
    if (P?.name === 'faint') rot += Math.min(1, q * 3) * 1.35 * (P.dir || 1);
    if (P?.name === 'droop') oy += Math.min(1, q) * H * 0.08;
    if (this.T.bounce) oy -= Math.abs(Math.sin(this.t * 10)) * H * 0.03;
    const sq = this.squash, sx = 1 + sq * 0.12, sy = 1 - sq * 0.1;
    const bK = this.bodyK, bk = 1 - 0.6 * bK;            // eyes shrink into the head's screen
    if (bK > 0.01) this.drawBody(ctx, W / 2 + ox, oy, bK, P, q);
    const K = this.pos.k * this.eyeSize * bk;
    const ew = H * 0.3 * E.w * sx * K, eh = H * 0.42 * E.h * sy * (1 + this.amp * 0.06) * K;
    const gap = H * 0.19 * this.pos.k * bk;
    const cx = W / 2 + (this.pos.x * W + this.gaze.x * W * 0.09 * this.pos.k) * bk + ox, cy = H * (0.41 - 0.11 * bK) + (this.pos.y * H + this.gaze.y * H * 0.08 + E.y * H) * bk + oy;
    this.box = { x0: cx - gap - ew, x1: cx + gap + ew, y0: cy - eh / 2, y1: cy + eh / 2 };
    octx.save(); octx.translate(cx, cy); octx.rotate(rot); octx.translate(-cx, -cy);
    for (const side of [-1, 1]) {
      // The eye on the side it's looking toward gets bigger (a bit of 3D).
      const persp = 1 + side * this.gaze.x * 0.07;
      const sc = (side < 0 ? E.scaleL : E.scaleR) * persp;
      this.drawEye(octx, cx + side * (gap + ew / 2), cy, ew * sc, eh * sc, side);
    }
    octx.restore();
    // Colour + glow (a costume's eye tint, e.g. a pumpkin's orange glow, wins).
    octx.globalCompositeOperation = 'source-in';
    const [r, g, b] = (this.cos?.eyes?.tint || this.col).map((v) => v | 0);
    octx.fillStyle = `rgb(${r},${g},${b})`; octx.fillRect(0, 0, W, H);
    octx.globalCompositeOperation = 'source-over';
    const a = clamp(this.dim * (0.05 + 0.95 * this.formed) * (this.cos?.eyes?.dim || 1), 0, 1);
    ctx.globalAlpha = this.coverEyes ? 0 : a;
    ctx.shadowColor = `rgba(${r},${g},${b},0.8)`; ctx.shadowBlur = H * 0.06 * E.glow;
    ctx.drawImage(this.off, 0, 0, W, H);
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    if (this.cos && !this.holo) {
      if (!this.cosLayer) this.rasterCostume();
      const { cv, S } = this.cosLayer, k = this.pos.k;
      ctx.save(); ctx.globalAlpha = clamp(this.dim * this.formed, 0, 1);
      // Costume shapes are measured from the eyes (eye centres at x = ±0.19): scale them to these eyes.
      const f = 1.77 * this.H / this.U * k;
      ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(f, f);
      ctx.shadowColor = 'rgba(255,255,255,0.35)'; ctx.shadowBlur = 8;
      ctx.drawImage(cv, -S / 2, -S / 2, S, S); ctx.restore();
    }
    if (this.holo) this.drawHolo();
    this.drawOverlay(a, r, g, b, cx, cy, ew, eh, gap);
  }
  drawOverlay(a, r, g, b, cx, cy, ew, eh, gap) {
    const o = this.overlay; if (!o) return;
    const { ctx } = this, x = cx + gap + ew * 1.1, y = cy - eh * 0.75;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.textAlign = 'center';
    ctx.font = `800 ${this.H * 0.12}px system-ui, sans-serif`;
    if (o === 'zzz') for (let i = 0; i < 3; i++) { const ph = (this.t * 0.5 + i / 3) % 1; ctx.globalAlpha = a * (1 - ph); ctx.fillText('z', x + ph * 40, y - ph * 60, 100); }
    else ctx.fillText({ question: '?', exclaim: '!', music: '♪', hearts: '♥' }[o] || '', x, y + Math.sin(this.t * 4) * 4);
    ctx.restore();
  }
  drawHolo() {
    const { ctx } = this, ho = this.holoOut; if (!ho || !ho.x) return;
    const hs = Math.min(this.W * 0.3, this.H * 0.4), hc = { x: this.W * 0.62, y: this.H * 0.5 }, n = ho.n || ho.x.length;
    const sy = hc.y - hs * 1.1 + this.holoScan * hs * 2.2;
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < n; k++) {
      const x = ho.x[k], y = ho.y[k]; if (!(x === x)) continue;
      const px = hc.x + x * hs, py = hc.y + y * hs, d = (py - sy) / (hs * 0.05);
      const al = clamp(0.7 * (ho.a[k] || 0.8) * (1 + 0.9 * Math.exp(-d * d)) * this.dim, 0, 1);
      const c = ho.c[k] || [140, 215, 255];
      ctx.fillStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${al})`; ctx.fillRect(px - 1.6, py - 1.6, 3.2, 3.2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.t += dt;
    this.life(dt); this.draw();
    requestAnimationFrame((n) => this.frame(n));
  }
}
