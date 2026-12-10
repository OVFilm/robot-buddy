// Lumi: the little glowing creature who lives in the phone. A drawn character, rigged from
// separate pieces (body with a blank face, eyes, mouths, a sleeping pose) so it can float around
// the screen, look at Kaleb, blink, talk, change mood, sleep, wear costumes and show holograms.
// Same interface as the old pixel face (face.js), so the rest of the robot doesn't need to know.
import { clamp, rand } from './bus.js';
import { EXPRESSIONS } from './face.js';

const lerp = (a, b, t) => a + (b - a) * t;
const A = new URL('../assets/lumi/', import.meta.url).href;
const FILES = ['body', 'sleep', 'eyeL', 'eyeR', 'mouth0',
  'eye_happyL', 'eye_happyR', 'eye_wideL', 'eye_wideR', 'eye_sleepyL', 'eye_sleepyR',
  'mouth_smile', 'mouth_talk1', 'mouth_talk2', 'mouth_grin', 'mouth_oh', 'mouth_sad'];
export const CREATURE_FILES = FILES.map((f) => `assets/lumi/${f}.png`);

// Where things are on the body picture (px). The anchor is between the eyes.
const RIG = { w: 480, h: 880, eyeL: [143, 220], eyeR: [246, 221], mouth: [192, 267], anchor: [194.5, 220.5], headTop: 121 };
const NATURAL_HUE = 198;   // Lumi's own light blue

// Which eyes and mouth each mood uses.
const MOOD = {
  happy: ['happy', 'grin'], joy: ['happy', 'grin'], laugh: ['happy', 'grin'], proud: ['happy', 'smile'], love: ['happy', 'grin'], wink: ['wink', 'grin'],
  surprised: ['wide', 'oh'], scared: ['wide', 'oh'],
  sad: ['sleepy', 'sad'], hungry: ['sleepy', 'sad'], grumpy: ['sleepy', 'sad'], angry: ['sleepy', 'sad'],
  bored: ['sleepy', 'own'], sleepy: ['sleepy', 'own'], focused: ['own', 'own'], thinking: ['own', 'own'], curious: ['own', 'own'], dizzy: ['wide', 'oh'],
};

function hueOf([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return NATURAL_HUE;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

export class Creature {
  constructor(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.img = {}; this.ready = false;
    Promise.all(FILES.map((f) => new Promise((res) => { const im = new Image(); im.onload = () => res([f, im]); im.onerror = () => res([f, null]); im.src = A + f + '.png'; })))
      .then((list) => { for (const [f, im] of list) this.img[f] = im; this.ready = !!this.img.body; this.retint(); });
    this.expr = 'neutral'; this.overlay = null;
    this.gaze = { x: 0, y: 0 }; this.gazeT = { x: 0, y: 0 }; this.autoGaze = true;
    this.blink = 0; this.blinkT = 0; this.nextBlink = 2;
    this.talking = false; this.amp = 0; this.ampT = 0; this.nextSyl = 0;
    this.listening = false; this.thinking = false; this.level = 0; this.levelIn = null;
    this.dim = 1; this.dimT = 1; this.formed = 0; this.formedT = 0;
    this.colour = null; this.rainbow = false; this.eyeSize = 1; this.glow = 1;
    this.T = 0; this.nextSaccade = 0.5; this.nextGlance = 5;
    this.cos = null; this.cosLayer = null;
    this.holo = null; this.holoOut = {}; this.holoScan = 0;
    // Where it is: position, size, facing, wobble.
    this.x = innerWidth / 2; this.y = innerHeight * 0.52; this.vx = 0; this.vy = 0;
    this.s = 0.4; this.face = 1; this.tilt = 0; this.spin = 0; this.spinV = 0; this.squash = 0;
    this.wander = { x: this.x, y: this.y, until: 0 };
    this.sparks = [];
    this.resize(); addEventListener('resize', () => this.resize());
    canvas.addEventListener('pointerdown', (e) => { const d = Math.hypot(e.clientX - this.x, e.clientY - this.y); if (d < this.H * 0.4) this.squash = 1; });
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---------- public API (same as face.js) ----------
  set(name, overlay) {
    const was = this.expr; this.expr = name;
    if (overlay !== undefined) this.overlay = overlay; else if (name === 'asleep') this.overlay = 'zzz'; else this.overlay = null;
    if ((name === 'joy' || name === 'laugh') && was !== name && Math.random() < 0.6) this.spinV = 1;   // happy loop-the-loop
    if (name === 'dizzy') this.spinV = 2;
  }
  look(x, y) { this.gazeT.x = clamp(x, -1, 1); this.gazeT.y = clamp(y, -1, 1); }
  doBlink() { if (this.blinkT <= 0) this.blinkT = 0.22; }
  // Whole-body moves for the droid antics: zoom, hide, peek, faint, bounce, shiver, close, far,
  // tail (spin round and round), away (turned away, eyes shut), or 'at' {x, y, s} (0..1 of the screen).
  act(name, secs = 2, opt = {}) {
    this.pose = { name, t0: this.T, until: this.T + secs, ...opt };
    // Peeking pops in from just past that edge of the screen.
    if (name === 'peek') { this.x = opt.side > 0 ? this.W * 1.2 : -this.W * 0.2; this.y = this.H * (opt.y ?? 0.6); this.vx = this.vy = 0; }
  }
  endAct() { this.pose = null; }
  hit(px, py) { return Math.hypot(px - this.x, py - (this.y + 40 * this.s)) < Math.max(70, 260 * this.s); }
  setTalking(on) { this.talking = on; }
  setDim(v) { this.dimT = clamp(v, 0.15, 1); }
  setListening(on) { this.listening = on; }
  setThinking(on) { this.thinking = on; }
  setLevel(v) { this.levelIn = v; }
  setColour(rgb) { this.colour = rgb ? rgb.slice(0, 3) : null; this.retint(); }
  setEyeSize(f) { this.eyeSize = clamp(f, 0.75, 1.3); }
  setRainbow(on) { this.rainbow = on; if (!on) this.retint(); }
  dissolve() { this.formedT = 0; }
  assemble() { this.formedT = 1; }
  get assembled() { return this.formed > 0.9; }
  setHolo(h) { this.holo = h; this.holoT0 = this.T; }
  setCostume(c) { this.cos = c; this.cosLayer = c ? this.rasterCostume(c) : null; }

  // ---------- setup ----------
  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.W = innerWidth; this.H = innerHeight;
    this.cv.width = this.W * this.dpr; this.cv.height = this.H * this.dpr;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }
  // Recolour every piece once (a hue shift), not every frame.
  retint(hueOverride) {
    if (!this.ready) return;
    const want = hueOverride ?? (this.colour ? hueOf(this.colour) : NATURAL_HUE);
    const isTeal = this.colour && this.colour[0] === 47 && this.colour[1] === 230 && this.colour[2] === 208;   // the old default: keep Lumi blue
    const shift = isTeal || !this.colour && hueOverride == null ? 0 : want - NATURAL_HUE;
    this.tinted = {};
    { const h = ((NATURAL_HUE + shift) % 360 + 360) % 360, f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (0.78 - 0.22 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; this.auraRGB = shift ? [f(0), f(8), f(4)] : [140, 215, 255]; }
    for (const k of FILES) {   // body, sleeping pose, and every eye and mouth, so the face matches
      const im = this.img[k]; if (!im) continue;
      if (!shift) { this.tinted[k] = im; continue; }
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const x = c.getContext('2d'); x.filter = `hue-rotate(${shift}deg) saturate(1.15)`; x.drawImage(im, 0, 0);
      this.tinted[k] = c;
    }
  }
  // Costumes are defined in face units (eyes at x = ±0.19, y = 0). Turn one into a soft glowing
  // layer the size of the body picture, sitting on Lumi's head instead of on the old eyes.
  rasterCostume(c) {
    const K = (RIG.eyeR[0] - RIG.eyeL[0]) / 0.38, [ax, ay] = RIG.anchor;
    // Above the eyes: lifted onto the top of its head. Below: pulled in (a costume nose lands on its nose).
    const mapY = (y) => (y >= 0 ? y * 0.62 : y >= -0.12 ? y : y >= -0.2 ? -0.12 + (y + 0.12) * 2.75 : y - 0.14);
    const cv = document.createElement('canvas'); cv.width = RIG.w; cv.height = RIG.h;
    const x = cv.getContext('2d');
    const r = K * 0.017, pts = c.pts.map((p) => ({ px: ax + p.x * K * 1.08, py: ay + mapY(p.y) * K, c: p.c }));
    // A soft glow underneath, then the solid colour on top.
    x.globalCompositeOperation = 'lighter';
    for (const p of pts) { x.fillStyle = `rgba(${p.c[0]},${p.c[1]},${p.c[2]},0.05)`; x.beginPath(); x.arc(p.px, p.py, r * 3, 0, 6.283); x.fill(); }
    // Solid colour: dots drawn on their own layer, then softened together so they read as one shape.
    const solid = document.createElement('canvas'); solid.width = RIG.w; solid.height = RIG.h;
    const sx = solid.getContext('2d');
    for (const p of pts) { sx.fillStyle = `rgb(${p.c[0]},${p.c[1]},${p.c[2]})`; sx.beginPath(); sx.arc(p.px, p.py, r * 1.25, 0, 6.283); sx.fill(); }
    x.globalCompositeOperation = 'source-over'; x.filter = 'blur(1.6px)'; x.globalAlpha = 0.95; x.drawImage(solid, 0, 0);
    x.filter = 'none'; x.globalAlpha = 0.5; x.drawImage(solid, 0, 0); x.globalAlpha = 1;
    return cv;
  }

  pic(k) { return (this.tinted && this.tinted[k]) || this.img[k]; }

  // ---------- behaviour ----------
  life(dt) {
    const T = this.T, W = this.W, H = this.H;
    // Blinks.
    if (T > this.nextBlink && this.blinkT <= 0 && this.expr !== 'asleep') { this.doBlink(); this.nextBlink = T + (Math.random() < 0.18 ? 0.35 : rand(2.4, 5.5)); }
    if (this.blinkT > 0) { this.blinkT -= dt; const ph = 1 - this.blinkT / 0.22; this.blink = ph < 0.45 ? ph / 0.45 : Math.max(0, 1 - (ph - 0.45) / 0.55); } else this.blink = 0;
    // Gaze.
    if (this.autoGaze && T > this.nextSaccade && this.expr !== 'asleep') {
      if (T > this.nextGlance) { this.gazeT.x = rand(-0.9, 0.9); this.gazeT.y = rand(-0.5, 0.4); this.nextGlance = T + rand(4, 9); this.nextSaccade = T + rand(0.9, 1.6); }
      else { this.gazeT.x = clamp(this.gazeT.x * 0.4 + rand(-0.18, 0.18), -1, 1); this.gazeT.y = clamp(this.gazeT.y * 0.4 + rand(-0.12, 0.12), -1, 1); this.nextSaccade = T + rand(0.5, 2.2); }
    }
    let gx = this.gazeT.x, gy = this.gazeT.y;
    if (this.thinking) { gx = 0.5; gy = -0.6; }
    this.gaze.x = lerp(this.gaze.x, gx, 0.25); this.gaze.y = lerp(this.gaze.y, gy, 0.25);
    // Where to float. Close and centred when it's engaged with him; drifting around when idle;
    // off to the left when a hologram is up; low and still when asleep.
    const asleep = this.expr === 'asleep';
    const engaged = this.talking || this.listening || this.thinking || (!this.autoGaze && !asleep);
    let tx, ty, ts;
    if (asleep) { tx = W * 0.5; ty = H * 0.6; ts = H / 900; }
    else if (this.holo) { tx = W * 0.2; ty = H * 0.36; ts = H / 1300; }
    else if (engaged) { tx = W * 0.5 + this.gaze.x * W * 0.06; ty = H * 0.62; ts = H / 560; }
    else {
      if (T > this.wander.until) this.wander = { x: rand(W * 0.22, W * 0.78), y: rand(H * 0.26, H * 0.36), until: T + rand(4, 9) };
      tx = this.wander.x; ty = this.wander.y; ts = H / 1150;
    }
    if (this.cos) ts *= 0.92;
    // A whole-body move overrides where it floats.
    let k = asleep ? 0.6 : 1.4, poseTilt = null;
    const P = this.pose && this.T < this.pose.until ? this.pose : (this.pose = null);
    if (P) {
      const q = T - P.t0;
      if (P.name === 'zoom') { tx = W * (0.5 + 0.48 * Math.sin(q * 4.5)); ty = H * (0.42 + 0.12 * Math.sin(q * 9)); ts = H / 1400; k = 5; }
      else if (P.name === 'hide') { ty = H * 1.7; k = 3; }
      else if (P.name === 'peek') { tx = W * (P.side > 0 ? 0.9 : 0.1); ty = H * (P.y ?? 0.6); ts = H / 700; k = 6; poseTilt = (P.side > 0 ? -1 : 1) * 0.35; }
      else if (P.name === 'faint') { tx = this.x; ty = H * 0.78; ts = H / 800; poseTilt = 1.45 * (P.dir || 1); k = 2; }
      else if (P.name === 'bounce') { ty = H * 0.58 - Math.abs(Math.sin(q * 7)) * H * 0.14; tx = W * 0.5; ts = H / 650; k = 6; }
      else if (P.name === 'close') { tx = W * 0.5; ty = H * 0.66; ts = H / 360; k = 2.5; }
      else if (P.name === 'far') { ts = H / 2400; k = 1.5; }
      else if (P.name === 'tail') { this.spin += dt * 9; tx = W * 0.5; ty = H * 0.5; }
      else if (P.name === 'away') { tx = W * 0.5; ty = H * 0.5; ts = H / 700; }
      else if (P.name === 'at') { tx = W * P.x; ty = H * P.y; ts = H / (P.s || 1000); k = P.k || 4; }
      if (P.name === 'shiver') { this.x += Math.sin(T * 70) * 3; }
    } else if (this.spin && !this.spinV) this.spin = 0;
    const damp = 0.9;
    this.vx = (this.vx + (tx - this.x) * k * dt) * damp; this.vy = (this.vy + (ty - this.y) * k * dt) * damp;
    this.x += this.vx * dt * 3; this.y += this.vy * dt * 3;
    this.s = lerp(this.s, ts, 0.04);
    // Face the way it's swimming (only when moving with purpose), tilt into the turn, bob.
    if (P && P.name === 'zoom') this.faceT = Math.cos((T - P.t0) * 4.5) > 0 ? -1 : 1;
    else if (Math.abs(this.vx) > 14 && !engaged) this.faceT = Math.sign(this.vx) < 0 ? 1 : -1;
    if (engaged || asleep) this.faceT = this.gaze.x > 0.35 ? -1 : 1;
    if (P && P.name === 'away') { this.faceT = -1; this.blink = 1; }
    this.face = lerp(this.face, this.faceT ?? 1, 0.12);
    this.tilt = lerp(this.tilt, poseTilt ?? (clamp(this.vx / 900, -0.22, 0.22) + (this.listening ? 0.06 : 0)), poseTilt != null ? 0.12 : 0.08);
    if (this.spinV > 0) { this.spin += dt * 6.283 * 1.1; if (this.spin >= 6.283 * this.spinV) { this.spin = 0; this.spinV = 0; } }
    this.squash = Math.max(0, this.squash - dt * 2.5);
    // Glow, dim, voice.
    this.glow = lerp(this.glow, (this.listening ? 1.25 + this.level * 0.4 : 1) * (this.talking ? 1.1 : 1) * ((EXPRESSIONS[this.expr] || {}).glow || 1), 0.08);
    this.dim = lerp(this.dim, this.dimT, 0.03);
    this.formed = lerp(this.formed, this.formedT, this.formedT > this.formed ? 0.03 : 0.08);
    if (this.talking && T > this.nextSyl) { this.ampT = this.ampT > 0.4 ? rand(0.05, 0.3) : rand(0.5, 1); this.nextSyl = T + rand(0.08, 0.16) + (Math.random() < 0.08 ? 0.22 : 0); }
    this.amp = lerp(this.amp, this.talking ? this.ampT : 0, 0.3);
    if (this.listening) this.level = lerp(this.level, this.levelIn != null ? this.levelIn : (Math.random() < 0.08 ? rand(0.3, 1) : this.level * 0.9), 0.2); else this.level = lerp(this.level, 0, 0.1);
    if (this.rainbow && this.ready && Math.floor(T * 4) !== this.lastRainbow) { this.lastRainbow = Math.floor(T * 4); this.retint((T * 60) % 360); }
    if (this.holo) { try { this.holoOut = this.holo.tick(this.T - this.holoT0, this.holoOut) || this.holoOut; } catch (e) { console.warn('hologram', e); this.holo = null; } }
    this.holoScale = Math.min(this.W * 0.3, this.H * 0.4); this.holoCentre = { x: this.W * 0.62, y: this.H * 0.52 };
    this.holoScan = (this.holoScan + dt * 0.35) % 1.3;
    // Starlight it leaves behind when it moves.
    const sp = Math.hypot(this.vx, this.vy);
    if (!asleep && Math.random() < Math.min(0.8, sp / 300 + 0.05)) this.sparks.push({ x: this.x + rand(-1, 1) * 40 * this.s, y: this.y + rand(0.2, 1) * 200 * this.s, life: 1, r: rand(1, 2.6) });
    for (const p of this.sparks) { p.life -= dt * 0.8; p.y -= dt * 8; }
    this.sparks = this.sparks.filter((p) => p.life > 0).slice(-60);
  }

  // ---------- drawing ----------
  draw() {
    const { ctx, W, H } = this;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (!this.ready) return;
    const alpha = clamp(this.dim * (0.15 + 0.85 * this.formed), 0, 1);
    // Sparkle trail and aura.
    ctx.globalCompositeOperation = 'lighter';
    const [sr, sg, sb] = this.auraRGB || [140, 215, 255];
    for (const p of this.sparks) { ctx.fillStyle = `rgba(${Math.min(255, sr + 50)},${Math.min(255, sg + 20)},${Math.min(255, sb)},${p.life * 0.6 * alpha})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill(); }
    const auraR = 330 * this.s * this.glow;
    const g = ctx.createRadialGradient(this.x, this.y + 60 * this.s, 0, this.x, this.y + 60 * this.s, auraR);
    const [ar, ag, ab] = this.auraRGB || [140, 215, 255];
    g.addColorStop(0, `rgba(${ar},${ag},${ab},${0.22 * alpha * this.glow})`); g.addColorStop(1, `rgba(${ar},${ag},${ab},0)`);
    ctx.fillStyle = g; ctx.fillRect(this.x - auraR, this.y + 60 * this.s - auraR, auraR * 2, auraR * 2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.globalAlpha = alpha;
    const bob = Math.sin(this.T * 2.2) * 7, breathe = 1 + Math.sin(this.T * 1.6) * 0.012;
    const sq = this.squash, sx = (1 + sq * 0.12) * breathe, sy = (1 - sq * 0.1) / breathe;
    ctx.translate(this.x, this.y + bob);
    ctx.rotate(this.tilt + this.spin);
    ctx.scale(this.s * sx * this.face, this.s * sy);
    if (this.expr === 'asleep' && this.tinted.sleep) {
      const im = this.tinted.sleep; ctx.drawImage(im, -im.width / 2, -im.height / 2);
    } else {
      ctx.translate(-RIG.anchor[0], -RIG.anchor[1]);
      ctx.drawImage(this.tinted.body, 0, 0);
      this.drawFace(ctx);
      if (this.cosLayer) ctx.drawImage(this.cosLayer, 0, 0);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    this.drawOverlay(alpha);
    if (this.holo) this.drawHolo();
  }
  drawFace(ctx) {
    const [eyes, mouth] = MOOD[this.expr] || ['own', 'own'];
    const gx = this.gaze.x * 4 * this.face, gy = this.gaze.y * 3;
    const es = this.eyeSize;
    const put = (im, cx, cy, sxs = 1, sys = 1) => { if (!im) return; const w = im.width * es * sxs, h = im.height * es * sys; ctx.drawImage(im, cx - w / 2, cy - h / 2, w, h); };
    for (const side of ['L', 'R']) {
      const [cx, cy] = side === 'L' ? RIG.eyeL : RIG.eyeR;
      let kind = eyes;
      if (kind === 'wink') kind = (side === 'L') === (this.face > 0) ? 'happy' : 'own';
      if (kind === 'own') {
        const lid = 1 - this.blink * 0.9;
        put(this.pic('eye' + side), cx + gx, cy + gy + (1 - lid) * 6, 1, lid);
      } else put(this.pic(`eye_${kind}${side}`), cx + gx * 0.5, cy + gy * 0.5);
    }
    let m = mouth;
    if (this.talking) m = this.amp > 0.65 ? 'talk2' : this.amp > 0.3 ? 'talk1' : (mouth === 'own' ? 'smile' : mouth);
    const [mx, my] = RIG.mouth;
    if (m === 'own') put(this.pic('mouth0'), mx, my);
    else put(this.pic('mouth_' + m), mx, my + 3);
  }
  // Little signs above its head: zzz, ?, !, music, hearts, thinking dots.
  drawOverlay(alpha) {
    const { ctx } = this, o = this.overlay, T = this.T;
    const top = this.y - (RIG.anchor[1] - RIG.headTop + 70) * this.s, x = this.x + 120 * this.s;
    ctx.save(); ctx.globalAlpha = alpha; ctx.textAlign = 'center'; ctx.fillStyle = '#d6f2ff';
    const size = Math.max(14, 54 * this.s);
    ctx.font = `700 ${size}px Nunito, system-ui, sans-serif`;
    if (o === 'zzz') { for (let i = 0; i < 3; i++) { const ph = (T * 0.5 + i / 3) % 1; ctx.globalAlpha = alpha * (1 - ph); ctx.fillText('z', x + ph * 40 * this.s * 3, top - ph * 60 * this.s * 3 + 40, size * (0.6 + ph * 0.6)); } }
    else if (o === 'question') ctx.fillText('?', x, top + Math.sin(T * 3) * 4);
    else if (o === 'exclaim') ctx.fillText('!', x, top + Math.sin(T * 6) * 3);
    else if (o === 'music') ctx.fillText('♪', x + Math.sin(T * 2) * 10, top);
    else if (o === 'hearts' || this.expr === 'love') { ctx.fillStyle = '#ff8fc4'; for (let i = 0; i < 3; i++) { const ph = (T * 0.4 + i / 3) % 1; ctx.globalAlpha = alpha * (1 - ph); ctx.fillText('♥', this.x + (i - 1) * 70 * this.s, top - ph * 90 * this.s + 30); } }
    if (this.thinking) { for (let i = 0; i < 3; i++) { ctx.globalAlpha = alpha * (0.3 + 0.7 * Math.max(0, Math.sin(T * 5 - i))); ctx.beginPath(); ctx.arc(x - 30 * this.s + i * 30 * this.s, top + 20, Math.max(3, 9 * this.s), 0, 6.283); ctx.fill(); } }
    ctx.restore();
  }
  drawHolo() {
    const { ctx } = this, ho = this.holoOut; if (!ho.x) return;
    const hs = this.holoScale, hc = this.holoCentre, n = ho.n || ho.x.length;
    const sy = hc.y - hs * 1.1 + this.holoScan * hs * 2.2;
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < n; k++) {
      const x = ho.x[k], y = ho.y[k]; if (!(x === x)) continue;
      const px = hc.x + x * hs, py = hc.y + y * hs, d = (py - sy) / (hs * 0.05);
      const a = clamp(0.7 * (ho.a[k] || 0.8) * (1 + 0.9 * Math.exp(-d * d)) * this.dim, 0, 1);
      const c = ho.c[k] || [140, 215, 255];
      ctx.fillStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
      ctx.fillRect(px - 1.6, py - 1.6, 3.2, 3.2);
    }
    ctx.globalCompositeOperation = 'source-over';
    if (ho.labels && this.T - this.holoT0 > 1.6) {
      const fade = Math.min(1, (this.T - this.holoT0 - 1.6) / 0.8);
      ctx.font = `600 ${Math.max(10, Math.round(this.H * 0.035))}px ui-monospace, 'Roboto Mono', monospace`;
      ho.labels.forEach((l) => {
        const x = hc.x + l.x * hs, y = hc.y + l.y * hs, dx = (x > hc.x ? 1 : -1) * this.W * 0.06, ty = y - this.H * 0.06;
        ctx.strokeStyle = `rgba(160,220,255,${0.55 * fade})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx * 0.6, ty); ctx.lineTo(x + dx, ty); ctx.stroke();
        ctx.fillStyle = `rgba(190,235,255,${0.9 * fade})`; ctx.textAlign = dx > 0 ? 'left' : 'right'; ctx.fillText(l.text, x + dx + (dx > 0 ? 4 : -4), ty + 4);
      });
    }
  }
  frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.T += dt;
    this.life(dt); this.draw();
    requestAnimationFrame((t) => this.frame(t));
  }
}
