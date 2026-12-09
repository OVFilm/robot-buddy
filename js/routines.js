// Animated routines and timers: brushing teeth, washing hands, getting dressed, clean-up time, bedtime.
// A progress ring and big step labels on screen, a hologram of each step, and the robot coaching him
// through it. Any ordinary timer ("timer for 5 minutes") also gets a countdown ring in the corner.
import { bus, sleep, pick } from './bus.js';
import { mem, save } from './memory.js';
import { hud } from './hud.js';
import { addr, Addr } from './persona.js';
import * as Life from './life.js';
import { show as holoShow, hide as holoHide, keep as holoKeep } from './holo-talk.js';
import { loadIcons } from './holo-icons.js';

let speak = null, emote = null, brain = null, SFX = null;
export function initRoutines(deps) { ({ speak, emote, brain, SFX } = deps); buildDom(); bus.on('timerStart', addCornerTimer); bus.on('timerEnd', endCornerTimer); }

// ---------- the routines ----------
const icon = (id) => ({ base: { kind: 'icon', id }, atts: [] });
const model = (id) => ({ base: { kind: 'model', id }, atts: [] });
export const ROUTINES = {
  brush: { name: 'Teeth', words: ['brush my teeth', 'brush teeth', 'brushing teeth', 'brushing my teeth', 'tooth brushing', 'toothbrush', 'teeth timer', 'brush timer', 'time to brush'],
    intro: 'Tooth cleaning protocol. Two minutes. I\'ll tell you where to brush. Toothbrush ready?',
    steps: [
      { s: 30, label: 'TOP · LEFT', say: 'Start with the top teeth on the left. Little circles.', holo: icon('dental') },
      { s: 30, label: 'TOP · RIGHT', say: 'Now the top teeth on the right.', holo: icon('dental') },
      { s: 30, label: 'BOTTOM · LEFT', say: 'Bottom teeth, left side. Don\'t forget the backs.', holo: icon('dental') },
      { s: 30, label: 'BOTTOM · RIGHT', say: 'Last zone. Bottom right.', holo: icon('dental') },
    ],
    cheers: ['Excellent technique.', 'Plaque levels dropping.', 'Keep going, nearly there.', 'Very thorough.'],
    done: 'Two minutes, complete. Teeth gleaming. Spit, rinse, and give me a smile.' },
  hands: { name: 'Hands', words: ['wash my hands', 'wash hands', 'washing hands', 'hand washing', 'handwashing'],
    intro: 'Hand washing sequence. Twenty seconds of scrubbing.',
    steps: [
      { s: 5, label: 'WET', say: 'Wet your hands.', holo: icon('droplet') },
      { s: 7, label: 'SOAP · PALMS', say: 'Soap, and scrub your palms together.', holo: icon('hand-stop') },
      { s: 7, label: 'BETWEEN FINGERS', say: 'Now between your fingers.', holo: icon('hand-finger') },
      { s: 6, label: 'BACKS & THUMBS', say: 'Backs of your hands, and your thumbs.', holo: icon('hand-stop') },
      { s: 5, label: 'RINSE & DRY', say: 'Rinse it all off, and dry them.', holo: icon('droplet') },
    ],
    done: 'Hands decontaminated. Germs eliminated.' },
  dressed: { name: 'Dressed', words: ['get dressed', 'getting dressed', 'put my clothes on', 'dress myself', 'get ready for school', 'get ready'],
    intro: 'Getting dressed. One item at a time. Say "done" when each one is on.', untimed: 60,
    steps: [
      { label: 'SHIRT', say: 'Shirt first.', holo: icon('shirt') },
      { label: 'PANTS', say: 'Now your pants.', holo: icon('hanger') },
      { label: 'SOCKS', say: 'Socks. Both feet, please.', holo: icon('sock') },
      { label: 'SHOES', say: 'Shoes on.', holo: icon('shoe') },
    ],
    done: 'Fully suited up. Looking sharp, sir.' },
  tidy: { name: 'Clean-up', words: ['clean up', 'cleanup', 'tidy up', 'clean my room', 'tidy my room', 'clean up time', 'pick up my toys', 'put my toys away'],
    intro: 'Clean-up operation. Five minutes on the clock. The garbage truck and I will supervise. Go!',
    steps: [{ s: 300, label: 'CLEAN-UP', say: '', holo: model('garbageTruck') }],
    cheers: ['Excellent collection rate.', 'Debris levels falling.', 'You\'re faster than a garbage truck.', 'Toys secured. Keep going.', 'Outstanding work, chief engineer.'],
    done: 'Clean-up complete. Room status: spotless. Well, nearly.' },
  bedtime: { name: 'Bedtime', words: ['bedtime routine', 'get ready for bed', 'bedtime checklist', 'ready for bed'],
    intro: 'Bedtime checklist. Say "done" after each one.', untimed: 120,
    steps: [
      { label: 'PAJAMAS', say: 'Pajamas on.', holo: icon('shirt') },
      { label: 'BRUSH TEETH', say: 'Brush your teeth. Ask me for the tooth timer if you like.', holo: icon('dental') },
      { label: 'TOILET', say: 'Bathroom stop.', holo: icon('bath') },
      { label: 'STORY', say: 'Pick a book for your story.', holo: icon('book') },
      { label: 'LIGHTS OUT', say: 'Into bed. I\'ll keep watch.', holo: icon('moon-stars') },
    ],
    done: 'Bedtime checklist complete. Goodnight, sir.' },
};

// ---------- on screen ----------
let el = null, ring = null, labelEl = null, stepEl = null, timeEl = null, corner = null;
function buildDom() {
  if (document.getElementById('routine')) return;
  const css = document.createElement('style');
  css.textContent = `
  #routine { position: fixed; right: 3vw; top: 50%; transform: translateY(-50%); width: 34vmin; text-align: center; z-index: 6; pointer-events: none; font-family: ui-monospace, 'Roboto Mono', monospace; color: #bff; opacity: 0; transition: opacity .5s; }
  #routine.on { opacity: 1; }
  #routine svg { width: 30vmin; height: 30vmin; filter: drop-shadow(0 0 8px rgba(47,230,208,.6)); }
  #routine .rTime { position: absolute; left: 0; right: 0; top: 11vmin; font: 700 6.5vmin ui-monospace, monospace; color: #dffcf7; }
  #routine .rLabel { margin-top: 1.5vmin; font: 700 4.2vmin ui-monospace, monospace; letter-spacing: .08em; color: #7ff3e4; }
  #routine .rStep { margin-top: .6vmin; font: 600 2.6vmin ui-monospace, monospace; color: #6bb; letter-spacing: .1em; }
  #cornerTimer { position: fixed; right: 14px; bottom: 12px; display: flex; gap: 10px; z-index: 6; pointer-events: none; font: 600 13px ui-monospace, monospace; color: #7ff3e4; }
  #cornerTimer .ct { display: flex; align-items: center; gap: 6px; } #cornerTimer svg { width: 30px; height: 30px; }`;
  document.head.appendChild(css);
  el = document.createElement('div'); el.id = 'routine';
  el.innerHTML = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="rgba(47,230,208,.15)" stroke-width="5"/><circle class="rArc" cx="50" cy="50" r="44" fill="none" stroke="#2fe6d0" stroke-width="5" stroke-linecap="round" transform="rotate(-90 50 50)" stroke-dasharray="276.5" stroke-dashoffset="0"/><g class="rTicks"></g></svg><div class="rTime">0:00</div><div class="rLabel"></div><div class="rStep"></div>`;
  el.style.position = 'fixed';
  document.body.appendChild(el);
  ring = el.querySelector('.rArc'); labelEl = el.querySelector('.rLabel'); stepEl = el.querySelector('.rStep'); timeEl = el.querySelector('.rTime');
  corner = document.createElement('div'); corner.id = 'cornerTimer'; document.body.appendChild(corner);
}
const fmt = (sec) => { const s = Math.max(0, Math.ceil(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function ticks(n) { const g = el.querySelector('.rTicks'); g.innerHTML = ''; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 - Math.PI / 2; g.innerHTML += `<line x1="${50 + Math.cos(a) * 38}" y1="${50 + Math.sin(a) * 38}" x2="${50 + Math.cos(a) * 41}" y2="${50 + Math.sin(a) * 41}" stroke="#2fe6d0" stroke-width="1.5" opacity=".6"/>`; } }
function setRing(frac, colour) { ring.style.strokeDashoffset = String(276.5 * (1 - Math.max(0, Math.min(1, frac)))); if (colour) ring.style.stroke = colour; }

// ---------- running a routine ----------
let running = null;
export const routineActive = () => !!running;
export function detectRoutine(t) {
  if (running && / (next|done|finished|did it|all done|got it|on now|im done|it s on) /.test(t)) return 'next';
  if (running && / (stop|cancel|quit|end it|never mind|nevermind) /.test(t)) return 'stop';
  if (running && / (how long|time left|how much longer) /.test(t)) return 'left';
  for (const [id, r] of Object.entries(ROUTINES)) if (r.words.some((w) => t.includes(' ' + w + ' '))) return 'start:' + id;
  return null;
}
export async function tryRoutine(t) {
  const k = detectRoutine(t);
  if (!k) return undefined;
  if (k === 'next') { running.advance = true; return false; }
  if (k === 'stop') { running.stop = true; await speak('Routine cancelled.'); return false; }
  if (k === 'left') { await speak(running.left > 0 ? `${fmt(running.left)} left.` : 'Waiting for you to say done.'); return false; }
  run(k.slice(6));
  return false;
}
// While a routine runs, "done" / "next" / "stop" work even without saying the robot's name.
bus.on('utterance', ({ text }) => { if (!running) return; const t = ' ' + text.toLowerCase().replace(/[^a-z ]/g, ' ') + ' '; const k = detectRoutine(t); if (k === 'next') running.advance = true; else if (k === 'stop') running.stop = true; });

async function run(id) {
  if (running) { running.stop = true; await sleep(400); }
  const R = ROUTINES[id];
  const me = (running = { id, advance: false, stop: false, left: 0 });
  brain.game = 'routine';
  await loadIcons();
  try {
    el.classList.add('on'); ticks(R.steps.length > 1 ? R.steps.length : 12);
    hud(`Routine: ${R.name}`, 3000); emote('focused', 0);
    labelEl.textContent = R.name.toUpperCase(); stepEl.textContent = 'STANDING BY'; timeEl.textContent = R.steps[0].s ? fmt(R.steps.reduce((a, s) => a + s.s, 0)) : '';
    setRing(1);
    await speak(R.intro, { important: true });
    await sleep(600);
    const total = R.steps.reduce((a, s) => a + (s.s || 0), 0);
    let elapsed = 0, lastCheer = 0;
    for (let i = 0; i < R.steps.length && !me.stop; i++) {
      const st = R.steps[i];
      labelEl.textContent = st.label; stepEl.textContent = R.steps.length > 1 ? `STEP ${i + 1} OF ${R.steps.length}` : '';
      holoShow(st.holo, { seconds: (st.s || R.untimed || 60) + 10 });
      SFX.chirp?.();
      if (st.say) await speak(st.say, { important: true });
      me.advance = false;
      const limit = st.s || R.untimed || 60, t0 = performance.now();
      while (!me.stop && !me.advance) {
        const sec = (performance.now() - t0) / 1000;
        if (sec >= limit) {
          if (st.s) break;
          // untimed steps: a gentle nudge, then keep waiting
          await speak(pick([`Still working on it, ${addr()}?`, 'Say "done" when it\'s ready.']), { important: true }); me.advance = false;
          return await finishLater(me, R, i);
        }
        if (st.s) {
          me.left = total - elapsed - sec;
          timeEl.textContent = fmt(me.left); setRing(me.left / total, me.left < 10 ? '#ffd166' : '#2fe6d0');
          // encouragement now and then on long steps
          if (R.cheers && sec - lastCheer > (limit > 60 ? 45 : 14) && sec > 5 && me.left > 8) { lastCheer = sec; speak(pick(R.cheers), { react: true }); }
          if (total >= 90 && me.left <= 60 && !me.said60) { me.said60 = true; speak('One minute left.', { react: true }); }
          if (total >= 20 && me.left <= 10 && !me.said10) { me.said10 = true; speak('Ten seconds.', { react: true }); }
        } else { me.left = 0; timeEl.textContent = '✓?'; setRing(1 - i / R.steps.length); }
        await sleep(250);
      }
      if (st.s) { elapsed += Math.min(st.s, (performance.now() - t0) / 1000); lastCheer = 0; }
      holoKeep(30);
    }
    if (!me.stop) await finish(me, R);
  } finally {
    if (running === me) { running = null; brain.game = null; el.classList.remove('on'); setTimeout(() => holoHide(), 6000); }
  }
}
async function finishLater(me, R, i) {
  // an untimed step timed out twice: keep listening for "done" a while longer
  const t0 = performance.now();
  while (!me.stop && !me.advance && performance.now() - t0 < (R.untimed || 60) * 1000) await sleep(300);
  if (me.advance && !me.stop) { me.advance = false; for (let j = i + 1; j < R.steps.length && !me.stop; j++) { const st = R.steps[j]; labelEl.textContent = st.label; stepEl.textContent = `STEP ${j + 1} OF ${R.steps.length}`; holoShow(st.holo); await speak(st.say, { important: true }); const t1 = performance.now(); while (!me.stop && !me.advance && performance.now() - t1 < (R.untimed || 60) * 1000) await sleep(300); me.advance = false; } if (!me.stop) await finish(me, R); }
  else if (!me.stop) await speak('I\'ll pause the checklist. Ask me again when you\'re ready.');
}
async function finish(me, R) {
  labelEl.textContent = 'COMPLETE'; stepEl.textContent = ''; timeEl.textContent = '✓'; setRing(1, '#8f8');
  SFX.tada?.(); emote('joy', 3500, 'exclaim');
  holoShow({ base: { kind: 'icon', id: 'sparkles' }, atts: [] }, { seconds: 8 });
  Life.diary(`we did the ${R.name.toLowerCase()} routine`); Life.bondUp?.(3);
  mem.stats = mem.stats || {}; mem.stats.routines = (mem.stats.routines || 0) + 1; save();
  await speak(R.done, { important: true });
  await sleep(1500);
}

// ---------- corner countdowns for ordinary timers ----------
const corners = new Map();
function addCornerTimer({ id, at, ms, label }) {
  const d = document.createElement('div'); d.className = 'ct';
  d.innerHTML = `<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="none" stroke="rgba(47,230,208,.2)" stroke-width="3"/><circle class="a" cx="18" cy="18" r="15" fill="none" stroke="#2fe6d0" stroke-width="3" stroke-linecap="round" transform="rotate(-90 18 18)" stroke-dasharray="94.2"/></svg><span></span>`;
  corner.appendChild(d);
  const tick = () => { const left = (at - Date.now()) / 1000; if (!corners.has(id)) return; d.querySelector('span').textContent = (label ? label.slice(0, 14) + ' ' : '') + fmt(Math.max(0, left)); d.querySelector('.a').style.strokeDashoffset = String(94.2 * (1 - Math.max(0, left) / (ms / 1000))); if (left > 0) setTimeout(tick, 500); };
  corners.set(id, d); tick();
}
function endCornerTimer({ id }) { const d = corners.get(id); if (!d) return; corners.delete(id); d.style.transition = 'opacity .6s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }
