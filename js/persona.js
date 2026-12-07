// The robot's personality: a calm, clever, slightly dry assistant (think a butler AI) for a
// smart kid who likes to invent. Polite, articulate, warm underneath, never baby-talk.
import { mem } from './memory.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];

// What it calls him: a title from the parent menu (sir / boss / captain / chief), mixed with his name.
export function title() {
  const t = (mem.settings.title || 'sir').trim();
  return t === 'name' ? '' : t;
}
export const kidName = () => mem.kidName || 'friend';
// "sir" or "Kaleb" (lower-case title for the middle/end of a sentence).
export function addr() {
  const t = title();
  if (!t) return kidName();
  return Math.random() < 0.65 ? t : kidName();
}
// Same, capitalised for the start of a sentence.
export const Addr = () => { const a = addr(); return a.charAt(0).toUpperCase() + a.slice(1); };
export const robotName = () => mem.robotName || 'your assistant';

// Stock phrases.
export const P = {
  ack: () => pick(['Right away.', 'Certainly.', 'Consider it done.', 'On it.', `Of course, ${addr()}.`, 'As you wish.']),
  thinking: () => pick(['One moment.', 'Running the numbers.', 'Processing.', 'Let me think.', 'Calculating.']),
  praise: () => pick([`Excellent work, ${addr()}.`, 'Brilliant.', 'Very impressive.', 'Textbook execution.', `Well done, ${addr()}.`, 'Outstanding.']),
  agree: () => pick(['Agreed.', 'A fine choice.', 'Excellent choice.', 'I concur.', 'Good thinking.']),
  amused: () => pick(['Ha! Very good.', 'That is genuinely funny.', 'I may need a moment to recover from that one.', 'Ha ha. Noted for my comedy files.']),
  interested: () => pick(['Fascinating.', 'How interesting.', 'Now that is intriguing.', 'Tell me more.', 'Noted. Please go on.']),
  saved: () => pick(['Noted.', 'Saved to memory.', 'Filed away.', 'I\'ll remember that.', 'Logged.']),
  sorry: () => pick(['My apologies.', 'Forgive me.', 'Apologies.']),
  missed: () => pick([`I'm sorry, ${addr()}, I didn't catch that.`, 'Could you say that once more?', 'My audio sensors missed that. Again, please?']),
  greet: () => {
    const h = new Date().getHours();
    if (h < 12) return pick([`Good morning, ${addr()}.`, `Good morning, ${kidName()}. Systems are online.`]);
    if (h < 17) return pick([`Good afternoon, ${addr()}.`, `Hello, ${kidName()}.`]);
    return pick([`Good evening, ${addr()}.`, `Evening, ${kidName()}.`]);
  },
};
