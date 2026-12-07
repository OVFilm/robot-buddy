// Curiosity: when Kaleb mentions something the robot doesn't know, it works out what kind of
// thing it is (person, animal, place, food, toy/thing, show), asks questions that fit,
// remembers the answers, and brings them up later. All rules, no AI.
import { mem, save } from './memory.js';
import { TOPICS, ANIMAL_SOUNDS } from './chat-topics.js';

if (!mem.knowledge) mem.knowledge = {};
const KB = () => mem.knowledge;

const cap = (s) => s.split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const has = (t, ...p) => p.some((x) => t.includes(' ' + x + ' '));

// Everyday words that are never "new things" worth asking about.
const COMMON = new Set(`
a about above after again all almost already also always am an and another any anybody anything are around as at away back bad be because been before behind being best better between big bit both but by came can cant come could day did didnt do does doesnt doing done dont down each else even ever every everyone everything far fast few first for from fun funny get gets getting give go goes going gone good got great had has have having he her here hers him his home how i if im in inside into is isnt it its just kind know last later left let lets like little lot lots made make many maybe me mine more most much must my myself near never new next nice no not nothing now of off oh ok okay old on once one only or other our out outside over own play played playing please pretty put really right said same saw say see she should show so some someone something sometimes soon still stuff such sure take than thank thanks that thats the their them then there these they thing things think this those through time to today together tomorrow too took try two um under up upon us use very want wanted was way we well went were what whats when where which while who why will with without wont would yeah yes yesterday yet you your yours
also amazing awesome cool really super scary silly yummy yucky happy sad mad angry tired hungry favourite favorite red blue green yellow orange purple pink black white brown grey gray gold silver
morning night afternoon evening week weekend monday tuesday wednesday thursday friday saturday sunday
mom mommy mum dad daddy brother sister baby grandma grandpa nana papa family friend friends teacher kid kids boy girl man lady people person
toy toys game games thing place food animal animals house room bed car truck school park store
eat ate eating drink run ran jump jumped walk walked watch watched look looked find found build built make made draw drew read write sing sang dance danced swim swam ride rode sleep slept wake woke help helped fall fell break broke throw threw catch caught hit win won lose lost buy bought give gave keep kept bring brought
tell told talk talked call called named name hear heard feel felt love loved hate want need open close start stop turn wait hold bye hello hi hey robot beep boop
`.split(/\s+/).filter(Boolean));

const NUMBERS = new Set('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty hundred thousand million plus minus times'.split(' '));
const PROPER = new Set('mark rober crunchlabs canada ontario renfrew ottawa halloween easter christmas santa minecraft lego youtube google'.split(' '));
let extra = new Set();
export function setExtraKnown(words) { extra = new Set(words.filter(Boolean).map((w) => String(w).toLowerCase())); }
function knownElsewhere(w) {
  if (COMMON.has(w) || NUMBERS.has(w) || PROPER.has(w) || extra.has(w) || w.length < 3) return true;
  if (/^\d+$/.test(w)) return true;
  for (const tp of Object.values(TOPICS)) if (tp.words.includes(w)) return true;
  if (w in ANIMAL_SOUNDS) return true;
  return false;
}

// ---------- Kinds and their questions ----------
const COLOURS = ['red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'black', 'white', 'brown', 'grey', 'gray', 'gold', 'silver', 'rainbow'];
const FILLER = /^(it|its|is|he|hes|she|shes|they|theyre|um|uh|well|so|like|a|an|the|my|we|i|about|its about)\s+/;
const clean = (t, n = 6) => { let x = t.trim(); for (let i = 0; i < 4; i++) x = x.replace(FILLER, ''); return x.split(' ').slice(0, n).join(' ').trim(); };
const sentence = (v) => v.charAt(0).toUpperCase() + v.slice(1);
const pickColour = (t) => { const found = t.trim().split(' ').filter((w) => COLOURS.includes(w)); return found.length ? [...new Set(found)].join(' and ') : null; };
const yesNo = (t) => (has(t, 'yes', 'yeah', 'yep', 'yup', 'uh huh', 'sure', 'so much', 'really') ? true : has(t, 'no', 'nope', 'nah', 'not') ? false : null);

export const KINDS = {
  person: {
    label: 'a person',
    intro: (W) => `${W}. A new person. I'll open a file.`,
    questions: [
      { slot: 'rel', q: (W) => `Who is ${W}? A friend, or family?`, parse: (t) => relationFrom(t) || clean(t, 4) },
      { slot: 'like', q: (W) => `What do you like to do with ${W}?`, parse: (t) => clean(t.replace(/^ ?(we|i) (like to |love to |like |love )?/, ' ')) },
      { slot: 'silly', q: (W) => `Is ${W} funny?`, parse: yesNo },
      { slot: 'age', q: (W) => `Is ${W} a kid or a grown-up?`, parse: (t) => (has(t, 'kid', 'little', 'baby', 'boy', 'girl') ? 'kid' : has(t, 'grown up', 'grownup', 'adult', 'big', 'old', 'man', 'lady') ? 'grown-up' : null) },
    ],
    replies: { rel: (W, v) => `${W}, your ${v}. Noted.`, like: (W, v) => `You ${v} together. That sounds like a good time.`, silly: (W, v) => (v ? 'Good. Every team needs someone funny.' : `A serious type, then. I can respect that.`), age: (W, v) => `A ${v}. Filed.` },
    recall: (W, f) => [f.rel && `${W} is your ${f.rel}`, f.like && `you like to ${f.like} together`, f.silly === true && `${W} is funny`].filter(Boolean),
  },
  animal: {
    label: 'an animal',
    intro: (W) => `A ${W}? That species isn't in my database. Let's fix that.`,
    questions: [
      { slot: 'sound', q: (W) => `What sound does a ${W} make?`, parse: (t) => clean(t, 4) },
      { slot: 'size', q: (W) => `Is a ${W} big or small?`, parse: (t) => (has(t, 'big', 'huge', 'giant', 'large') ? 'big' : has(t, 'small', 'tiny', 'little') ? 'small' : null) },
      { slot: 'colour', q: (W) => `What colour is a ${W}?`, parse: pickColour },
      { slot: 'home', q: (W) => `Where does a ${W} live?`, parse: (t) => clean(t.replace(/^ ?(in|on|at) /, ' ')) },
    ],
    replies: { sound: (W, v) => `${sentence(v)}. Distinctive.`, size: (W, v) => (v === 'big' ? 'Big. I\'ll keep my distance.' : `Small. Easy to overlook, then.`), colour: (W, v) => `${sentence(v)}. Noted.`, home: (W, v) => `Habitat: ${v}. Logged.` },
    recall: (W, f) => [f.size && `a ${W} is ${f.size}`, f.colour && `it's ${f.colour}`, f.sound && `it says ${f.sound}`].filter(Boolean),
  },
  pet: {
    label: 'a pet',
    intro: (W) => `${W}. An excellent name for a pet.`,
    questions: [
      { slot: 'type', q: (W) => `What kind of animal is ${W}?`, parse: (t) => clean(t, 3) },
      { slot: 'size', q: (W) => `Is ${W} big or small?`, parse: (t) => (has(t, 'big', 'huge', 'giant', 'large') ? 'big' : has(t, 'small', 'tiny', 'little') ? 'small' : null) },
      { slot: 'likes', q: (W) => `What does ${W} like to do?`, parse: (t) => clean(t.replace(/^ ?(he|she|it) (likes to|likes|loves) /, ' ')) },
      { slot: 'colour', q: (W) => `What colour is ${W}?`, parse: pickColour },
    ],
    replies: { type: (W, v) => `${W} the ${v}. Lovely.`, size: (W, v) => (v === 'big' ? 'A big one. Possibly bigger than me.' : 'Small and, I imagine, very cute.'), likes: (W, v) => `${W} likes to ${v}. I'd like to see that.`, colour: (W, v) => `${sentence(v)}. I can picture it.` },
    recall: (W, f) => [f.type && `${W} is a ${f.type}`, f.size && `${W} is ${f.size}`, f.likes && `${W} likes to ${f.likes}`].filter(Boolean),
  },
  place: {
    label: 'a place',
    intro: (W) => `${W}. A location. Adding it to my map.`,
    questions: [
      { slot: 'do', q: (W) => `What do you do at ${W}?`, parse: (t) => clean(t.replace(/^ ?(we|i) /, ' ')) },
      { slot: 'with', q: (W) => `Who do you go to ${W} with?`, parse: (t) => clean(t.replace(/^ ?(with|my) /, ' '), 4) },
      { slot: 'like', q: (W) => `Do you like going to ${W}?`, parse: yesNo },
    ],
    replies: { do: (W, v) => `You ${v} at ${W}. Sounds worthwhile.`, with: (W, v) => `With ${v}. Good company.`, like: (W, v) => (v ? 'Perhaps I can come along one day.' : 'Not a favourite, then. Understood.') },
    recall: (W, f) => [f.do && `you ${f.do} there`, f.with && `you go with ${f.with}`, f.like === true && `you love going there`].filter(Boolean),
  },
  food: {
    label: 'a food',
    intro: (W) => `${W}? A food I've not heard of. Tell me more.`,
    questions: [
      { slot: 'taste', q: (W) => `Is ${W} delicious, or dreadful?`, parse: (t) => (has(t, 'yummy', 'good', 'delicious', 'tasty', 'yum') ? 'delicious' : has(t, 'yucky', 'gross', 'bad', 'yuck', 'dreadful') ? 'dreadful' : null) },
      { slot: 'colour', q: (W) => `What colour is ${W}?`, parse: pickColour },
      { slot: 'when', q: (W) => `When do you eat ${W}?`, parse: (t) => clean(t.replace(/^ ?(at|for|on) /, ' '), 4) },
    ],
    replies: { taste: (W, v) => (v === 'delicious' ? 'Delicious. Noted with some envy.' : `Dreadful. I'll make a note to never recommend ${W}.`), colour: (W, v) => `${sentence(v)}. Noted.`, when: (W, v) => `${sentence(v)}. Got it.` },
    recall: (W, f) => [f.taste && `${W} is ${f.taste}`, f.colour && `it's ${f.colour}`, f.when && `you eat it ${f.when}`].filter(Boolean),
  },
  thing: {
    label: 'a thing',
    intro: (W) => `${W}? I don't have specifications for that. Brief me.`,
    questions: [
      { slot: 'does', q: (W) => `What does ${W} do?`, parse: (t) => clean(t.replace(/^ ?(it|you) /, ' ')) },
      { slot: 'colour', q: (W) => `What colour is it?`, parse: pickColour },
      { slot: 'fav', q: (W) => `Is ${W} one of your favourites?`, parse: yesNo },
    ],
    replies: { does: (W, v) => `It ${v}. Clever design.`, colour: (W, v) => `${sentence(v)}. Noted.`, fav: (W, v) => (v ? 'Then it\'s a high-priority item. Noted.' : 'Understood.') },
    recall: (W, f) => [f.does && `it ${f.does}`, f.colour && `it's ${f.colour}`, f.fav === true && `it's one of your favourites`].filter(Boolean),
  },
  show: {
    label: 'a show',
    intro: (W) => `${W}. A show, I take it. Give me the summary.`,
    questions: [
      { slot: 'about', q: (W) => `What happens in ${W}?`, parse: (t) => clean(t, 8) },
      { slot: 'char', q: (W) => `Who's your favourite in ${W}?`, parse: (t) => clean(t.replace(/^ ?(my favourite is|my favorite is|i like) /, ' '), 3) },
      { slot: 'funny', q: (W) => `Is ${W} funny?`, parse: yesNo },
    ],
    replies: { about: (W, v) => `${sentence(v)}. Sounds gripping.`, char: (W, v) => `${cap(v)}. A strong choice.`, funny: (W, v) => (v ? 'Good. Comedy is underrated.' : 'A serious one, then. Dramatic.') },
    recall: (W, f) => [f.about && `in it, ${f.about}`, f.char && `your favourite is ${f.char}`].filter(Boolean),
  },
};

const RELATIONS = ['best friend', 'friend', 'cousin', 'brother', 'sister', 'grandma', 'grandpa', 'nana', 'papa', 'auntie', 'aunt', 'uncle', 'teacher', 'neighbour', 'neighbor', 'mom', 'dad', 'baby'];
function relationFrom(t) { return RELATIONS.find((r) => has(t, r)) || (has(t, 'family') ? 'family' : null); }

// What kind of thing is it, from his answer to "is it a person, animal, place, food or thing?"
export function kindFromAnswer(t) {
  if (has(t, 'person', 'friend', 'kid', 'boy', 'girl', 'man', 'lady', 'teacher', 'people', 'cousin', 'grandma', 'grandpa', 'brother', 'sister', 'family', 'human')) return 'person';
  if (has(t, 'animal', 'pet', 'creature', 'bug', 'bird', 'fish', 'dog', 'cat', 'dinosaur')) return 'animal';
  if (has(t, 'place', 'house', 'store', 'shop', 'park', 'school', 'building', 'town', 'city', 'restaurant')) return 'place';
  if (has(t, 'food', 'snack', 'eat', 'candy', 'drink', 'treat', 'yummy')) return 'food';
  if (has(t, 'show', 'movie', 'cartoon', 'tv', 'video', 'youtube')) return 'show';
  if (has(t, 'thing', 'toy', 'game', 'machine', 'truck', 'car', 'lego', 'robot', 'stuff', 'tool')) return 'thing';
  return null;
}

// ---------- Spotting new things in what he says ----------
// Returns { word, display, kind?, rel? } for something new, or null.
export function findUnknown(raw, t) {
  const kb = KB();
  const isNew = (w) => w && !knownElsewhere(w) && !(kb[w] && kb[w].kind);
  // 1) Context tells us the kind (no need to ask).
  const rules = [
    [/ (puppy|dog|doggy|cat|kitty|kitten|bunny|rabbit|horse|pony|bird|fish|hamster|pig|turtle|lizard|snake|dragon|dinosaur|bear) (called|named) (\w+) /, 'pet', 3, 0],
    [/ (friend|boy|girl|kid|man|lady|teacher|baby) (called|named) (\w+) /, 'person', 3, 0],
    [/ my (best friend|friend|cousin|teacher|neighbou?r|grandma|grandpa|nana|papa|auntie|aunt|uncle) (\w+) /, 'person', 2, 1],
    [/ (\w+) is my (best friend|friend|cousin|teacher|neighbou?r) /, 'person', 1, 2],
    [/ (played|play|playing) with (\w+) /, 'person', 2, 0],
    [/ (went to|go to|going to|been to|at) (\w+?)s? (house|place) /, 'person', 2, 0],
    [/ (went to|go to|going to|been to) (the )?(\w+) /, 'place', 3, 0],
    [/ (ate|eat|eating|had|have) (a |an |some |the )?(\w+) (for )?(breakfast|lunch|dinner|snack) /, 'food', 3, 0],
    [/ (ate|eat|eating|tasted|drink|drank) (a |an |some |the )?(\w+) /, 'food', 3, 0],
    [/ (watched|watch|watching) (\w+) /, 'show', 2, 0],
    [/ my (pet|dog|cat|fish|hamster|bunny) (\w+) /, 'animal', 2, 0],
    [/ (got|have|built|made|found|play with my|played with my) (a |an |my |the |new )?(new )?(\w+) /, 'thing', 4, 0],
  ];
  for (const [re, kind, wi, ri] of rules) {
    const m = t.match(re);
    if (m && isNew(m[wi])) return { word: m[wi], display: display(raw, m[wi]), kind, rel: ri ? m[ri] : null, sure: true };
  }
  // 2) A name (speech-to-text capitalises names) that isn't the first word.
  const words = raw.trim().split(/\s+/);
  for (let i = 1; i < words.length; i++) {
    const w = words[i].replace(/[^A-Za-z']/g, '');
    if (/^[A-Z][a-z]+$/.test(w) && w !== 'I' && isNew(w.toLowerCase())) return { word: w.toLowerCase(), display: w, sure: true };
  }
  // 3) "a/the/my <new word>"
  const m = t.match(/ (a|an|the|my|some) (\w+) /);
  if (m && isNew(m[2])) return { word: m[2], display: display(raw, m[2]) };
  return null;
}
// Put back capital letters on names he said ("buy food with darby" -> "buy food with Darby").
function recase(v, raw) {
  const caps = new Set(raw.trim().split(/\s+/).slice(1).map((w) => w.replace(/[^A-Za-z]/g, '')).filter((w) => /^[A-Z][a-z]+$/.test(w)).map((w) => w.toLowerCase()));
  return v.split(' ').map((w) => (caps.has(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ');
}
function display(raw, w) {
  const m = raw.match(new RegExp(`\\b(${w})\\b`, 'i'));
  return m && /^[A-Z]/.test(m[1]) ? m[1] : cap(w);
}

// "a zorg is an animal" / "Max is a person"
export function taughtKind(t) {
  const m = t.match(/ (a |an |the )?(\w+) (is|are) (a |an )?(person|animal|place|food|thing|toy|game|show|movie|cartoon|snack|pet|friend) /);
  if (!m || COMMON.has(m[2])) return null;
  return { word: m[2], kind: kindFromAnswer(` ${m[5]} `) };
}

// Something he mentioned that the robot has learned before.
export function findKnown(t) {
  const kb = KB();
  for (const w of Object.keys(kb)) if (has(t, w)) return kb[w];
  return null;
}

// "what is a X" / "who is X" / "do you know X"
export function askedAbout(t) {
  const m = t.match(/ (what is|whats|who is|whos|do you know|do you remember|remember) (a |an |the |my )?(\w+) /);
  if (!m) return null;
  const w = m[3];
  if (COMMON.has(w)) return null;
  return w;
}

// ---------- Storing and using what it learned ----------
export function addEntry(word, displayName, kind, extra = {}) {
  const e = { word, name: displayName, kind: kind || null, facts: {}, learned: Date.now(), mentions: 1, asked: {} };
  if (extra.rel) e.facts.rel = extra.rel.replace('neighbor', 'neighbour');
  KB()[word] = e;
  save();
  return e;
}
export function setKind(e, kind) { e.kind = kind; save(); }

// The next question to ask about it (skips ones already answered or asked recently).
export function nextQuestion(e) {
  const K = KINDS[e.kind];
  if (!K) return null;
  const q = K.questions.find((x) => e.facts[x.slot] == null && !(e.asked[x.slot] > Date.now() - 3 * 86400000));
  return q ? { slot: q.slot, text: q.q(e.name) } : null;
}

// Take his answer to a question; returns what the robot says back.
export function recordAnswer(e, slot, t, raw = '') {
  const K = KINDS[e.kind];
  const q = K.questions.find((x) => x.slot === slot);
  e.asked[slot] = Date.now();
  const v = q.parse(t);
  if (v == null || v === '') { save(); return null; }
  e.facts[slot] = typeof v === 'string' ? recase(v, raw) : v;
  save();
  return K.replies[slot](e.name, e.facts[slot]);
}

// A sentence of what it knows ("Max is your friend, and you like to play tag together").
export function recall(e) {
  const K = KINDS[e.kind];
  if (!K) return null;
  const bits = K.recall(e.name, e.facts);
  if (!bits.length) return `${e.name} is ${K.label}!`;
  return bits.length === 1 ? bits[0] : bits.slice(0, -1).join(', ') + ', and ' + bits[bits.length - 1];
}

export function noteMention(e) { e.mentions = (e.mentions || 0) + 1; e.lastMention = Date.now(); save(); }

// Something it could bring up on its own: a learned thing with a question still open.
export function curiousAbout() {
  const list = Object.values(KB()).filter((e) => e.kind && nextQuestion(e));
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}
export function anyKnown() {
  const list = Object.values(KB()).filter((e) => e.kind);
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}
export function forget(word) { delete KB()[word]; save(); }
export function allKnown() { return Object.values(KB()); }
