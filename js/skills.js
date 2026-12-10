// Assistant skills: explanations, timers and reminders, status reports, spelling, protocols.
import { bus } from './bus.js';
import { mem, save } from './memory.js';
import { brain, speak, emote, doCommand } from './brain.js';
import { SFX } from './sound.js';
import { hud } from './hud.js';
import { battery } from './senses.js';
import * as B from './body.js';
import { addr, Addr, P, kidName } from './persona.js';
import { findExplanation, EXPLAIN } from './explain.js';
import { llm } from './llm.js';
import * as Life from './life.js';
import { meaning, nearest, addLibrary } from './meaning.js';
addLibrary('explain', EXPLAIN, (e) => e.a.split('. ').slice(0, 2).join('. '));

const has = (t, ...p) => p.some((x) => t.includes(' ' + x + ' '));
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, half: 0.5 };
const num = (w) => (w in NUM ? NUM[w] : /^\d+$/.test(w) ? +w : null);
const isQuestion = (t) => /^ (why|how|what|whats|where|when|which|who|does|do|can|is|are|will|could|tell me)/.test(t) || has(t, 'why', 'how come', 'how does', 'how do', 'what is', 'whats', 'what are');

// ---------- Timers & reminders ----------
const timers = [];
function addTimer(ms, label) {
  const at = Date.now() + ms;
  const t = { at, label, id: setTimeout(() => fireTimer(t), ms) };
  timers.push(t);
  bus.emit('timerStart', { id: t.id, at, ms, label });
  return t;
}
async function fireTimer(t) {
  timers.splice(timers.indexOf(t), 1);
  bus.emit('timerEnd', { id: t.id });
  for (let i = 0; i < 3; i++) { SFX.tada(); await new Promise((r) => setTimeout(r, 450)); }
  hud(t.label ? `Reminder: ${t.label}` : 'Timer complete', 6000);
  emote('surprised', 2500, 'exclaim');
  await speak(t.label ? `${Addr()}, a reminder: ${t.label}.` : `${Addr()}, your timer is done.`, { important: true });
}
function parseDuration(t) {
  const m = t.match(/ (\w+) (and a half )?(second|seconds|sec|secs|minute|minutes|min|mins|hour|hours) /);
  if (!m) return null;
  let n = num(m[1]); if (n == null) return null;
  if (m[2]) n += 0.5;
  const unit = m[3].startsWith('s') ? 1000 : m[3].startsWith('m') ? 60000 : 3600000;
  return { ms: n * unit, text: `${n} ${m[3].replace(/^(sec|secs)$/, 'seconds').replace(/^(min|mins)$/, 'minutes')}` };
}
const fmtLeft = (ms) => { const s = Math.round(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)} minute${Math.floor(s / 60) === 1 ? '' : 's'} and ${s % 60} seconds` : `${s} seconds`; };

// (No weather: the robot works fully offline.)

let lastExplain = null;

// Does this sound like a skill request? (No side effects.)
export function detectSkill(t) {
  if (has(t, 'timer', 'remind me', 'reminder', 'countdown', 'count down')) return 'timer';
  if (has(t, 'status report', 'diagnostics', 'system check', 'run a diagnostic')) return 'status';
  if (/ (how do you spell|how do i spell|spell) /.test(t)) return 'spell';
  if (has(t, 'self destruct', 'destruct', 'party protocol', 'house party', 'party mode', 'sentry mode', 'guard mode', 'security mode', 'cleanup protocol', 'clean up protocol', 'garbage protocol', 'scan the room', 'standby', 'sleep mode', 'power down', 'shut down')) return 'protocol';
  if (isQuestion(t) && findExplanation(t)) return 'explain';
  return null;
}

// Returns undefined if not a skill request; otherwise the chat "expects a reply" boolean.
export async function trySkill(t, raw, askFn, brain) {
  // --- Tell me more (about the last explanation)
  if (lastExplain && has(t, 'tell me more', 'more', 'why', 'and then', 'what else') && t.trim().split(' ').length <= 4) {
    const e = lastExplain; lastExplain = null;
    if (e.more) { await speak(e.more, { noBeeps: true }); return false; }
  }

  // --- Timers
  if (has(t, 'timer', 'remind me', 'reminder', 'countdown', 'count down')) {
    if (has(t, 'how long', 'how much time', 'left', 'remaining')) {
      if (!timers.length) return line('There are no timers running.');
      const n = timers.slice().sort((a, b) => a.at - b.at)[0];
      hud(`Timer: ${fmtLeft(n.at - Date.now())} left`); return line(`${fmtLeft(n.at - Date.now())} remaining.`);
    }
    if (has(t, 'cancel', 'stop', 'delete')) { timers.forEach((x) => { clearTimeout(x.id); bus.emit('timerEnd', { id: x.id }); }); timers.length = 0; hud('Timers cancelled'); return line('All timers cancelled.'); }
    const d = parseDuration(t);
    if (!d) return askFn('For how long?', 'curious', { type: 'timerLen', label: reminderLabel(t) });
    const label = reminderLabel(t);
    addTimer(d.ms, label);
    hud(`Timer set: ${d.text}${label ? ' · ' + label : ''}`, 4000);
    return line(label ? `Reminder set. In ${d.text}, I'll remind you to ${label}.` : `Timer set for ${d.text}. ${P.ack()}`);
  }

  // --- Weather: it can't look outside the window, and it never goes online.
  if (has(t, 'weather', 'cold outside', 'hot outside', 'raining', 'snowing', 'what should i wear', 'do i need a coat', 'do i need a jacket')) {
    emote('curious', 2000);
    return line(pick(['Hmm, I can\'t see outside from in here! Can you look out the window and tell me?', 'I\'m an indoor robot, so I don\'t know! Peek outside and tell me what it\'s like.']));
  }

  // --- Status report
  if (has(t, 'status report', 'status', 'diagnostics', 'system check', 'how are your systems', 'run a diagnostic')) {
    emote('focused', 0);
    hud('Running diagnostics…', 1500); SFX.chirp();
    await new Promise((r) => setTimeout(r, 1200));
    const parts = [];
    if (battery.level != null) { parts.push(`Battery at ${Math.round(battery.level * 100)} percent${battery.charging ? ', charging' : ''}.`); hud(`Power: ${Math.round(battery.level * 100)}%`); }
    parts.push(B.body.connected ? 'Drive system online.' : 'Drive system not connected.'); hud(B.body.connected ? 'Drive: online' : 'Drive: offline');
    if (B.body.connected && B.body.distance != null) parts.push(`Nearest obstacle ${B.body.distance} centimetres ahead.`);
    const facts = Object.keys(mem.knowledge || {}).length + Object.keys(mem.kid || {}).filter((k) => mem.kid[k] && !['asked', 'news', 'topics'].includes(k)).length;
    parts.push(`Memory holds ${facts} entries about your world.`); hud(`Memory: ${facts} entries`);
    if (timers.length) parts.push(`${timers.length} timer${timers.length === 1 ? '' : 's'} running.`);
    emote('proud', 2500);
    return line(`Status report. ${parts.join(' ')} All other systems nominal.`);
  }

  // --- Spelling
  const sp = t.match(/ (how do you spell|how do i spell|spell) (the word )?(\w+) /);
  if (sp && !['it', 'that', 'this'].includes(sp[3])) {
    const w = sp[3];
    hud(`Spelling: ${w.toUpperCase().split('').join(' ')}`, 6000);
    const W = w.charAt(0).toUpperCase() + w.slice(1);
    await speak(`${W} is spelled:`, { noBeeps: true });
    await speak(w.toUpperCase().split('').join('. ') + '.', { noBeeps: true, rate: 0.8 });
    return line(`${W}.`);
  }

  // --- Protocols
  if (has(t, 'self destruct', 'selfdestruct', 'destruct')) { emote('focused', 2500); return line('Self-destruct is disabled. Your father was very firm about that.'); }
  if (has(t, 'party protocol', 'house party', 'dance protocol', 'party mode')) { await line('Party protocol, engaged.'); doCommand('dance'); return false; }
  if (has(t, 'sentry mode', 'guard mode', 'security mode', 'guard my', 'protect my', 'sentry')) { doCommand('guard'); return false; }
  if (has(t, 'cleanup protocol', 'clean up protocol', 'garbage protocol', 'patrol')) { doCommand('garbage'); return false; }
  if (has(t, 'standby', 'sleep mode', 'power down', 'shut down', 'go to sleep')) { doCommand('sleep'); return false; }
  if (has(t, 'scan the room', 'scan room', 'scan for', 'scan')) {
    emote('focused', 0); hud('Scanning…', 2500); B.turnToward(-0.7);
    await new Promise((r) => setTimeout(r, 1200)); B.turnToward(0.7); await new Promise((r) => setTimeout(r, 1200));
    hud('Scan complete', 2500); emote('neutral', 0);
    return line(pick(['Scan complete. No threats detected. One excellent engineer present.', 'Scan complete. All clear.']));
  }

  // --- Why / how questions
  // With the offline brain running, it answers in its own words, using my files as background facts.
  if (isQuestion(t) && brain && llm.ready) {
    let e = findExplanation(t);
    if (!e && meaning.ready) { const near = await nearest('explain', raw, 1); if (near.length && near[0].score > 0.45) e = near[0].item; }
    const r = await brain(raw, t, e ? `Facts that may help, only if they really answer his question: ${e.a} ${e.more || ''}` : '');
    if (r !== undefined) { Life.diary(`you asked me ${raw.toLowerCase().replace(/[?.!]/g, '')}`); Life.satisfy('curiosity', 0.2); return r; }
  }
  if (isQuestion(t)) {
    const e = findExplanation(t);
    if (e) {
      emote('focused', 0); hud('Accessing knowledge base…', 1600);
      await new Promise((r) => setTimeout(r, 500));
      emote('happy', 0);
      await speak(pick(['Good question.', 'Excellent question.', 'Ah. I know this one.', 'Right.']), { noBeeps: true });
      await speak(e.a, { noBeeps: true });
      lastExplain = e;
      Life.diary(`you asked me ${raw.toLowerCase().replace(/[?.!]/g, '')}`); Life.satisfy('curiosity', 0.2);
      if (e.more) return askFn('Would you like to know more?', 'curious', { type: 'yesno', yes: e.more, no: 'Very good. Ask me anything else, any time.' });
      return false;
    }
    // Worded differently from anything in my files? Compare meanings before giving up.
    if (meaning.ready) {
      const near = await nearest('explain', raw, 1);
      if (near.length && near[0].score > 0.52) {
        const e2 = near[0].item;
        emote('focused', 0); hud('Accessing knowledge base…', 1600);
        await speak(pick(['Good question.', 'Let me see. I think this is what you mean.']), { noBeeps: true });
        await speak(e2.a, { noBeeps: true });
        lastExplain = e2;
        if (e2.more) return askFn('Would you like to know more?', 'curious', { type: 'yesno', yes: e2.more, no: 'Very good.' });
        return false;
      }
    }
    // A real why/how question it can't answer: say so honestly, and keep it for the parents.
    if (has(t, 'why', 'how come', 'how does', 'how do', 'what makes') && t.trim().split(' ').length >= 3) {
      logQuestion(raw);
      emote('curious', 2500);
      return line(pick([
        `That's an excellent question, ${addr()}, and I don't have the answer in my files. I've saved it so we can find out. Try asking Dad, too.`,
        'Good question. I don\'t know that one yet. I\'ve logged it for further research.',
      ]));
    }
  }
  return undefined;
}

function reminderLabel(t) {
  const m = t.match(/ remind me (in \w+ \w+ )?(to|that|about) (.+?) (in \w+ \w+ )?$/);
  if (!m) return '';
  // "brush my teeth" -> "brush your teeth"
  const swap = { my: 'your', me: 'you', i: 'you', im: 'you\'re', mine: 'yours', myself: 'yourself', am: 'are' };
  return m[3].trim().split(' ').map((w) => swap[w] || w).join(' ');
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
async function line(text) { await speak(text); return false; }

// Pending answer for "for how long?"
export async function timerLength(t, label) {
  const d = parseDuration(t);
  if (!d) { await speak('Sorry, I didn\'t catch the time. Try, for example, five minutes.'); return false; }
  addTimer(d.ms, label);
  hud(`Timer set: ${d.text}`, 4000);
  await speak(`Timer set for ${d.text}.`);
  return false;
}
