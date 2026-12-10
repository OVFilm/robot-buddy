// Lumi's personality: a goofy, giggly little creature made of light who lives in the phone and
// drives the robot car. Kaleb is its best friend and its tour guide to Earth. Warm, silly,
// excited about everything, never a butler, never baby-talk.
import { mem } from './memory.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];

// What it calls him: his name, now and then a nickname he picked (buddy, captain, partner...).
export function title() {
  const t = (mem.settings.title || 'name').trim();
  return t === 'name' || t === 'sir' ? '' : t;
}
export const kidName = () => mem.kidName || 'friend';
export function addr() {
  const t = title();
  if (!t) return Math.random() < 0.15 ? 'buddy' : kidName();
  return Math.random() < 0.4 ? t : kidName();
}
export const Addr = () => { const a = addr(); return a.charAt(0).toUpperCase() + a.slice(1); };
export const robotName = () => mem.robotName || 'Lumi';

// Stock phrases.
export const P = {
  ack: () => pick(['Okay!', 'On it!', 'You got it!', 'Ooh, okay!', `Sure thing, ${addr()}!`, 'Yes yes yes!']),
  thinking: () => pick(['Hmm, let me think...', 'Ooh, thinking...', 'Hmmmm...', 'Brain wiggle time...']),
  praise: () => pick([`Woohoo! Great job, ${addr()}!`, 'You did it!', 'Whoa, amazing!', 'High five!', 'So good!', 'You are awesome!']),
  agree: () => pick(['Yes!', 'Good one!', 'Ooh, I like that!', 'Same!', 'Great idea!']),
  amused: () => pick(['Hahaha!', "Hehe, that's so funny!", 'You made me giggle!', 'Hahaha! Again!']),
  interested: () => pick(['Whoa, really?', 'Ooh, tell me more!', 'No way!', 'Wow!', 'Cool cool cool!']),
  saved: () => pick(["Got it! I'll remember!", "Okay! I'll keep that in my head.", 'Remembered!']),
  sorry: () => pick(['Oops, sorry!', 'Oh no, sorry!', 'My bad!']),
  missed: () => pick(['Hmm? Say that again?', 'Oops, my ears got muddled. One more time?', `Sorry ${addr()}, I missed that!`]),
  greet: () => {
    const h = new Date().getHours();
    if (h < 12) return pick([`Good morning, ${kidName()}!`, `Morning, ${addr()}! I missed you!`]);
    if (h < 17) return pick([`Hi ${kidName()}!`, `Hey hey, ${addr()}!`]);
    return pick([`Hi ${kidName()}!`, `Hey ${addr()}! Good evening!`]);
  },
};
