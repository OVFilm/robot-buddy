// Holograms in conversation: "show me a crane", "build a T-rex with laser launchers and a hamburger",
// "make it fly", "test the lasers", "put the lasers on its head", "make it red", "save it", "show me Mark 3".
import { compile, frame, assemble, mul, T as Tm, RY, RZ, RX } from './holo.js';
import { MODELS, PARTS, ALL_MODEL_WORDS, ALL_PART_WORDS } from './holo-models.js';
import { loadIcons, findIcon, iconModel, iconCategory } from './holo-icons.js';
import { mem, save } from './memory.js';
import { vision } from './vision.js';
import { hud } from './hud.js';
import { pick, sleep } from './bus.js';
import { COLOURS } from './customize.js';

let face = null, cur = null, hideTimer = null, lastT = 0, lastIllustrate = 0;
const act = { name: 'idle', t0: 0, global: null };
export function initHolo(f) { face = f; if (!mem.holo) mem.holo = { designs: [] }; }
export const holoUp = () => !!cur;
export const currentHolo = () => cur;

// ---------- showing ----------
function globalFor(a) {
  return (t) => {
    const k = t - a.t0;
    if (a.name === 'fly') return mul(Tm(0, 0.12 + Math.sin(k * 2) * 0.1, 0), RZ(0.12 + Math.sin(k * 1.3) * 0.08));
    if (a.name === 'launch') { const up = (k % 6) / 6; return Tm(0, -0.4 + up * 1.2, 0); }
    if (a.name === 'spin') return RY(k * 5);
    if (a.name === 'drive') return Tm(Math.sin(k * 1.5) * 0.12, Math.abs(Math.sin(k * 9)) * 0.015, 0);
    if (a.name === 'dance') return mul(RZ(Math.sin(k * 6) * 0.18), Tm(0, Math.abs(Math.sin(k * 6)) * 0.08, 0));
    return null;
  };
}
export function show(spec, { seconds = 16, action } = {}) {
  const def = build(spec);
  if (!def) return false;
  const c = compile(def, 1900);
  cur = { spec, def, c, at: performance.now() };
  act.name = action || def.idleAct || 'idle'; act.t0 = 0; act.global = globalFor(act);
  const view = def.view || {};
  face.setHolo({ tick: (t, out) => {
    lastT = t;
    const vx = vision.face ? vision.face.x : 0, vy = vision.face ? vision.face.y : 0;
    const yaw = (view.yaw ?? 0.45) + Math.sin(t * 0.22) * 0.5 + vx * 0.4, pitch = (view.pitch ?? 0.2) + vy * 0.2;
    return frame(c, t, act, { yaw, pitch, scale: cur?.spec?.scale || 1 }, out);
  } });
  keep(seconds);
  return true;
}
export function keep(seconds = 16) { clearTimeout(hideTimer); hideTimer = setTimeout(hide, seconds * 1000); }
export function hide() { clearTimeout(hideTimer); cur = null; face?.setHolo(null); }
export function doAction(name, seconds = 6) {
  if (!cur) return false;
  cur.at = performance.now();
  act.name = name; act.t0 = lastT; act.global = globalFor(act);
  keep(Math.max(seconds + 4, 10));
  setTimeout(() => { if (act.name === name && cur) { act.name = cur.def.idleAct || 'idle'; act.t0 = lastT; act.global = globalFor(act); } }, seconds * 1000);
  return true;
}

// ---------- building a model from a spec ----------
// spec: { base: {kind, id}, atts: [{kind, id, slot, pair, colour}], colour }
function defFor(ref, colour) {
  if (ref.kind === 'model') return MODELS[ref.id];
  if (ref.kind === 'part') { const p = PARTS[ref.id]; return { id: p.id, name: p.name, parts: p.parts, fx: p.fx, slots: {} }; }
  if (ref.kind === 'icon') return iconModel(ref.id, colour);
  return null;
}
function build(spec) {
  const baseDef = defFor(spec.base, spec.colour && COLOURS[spec.colour]);
  if (!baseDef) return null;
  if (!spec.atts?.length) return spec.colour ? { ...baseDef, parts: baseDef.parts.map((p) => ({ ...p, color: COLOURS[spec.colour] })) } : baseDef;
  const atts = spec.atts.map((a) => {
    const def = a.kind === 'part' ? PARTS[a.id] : (() => { const m = defFor(a); return { ...m, slot: a.slot, size: 0.38 }; })();
    return { def, slot: a.slot, pair: a.pair, colour: a.colour && COLOURS[a.colour] };
  }).filter((a) => a.def);
  const out = assemble(baseDef, atts, spec.colour && COLOURS[spec.colour]);
  return { ...out, idleAct: baseDef.idleAct, view: baseDef.view, labels: baseDef.labels };
}

// ---------- understanding what he asked for ----------
const longest = (list, text) => { let best = null, len = 0; for (const [w, id] of list) if (w.length > len && (' ' + text + ' ').includes(' ' + w + ' ')) { best = id; len = w.length; } return best; };
const SLOT_WORDS = [[/\bon top of it\b|\bon it\b|\bon its top\b/, 'top'], [/\bon (its|his|her|the) head\b|\bon top of (its|the) head\b/, 'head'], [/\bon (its|his|her|the) back\b/, 'back'], [/\bon (the )?top\b/, 'top'], [/\bin (its|his|her|the) mouth\b/, 'mouth'], [/\bin (its|his|her|the) hands?\b|\bholding\b/, 'hand'], [/\bon (the|its) front\b|\bin front\b/, 'front'], [/\bon (the|its|both) sides\b|\bon (its|his|her) shoulders\b/, 'shoulders'], [/\bunderneath\b|\bon the bottom\b/, 'bottom']];
const colourOf = (t) => Object.keys(COLOURS).sort((a, b) => b.length - a.length).find((c) => c !== 'rainbow' && (' ' + t + ' ').includes(' ' + c + ' ')) || null;
async function resolve(phrase, asBase) {
  const p = phrase.replace(/\b(on|in) (its|his|her|the|both) \w+\b|\bon top of it\b|\b(on|in|inside|for|next to|beside) it\b|\bholding\b|\bon top\b|\bunderneath\b|^(a|an|the|some|one|two|big|little|tiny|giant)\s+/g, ' ').replace(/\s+/g, ' ').trim();
  const col = colourOf(p), clean = col ? p.replace(new RegExp('\\b' + col + '\\b'), ' ').replace(/\s+/g, ' ').trim() : p;
  const m = longest(ALL_MODEL_WORDS, clean), pt = longest(ALL_PART_WORDS, clean);
  const plural = /s$/.test(clean.split(' ').pop() || '') && !/(ss|us)$/.test(clean);
  if (asBase && m) return { kind: 'model', id: m, colour: col };
  if (!asBase && pt) return { kind: 'part', id: pt, colour: col, plural };
  if (m) return { kind: 'model', id: m, colour: col };
  if (pt) return { kind: 'part', id: pt, colour: col, plural };
  if (await loadIcons()) { const ic = findIcon(clean); if (ic) return { kind: 'icon', id: ic, colour: col, plural }; }
  return { kind: 'unknown', word: clean.replace(/^(a|an|the|some)\s+/, ''), colour: col };
}
const slotFor = (ph) => (SLOT_WORDS.find(([re]) => re.test(ph)) || [])[1] || null;
export async function parseDesign(text) {
  const chunks = text.split(/\s+(?:with|and|that has|that have|plus|wearing|carrying|also)\s+|,\s*/).map((s) => s.trim()).filter(Boolean);
  if (!chunks.length) return null;
  const base = await resolve(chunks[0], true);
  const holding = /\bholding\b/.test(chunks[0]) ? chunks[0].split(/\bholding\b/)[1] : null;
  const rest = holding ? [holding, ...chunks.slice(1)] : chunks.slice(1);
  if (holding) base.word = chunks[0].split(/\bholding\b/)[0].trim();
  const atts = [], unknown = [];
  for (const ch of rest) {
    const r = await resolve(ch, false);
    if (r.kind === 'unknown') { unknown.push(r.word); continue; }
    if (r.kind === 'model') { r.kind = 'icon-model'; }
    let slot = slotFor(ch) || (holding && ch === holding ? 'hand' : null);
    if (!slot && r.kind === 'icon' && iconCategory(r.id) === 'Food') slot = 'mouth';
    atts.push({ kind: r.kind === 'icon-model' ? 'model' : r.kind, id: r.id, slot, pair: r.kind === 'part' ? (r.plural ? true : /^(a|an|one) /.test(ch) ? false : undefined) : false, colour: r.colour });
  }
  return { base, atts, unknown, colour: base.colour };
}

// ---------- how Jarvis describes a design ----------
function nameOf(ref) { if (ref.kind === 'model') return MODELS[ref.id].name; if (ref.kind === 'part') return PARTS[ref.id].name; return ref.id.replace(/-/g, ' '); }
const art = (w) => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
export function describe(spec) {
  const bits = [], extra = [];
  for (const a of spec.atts || []) {
    if (a.kind === 'part') { const p = PARTS[a.id], pair = a.pair ?? p.pair; bits.push(pair ? `${/laser|booster|claw|drill|magnet/.test(a.id) ? 'twin' : 'a pair of'} ${p.plural}` : art(p.name)); }
    else if (a.kind === 'icon' && iconCategory(a.id) === 'Food' && a.slot === 'mouth') extra.push('And lunch.');
    else bits.push(art(nameOf(a)));
  }
  const col = spec.colour ? spec.colour + ' ' : '';
  let s = `One ${col}${nameOf(spec.base)}`;
  const onTop = (spec.atts || []).every((a) => a.slot === 'top');
  if (bits.length) s += onTop ? ` with ${bits.join(' and ')} on top` : `, ${bits.some((b) => /laser|blaster|magnet|drill/.test(b)) ? 'armed with' : 'fitted with'} ${bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1] : bits[0]}`;
  return s + '.' + (extra.length ? ' ' + extra[0] : '');
}
export function testOffer(spec) {
  const ids = (spec.atts || []).map((a) => a.id);
  if (ids.includes('laser')) return { q: 'Want me to test the lasers?', action: 'fire' };
  if (ids.some((i) => ['booster', 'wings', 'propeller', 'jetpack'].includes(i))) return { q: 'Want me to run a flight test?', action: 'fly' };
  if (ids.includes('wheels')) return { q: 'Want me to take it for a test drive?', action: 'drive' };
  if (spec.base.kind === 'model' && spec.base.id === 'trex') return { q: 'Want me to make it roar?', action: 'roar' };
  return { q: 'Want to add anything else?', action: null };
}
export function saveDesign(spec) {
  const mark = (mem.holo.designs.at(-1)?.mark || 1) + 1;
  mem.holo.designs.push({ mark, spec, desc: describe(spec), at: Date.now() });
  if (mem.holo.designs.length > 60) mem.holo.designs.shift();
  save();
  return mark;
}
export const designs = () => mem.holo?.designs || [];
export function maybeIllustrate(text) {
  if ((cur && performance.now() - cur.at < 15000) || mem.settings.holograms === false || performance.now() - lastIllustrate < 30000) return false;
  const low = text.toLowerCase().replace(/[^a-z ]/g, ' '), both = low + ' . ' + low.split(/\s+/).map((w) => w.replace(/(es|s)$/, (m) => (/(sh|ch|x)es$/.test(w) ? '' : m === 'es' ? 'e' : ''))).join(' ');
  const id = longest(ALL_MODEL_WORDS.filter(([w]) => !['you', 'yourself', 'robot', 'space', 'sun'].includes(w)), both);
  if (!id) return false;
  lastIllustrate = performance.now();
  hud(`Hologram: ${MODELS[id].title || MODELS[id].name}`, 2500);
  return show({ base: { kind: 'model', id }, atts: [] }, { seconds: 14 });
}

// ---------- conversation ----------
const ACTIONS = [[/\b(fly|flight|take off|lift off)\b/, 'fly'], [/\b(launch|blast off)\b/, 'launch'], [/\b(spin|twirl|turn around)\b/, 'spin'], [/\b(roar)\b/, 'roar'], [/\b(stomp|walk|march)\b/, 'stomp'], [/\b(drive|go|zoom)\b/, 'drive'], [/\b(dance)\b/, 'dance'], [/\b(fire|shoot|zap|test the lasers|lasers)\b/, 'fire']];
const NOT_THINGS = / (something|anything|stuff|together|a joke|jokes|a story|a song|a sound|a noise|noise|noises|me laugh|me happy|me smile|a wish|a mess|a face|faces|friends|a friend|a trick|tricks|a dance|sense|a plan|a deal|a mistake|a choice|a promise|breakfast|dinner|lunch|my bed|the bed|a fort) /;
export function detectHolo(t) {
  if (NOT_THINGS.test(t) && / (build|invent|design|create|make|draw|show me) /.test(t) && !/ (with|hologram) /.test(t)) return null;
  if (/ (show me|let me see|can i see|can you show me|i want to see|hologram of|display) (my )?(inventions|designs|creations) /.test(t) || / what have (we|i) (built|invented|designed) /.test(t)) return 'list';
  if (/ (show me|bring up|load|open) (mark|mk) [a-z0-9]+ /.test(t)) return 'recall';
  if (cur && / (put it away|close (the )?hologram|hide (it|the hologram)|that's enough|stop the hologram|turn it off|go away hologram|clear (the )?hologram) /.test(t)) return 'hide';
  if (cur && / (save it|save that|keep it|save this|add it to my inventions) /.test(t)) return 'save';
  if (cur && / (bigger|larger|huge|giant|gigantic|smaller|tiny|little|teeny) /.test(t) && / (make|it|that|so|more|even|way) /.test(t)) return 'resize';
  if (cur && / (what kind|what is that|whats that|what is it|whats it called|what s that|which one|what type) /.test(t)) return 'whatIs';
  if (cur && / (make it|let it|can it|watch it|have it) /.test(t) && ACTIONS.some(([re]) => re.test(t))) return 'action';
  if (cur && / (test|fire|shoot) (the )?(lasers|laser|it) /.test(t)) return 'action';
  if (cur && / (make it|turn it|paint it|colou?r it) [a-z ]+ /.test(t) && colourOf(t)) return 'recolour';
  if (cur && / (add|give it|put|stick|attach) /.test(t)) return 'add';
  if (cur && / (take off|remove|get rid of) the /.test(t)) return 'remove';
  if (/ (show me|let me see|can i see|can you show me|hologram of|project) (a|an|the|some|what) /.test(t) || / what does (a|an|the) [a-z ]+ look like /.test(t)) return 'show';
  if (/ (build|invent|design|create|construct|make me|make a|make an|draw) (me )?(a|an|the|some|my)? ?[a-z]/.test(t) && !/ make (your|my|the) (eyes|face|colour|color|hat) /.test(t) && !/ (make|build|draw|design) (it|that|this|them) /.test(t)) return 'build';
  return null;
}
// Returns undefined (not mine) or the chat's "expects a reply" boolean. speak/emote/ask come from chat.
export async function tryHolo(t, raw, { speak, emote, ask, SFX }) {
  const kind = detectHolo(t);
  if (!kind) return undefined;
  const lower = raw.toLowerCase().replace(/[^a-z0-9 ,'-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (kind === 'hide') { hide(); await speak(pick(['Bye bye, hologram!', 'Poof! Gone!', 'Okay!'])); return false; }
  if (kind === 'list') {
    const d = designs();
    if (!d.length) { await speak('We haven\'t designed anything yet. Try: build a garbage truck with rocket boosters.'); return false; }
    const last = d.slice(-3).map((x) => `Mark ${x.mark}, ${x.desc.replace(/^One /, 'a ').replace(/\.$/, '').split('.')[0]}`);
    show(d.at(-1).spec, { seconds: 14 });
    await speak(`We've built ${d.length} design${d.length > 1 ? 's' : ''}. The latest: ${last.reverse().join('. ')}. Say "show me Mark" and a number to see one.`);
    return false;
  }
  if (kind === 'recall') {
    const n = parseInt(t.match(/ (?:mark|mk) ([a-z0-9]+) /)[1].replace(/one/, '1').replace(/two/, '2').replace(/three/, '3').replace(/four/, '4').replace(/five/, '5').replace(/six/, '6').replace(/seven/, '7').replace(/eight/, '8').replace(/nine/, '9').replace(/ten/, '10'), 10);
    const d = designs().find((x) => x.mark === n);
    if (n === 1) { show({ base: { kind: 'model', id: 'robot' }, atts: [] }); await speak('Mark 1. That\'s me. Still my favourite design.'); return false; }
    if (!d) { await speak(`I don't have a Mark ${n || 'that'} in the archive.`); return false; }
    hud(`Archive: Mark ${n}`, 2500); show(d.spec, { seconds: 18 }); emote('proud', 2000);
    await speak(`Mark ${n}. ${d.desc}`); return false;
  }
  if (kind === 'resize') {
    const up = / (bigger|larger|huge|giant|gigantic) /.test(t);
    const s0 = cur.spec.scale || 1, s1 = Math.max(0.5, Math.min(1.8, s0 * (up ? 1.3 : 0.75)));
    cur.spec = { ...cur.spec, scale: s1 }; keep(16); emote(up ? 'surprised' : 'happy', 1500);
    await speak(s1 === s0 ? (up ? 'That\'s as big as it goes!' : 'That\'s as tiny as it goes!') : up ? pick(['Bigger! Whoa!', 'Super size!', 'Biiiiig.']) : pick(['Teeny tiny!', 'Shrink ray!', 'Smaller!']));
    return false;
  }
  if (kind === 'whatIs') { keep(14); await speak(`That's ${describe(cur.spec).replace(/^One /, 'a ').replace(/\.$/, '')}.`); return false; }
  if (kind === 'save') { const m = saveDesign(cur.spec); hud(`Saved: Mark ${m}`, 3000); SFX.tada(); emote('proud', 2500); await speak(`Saved to the archive as Mark ${m}.`); return false; }
  if (kind === 'action') {
    const a = (ACTIONS.find(([re]) => re.test(t)) || [])[1] || 'spin';
    if (a === 'fire' && !(cur.spec.atts || []).some((x) => x.id === 'laser')) { await speak('No lasers fitted, I\'m afraid. Say: add lasers.'); return false; }
    doAction(a, a === 'fire' ? 4 : 7); hud(`Test: ${a}`, 2500);
    await speak({ fire: pick(['Pew pew pew!', 'Lasers! Pew pew!']), fly: pick(['Whoosh! It flies!', 'Up, up and away!']), launch: 'Three. Two. One. Lift off.', spin: 'Spinning.', roar: 'Roar. Ahem. Very fierce.', stomp: 'Stomp. Stomp. Stomp.', drive: 'Test drive under way.', dance: 'Dance mode.' }[a]);
    return false;
  }
  if (kind === 'recolour') { const col = colourOf(t); cur.spec = { ...cur.spec, colour: col }; show(cur.spec, { seconds: 16 }); await speak(`${col.charAt(0).toUpperCase() + col.slice(1)}. Much better.`); return false; }
  if (kind === 'remove') {
    const w = lower.replace(/.*(take off|remove|get rid of) the /, '');
    const r = await resolve(w, false);
    const before = cur.spec.atts.length;
    cur.spec = { ...cur.spec, atts: cur.spec.atts.filter((a) => a.id !== r.id) };
    if (cur.spec.atts.length === before) { await speak('That part isn\'t fitted.'); return false; }
    show(cur.spec); await speak('Removed.'); return false;
  }
  if (kind === 'add') {
    const w = lower.replace(/.*?\b(add|give it|put|stick|attach)\b\s*/, '').replace(/\b(to it|on it|onto it)\b/, '').trim();
    const part = await parseDesign('x with ' + w);
    // "put the lasers on its head" = move what's already fitted
    const moved = part.atts.length && cur.spec.atts.find((a) => a.id === part.atts[0].id);
    if (moved && part.atts[0].slot) { moved.slot = part.atts[0].slot; show(cur.spec); await speak(`Relocated to the ${part.atts[0].slot}.`); return false; }
    if (!part.atts.length) { await speak(`I don't have blueprints for ${part.unknown[0] ? art(part.unknown[0]) : 'that'} yet. Try lasers, wings, boosters, a claw, a drill, or almost any object.`); return false; }
    cur.spec = { ...cur.spec, atts: [...cur.spec.atts, ...part.atts] };
    show(cur.spec, { seconds: 20 }); SFX.chirp?.();
    hud(`Fitting: ${part.atts.map(nameOf).join(', ')}`, 2500);
    const o = testOffer({ base: cur.spec.base, atts: part.atts });
    if (o.action) return ask(`Fitted. ${o.q}`, 'curious', { type: 'yesno', yes: async () => { doAction(o.action, 6); await speak('Watch this!'); return false; }, no: 'Okay!' });
    await speak('Fitted.'); return false;
  }
  // show / build
  const what = lower.replace(/^.*?\b(show me|let me see|can i see|can you show me|hologram of|project|build|invent|design|create|construct|make me|make|draw|what does)\b\s*(me\s+)?/, '').replace(/\s+look like.*$/, '').trim();
  hud('✨', 1200); emote('focused', 0);
  const spec = await parseDesign(what);
  if (!spec || spec.base.kind === 'unknown') {
    await speak(`Hmm, I don't know how to make ${spec?.base.word ? art(spec.base.word) : 'that'} yet! Can you show me one with my camera?`);
    return false;
  }
  if (kind === 'show' && !spec.atts.length && !spec.unknown.length) {
    show({ base: spec.base, atts: [], colour: spec.colour }, { seconds: 16 });
    const def = spec.base.kind === 'model' ? MODELS[spec.base.id] : null;
    emote('happy', 2000);
    await speak(def?.line || pick([`One ${nameOf(spec.base)}, coming up.`, `Here's ${art(nameOf(spec.base))}.`]));
    return false;
  }
  
  await sleep(500);
  show(spec, { seconds: 22 });
  SFX.tada?.(); emote('proud', 2500);
  const mark = saveDesign(spec);
  let line = `${describe(spec)} I saved it as invention number ${mark}!`;
  if (spec.unknown.length) line += ` I couldn't make the ${spec.unknown[0]} yet. Sorry!`;
  const o = testOffer(spec);
  if (o.action) return ask(`${line} ${o.q}`, 'curious', { type: 'yesno', yes: async () => { doAction(o.action, 7); await speak(pick(['Here we go!', 'Watch this!'])); return false; }, no: 'Okay! I saved it.' });
  await speak(`${line} ${o.q}`); return true;
}
