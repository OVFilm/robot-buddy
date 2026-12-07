// The inner life: what makes it feel like someone rather than something.
// - Needs that rise and fall (curiosity, play, company) and drive what it starts on its own.
// - A friendship that grows over weeks and unlocks new behaviour.
// - Routines it learns (when he's usually around, bedtime) and remarks on.
// - Plans and events it follows up on ("Did you go to Grandma's?").
// - A diary of each day ("What did we do yesterday?").
// - Opinions that stay the same (it doesn't like broccoli today and love it tomorrow).
// - Bedtime and morning routines; knowing the family.
import { mem, save } from './memory.js';
import { bus } from './bus.js';

export const today = () => day();
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

if (!mem.life) mem.life = {};
const L = mem.life;
L.needs ||= { curiosity: 0.5, play: 0.4, company: 0.3 };
L.bond ??= 0;                 // grows with time spent together
L.level ??= 0;
L.hours ||= Array(24).fill(0); // when he's usually around
L.days ||= [];                 // days we've seen each other
L.plans ||= [];                // things he said he'd do
L.followups ||= [];            // things to ask about later
L.opinions ||= {};
mem.diary ||= {};
mem.people ||= {};

// ---------- Needs ----------
export function needsTick(secs, { faceHere, chatting, playing }) {
  const n = L.needs;
  n.curiosity = clamp(n.curiosity + secs / 1500, 0, 1);          // ~25 minutes to fill
  n.play = clamp(n.play + secs / (playing ? -60 : 1200), 0, 1);
  n.company = clamp(n.company + secs / (faceHere || chatting ? -90 : 900), 0, 1);
}
export function satisfy(need, amount = 0.4) { L.needs[need] = clamp(L.needs[need] - amount, 0, 1); }
export const needs = () => L.needs;

// ---------- Friendship ----------
const LEVELS = [
  { at: 0, name: 'new' },
  { at: 60, name: 'friends', line: (k) => `${k}, I've been thinking. I've decided something. We're officially friends. I've updated my records.` },
  { at: 200, name: 'good friends', line: (k) => `${k}, I've run the numbers, and you're officially my favourite human. Good friends, as of today.` },
  { at: 500, name: 'best friends', line: (k) => `${k}. Best friends. I've made it permanent in my memory. There's no undo button.` },
];
export function bondUp(points = 1) {
  L.bond += points;
  const next = LEVELS[L.level + 1];
  if (next && L.bond >= next.at) { L.level++; save(); bus.emit('levelUp', { level: L.level, name: next.name }); return next; }
  save();
  return null;
}
export const levelName = () => LEVELS[L.level].name;
export const levelLine = (lvl, kid) => LEVELS[lvl].line?.(kid);
export const bondLevel = () => L.level;

// ---------- Routines ----------
export function noteSeen() {
  const now = new Date();
  L.hours[now.getHours()]++;
  const d = day(now);
  const firstToday = L.days[L.days.length - 1] !== d;
  if (firstToday) { L.days.push(d); L.days = L.days.slice(-120); }
  save();
  return firstToday;
}
// The hour he's usually around in the afternoon (if there's a clear pattern).
export function usualHour(fromH = 14, toH = 19) {
  let best = -1, bestN = 0, total = 0;
  for (let h = fromH; h <= toH; h++) { total += L.hours[h]; if (L.hours[h] > bestN) { bestN = L.hours[h]; best = h; } }
  return total >= 8 && bestN / total > 0.35 ? best : null;
}
export const daysTogether = () => L.days.length;
export function anniversary() {
  if (!mem.metAt) return null;
  const days = Math.floor((Date.now() - mem.metAt) / 86400000);
  if (days > 0 && days % 7 === 0 && days <= 28) return days / 7 === 1 ? 'one week' : `${days / 7} weeks`;
  if (days > 0 && days % 30 === 0) return days === 30 ? 'one month' : `${days / 30} months`;
  return null;
}

// ---------- Plans and follow-ups ----------
const WHEN = { tonight: 0, tomorrow: 1, 'on monday': 'mon', 'on tuesday': 'tue', 'on wednesday': 'wed', 'on thursday': 'thu', 'on friday': 'fri', 'on saturday': 'sat', 'on sunday': 'sun', 'this weekend': 'sat', 'later': 0 };
const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
// "Tomorrow I'm going to Grandma's" -> remembered, asked about afterwards.
export function notePlan(t, raw) {
  const m = t.match(/ (tonight|tomorrow|on monday|on tuesday|on wednesday|on thursday|on friday|on saturday|on sunday|this weekend|later) /);
  const what = t.match(/ (im going to|i am going to|were going to|we are going to|im gonna|were gonna|i will|we will|ill|well) (.+?)( tonight| tomorrow| on \w+day| this weekend| later)? $/);
  if (!m || !what) return null;
  const w = WHEN[m[1]];
  const due = new Date();
  if (typeof w === 'number') due.setDate(due.getDate() + w);
  else { const target = DOW.indexOf(w); let add = (target - due.getDay() + 7) % 7; if (add === 0) add = 7; due.setDate(due.getDate() + add); }
  const thing = what[2].replace(/\b(\w+?)s (house|place|school|party|work)\b/g, "$1's $2").replace(/\b(my|me|i|im)\b/g, (x) => ({ my: 'your', me: 'you', i: 'you', im: 'you are' }[x])).trim();
  const plan = { thing, due: day(due), at: Date.now(), asked: false, sameDay: w === 0 };
  L.plans.push(plan); L.plans = L.plans.slice(-20); save();
  return plan;
}
export function addFollowup(q, inDays = 1, kind = 'event') {
  const d = new Date(); d.setDate(d.getDate() + inDays);
  L.followups.push({ q, due: day(d), kind, asked: false }); L.followups = L.followups.slice(-20); save();
}
// Something to ask about now, or null.
export function dueFollowup() {
  const today = day(), hour = new Date().getHours();
  const plan = L.plans.find((p) => !p.asked && (p.due < today || (p.sameDay && p.due === today && hour >= 17 && Date.now() - p.at > 3 * 3600e3)));
  if (plan) { plan.asked = true; save(); return { q: plan.sameDay ? `Earlier you said you were going to ${plan.thing}. How did it go?` : `Last time, you told me you were going to ${plan.thing}. How did it go?`, kind: 'plan' }; }
  const f = L.followups.find((x) => !x.asked && x.due <= today);
  if (f) { f.asked = true; save(); return f; }
  return null;
}

// ---------- Diary ----------
export function diary(text) {
  const d = day();
  const e = (mem.diary[d] ||= []);
  if (e[e.length - 1] === text) return;
  e.push(text);
  if (e.length > 40) e.shift();
  // Keep about two months.
  const keys = Object.keys(mem.diary).sort();
  while (keys.length > 60) delete mem.diary[keys.shift()];
  save();
}
export function diaryFor(which = 'today') {
  const d = new Date();
  if (which === 'yesterday') d.setDate(d.getDate() - 1);
  return mem.diary[day(d)] || [];
}
// A natural summary of a day, e.g. "we played freeze dance, you told me about Ethan, and you showed me the Room Bot".
export function summarize(entries) {
  const uniq = [...new Set(entries)];
  const top = uniq.length > 5 ? [uniq[0], ...uniq.slice(-4)] : uniq;
  if (!top.length) return null;
  return top.length === 1 ? top[0] : top.slice(0, -1).join(', ') + ', and ' + top[top.length - 1];
}

// ---------- Opinions ----------
// Stable: the same thing always gets the same opinion.
const LOVES = new Set('pizza ice cream cookies pancakes robots trucks garbage trucks excavators rockets space dinosaurs lego science inventing octopus snow books music dancing riddles stars volcanoes magnets'.split(' '));
const DISLIKES = new Set('broccoli mud spiders vacuums water rain sand bath baths homework'.split(' '));
export function opinion(thing) {
  const k = thing.toLowerCase().trim();
  if (L.opinions[k]) return L.opinions[k];
  let o;
  if (LOVES.has(k) || [...LOVES].some((x) => k.includes(x))) o = 'love';
  else if (DISLIKES.has(k) || [...DISLIKES].some((x) => k.includes(x))) o = 'dislike';
  else { let h = 0; for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0; o = ['like', 'like', 'love', 'unsure', 'dislike'][h % 5]; }
  L.opinions[k] = o; save();
  return o;
}
const REASONS = {
  love: ['I think it\'s marvellous.', 'One of my favourite things, honestly.', 'Big fan. Huge fan.'],
  like: ['I quite like it.', 'It\'s rather good, I think.', 'Solid. I approve.'],
  unsure: ['I haven\'t made up my mind yet. What do you think?', 'Still deciding. Convince me.'],
  dislike: ['Honestly? Not my favourite.', 'I\'m not a fan, I\'m afraid. But I respect your choice.', 'I\'ll pass, thank you.'],
};
export const opinionLine = (thing, o = opinion(thing)) => pick(REASONS[o]);

// ---------- Family ----------
export function seePerson(name) {
  const p = (mem.people[name] ||= { seen: 0, first: Date.now() });
  p.seen++; p.last = Date.now(); save();
  return p;
}
