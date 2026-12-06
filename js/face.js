// Animated robot face drawn on a full-screen canvas.
// Big rounded-rect eyes (Cozmo/EMO style), eyelids, brows, a mouth and overlays.
import { clamp, rand } from './bus.js';

const COLOR = { r: 47, g: 230, b: 208 }; // teal

// Expression presets. Every field is interpolated smoothly.
// lidTop/lidBot: 0..1 how much of the eye the lid covers.
// tilt: -1..1 slant of the top lid (+ = angry, inner corners down; - = sad).
// happy: 0..1 bottom lid curves up into a crescent (smiling eyes).
// h/w: eye size multipliers. browY/browTilt/brow: eyebrows. mouth: curve -1..1, mOpen 0..1.
const BASE = {
  w: 1, h: 1, lidTop: 0, lidBot: 0, tilt: 0, happy: 0, y: 0,
  scaleL: 1, scaleR: 1, brow: 0, browY: 0, browTilt: 0,
  mouth: 0, mOpen: 0, mWidth: 1, mShow: 0,
};
export const EXPRESSIONS = {
  neutral: {},
  happy: { happy: 0.55, mouth: 0.6, mShow: 1, brow: 0.6, browY: -0.1 },
  joy: { happy: 0.85, lidTop: 0.05, mouth: 1, mOpen: 0.5, mShow: 1, brow: 0.8, browY: -0.25 },
  love: { happy: 0.6, mouth: 0.7, mShow: 1, brow: 0.5, browY: -0.15 },
  sad: { lidTop: 0.28, tilt: -0.5, h: 0.9, y: 0.06, mouth: -0.7, mShow: 1, brow: 0.9, browTilt: -0.8, browY: 0.05 },
  angry: { lidTop: 0.32, tilt: 0.7, h: 0.9, mouth: -0.4, mShow: 1, brow: 1, browTilt: 0.9, browY: 0.12 },
  grumpy: { lidTop: 0.5, tilt: 0.5, mouth: -0.3, mShow: 1, brow: 0.8, browTilt: 0.5, browY: 0.1 },
  surprised: { w: 1.08, h: 1.15, mouth: 0, mOpen: 0.9, mWidth: 0.6, mShow: 1, brow: 1, browY: -0.35 },
  scared: { w: 0.85, h: 1.1, lidBot: 0.1, mouth: -0.3, mOpen: 0.4, mWidth: 0.6, mShow: 1, brow: 1, browTilt: -0.6, browY: -0.25 },
  sleepy: { lidTop: 0.62, y: 0.04, brow: 0, mShow: 0 },
  asleep: { lidTop: 0.93, lidBot: 0.05, y: 0.06, h: 0.9 },
  curious: { scaleL: 1.15, scaleR: 0.85, lidTop: 0.1, brow: 0.9, browTilt: 0.3, browY: -0.15, mouth: 0.1, mShow: 1, mWidth: 0.5 },
  bored: { lidTop: 0.45, lidBot: 0.15, y: 0.03, mouth: -0.1, mShow: 1, mWidth: 0.6 },
  focused: { lidTop: 0.28, lidBot: 0.22, w: 1.05, brow: 0.7, browTilt: 0.35, browY: 0.05 },
  proud: { happy: 0.5, lidTop: 0.25, mouth: 0.8, mShow: 1, brow: 0.6, browY: -0.2 },
  dizzy: { mouth: -0.2, mOpen: 0.2, mShow: 1, mWidth: 0.7 },
  laugh: { happy: 0.95, mouth: 1, mOpen: 0.8, mShow: 1, brow: 0.8, browY: -0.3 },
  hungry: { lidTop: 0.2, tilt: -0.3, mouth: -0.2, mOpen: 0.3, mShow: 1, mWidth: 0.7, brow: 0.6, browTilt: -0.4 },
  wink: { scaleR: 1, happy: 0.4, mouth: 0.7, mShow: 1, wink: 1 },
};

export class Face {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.p = { ...BASE };          // current params
    this.t = { ...BASE };          // target params
    this.expr = 'neutral';
    this.overlay = null;           // 'zzz' | 'hearts' | 'dizzy' | 'blush' | 'tears' | 'question' | 'exclaim' | 'music'
    this.gaze = { x: 0, y: 0 };
    this.gazeT = { x: 0, y: 0 };
    this.blink = 0;                // 0..1
    this.blinkPhase = 0;
    this.nextBlink = performance.now() + 2500;
    this.talking = false;
    this.talkOpen = 0;
    this.dim = 1;                  // brightness multiplier
    this.dimT = 1;
    this.shift = { x: 0, y: 0 };   // anti burn-in drift
    this.autoGaze = true;
    this.nextSaccade = 0;
    this.wink = 0;
    this.last = performance.now();
    this.resize();
    addEventListener('resize', () => this.resize());
    requestAnimationFrame((t) => this.frame(t));
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.cv.width = innerWidth * dpr;
    this.cv.height = innerHeight * dpr;
    this.W = this.cv.width;
    this.H = this.cv.height;
  }

  set(name, overlay) {
    const e = EXPRESSIONS[name] || EXPRESSIONS.neutral;
    this.expr = name;
    this.t = { ...BASE, ...e };
    this.wink = e.wink ? 1 : 0;
    if (overlay !== undefined) this.overlay = overlay;
    else if (name === 'love') this.overlay = 'hearts';
    else if (name === 'dizzy') this.overlay = 'dizzy';
    else if (name === 'asleep') this.overlay = 'zzz';
    else this.overlay = null;
  }

  look(x, y) { this.gazeT.x = clamp(x, -1, 1); this.gazeT.y = clamp(y, -1, 1); }
  doBlink() { if (this.blinkPhase === 0) this.blinkPhase = 1; }
  setTalking(on) { this.talking = on; }
  setDim(v) { this.dimT = clamp(v, 0.15, 1); }

  frame(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const k = 1 - Math.exp(-dt * 10);
    for (const key in this.t) this.p[key] += (this.t[key] - this.p[key]) * k;
    this.dim += (this.dimT - this.dim) * (1 - Math.exp(-dt * 2));

    // Gaze with small idle saccades so it never looks frozen.
    if (this.autoGaze && now > this.nextSaccade) {
      this.gazeT.x = clamp(this.gazeT.x * 0.4 + rand(-0.5, 0.5), -1, 1);
      this.gazeT.y = clamp(this.gazeT.y * 0.4 + rand(-0.35, 0.35), -1, 1);
      this.nextSaccade = now + rand(1200, 4000);
    }
    const gk = 1 - Math.exp(-dt * 14);
    this.gaze.x += (this.gazeT.x - this.gaze.x) * gk;
    this.gaze.y += (this.gazeT.y - this.gaze.y) * gk;

    // Blinking (skipped while eyes are mostly closed).
    if (now > this.nextBlink && this.p.lidTop < 0.7) {
      this.doBlink();
      this.nextBlink = now + (Math.random() < 0.15 ? 250 : rand(2200, 6000));
    }
    if (this.blinkPhase === 1) { this.blink += dt * 14; if (this.blink >= 1) { this.blink = 1; this.blinkPhase = 2; } }
    else if (this.blinkPhase === 2) { this.blink -= dt * 9; if (this.blink <= 0) { this.blink = 0; this.blinkPhase = 0; } }

    // Mouth movement while talking.
    if (this.talking) this.talkOpen = 0.25 + 0.6 * Math.abs(Math.sin(now / 85) * Math.sin(now / 137));
    else this.talkOpen += (0 - this.talkOpen) * k;

    // Anti burn-in: slow drift of the whole face over minutes.
    this.shift.x = Math.sin(now / 47000) * 0.025 * this.W;
    this.shift.y = Math.sin(now / 61000) * 0.02 * this.H;

    this.draw(now);
    requestAnimationFrame((t) => this.frame(t));
  }

  col(a = 1) {
    const d = this.dim;
    return `rgba(${COLOR.r * d | 0},${COLOR.g * d | 0},${COLOR.b * d | 0},${a})`;
  }

  draw(now) {
    const { ctx, W, H, p } = this;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    const unit = Math.min(W, H);
    const cx = W / 2 + this.shift.x + this.gaze.x * W * 0.06;
    const cy = H * 0.43 + this.shift.y + this.gaze.y * H * 0.07 + p.y * H;
    const baseW = unit * 0.33 * p.w;
    const baseH = unit * 0.44 * p.h;
    const sep = Math.max(unit * 0.5, W * 0.21);

    for (const side of [-1, 1]) {
      // Perspective: the eye on the side we look toward grows a little.
      const persp = 1 + side * this.gaze.x * 0.08;
      const s = (side < 0 ? p.scaleL : p.scaleR) * persp;
      const ew = baseW * s, eh = baseH * s;
      const ex = cx + side * sep / 2;
      const winkHere = this.wink > 0.5 && side === 1;
      this.drawEye(ex, cy, ew, eh, side, winkHere);
      if (p.brow > 0.05) this.drawBrow(ex, cy - eh / 2, ew, side);
    }
    if (p.mShow > 0.05) this.drawMouth(cx, cy + Math.max(baseH / 2, unit * 0.22) + unit * 0.075, unit);
    this.drawOverlay(now, cx, cy, sep, baseW, baseH, unit);
  }

  drawEye(x, y, w, h, side, winkHere) {
    const { ctx, p } = this;
    const r = Math.min(w, h) * 0.32;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, r);
    ctx.clip();
    ctx.fillStyle = this.col();
    ctx.fillRect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = '#000';

    // Top lid (with slant) + blink.
    const close = clamp(p.lidTop + this.blink * (1 - p.lidTop) * 0.55, 0, 1);
    const tilt = p.tilt * h * 0.35 * -side; // inner corner side
    const topY = y - h / 2 + close * h;
    ctx.beginPath();
    ctx.moveTo(x - w, y - h);
    ctx.lineTo(x + w, y - h);
    ctx.lineTo(x + w / 2 + 2, topY + tilt);
    ctx.lineTo(x - w / 2 - 2, topY - tilt);
    ctx.closePath();
    ctx.fill();

    // Bottom lid + blink.
    const botClose = clamp(p.lidBot + this.blink * 0.5, 0, 1);
    if (botClose > 0.001) ctx.fillRect(x - w, y + h / 2 - botClose * h, w * 2, h);

    // Happy crescent: a black ellipse rising from below.
    const happy = winkHere ? 1 : p.happy;
    if (happy > 0.02) {
      ctx.beginPath();
      // Top edge of this ellipse sits at y + h/2 - happy*h*0.8, so happy 0.5 hides the lower ~40%.
      ctx.ellipse(x, y + h / 2 + h * 0.9 - happy * h * 0.8, w * 1.1, h * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawBrow(x, top, w, side) {
    const { ctx, p } = this;
    const len = w * 0.85;
    const by = top - w * 0.22 + p.browY * w;
    const tilt = -p.browTilt * w * 0.18 * side; // + = angry (inner ends down)
    ctx.strokeStyle = this.col(clamp(p.brow, 0, 1));
    ctx.lineWidth = w * 0.11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - len / 2, by - tilt);
    ctx.lineTo(x + len / 2, by + tilt);
    ctx.stroke();
  }

  drawMouth(x, y, unit) {
    const { ctx, p } = this;
    const mw = unit * 0.22 * p.mWidth;
    const open = clamp(Math.max(p.mOpen, this.talkOpen), 0, 1);
    const curve = p.mouth * unit * 0.06;
    ctx.globalAlpha = clamp(p.mShow, 0, 1);
    ctx.strokeStyle = this.col();
    ctx.fillStyle = this.col();
    ctx.lineWidth = unit * 0.022;
    ctx.lineCap = 'round';
    if (open > 0.08) {
      const oh = open * unit * 0.09;
      ctx.beginPath();
      ctx.moveTo(x - mw / 2, y);
      ctx.quadraticCurveTo(x, y + curve * 0.6, x + mw / 2, y);
      ctx.quadraticCurveTo(x, y + oh + curve, x - mw / 2, y);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(x - mw / 2, y);
      ctx.quadraticCurveTo(x, y + curve * 2, x + mw / 2, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawOverlay(now, cx, cy, sep, ew, eh, unit) {
    const { ctx } = this;
    const o = this.overlay;
    if (!o) return;
    ctx.fillStyle = this.col();
    ctx.strokeStyle = this.col();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (o === 'zzz') {
      for (let i = 0; i < 3; i++) {
        const ph = ((now / 1800) + i / 3) % 1;
        ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.9;
        ctx.font = `bold ${unit * (0.06 + ph * 0.06)}px sans-serif`;
        ctx.fillText('Z', cx + sep * 0.6 + ph * unit * 0.25, cy - eh * 0.4 - ph * unit * 0.35);
      }
    } else if (o === 'hearts') {
      for (let i = 0; i < 4; i++) {
        const ph = ((now / 2200) + i / 4) % 1;
        ctx.globalAlpha = Math.sin(ph * Math.PI);
        const hx = cx + (i % 2 ? 1 : -1) * (sep * 0.75 + i * 6);
        this.heart(hx, cy - eh * 0.2 - ph * unit * 0.45, unit * 0.05 * (0.7 + ph * 0.6), '#ff5a8a');
      }
    } else if (o === 'dizzy') {
      ctx.lineWidth = unit * 0.015;
      for (const side of [-1, 1]) {
        const ex = cx + side * sep / 2;
        ctx.save();
        ctx.translate(ex, cy);
        ctx.rotate(now / 300 * side);
        ctx.fillStyle = '#000';
        ctx.fillRect(-ew * 0.8, -eh * 0.8, ew * 1.6, eh * 1.6);
        ctx.beginPath();
        for (let a = 0; a < Math.PI * 6; a += 0.2) {
          const rr = (a / (Math.PI * 6)) * ew * 0.42;
          ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.stroke();
        ctx.restore();
      }
    } else if (o === 'blush') {
      ctx.fillStyle = 'rgba(255,90,140,0.45)';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(cx + side * (sep / 2 + ew * 0.15), cy + eh * 0.55, ew * 0.3, eh * 0.09, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (o === 'tears') {
      ctx.fillStyle = '#5ab8ff';
      for (const side of [-1, 1]) {
        const ph = (now / 1400 + (side > 0 ? 0.5 : 0)) % 1;
        ctx.globalAlpha = 1 - ph;
        ctx.beginPath();
        ctx.arc(cx + side * sep / 2 + side * ew * 0.25, cy + eh * 0.5 + ph * unit * 0.25, unit * 0.018, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (o === 'question' || o === 'exclaim' || o === 'music') {
      const ch = o === 'question' ? '?' : o === 'exclaim' ? '!' : '♪';
      const bob = Math.sin(now / 250) * unit * 0.02;
      ctx.font = `bold ${unit * 0.16}px sans-serif`;
      ctx.fillText(ch, cx + sep * 0.75, cy - eh * 0.55 + bob);
      if (o === 'music') ctx.fillText('♫', cx - sep * 0.75, cy - eh * 0.4 - bob);
    }
    ctx.globalAlpha = 1;
  }

  heart(x, y, s, color) {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.9);
    ctx.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.7, y - s * 1.3, x, y - s * 0.4);
    ctx.bezierCurveTo(x + s * 0.7, y - s * 1.3, x + s * 1.6, y - s * 0.2, x, y + s * 0.9);
    ctx.fill();
  }
}
