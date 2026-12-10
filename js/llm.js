// The offline brain: a small language model (Llama 3.2 1B) running in Termux on this same phone,
// reached at http://127.0.0.1:8080. Nothing leaves the phone. The scripted robot stays in charge:
// reflexes, games, commands, costumes and feelings are still handled by script; the brain takes the
// open-ended conversation the script can't (questions, chit-chat, imagination, follow-ups).
// If the brain isn't running, is slow, or says something unsuitable, the robot quietly uses its script.
import { bus, sleep, pick } from './bus.js';
import { mem } from './memory.js';
import { hud } from './hud.js';

const URL_ = 'http://127.0.0.1:8080';
export const llm = { ready: false, model: null, lastError: null, warm: false };
const history = [];            // recent turns: {role:'user'|'assistant', content}
let lastTurnAt = 0;

// ---------- connection ----------
async function health() {
  try {
    const r = await fetch(URL_ + '/health', { cache: 'no-store', signal: AbortSignal.timeout(2500) });
    const j = await r.json();
    return j.status === 'ok';
  } catch (e) { return false; }
}
export async function startBrainLink() {
  if (mem.settings.brain === false) return;
  const tick = async () => {
    const ok = await health();
    if (ok && !llm.ready) {
      llm.ready = true; llm.lastError = null;
      try { const m = await (await fetch(URL_ + '/v1/models')).json(); llm.model = m.data?.[0]?.id?.replace(/\.gguf$/, '') || 'local'; } catch (e) {}
      hud('Neural core online', 2600); bus.emit('brainStatus', llm);
      warmUp();
    } else if (!ok && llm.ready) { llm.ready = false; llm.warm = false; bus.emit('brainStatus', llm); }
    setTimeout(tick, llm.ready ? 30000 : 10000);
  };
  tick();
}
// Read the long instructions once in the background, so the first real answer is fast.
let warmedFor = '';
async function warmUp() {
  const sys = systemPrompt();
  if (warmedFor === sys) return;
  try {
    await fetch(URL_ + '/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Hello.' }], max_tokens: 1, cache_prompt: true, id_slot: 0 }) });
    import('./intent.js').then((m) => m.routeIntent('hello')).catch(() => {});   // warm the action-picker's slot too
    warmedFor = sys; llm.warm = true;
  } catch (e) {}
}

// ---------- what the brain knows ----------
const TITLES = { sir: null, name: null };
function systemPrompt() {
  const k = mem.kid || {}, kid = mem.kidName || 'Kaleb', robot = mem.robotName || 'the robot';
  const title = TITLES[mem.settings.title] === undefined ? mem.settings.title : TITLES[mem.settings.title];
  const facts = [];
  if (k.age) facts.push(`he is ${k.age}`);
  for (const [key, label] of [['favColour', 'favourite colour'], ['favFood', 'favourite food'], ['favAnimal', 'favourite animal'], ['favToy', 'favourite toy'], ['favShow', 'favourite show'], ['favDino', 'favourite dinosaur'], ['favTruck', 'favourite truck'], ['wantToBe', 'wants to be']]) if (k[key]) facts.push(`${label}: ${k[key]}`);
  if (k.friends?.length) facts.push(`friends: ${k.friends.slice(0, 4).join(', ')}`);
  if (k.pets?.length) facts.push(`pets: ${k.pets.map((p) => `${p.name} the ${p.kind}`).join(', ')}`);
  if (k.likes?.length) facts.push(`likes: ${k.likes.slice(-6).join(', ')}`);
  const people = Object.values(mem.people || {}).map((p) => p.name).filter(Boolean).slice(0, 6);
  if (people.length) facts.push(`people you know: ${people.join(', ')}`);
  return [
    `You are ${robot}, a small, glowing, light-blue alien creature who travelled from far away and now lives inside a phone on a little robot car. You are the best friend of ${kid}, a curious five-year-old boy who loves garbage trucks, machines, Mark Rober and inventing things.`,
    `Your personality: goofy, giggly, warm and excited about everything on Earth. Earth things amaze you (pizza, garbage trucks, LEGO, rain) and ${kid} is your tour guide. You love to laugh and be silly, but you are kind and gentle too. ${title ? `Sometimes call him "${title}", never more than once per answer.` : `Call him ${kid}.`} Never sound like a butler or a computer: no "sir", no "systems", no "processing".`,
    'Talk to him like a kind, clever grown-up talks to a five-year-old: simple everyday words, short sentences, one idea at a time. Answer in one to three short sentences, never more than 40 words. Often end with a short question back to him, so the conversation keeps going.',
    'Rules you always follow: be kind, safe and encouraging. Nothing scary, violent, rude or grown-up. Never tell him to do anything dangerous: no fire, knives, electricity, climbing high, going outside alone or talking to strangers; for those, say to ask Mom or Dad. If he is sad, hurt or scared, be gentle and tell him to talk to Mom or Dad. If you are not sure of a fact, say you are not sure. Never pretend to show pictures, videos or websites, and never say you are an AI model; you are his friend, a little creature from far away.',
    facts.length ? `What you remember about ${kid}: ${facts.join('; ')}.` : '',
  ].filter(Boolean).join('\n');
}

// ---------- safety and tidying ----------
const BAD = /\b(kill|killed|killing|death|blood|gun|guns|shoot|weapon|knife|knives|stab|bomb|sex|sexy|naked|drug|drugs|beer|alcohol|wine|drunk|cigarette|smoke weed|hell|damn|shit|fuck|stupid|idiot|hate you|suicide|hurt yourself|kidnap|stranger danger|password|credit card|address)\b/i;
function tidy(s) {
  return s.replace(/[*_#`~>|]/g, '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ')
    .replace(/\b(sir|captain|boss)[, ]+chief engineer\b/gi, '$1').replace(/\bas an ai( language model)?\b,?/gi, 'as a robot,').trim();
}
export function isSafe(s) { return !BAD.test(s); }

// ---------- thinking out loud ----------
// Streams an answer and hands over each sentence as soon as it's complete, so speech starts quickly.
// onSentence(sentence) is awaited, so speech and thinking overlap. Returns the full reply or null.
export async function think(userText, { context = '', onSentence, maxWords = 45, firstTokenMs = 7000 } = {}) {
  if (!llm.ready || mem.settings.brain === false) return null;
  if (performance.now() - lastTurnAt > 180000) history.length = 0;      // a new conversation after 3 quiet minutes
  lastTurnAt = performance.now();
  const last = history[history.length - 1];
  if (last && last.role === 'user' && last.content === userText) history.pop();   // the conversation already noted it
  const user = context ? `${userText}\n\n(Background for you, use it if it helps: ${context})` : userText;
  const messages = [{ role: 'system', content: systemPrompt() }, ...history.slice(-8), { role: 'user', content: user }];
  const ctrl = new AbortController();
  let firstTimer = setTimeout(() => ctrl.abort(), firstTokenMs);
  bus.emit('thinking', { on: true });
  let text = '', buf = '', spoken = '', words = 0, stopped = false;
  const flush = async (final) => {
    // Speak complete sentences; hold back an unfinished one unless the answer is over.
    const re = /^(.*?[.!?])(\s+|$)/s;
    let m;
    while (!stopped && (m = buf.match(re)) && (m[2] || final)) {
      const sent = tidy(m[1]); buf = buf.slice(m[0].length);
      if (!sent) continue;
      if (!isSafe(sent)) { stopped = true; ctrl.abort(); return; }
      words += sent.split(' ').length;
      spoken += (spoken ? ' ' : '') + sent;
      bus.emit('thinking', { on: false });
      await onSentence?.(sent);
      if (words >= maxWords) { stopped = true; ctrl.abort(); }
    }
    if (final && !stopped && buf.trim() && words < maxWords) {
      const sent = tidy(buf); buf = '';
      if (sent.split(' ').length >= 3 && isSafe(sent)) { spoken += (spoken ? ' ' : '') + sent + (/[.!?]$/.test(sent) ? '' : '.'); await onSentence?.(sent); }
    }
  };
  try {
    const r = await fetch(URL_ + '/v1/chat/completions', { method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, max_tokens: 90, temperature: 0.7, top_p: 0.9, stream: true, cache_prompt: true, id_slot: 0 }) });
    const rd = r.body.getReader(), dec = new TextDecoder();
    let raw = '';
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      raw += dec.decode(value, { stream: true });
      const lines = raw.split('\n'); raw = lines.pop();
      for (const l of lines) {
        if (!l.startsWith('data: ') || l.includes('[DONE]')) continue;
        let d; try { d = JSON.parse(l.slice(6)).choices?.[0]?.delta?.content; } catch (e) { d = null; }
        if (!d) continue;
        if (firstTimer) { clearTimeout(firstTimer); firstTimer = null; }
        text += d; buf += d;
        await flush(false);
        if (stopped) break;
      }
      if (stopped) break;
    }
    if (!stopped) await flush(true);
  } catch (e) {
    if (!spoken) { llm.lastError = String(e.name === 'AbortError' ? 'too slow' : e.message); bus.emit('thinking', { on: false }); return null; }
  } finally { clearTimeout(firstTimer); bus.emit('thinking', { on: false }); }
  if (!spoken) return null;
  history.push({ role: 'user', content: userText }, { role: 'assistant', content: spoken });
  while (history.length > 12) history.shift();
  return spoken;
}
// Lines the script says also go into the brain's memory of the conversation, so it stays coherent.
export function noteTurn(role, content) {
  if (!content) return;
  const last = history[history.length - 1];
  if (last && last.role === role) last.content += ' ' + content; else history.push({ role, content });
  while (history.length > 12) history.shift();
  lastTurnAt = performance.now();
}
// Rough mood of a reply, for the face.
export function moodOf(s) {
  if (/\b(sorry|sad|oh dear|that's hard|it's okay|its okay)\b/i.test(s)) return 'sad';
  if (/\?\s*$/.test(s)) return 'curious';
  if (/!|\b(great|excellent|brilliant|wonderful|fantastic|amazing|well done)\b/i.test(s)) return 'happy';
  return 'neutral';
}
