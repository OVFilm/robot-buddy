// Scrappy's moods and needs. Three needs drift down over time and are filled by what Kaleb does:
//   energy    - sleep fills it (overnight, or a nap); work and games use it
//   play      - games, driving and jobs fill it
//   affection - petting, tickles and hellos fill it
// The resting expression comes from the needs plus a short-lived "feeling" from recent events.
// Needs carry over between bodies: it's the same Scrappy on the car or off it.
import { bus, clamp, store } from './util.js';

const saved = store.get('mind', null);
export const mind = {
  energy: 0.9, play: 0.6, affection: 0.7,
  feeling: null, feelingUntil: 0,     // e.g. 'proud' for a few seconds after a job
  lastSaved: Date.now(),
  ...(saved || {}),
};
// Catch up on the time the app was closed (at most a day), gently.
{
  const hrs = clamp((Date.now() - (mind.lastSaved || Date.now())) / 3.6e6, 0, 24);
  mind.play = clamp(mind.play - hrs * 0.04, 0.2, 1);
  mind.affection = clamp(mind.affection - hrs * 0.03, 0.2, 1);
}
const save = () => { mind.lastSaved = Date.now(); store.set('mind', { energy: mind.energy, play: mind.play, affection: mind.affection, lastSaved: mind.lastSaved }); };
setInterval(save, 30000);

// Per minute while awake.
const DRIFT = { energy: -0.004, play: -0.012, affection: -0.008 };
export function tickMind(minutes, { asleep = false } = {}) {
  if (asleep) mind.energy = clamp(mind.energy + minutes * 0.02, 0, 1);
  else for (const k of Object.keys(DRIFT)) mind[k] = clamp(mind[k] + DRIFT[k] * minutes, 0, 1);
}
export function feed(need, amount) { mind[need] = clamp(mind[need] + amount, 0, 1); bus.emit('mind', mind); }
export function feel(name, secs = 6) { mind.feeling = name; mind.feelingUntil = Date.now() + secs * 1000; bus.emit('mind', mind); }

// The expression to rest on when nothing else is going on.
export function restingExpression() {
  if (mind.feeling && Date.now() < mind.feelingUntil) return mind.feeling;
  if (mind.energy < 0.15) return 'sleepy';
  if (mind.affection < 0.25) return 'sad';
  if (mind.play < 0.25) return 'bored';
  if (mind.play > 0.75 && mind.affection > 0.6) return 'happy';
  return 'neutral';
}
// Which need he'd like help with right now (for asking Kaleb), or null.
export function wants() {
  if (mind.energy < 0.15) return 'sleep';
  if (mind.affection < 0.3) return 'pets';
  if (mind.play < 0.3) return 'play';
  return null;
}
export const moodForChatter = () => ({ happy: 'happy', proud: 'happy', joy: 'excited', sad: 'sad', bored: 'grumble', sleepy: 'sad' }[restingExpression()] || 'neutral');
