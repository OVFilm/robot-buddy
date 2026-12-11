// The phone's own motion sensors: gravity (which way is down), yaw from the gyro (head heading
// on the turntable), shakes, being picked up, and whether the phone is sitting in its dock.
import { bus, settings } from './util.js';

export const motion = {
  grav: [0, 0, 9.8], yaw: 0, yawZero: 0, turnRate: 0, pitch: 0, landscape: true,
  jolt: 0,          // smoothed size of the jerks (not gravity): ~0 at rest
  stillFor: 0,      // seconds the phone's angle has stayed steady
  lastAngle: null,
};

let lastT = null, shakeEnergy = 0, lastShake = 0, prevAcc = null;
window.addEventListener('devicemotion', (e) => {
  const g = e.accelerationIncludingGravity;
  const t = e.timeStamp;
  const dt = lastT === null ? 0.016 : Math.min((t - lastT) / 1000, 0.1); lastT = t;
  if (g && g.x !== null) {
    const a = [g.x, g.y, g.z];
    motion.grav = motion.grav.map((v, i) => v * 0.9 + a[i] * 0.1);
    // Jerk: how fast the raw acceleration is changing. Big and repeated = a shake.
    if (prevAcc) {
      const j = Math.hypot(a[0] - prevAcc[0], a[1] - prevAcc[1], a[2] - prevAcc[2]);
      motion.jolt = motion.jolt * 0.9 + j * 0.1;
      shakeEnergy = shakeEnergy * 0.94 + (j > 12 ? j : 0) * 0.06;
      if (shakeEnergy > 6 && t - lastShake > 2500) { lastShake = t; shakeEnergy = 0; bus.emit('shaken'); }
      if (j > 25) bus.emit('bump', j);
    }
    prevAcc = a;
  }
  const n = Math.hypot(...motion.grav) || 1, G = motion.grav;
  // Pitch: + = screen tilted back (selfie camera looks up), - = looking down. Landscape = gravity mostly along x.
  motion.pitch = Math.atan2(G[2], Math.hypot(G[0], G[1])) * 180 / Math.PI;
  motion.landscape = Math.abs(G[0]) > Math.abs(G[1]);
  // Steady angle? Compare the gravity direction with a moment ago (turntable spinning doesn't change it).
  const dir = G.map((v) => v / n);
  if (motion.lastAngle) {
    const d = Math.acos(Math.max(-1, Math.min(1, dir[0] * motion.lastAngle[0] + dir[1] * motion.lastAngle[1] + dir[2] * motion.lastAngle[2]))) * 180 / Math.PI;
    motion.stillFor = d < 0.6 ? motion.stillFor + dt : 0;
  }
  motion.lastAngle = dir;
  const r = e.rotationRate;
  if (r && r.alpha !== null) {
    // rotationRate: alpha about z, beta about x, gamma about y (deg/s). Yaw = the part along gravity.
    const yawRate = (r.beta * G[0] + r.gamma * G[1] + r.alpha * G[2]) / n;
    motion.yaw += yawRate * dt;
    if (Math.abs(yawRate) > 5) motion.turnRate = motion.turnRate * 0.95 + Math.abs(yawRate) * 0.05;
  }
});

// Is the phone at the angle it sits at on the turntable?
export const atDockAngle = () => motion.landscape && Math.abs(motion.pitch - settings.dockPitch) < 9;
