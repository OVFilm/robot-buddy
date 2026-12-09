// "Listen first, then decide": before treating what Kaleb says as the answer to a question,
// check what he actually meant. A request gets done; "what?" repeats; "I don't know" moves on.
import { detectCustomize } from './customize.js';
import { detectCostume } from './costumes.js';
import { detectPerceive } from './perceive-talk.js';
import { detectHolo } from './holo-talk.js';
import { detectRoutine } from './routines.js';
import { detectTool } from './tools.js';
import { detectSkill } from './skills.js';

const has = (t, ...p) => p.some((x) => t.includes(' ' + x + ' '));
const words = (t) => t.trim().split(' ').filter(Boolean).length;

// Conversation control.
export function metaIntent(t) {
  const n = words(t);
  if (n <= 5 && has(t, 'what', 'huh', 'pardon', 'say that again', 'say it again', 'repeat', 'what did you say', 'i didnt hear', 'come again')) return 'repeat';
  if (has(t, 'i dont know', 'dont know', 'dunno', 'no idea', 'not sure', 'skip', 'pass', 'later', 'never mind', 'nevermind', 'next question', 'i dont care', 'whatever')) return 'skip';
  if (n <= 4 && has(t, 'stop', 'cancel', 'quit', 'be quiet', 'shush', 'shh', 'enough')) return 'stop';
  if (has(t, 'what do i say', 'i dont understand', 'help me', 'what does that mean', 'what do you mean')) return 'help';
  return null;
}

// A request that should be carried out even in the middle of a question.
export function requestIntent(t) {
  const c = detectCustomize(t); if (c) return 'customize:' + c;
  const cs = detectCostume(t); if (cs) return 'customize:costume';
  const tl = detectTool(t); if (tl) return 'tool:' + tl;
  const pv = detectPerceive(t); if (pv) return 'tool:' + pv;
  const ho = detectHolo(t); if (ho) return 'tool:holo';
  const ro = detectRoutine(t); if (ro) return 'tool:routine';
  const s = detectSkill(t); if (s) return 'skill:' + s;
  if (has(t, 'im sad', 'i feel sad', 'crying', 'im scared', 'i am scared', 'nightmare', 'im hurt', 'ouch', 'owie')) return 'feeling';
  if (has(t, 'dance', 'tell me a joke', 'joke', 'peekaboo', 'hide and seek', 'freeze dance', 'tell me a story')) return 'activity';
  return null;
}

// Pull a corrected value out of "no, it's Bolt" / "no I said Bolt" / "not Sparky, Bolt".
export function correction(t) {
  const m = t.match(/ (no|nope|not|wrong)\b.*?\b(its|it is|i said|i mean|i meant|call you|should be|be) (.+) $/);
  if (m) return m[3].trim();
  const m2 = t.match(/ (no|nope) (.+) $/);
  if (m2 && words(m2[2]) <= 2 && !has(m2[2] + ' ', 'thanks', 'thank you', 'way')) return m2[2].trim();
  return null;
}
