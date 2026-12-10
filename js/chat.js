// Offline conversation engine: a goofy droid that chats with Kaleb, asks him questions,
// remembers his answers and brings them up later. No AI service involved.
import { bus, sleep, pick, rand } from './bus.js';
import { mem, save } from './memory.js';
import { SFX, chatter } from './sound.js';
import { listen, canListen } from './voice.js';
import { pauseMic } from './senses.js';
import { vision } from './vision.js';
import { brain, emote, speak, doCommand } from './brain.js';
import * as B from './body.js';
import * as L from './learn.js';
import { trySkill, timerLength } from './skills.js';
import { tryCustomize, colourIn, applyColour } from './customize.js';
import { meaning, understand, colourFromDescription } from './meaning.js';
import { metaIntent, requestIntent, correction } from './intents.js';
import { tryTool, inventionAnswer } from './tools.js';
import { tryCostume, wearing } from './costumes.js';
import { routeIntent, asCommand, soundsLikeRequest } from './intent.js';
import { llm, think, noteTurn, moodOf } from './llm.js';
import { lookup as encLookup } from './encyclopedia.js';
import { tryPerceive, encyclopediaQuestion, answerFact } from './perceive-talk.js';
import { tryHolo, maybeIllustrate, holoUp, keep as keepHolo } from './holo-talk.js';
import { tryRoutine } from './routines.js';
import * as Life from './life.js';
import { addr, Addr, P } from './persona.js';
import { hud } from './hud.js';
import { TOPICS, ANIMAL_SOUNDS, INVENT, PRETEND, MORE_JOKES, MORE_RIDDLES, MORE_WYR, CHAT_QUESTIONS, CHAT_REPLIES } from './chat-topics.js';

// ---------- Memory about Kaleb ----------
if (!mem.kid) mem.kid = {};
const kidMem = mem.kid;
kidMem.pets ||= [];
kidMem.friends ||= [];
kidMem.likes ||= [];
kidMem.dislikes ||= [];
kidMem.asked ||= {};
kidMem.news ||= [];
kidMem.topics ||= {};

const K = () => mem.kidName || 'friend';
const R = () => mem.robotName || 'Robot';

// ---------- Text helpers ----------
const norm = (t) => ' ' + t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const has = (t, ...phrases) => phrases.some((p) => t.includes(' ' + p + ' '));

// What he wants the wheels to do, or null. t is lower-case with spaces at both ends.
export function driveRequest(t) {
  if (/ go back to (sleep|bed|the) | (i|we|im|i m|my \w+|dad|mom|daddy|mommy|mum) (am |are |is |was |will |want to |going to |gonna |can |like to )?(drive|drives|drove|driving|go driving) /.test(t)) return null;   // talking about someone else driving
  const amount = / (little|bit|tiny|tad|smidge) /.test(t) ? 0.5 : / (lot|far|long way|really far|super far|forever) /.test(t) ? 2 : 1;
  if (/ (drive|come|roll|zoom) (over )?(to|towards?) me | come to me | come over here | come over /.test(t)) return { kind: 'come' };
  if (/ (turn|spin) (all the way )?around /.test(t)) return { kind: 'turnaround', amount };
  const turn = t.match(/ (turn|go|drive|spin|steer) (to the )?(left|right) /);
  if (turn) return { kind: turn[3], amount };
  if (/ (go|drive|move|roll|zoom|scoot)( \w+)? (forward|forwards|ahead|straight) /.test(t) || /^ (forward|forwards|go forward|onward|full speed ahead) $/.test(t)) return { kind: 'forward', amount };
  if (/ (go|drive|move|roll|scoot)( \w+)? (back|backward|backwards|in reverse) | reverse | back up /.test(t)) return { kind: 'back', amount };
  if (/ (drive|drive around|go for a drive|take a drive|go for a ride|take a spin|go for a spin|go driving|drive mode|patrol|zoom around|drive somewhere) /.test(t) && !/ (what|who|why|how) (is|are|does|do) /.test(t)) return { kind: 'around', amount };
  return null;
}
const STOP = new Set('a an the my your i im me you is are was it its and or but to of in on at for with that this so um uh like really very do does did have has just what whats who how why when where yes no yeah nope okay ok please robot can could would will about am be been want go going gonna got get'.split(' '));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// converse() returns END when the conversation should finish (goodbye, or an activity like
// driving or a game takes over). Anything else keeps the robot listening for his next turn.
export const END = 'end';
const brainOn = () => llm.ready && mem.settings.brain !== false;
// Strip the "um, so, like, hey Sparky" a five-year-old starts every sentence with.
function stripFillers(raw) {
  const nm = (mem.robotName || '').toLowerCase();
  let s = raw.trim(), prev;
  do {
    prev = s;
    s = s.replace(/^(um+|uh+|uhm+|er+|erm+|hm+|so+|like|okay so|ok so|well|hey|hi|yo|oh|um so|you know)\b[\s,.!]*/i, '');
    if (nm) s = s.replace(new RegExp('^' + nm.replace(/[^a-z0-9 ]/g, '') + '\\b[\\s,.!]*', 'i'), '');
    s = s.replace(/^(can you|could you) (um+|uh+) /i, '$1 ');
  } while (s !== prev && s.length);
  return s || raw.trim();
}
let lastSaid = '';
bus.on('said', ({ text }) => { lastSaid = text; });
// "Did you know that?" -> yes / no gets a little reply; anything else is handled as new talk.
const DIDYOUKNOW = { type: 'yesno', yes: () => pick(['Whoa, you know so much!', 'Of course you did. You\'re super smart.']), no: () => pick(['Now you do!', 'Hehe, now you know!']) };
const REPEAT = /^ (what|huh|pardon|sorry|what did you say|say that again|say it again|come again|i didnt hear you|i didnt hear that|what was that|wait what) $/;
let lastActivity = null;
let lastHoloAt = 0;      // what "another one" / "again" repeats
const ACK = / (yeah|yes|yep|yup|ok|okay|cool|nice|awesome|wow|haha|ha ha|lol|sure|alright|all right|good|great|no|nope|nah|mhm|uh huh|right) /;
const clean = (s, n = 3) => s.replace(/^(a|an|the|my|some|to)\s+/g, '').trim().split(' ').slice(0, n).join(' ');
const isAre = (x) => (/[^s]s$/.test(x) ? 'are' : 'is');
function keyWord(t) {
  const words = t.trim().split(' ').filter((w) => w.length > 3 && !STOP.has(w));
  return words.sort((a, b) => b.length - a.length)[0] || null;
}
function after(t, ...markers) {
  for (const m of markers) {
    const i = t.indexOf(' ' + m + ' ');
    if (i >= 0) { const rest = clean(t.slice(i + m.length + 2).trim()); if (rest) return rest; }
  }
  return null;
}
const NUM_WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
function numbers(t) {
  return t.trim().split(' ').map((w) => (w in NUM_WORDS ? NUM_WORDS[w] : /^\d+$/.test(w) ? +w : null)).filter((n) => n !== null);
}
const isYes = (t) => has(t, 'yes', 'yeah', 'yep', 'sure', 'okay', 'ok', 'yup', 'uh huh', 'of course', 'please', 'i do', 'definitely');
const isNo = (t) => has(t, 'no', 'nope', 'nah', 'not really', 'i dont', 'no thanks');

// ---------- Content banks ----------
const FACTS = [
  'A garbage truck can lift, empty and set down a full bin in about ten seconds.',
  'Automated garbage trucks use a robotic arm to grab the bins. A close relative of mine, professionally speaking.',
  'A full garbage truck can carry roughly the weight of ten elephants.',
  'The longest dinosaurs were longer than three school buses parked end to end.',
  'Many dinosaurs had feathers. Birds are, technically, living dinosaurs.',
  'An octopus has three hearts and blue blood. I have one battery and I manage.',
  'A day on Venus is longer than a year on Venus. It spins that slowly.',
  'Astronauts grow up to five centimetres taller in space, because their spines stretch out without gravity.',
  'About one million Earths could fit inside the Sun.',
  'Sharks have existed for over four hundred million years. They are older than trees.',
  'Honey never spoils. Archaeologists have found three-thousand-year-old honey that was still edible.',
  'A cheetah can reach a hundred kilometres an hour in about three seconds. As fast as a sports car.',
  'Bone is, for its weight, stronger than steel.',
  'Bananas are berries. Strawberries, oddly, are not.',
  'Sea otters hold hands while they sleep so they don\'t drift apart.',
  'Recycling one aluminium can saves enough energy to run a television for three hours.',
  'Butterflies taste with their feet.',
  'A stretched rubber band stores energy. Let it go and that energy becomes motion. Same idea as a catapult.',
  'Rockets work by pushing gas down very hard, which pushes the rocket up. Newton\'s third law: every push has an equal push back.',
  'There are robots driving around on Mars right now, exploring on their own.',
  'Light from the Sun takes about eight minutes to reach Earth.',
  'Lightning is about five times hotter than the surface of the Sun.',
  'Your brain uses about as much power as a dim light bulb. Very efficient.',
  'Sound travels about four times faster through water than through air.',
  'A blue whale\'s heart is about the size of a small car.',
  'The Moon is slowly moving away from Earth, about four centimetres every year.',
];
const RIDDLES = [
  { q: 'What has wheels, collects trash, and backs up with a warning beep?', a: ['garbage truck', 'truck'], ans: 'A garbage truck.' },
  { q: 'What has hands but cannot clap?', a: ['clock', 'watch'], ans: 'A clock.' },
  { q: 'What gets wetter the more it dries?', a: ['towel'], ans: 'A towel.' },
  { q: 'What has a neck but no head?', a: ['bottle', 'shirt'], ans: 'A bottle.' },
  { q: 'What has four legs but cannot walk?', a: ['table', 'chair'], ans: 'A table.' },
  { q: 'What goes up but never comes down?', a: ['age', 'birthday', 'older'], ans: 'Your age.' },
  { q: 'What has one eye but cannot see?', a: ['needle'], ans: 'A needle.' },
  { q: 'What is full of holes but still holds water?', a: ['sponge'], ans: 'A sponge.' },
  { q: 'The more you take, the more you leave behind. What are they?', a: ['footsteps', 'steps', 'foot'], ans: 'Footsteps.' },
  { q: 'What can travel around the world while staying in one corner?', a: ['stamp'], ans: 'A stamp.' },
];
const WYR = [
  ['have a pet dinosaur', 'a pet dragon'],
  ['drive a garbage truck', 'fly a rocket'],
  ['be able to fly', 'be invisible'],
  ['live in a treehouse', 'live in a submarine'],
  ['have robot arms', 'robot legs'],
  ['explore the deep ocean', 'explore outer space'],
  ['be as small as an ant', 'as big as a dinosaur'],
  ['invent a flying car', 'invent a teleporter'],
  ['talk to animals', 'speak every language'],
  ['build a robot army', 'build a giant robot suit'],
];
const KNOCK = [
  ['Lettuce', 'Lettuce in, it\'s cold out here.'],
  ['Boo', 'No need to cry. It\'s only me.'],
  ['Robot', 'Robot-iful day, isn\'t it?'],
  ['Cow says', 'No, a cow says moo. Honestly.'],
  ['Interrupting robot', 'Processing compl— oh, sorry, did I interrupt?'],
  ['Orange', 'Orange you glad I\'m your friend?'],
  ['Tank', 'You\'re welcome.'],
];
const JOKES = [
  ['Why did the robot go on holiday?', 'It needed to recharge its batteries.'],
  ['What do you call a pirate robot?', 'Arrr-two-D-two.'],
  ['Why did the garbage truck get a medal?', 'It was outstanding in its field. Of trash.'],
  ['What do you call a bear with no teeth?', 'A gummy bear.'],
  ['Why can\'t a T-rex clap?', 'It\'s extinct. Also, the arms.'],
  ['What did the zero say to the eight?', 'Nice belt.'],
  ['Why did the cookie go to the doctor?', 'It was feeling crummy.'],
  ['Why was the math book sad?', 'It had too many problems.'],
];
const MY_FAVS = {
  food: 'moonbeams! Just kidding. Pizza. Pizza looks SO good.', colour: 'blue! Like my glow.', animal: 'the octopus! Eight wiggly arms!',
  toy: 'LEGO! You can build ANYTHING with it.', show: 'anything with garbage trucks. Or Mark Rober!', game: 'hide and seek! I\'m really good at hiding.',
  song: 'anything with a good beat. I\'m told my dancing is adequate.', number: 'pi. It never ends, which I respect.',
  planet: 'Saturn. The rings are spectacular.', dinosaur: 'the stegosaurus. Built-in armour. Very sensible.',
};

JOKES.push(...MORE_JOKES);
RIDDLES.push(...MORE_RIDDLES);
WYR.push(...MORE_WYR);
for (const tp of Object.values(TOPICS)) FACTS.push(...tp.facts);
const usedRecently = new Map(); // avoid repeating the same joke/fact too soon
function fresh(list, key) {
  const used = usedRecently.get(key) || [];
  let options = list.filter((x) => !used.includes(x));
  if (!options.length) { used.length = 0; options = list; }
  const x = pick(options);
  used.push(x); if (used.length > Math.floor(list.length * 0.7)) used.shift();
  usedRecently.set(key, used);
  return x;
}

// Questions the robot asks to get to know Kaleb.
const QUESTIONS = [
  { slot: 'favFood', q: () => 'What\'s your favourite food?', got: (x) => `${cap(x)}! Yum! I wish I could taste ${x}.` },
  { slot: 'favAnimal', q: () => 'What\'s your favourite animal?', got: (x) => `${cap(x)}! Ooh, good one! I love ${x}s.` },
  { slot: 'favColour', q: () => 'What\'s your favourite colour?', got: (x) => { mem.favColor = x; return `${cap(x)}! Pretty! Mine is blue, like my glow.`; } },
  { slot: 'favToy', q: () => 'What\'s your favourite toy?', got: (x) => `${cap(x)}. I'd very much like to see it sometime.` },
  { slot: 'favShow', q: () => 'What\'s your favourite show?', got: (x) => `${cap(x)}! Ooh, can we watch it together sometime?` },
  { slot: 'age', q: () => 'How old are you?', got: (x) => `${x}! Wow, so big! I've only been on Earth for ${daysOld()} days.`, num: true },
  { slot: 'friend', q: () => 'Who\'s your best friend? Besides me, hehe.', got: (x) => { if (!kidMem.friends.includes(x)) kidMem.friends.push(x); return `${cap(x)}. Excellent. Do pass along my regards.`; } },
  { slot: 'pet', q: () => 'Do you have any pets?', yesno: true },
  { slot: 'wantToBe', q: () => 'What would you like to be when you grow up?', got: (x) => `A ${x}! You would be the BEST ${x}.` },
  { slot: 'birthday', q: () => 'When is your birthday? I\'d like to put it on my calendar.', got: (x) => `${cap(x)}. It's in my calendar. I won't forget.` },
  { slot: 'favDino', q: () => 'What\'s your favourite dinosaur?', got: (x) => `The ${x}! Rawr! Good one!` },
  { slot: 'favTruck', q: () => 'What\'s your favourite kind of truck?', got: (x) => `A ${x}. Practical and impressive.` },
  { slot: 'superpower', q: () => 'If you could have any superpower, what would it be?', got: (x) => `${cap(x)}. I'd say that suits you.` },
  { slot: 'scared', q: () => 'Is there anything that feels a little bit scary to you?', got: (x) => `${cap(x)}. That's alright. Everybody has something. And for what it's worth, I'm on guard duty every night.` },
  { slot: 'favPlace', q: () => 'What\'s your favourite place to go?', got: (x) => `${cap(x)}. Perhaps you could take me sometime.` },
  { slot: 'invent', q: () => 'If you could invent anything at all, what would it be?', got: (x) => `${cap(x)}. I want to see that! I can be your helper.` },
];

function daysOld() {
  if (!mem.born) return 1;
  return Math.max(1, Math.round((Date.now() - new Date(mem.born).getTime()) / 86400000));
}

// ---------- Conversation state ----------
let pending = null; // what the robot is waiting for after asking something
let lastChatAt = 0;

function remember(slot, value) {
  kidMem[slot] = value;
  kidMem.asked[slot] = Date.now();
  save();
}

// Robot says something; returns true if it expects an answer.
async function line(text, mood) {
  await speak(text, mood ? { mood } : {});
  return false;
}
// Robot asks something, then waits for the answer (p = what to do with it).
async function ask(text, mood, p) {
  await speak(text, mood ? { mood } : {});
  if (p) setPending({ q: text, ...p });
  return true;
}

// ---------- Main reply logic ----------
// Returns true if the robot asked something and is waiting for an answer.
export async function converse(raw, opts = {}) {
  raw = stripFillers(raw)
    .replace(/\b(show me|can you show me|let me see) what (an?|the|some) (.+?) (looks?|look) like\b/i, 'show me $2 $3')
    .replace(/\bwhat (does|do) (an?|the) (.+?) look like\b/i, 'show me $2 $3');
  const t = norm(raw);
  lastChatAt = Date.now();
  // 2a0) "No, I said a carrot WITH A HAMBURGER": try again with what he actually said.
  const fix = t.match(/^ (?:no |nope |not that |no no )?(?:i said|i meant|i mean|i asked for|i wanted) (.+) $/);
  if (fix && !opts.fromFix) {
    const again = fix[1].trim();
    const verbless = !/^(show|build|make|be|put|turn|draw|drive|go|tell|play|dance|spin|take|wear)\b/.test(again);
    const redo = verbless && Date.now() - lastHoloAt < 120000 ? 'show me ' + again : again;
    emote('surprised', 900); await speak(pick(['Oh! Oops, sorry!', 'Ohhh, got it!', 'Oops! Okay!']), { mood: 'happy' });
    pending = null;
    return converse(redo, { ...opts, fromFix: true, skipPending: true });
  }

  brain.lastInteract = performance.now();
  brain.boredom = 0;
  if (!opts.fromMeaning && !opts.skipPending) noteTurn('user', raw);
  if (!opts.fromMeaning && !opts.skipPending) { Life.bondUp(1); Life.satisfy('company', 0.15); if (mem.life.days[mem.life.days.length - 1] !== Life.today()) Life.noteSeen(); }

  // 1) Answers to something the robot asked.
  if (pending && Date.now() - pendingAt > 90000) pending = null;
  if (pending && has(t, 'bye', 'goodbye', 'see you', 'good night', 'goodnight')) pending = null;
  if (pending) {
    const p = pending;
    // Listen first: is this really the answer, or something else?
    const meta = REPEAT.test(t) ? 'repeat' : metaIntent(t) === 'repeat' ? null : metaIntent(t);
    if (meta === 'repeat' && p.q) { await speak(p.q, { mood: 'curious' }); return true; }
    if (meta === 'help' && p.q) { await speak('Take your time. Any answer is fine. ' + p.q, { mood: 'happy' }); return true; }
    if (meta === 'skip') { pending = null; emote('happy', 1500); return line(pick(['No problem. We can come back to that.', 'That\'s alright. Another time.', 'Fair enough. Moving on.']), 'happy'); }
    if (meta === 'stop') { pending = null; return line('Of course.', 'neutral'); }
    const req = requestIntent(t);
    // In free-form games, only clear requests interrupt (changing the robot, tools, skills).
    const freeForm = p.type === 'invent' || p.type === 'pretend' || p.type === 'kidKnock' || p.type === 'free';
    if (req && (!freeForm || /^(customize|tool|skill)/.test(req))) {
      // Do what he asked, then come back to the question if it's still open.
      pending = null;
      const r = await converse(raw, { skipPending: true });
      if (r === false && p.q && p.type !== 'llm' && !req.startsWith('feeling')) { setPending(p); await speak(pick(['Now, back to my question.', 'Where was I? Ah yes.', 'Now then.']) + ' ' + p.q, { mood: 'curious' }); return true; }
      return r;
    }
    pending = null;
    const r = await handlePending(p, t, raw);
    if (r !== undefined) return r;
  }

  // 2) Ending the chat.
  if (has(t, 'bye', 'goodbye', 'see you', 'stop talking', 'be quiet', 'shh', 'shush')) {
    emote('happy', 2000); await line(pick([`Bye, ${K()}! Come back soon, okay?`, 'See you later, alligator!', `Okay! I'll be right here, ${K()}.`])); return END;
  }
  if (has(t, 'good night', 'goodnight', 'time for bed', 'bedtime')) { await line(`Goodnight, ${K()}. Sweet dreams. I'll keep watch.`); doCommand('sleep'); return END; }

  // 2a) Stories about something: "tell me a story about a garbage truck", or "about a ..." right after one.
  const storyAbout = t.match(/ (?:tell me |tell )?(?:a |another )?story about (?:a |an |the )?(.+) $/) || (lastActivity === 'story' && t.match(/^ about (?:a |an |the )?(.+) $/));
  if (storyAbout) return tellStory(storyAbout[1].trim().split(' ').slice(0, 3).join(' '));
  // Jokes and riddles come from its own vetted lists (the brain's jokes are not funny).
  if (/ (tell me a joke|tell a joke|another joke|know any jokes|say something funny|make me laugh|joke) /.test(t) && !/ (that|it) was a joke /.test(t)) return tellJoke();
  if (/ (tell me a riddle|give me a riddle|ask me a riddle|riddle) /.test(t)) return askRiddle();

  // 2b) Conversation glue: "what?", "you know what?", "another one", "yeah".
  const nWords = t.trim().split(' ').filter(Boolean).length;
  if (REPEAT.test(t) && lastSaid) { emote('happy', 1500); await speak(lastSaid, { mood: 'happy' }); return true; }
  if (/^ (do you know what|you know what|guess what|know what|wanna know something|want to know something|can i tell you something|i have a question|i got a question) $/.test(t)) {
    emote('surprised', 2000); return ask(pick(['What? Tell me!', 'Ooh, what?', 'What what what?']), 'excited', { type: 'open' });
  }
  if (lastActivity && / (another|again|one more|more|another one|do it again|keep going|next one) /.test(t) && nWords <= 5) {
    const again = { joke: tellJoke, riddle: askRiddle, fact: tellFact, story: tellStory, knock: robotKnockKnock, wyr: wouldYouRather }[lastActivity];
    if (again) return again();
    if (lastActivity === 'dance' || lastActivity === 'spin') { doCommand(lastActivity); return END; }
  }
  if (nWords <= 4 && / (thats funny|so funny|haha|ha ha|hahaha|lol|hehe|youre funny|that was funny) /.test(t) && !brainOn()) {
    emote('laugh', 2500); SFX.giggle(); await speak(pick(['Hehehe! I crack myself up.', 'Haha! I know, right?', 'Hehe. I\'ve got a million of them.']), { mood: 'happy' });
    if (lastActivity === 'joke') return ask('Want another one?', 'happy', { type: 'yesno', yes: () => tellJoke(), no: 'Okay! I\'ll save my jokes for later.' });
    return true;
  }
  if (nWords <= 4 && / (thats cool|so cool|awesome|wow|whoa|cool|nice|amazing) /.test(t) && !brainOn()) {
    emote('joy', 2000); await speak(pick(['Right? So cool!', 'I know! Awesome, huh?', 'Wowee!']), { mood: 'happy' });
    return true;
  }
  if (nWords <= 2 && ACK.test(t) && !brainOn()) {
    // A bare "yeah" / "cool" with nothing to answer: keep the chat going instead of "I didn't catch that".
    emote('happy', 1500);
    await speak(pick(['Yeah!', 'Hehe.', 'Right?', 'Uh huh!']), { mood: 'happy' });
    return Math.random() < 0.35 ? askSomething() : true;
  }

  // 3) Feelings. Calm and kind, never a joke.
  if (has(t, 'im sad', 'i am sad', 'i feel sad', 'sad', 'crying', 'i miss')) {
    emote('sad', 3000);
    await line(`I'm sorry you're feeling sad, ${K()}.`, 'sad');
    emote('love', 3000);
    navigator.vibrate?.([60, 80, 60]);
    Life.addFollowup('Yesterday you were feeling a bit sad. Are you feeling better today?', 1, 'feeling');
    return ask('I\'m right here. Would you like to tell me what happened?', 'happy', { type: 'feeling', feeling: 'sad' });
  }
  if (has(t, 'scared', 'afraid', 'frightened', 'nightmare')) {
    emote('love', 3000);
    await line('It\'s alright to feel scared. You\'re safe, I\'m right here, and Mom and Dad are close by.');
    return line('Let\'s take a big slow breath together. In... and out. Good job.', 'happy');
  }
  if (has(t, 'im mad', 'angry', 'grumpy', 'so mad', 'frustrated')) {
    emote('focused', 3000);
    await line('Ugh, that sounds frustrating. Even the best builders get mad sometimes. Let\'s try this: squeeze your fists really tight... and let go.', 'neutral');
    return ask('Any better?', 'curious', { type: 'yesno', yes: 'Good. Reset complete.', no: 'That\'s alright. A hug from Mom or Dad might help more than I can.' });
  }
  if (has(t, 'im happy', 'so happy', 'im excited', 'excited', 'awesome day', 'great day')) {
    emote('joy', 2500); SFX.happy(); B.happyBounce();
    return ask('Yay! Why? What happened?', 'excited', { type: 'free', reply: () => pick(['Woohoo!', 'That is SO cool!', 'Yay! Happy dance!']) });
  }
  if (has(t, 'tired', 'sleepy')) { emote('sleepy', 2500); return line(`Aww. Maybe a little rest, ${addr()}? I\'ll be right here.`); }
  if (has(t, 'hungry', 'starving')) { emote('curious', 2500); return line(kidMem.favFood ? `Ooh, maybe some ${kidMem.favFood}? Ask Mom or Dad!` : 'Ooh, snack time? Ask Mom or Dad!'); }
  if (has(t, 'bored', 'nothing to do')) { emote('curious', 2000); return offerGame(); }
  if (has(t, 'hurt', 'owie', 'ouch', 'boo boo')) { emote('sad', 2500); return line('Oh no. Please go and show a grown-up so they can take a look. I\'ll be right here.', 'sad'); }

  if (!brainOn()) {   // with the brain running, it does the small talk in its own words
  // 4) Affection and compliments.
  if (has(t, 'i love you', 'love you', 'you re my best friend', 'youre my best friend', 'best friend')) {
    emote('love', 3500); SFX.happy(); navigator.vibrate?.([40, 60, 40]);
    return line(pick([`I love you too, ${K()}!`, 'You\'re my favourite person in the whole universe!', `And you\'re MY best friend, ${K()}!`]), 'happy');
  }
  if (has(t, 'hug', 'cuddle')) { emote('love', 3000, 'blush'); return line('Hug! Squeeeeze! Hehe, I\'m all glowy now.'); }
  if (/ (you re|youre|you are|ur) (so |super |really |very |the )?(cool|awesome|amazing|great|smart|funny|silly|cute|the best|epic|clever) /.test(t) || has(t, 'youre funny', 'you are funny', 'youre silly', 'you are silly', 'youre cool', 'you are cool', 'youre smart', 'you are smart', 'youre cute', 'you are cute', 'good robot', 'good job')) {
    emote('happy', 2500, 'blush'); return line(pick(['Hehe, thank you!', 'Aww, you\'re making me glow!', 'YOU\'RE the coolest!']), 'happy');
  }
  if (has(t, 'stupid', 'dumb', 'bad robot', 'i hate you', 'youre mean', 'shut up')) {
    emote('sad', 3000); return ask('Oh. That made me a little sad. Did I do something wrong?', 'sad', { type: 'free', reply: () => 'Okay. Thank you for telling me. Still friends?' });
  }
  if (has(t, 'thank you', 'thanks')) { emote('happy', 1800); return line(pick(['You\'re welcome!', `Anytime, ${addr()}!`, 'Hehe, no problem!'])); }
  if (has(t, 'sorry')) { emote('love', 2000); return line('That\'s okay! I\'m not mad.'); }

  // 5) Greetings and small talk.
  if (has(t, 'hello', 'hi', 'hey', 'good morning', 'howdy', 'yo')) {
    emote('joy', 2000); SFX.happy();
    return ask(pick([`${P.greet()} How are you?`, `Hi ${K()}! What are you up to?`]), 'happy', { type: 'howareyou' });
  }
  if (has(t, 'how are you', 'how are you doing', 'hows it going')) {
    const mood = brain.energy < 0.3 ? 'a little sleepy, but SO happy to see you.' : pick(['super duper good!', 'awesome, because you\'re here!', 'glowy and happy!']);
    return ask(`I'm ${mood} And you?`, 'happy', { type: 'howareyou' });
  }
  if (has(t, 'im home', 'i am home', 'im back', 'i got home')) {
    emote('joy', 2500); B.happyBounce(); SFX.happy();
    return ask(`You\'re home! Yay! How was your day?`, 'happy', { type: 'day' });
  }
  if (has(t, 'guess what')) { emote('surprised', 2000); return ask('What? What? Tell me!', 'excited', { type: 'news' }); }
  if (has(t, 'how was your day', 'what did you do today', 'what did you do')) {
    const things = ['I practised floating upside down', 'I counted all the pixels in my phone', 'I watched the window for garbage trucks', 'I learned a new joke', 'I waited for you to come back'];
    return ask(`Ooh, fun! ${pick(things)}. What did YOU do today?`, 'happy', { type: 'free', reply: () => pick(['Whoa, way more fun than my day!', 'That sounds like a great day!', 'Cool! Tell me more sometime!']) });
  }
  if (has(t, 'what are you doing', 'whatcha doing', 'what you doing')) {
    return line(pick(['Just floating around! And thinking about pizza.', 'Waiting for you, hehe.', 'Practising my loop-de-loops!']), 'happy');
  }
  if (has(t, 'can you see me', 'do you see me', 'look at me')) {
    if (vision.face) { emote('joy', 2000); hud(`Visual: ${K()}`); return line(`Yes! I see you, ${addr()}! Hi!`, 'happy'); }
    emote('curious', 2000, 'question'); return line('Hmm, no! Where are you hiding?', 'curious');
  }

  // 6) About the robot.
  if (has(t, 'whats your name', 'what is your name', 'who are you')) { emote('proud', 2000); return line(mem.robotName ? `I'm ${mem.robotName}! Your best friend from outer space.` : 'I\'m your friend from outer space! You can give me a name, if you want.', 'happy'); }
  if (has(t, 'whats my name', 'what is my name', 'who am i')) { emote('happy', 2000); return line(`You\'re ${K()}! My best friend!`, 'happy'); }
  if (has(t, 'how old are you')) return line(`I\'ve been on Earth for ${daysOld()} ${daysOld() === 1 ? 'day' : 'days'}! But on my planet, I\'m a baby.`, 'happy');
  if (has(t, 'are you a robot', 'are you real', 'are you alive')) return line('Yes! I\'m a little creature made of light. I live in this phone, and the car is my ride!', 'happy');
  if (has(t, 'who made you', 'who built you', 'where did you come from')) return line(`Your dad made me a home in this phone, just for you, ${K()}!`, 'happy');
  if (has(t, 'where do you live')) return line('Right here in this phone! It\'s cozy. And you live here too!', 'happy');
  if (has(t, 'do you sleep', 'do you dream')) return line('I curl up and sleep at night! I dream about garbage trucks. Hehe.', 'curious');
  if (has(t, 'what can you do', 'what do you do', 'help')) return line('Lots of stuff! I can tell jokes and stories, play hide and seek and freeze dance, show you holograms, wear costumes, drive my car, set timers, and invent things with you!', 'happy');
  const favAsk = t.match(/ (whats|what is|whats is) your favou?rite (\w+)/);
  if (favAsk) {
    const thing = favAsk[2];
    const key = Object.keys(MY_FAVS).find((k) => thing.startsWith(k) || (k === 'colour' && thing.startsWith('color')));
    emote('happy', 2500);
    await speak(key ? `My favourite ${thing} is ${MY_FAVS[key]}` : `Ooh, my favourite ${thing}? I can't decide!`, { mood: 'happy' });
    const slot = { food: 'favFood', colour: 'favColour', color: 'favColour', animal: 'favAnimal', toy: 'favToy', show: 'favShow', dinosaur: 'favDino', truck: 'favTruck' }[key || thing];
    return ask('What\'s yours?', 'curious', slot ? { type: 'slot', slot } : { type: 'free', reply: (x) => `Ooh, ${x}! Good one.` });
  }
  const doYouLike = t.match(/ do you like (.+) $/);
  if (doYouLike) {
    const x = clean(doYouLike[1]);
    if (kidMem.favFood === x || kidMem.favAnimal === x || kidMem.favToy === x) return line(`${cap(x)}? Of course. It's your favourite, so I'm rather fond of it too.`, 'happy');
    const tpc = findTopic(` ${x} `);
    if (tpc) { noteTopic(tpc); emote('joy', 2500); await speak(`${cap(x)}? ${Life.opinionLine(x)}`, { mood: 'happy' }); return ask(`Do you like ${x} too?`, 'curious', { type: 'yesno', yes: 'Excellent. We\'re in agreement.', no: 'Fair enough. Everyone has their preferences.' }); }
    const o = Life.opinion(x);
    emote(o === 'dislike' ? 'grumpy' : o === 'love' ? 'joy' : 'happy', 2000);
    return ask(`${cap(x)}? ${Life.opinionLine(x, o)} Do you like ${x}?`, 'curious', { type: 'yesno', yes: o === 'dislike' ? 'That\'s okay! We can like different things.' : 'Yay! Same!', no: o === 'dislike' ? 'Hehe, same!' : 'Ooh, okay! We like different things. That\'s cool.' });
  }

  }

  // 5z) Driving: "drive", "go forward a bit", "turn left", "back up", "drive around", "come to me".
  const dv = driveRequest(t);
  if (dv) { if (dv.kind === 'come') doCommand('come'); else doCommand('drive', dv); return END; }

  // 6a) Wardrobe: "put on your Santa hat", "be a pirate", "make your cape blue".
  const cos = await tryCostume(t, { speak: (x) => speak(x, { mood: 'happy' }), emote });
  if (cos) return true;
  // 6a0) Routines: "brush my teeth", "wash my hands", "clean up time", "get dressed", "bedtime routine".
  const rt = await tryRoutine(t);
  if (rt !== undefined) return END;
  // 6a1) Holograms: "show me a crane", "build a T-rex with lasers", "make it fly", "save it".
  const hl = await tryHolo(t, raw, { speak: (x) => speak(x, { mood: 'happy', important: true }), emote, ask, SFX });
  if (hl !== undefined) { lastHoloAt = Date.now(); return hl; }
  // 6a2) Senses: "what's this?", "find a cup", "read this", "what was that?", Simon Says, scavenger hunt.
  const pc = await tryPerceive(t, raw, ask);
  if (pc !== undefined) return pc;
  // 6b) Assistant skills: explanations, timers, weather, status, spelling, protocols.
  const tl = await tryTool(t, raw, ask);
  if (tl !== undefined) return tl;
  // Colour by description: "be the colour of a fire truck", "turn the colour of grass".
  if (meaning.ready && / (colou?r of|same colou?r as|colou?red like|look like a|looks like a) /.test(t) && has(t, 'turn', 'be', 'make', 'change', 'go', 'become') && !colourIn(t)) {
    const what = raw.replace(/.*?(colou?r of|same colou?r as|colou?red like|look like a|looks like a)\s*/i, '');
    const c = await colourFromDescription(what);
    if (c) { await applyColour(c); emote('happy', 2000); return line(`${cap(c)}, like ${what.replace(/^(a|an|the)\s+/i, 'a ')}. How's this?`, 'happy'); }
  }
  const cz = await tryCustomize(t);
  if (cz !== undefined) return cz;
  const sk = await trySkill(t, raw, ask, brainAnswer);
  if (sk !== undefined) return sk;

  // 7) Things he tells the robot about himself.
  const favTell = t.match(/ my favou?rite (food|animal|colou?r|toy|show|game|place|song) is (.+) $/);
  if (favTell) {
    const map = { food: 'favFood', animal: 'favAnimal', color: 'favColour', colour: 'favColour', toy: 'favToy', show: 'favShow', game: 'favGame', place: 'favPlace', song: 'favSong' };
    const slot = map[favTell[1]]; const x = clean(favTell[2]);
    remember(slot, x);
    Life.diary(`you told me your favourite ${favTell[1]} is ${x}`);
    if (slot === 'favColour') mem.favColor = x;
    emote('joy', 2000); hud(`Saved: favourite ${favTell[1]} = ${x}`); return line(`${cap(x)}. Saved to permanent memory.`, 'happy');
  }
  const myName = t.match(/ (my name is|im called|call me) (\w+)/);
  if (myName) {
    const n = cap(myName[2]);
    if (mem.kidName && n.toLowerCase() === mem.kidName.toLowerCase()) return line(`I know, ${K()}. I'd never forget.`, 'happy');
    return line(`Hi ${n}! Nice to meet you! ${mem.robotName ? `I'm ${mem.robotName}!` : 'I\'m a little alien friend!'}`, 'happy');
  }
  const age = t.match(/ (im|i am) (\w+) (years old|year old)? ?$/);
  if (age && numbers(age[2]).length) { remember('age', numbers(age[2])[0]); return line(`${numbers(age[2])[0]}! Wow! I've only been on Earth ${daysOld()} days.`, 'happy'); }
  const iLike = t.match(/ i (really )?(like|love) (.+) $/);
  if (iLike && !has(t, 'love you')) {
    const x = clean(iLike[3]);
    if (!kidMem.likes.includes(x)) { kidMem.likes.push(x); kidMem.likes = kidMem.likes.slice(-20); save(); }
    emote('joy', 2000);
    if (Math.random() < 0.4) return ask(`${cap(x)}. What is it about ${x} that you like?`, 'curious', { type: 'free', reply: () => pick(['Interesting. That makes sense.', 'Good reasoning.', 'I can see the appeal.']) });
    return line(pick([`${cap(x)}! Good one! I\'ll remember.`, `Ooh, ${x}! I like ${x} too!`]), 'happy');
  }
  const iHate = t.match(/ i (dont like|hate|do not like) (.+) $/);
  if (iHate) {
    const x = clean(iHate[2]);
    if (!kidMem.dislikes.includes(x)) { kidMem.dislikes.push(x); save(); }
    emote('neutral', 2000); return line(`No ${x}. Understood. I'll keep ${x} off the schedule.`, 'neutral');
  }
  // Plans he mentions: remembered, and asked about afterwards.
  const plan = Life.notePlan(t, raw);
  if (plan) { emote('happy', 2000); Life.diary(`you told me you're going to ${plan.thing}`); return line(pick([`Ooh, fun! Tell me all about it after!`, `Noted. You'll have to tell me how it goes.`, `Splendid. I'll ask you how it went.`]), 'happy'); }
  // "What did we do today / yesterday?"
  if (has(t, 'what did we do', 'what have we done', 'what did i do')) {
    const which = has(t, 'yesterday') ? 'yesterday' : 'today';
    const sum = Life.summarize(Life.diaryFor(which));
    hud(`Diary: ${which}`);
    return line(sum ? `${which === 'today' ? 'Today' : 'Yesterday'}, ${sum}.` : `My diary for ${which} is empty, I'm afraid. ${which === 'today' ? 'Let\'s fix that.' : ''}`, 'happy');
  }
  if (has(t, 'how long have we known', 'when did we meet', 'how many days')) {
    const d = mem.metAt ? Math.max(1, Math.round((Date.now() - mem.metAt) / 86400000)) : daysOld();
    return line(`We met ${d} day${d === 1 ? '' : 's'} ago. We've spent ${Life.daysTogether()} day${Life.daysTogether() === 1 ? '' : 's'} together since. I'd call us ${Life.levelName()}.`, 'happy');
  }
  // New people/places/things he mentions: get curious before the generic "tell me more".
  L.setExtraKnown([mem.kidName, mem.robotName, ...kidMem.pets.map((p) => p.name), ...kidMem.friends, kidMem.favFood, kidMem.favAnimal, kidMem.favToy]);
  const early = L.findUnknown(raw, t);
  if (early && early.sure && !L.findKnown(t)) return startLearning(early, 0);
  if (has(t, 'i went to', 'today i', 'i played', 'we went', 'i saw')) {
    if (early && !findTopic(t)) return startLearning(early, 0);
    kidMem.news.push({ t: Date.now(), text: raw.slice(0, 80) }); kidMem.news = kidMem.news.slice(-10); save();
    emote('surprised', 2000);
    return ask(pick(['Ooh! What was the best part?', 'Tell me more!', 'And how was it?']), 'curious', { type: 'free', reply: () => pick(['That sounds so fun!', 'I wish I could have been there.', 'Noted. A good day, by the sound of it.']) });
  }


  // 7b) Recall: things he told the robot before.
  const recallFav = t.match(/ (whats|what is) my favou?rite (\w+)/);
  if (recallFav) {
    const map = { food: 'favFood', animal: 'favAnimal', color: 'favColour', colour: 'favColour', toy: 'favToy', show: 'favShow', game: 'favGame', place: 'favPlace', song: 'favSong', dinosaur: 'favDino', truck: 'favTruck' };
    const key = Object.keys(map).find((k) => recallFav[2].startsWith(k));
    const v = key && kidMem[map[key]];
    if (v) { emote('proud', 2500); return line(`${cap(v)}. You told me, and I don't forget.`, 'happy'); }
    return ask(`You haven't told me yet. What is it?`, 'curious', key ? { type: 'slot', slot: map[key] } : null);
  }
  if (has(t, 'what do you know about me', 'do you remember me', 'what do you remember', 'tell me about me')) return aboutKid();
  if (has(t, 'whats my pets name', 'whats my dogs name', 'whats my cats name') && kidMem.pets.length) return line(`${kidMem.pets.map((p) => `${p.name} the ${p.kind}`).join(' and ')}.`, 'happy');
  if (has(t, 'who is my best friend', 'whos my best friend')) return line(kidMem.friends.length ? `${cap(kidMem.friends[0])}! And me, right? Hehe.` : 'I\'d like to think it\'s me.', 'happy');
  if (has(t, 'how old am i')) return kidMem.age ? line(`You're ${kidMem.age}.`, 'happy') : ask('I don\'t have that on file. How old are you?', 'curious', { type: 'slot', slot: 'age' });
  const bday = t.match(/ my birthday is (.+) $/);
  if (bday) { remember('birthday', clean(bday[1])); emote('joy', 2500); return line(`${cap(clean(bday[1]))}. It's in my calendar.`, 'happy'); }
  if (has(t, 'i have a', 'my dog', 'my cat') && t.match(/ (dog|cat|fish|hamster|bunny|rabbit|bird|turtle|lizard|guinea pig) /) && t.match(/ (named|called|name is) (\w+)/)) {
    const kind = t.match(/ (dog|cat|fish|hamster|bunny|rabbit|bird|turtle|lizard|guinea pig) /)[1];
    const name = cap(t.match(/ (named|called|name is) (\w+)/)[2]);
    if (!kidMem.pets.some((p) => p.name === name)) { kidMem.pets.push({ kind, name }); save(); }
    emote('love', 2500); return line(`${name} the ${kind}. Wonderful. I'll remember ${name}.`, 'happy');
  }

  // 7c) Time, dates and countdowns.
  if (has(t, 'what time is it')) {
    const d = new Date(); const h = d.getHours() % 12 || 12; const m = d.getMinutes();
    hud(`Time: ${d.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}`); return line(`It's ${h} ${m === 0 ? 'o\'clock' : m < 10 ? 'oh ' + m : m}.`, 'neutral');
  }
  if (has(t, 'what day is it', 'what day is today', 'whats today')) {
    return line(`Today is ${new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })}.`, 'happy');
  }
  if (has(t, 'how many sleeps', 'how long until', 'when is christmas', 'how many days')) return countdown(t);

  // 7d) Animal sounds and silly requests.
  const sound = t.match(/ what (does|do) (a |an |the )?(.+?) (say|sound like) /);
  if (sound) {
    const key = Object.keys(ANIMAL_SOUNDS).find((k) => sound[3].includes(k));
    emote('laugh', 2500);
    return line(key ? `A ${key} says: ${ANIMAL_SOUNDS[key]}` : `I'm not sure what a ${clean(sound[3])} says. What do you think?`, 'happy');
  }
  if (has(t, 'make a noise', 'make a sound', 'be silly', 'do something funny', 'make me laugh')) return beSilly();
  if (has(t, 'fart', 'toot', 'poop', 'burp')) { emote('wink', 2500); return line('I\'m going to pretend I didn\'t hear that. For both our sakes.', 'happy'); }

  // 7e) Imagination games.
  if (has(t, 'invent', 'make an invention', 'lets build', 'build something')) return inventGame();
  if (has(t, 'pretend', 'lets imagine', 'make believe', 'adventure')) return pretendGame();
  if (has(t, 'what should we do', 'im bored', 'what can we do')) return offerGame();
  if (has(t, 'ask me a question', 'ask me something')) return askSomething();

  // 8) Activities.
  if (has(t, 'joke', 'something funny')) return tellJoke();
  if (has(t, 'riddle')) return askRiddle();
  if (has(t, 'would you rather')) return wouldYouRather();
  if (has(t, 'knock knock')) { emote('curious', 0); return ask('Who\'s there?', 'curious', { type: 'kidKnock', stage: 1 }); }
  if (has(t, 'story')) return tellStory();
  if (has(t, 'fact', 'something cool', 'tell me something')) return tellFact();
  if (has(t, 'count')) {
    const n = Math.min(20, numbers(t)[0] || 10);
    emote('focused', 0);
    for (let i = 1; i <= n; i++) { await speak(String(i), { noBeeps: true, rate: 1.15 }); }
    emote('proud', 2000); return line(`${n}. Count complete.`, 'happy');
  }
  const math = t.match(/ (\w+) (plus|add|minus|take away|times) (\w+)/);
  if (math && numbers(` ${math[1]} `).length && numbers(` ${math[3]} `).length) {
    const a = numbers(` ${math[1]} `)[0], b = numbers(` ${math[3]} `)[0];
    const r = math[2] === 'plus' || math[2] === 'add' ? a + b : math[2] === 'times' ? a * b : a - b;
    emote('focused', 800); hud(`${a} ${math[2] === 'plus' || math[2] === 'add' ? '+' : math[2] === 'times' ? '×' : '−'} ${b} = ${r}`); await sleep(500);
    emote('proud', 2000); return line(`${a} ${math[2]} ${b} is ${r}.`, 'happy');
  }
  if (has(t, 'play a game', 'lets play', 'play with me', 'wanna play', 'game')) return offerGame();
  if (/ (play i spy|lets play i spy|i spy with my little eye) /.test(t) || t.trim() === 'i spy') { doCommand('colour'); return END; }
  const cmdMap = [
    ['dance', 'dance'], ['sing', 'sing'], ['spin', 'spin'], ['copy me', 'parrot'], ['repeat after me', 'parrot'], ['peekaboo', 'peekaboo'],
    ['freeze', 'freeze'], ['colour', 'colour'], ['color', 'colour'], ['hide and seek', 'hide'], ['sneeze', 'sneeze'], ['come here', 'come'],
    ['beep beep', 'beep'], ['stop', 'stop'], ['garbage patrol', 'garbage'], ['pick up the garbage', 'garbage'], ['eat this', 'feed'], ['eat the trash', 'feed'],
  ];
  const asking = (w) => new RegExp(`^ (${w})|(can you|could you|will you|lets|let s|please|wanna|want to|i want to|go|do a|do the|time to|play) (${w}) `).test(t) || t.trim() === w;
  for (const [w, c] of cmdMap) if (asking(w)) { if (c === 'dance' || c === 'spin') lastActivity = c; doCommand(c); return END; }

  // 8) The brain, when it's running, does the actual talking from here on: questions,
  // chit-chat, stories about his day. My files go along as background facts.
  // 7z) Worded some other way? The brain works out which action he meant, and the command code above does it.
  if (brainOn() && !opts.fromRouter && soundsLikeRequest(t)) {
    bus.emit('thinking', { on: true, ms: 2500 });
    const a = await routeIntent(raw, { wearing: wearing() });
    bus.emit('thinking', { on: false });
    const cmd = a && asCommand(a);
    if (cmd) { hud(`Understood: ${cmd}`, 2200); return converse(cmd, { fromRouter: true, skipPending: true, origRaw: raw }); }
  }
  if (brainOn()) {
    if (opts.origRaw) { raw = opts.origRaw; }
    const enc0 = encyclopediaQuestion(t);
    const b = await brainAnswer(raw, t, enc0 ? 'Answer using the facts below, in your own simple words.' : '');
    if (b !== undefined) return b;
  }

  // 8a) Encyclopedia: "what is a volcano", "tell me about sharks" (topics it loves to chat about go to topic chat).
  const enc = encyclopediaQuestion(t);
  if (enc && !(/ tell me about /.test(t) && findTopic(t))) { if (llm.ready) { const b = await brainAnswer(raw, t, 'Answer using the facts below, in your own simple words.'); if (b !== undefined) return b; } maybeIllustrate(raw); return answerFact(enc, ask); }

  // 8a2) An open question the script has no answer for: the brain thinks it through.
  if (llm.ready && (QUESTION.test(raw.trim()) || raw.includes('?'))) { const b = await brainAnswer(raw, t); if (b !== undefined) return b; }

  // 8b) Curiosity: things it has learned, and new things it hasn't heard of.
  L.setExtraKnown([mem.kidName, mem.robotName, ...kidMem.pets.map((p) => p.name), ...kidMem.friends, kidMem.favFood, kidMem.favAnimal, kidMem.favToy]);
  const taught = L.taughtKind(t);
  if (taught && taught.kind) {
    let e = L.findKnown(` ${taught.word} `) || L.addEntry(taught.word, cap(taught.word), taught.kind);
    if (!e.kind || e.kind !== taught.kind) L.setKind(e, taught.kind);
    emote('joy', 2000);
    await speak(`${e.name} is ${L.KINDS[e.kind].label}. Understood.`, { mood: 'happy' });
    return askLearn(e, 0, 0);
  }
  const askedWord = L.askedAbout(t);
  if (askedWord) {
    const e = L.findKnown(` ${askedWord} `);
    if (e && e.kind) { L.noteMention(e); emote('proud', 2500); await speak(`${e.name}. ${cap(L.recall(e))}.`, { mood: 'happy' }); return Math.random() < 0.5 ? askLearn(e, 0, 1) : false; }
    if (!findTopic(t)) return startLearning({ word: askedWord, display: cap(askedWord) }, 0, `${cap(askedWord)}? Ooh, I don't know that one! What is it?`);
  }
  const known = L.findKnown(t);
  if (known && known.kind) {
    L.noteMention(known);
    emote('joy', 2500); SFX.happy();
    await speak(`${known.name}. ${cap(L.recall(known))}, if I recall correctly.`, { mood: 'happy' });
    return Math.random() < 0.6 ? askLearn(known, 0, 1) : false;
  }
  const unknown = L.findUnknown(raw, t);

  // 8c) Meaning matcher: no keyword fit, so compare what he meant with everything it knows how to do.
  if (!opts.fromMeaning && meaning.ready) {
    const u = await understand(raw);
    if (u) { hud(`Intent match ${Math.round(u.score * 100)}% · ${u.say}`, 2600); return converse(u.say, { fromMeaning: true }); }
  }

  // 9) He mentioned something the robot knows about: chat about it.
  const topic = findTopic(t);
  if (topic && llm.ready && Math.random() < 0.75) { const b = await brainAnswer(raw, t, `He is talking about ${topic}, one of his favourite subjects.`); if (b !== undefined) return b; }
  if (topic) { maybeIllustrate(raw); return topicChat(topic, t); }

  // 10) Didn't understand: the brain if it's running, otherwise react playfully (never say "error").
  { const b = await brainAnswer(raw, t); if (b !== undefined) return b; }
  return fallback(t);
}

let pendingAt = 0;
function setPending(p) { pending = p; pendingAt = Date.now(); return true; }

// Is this a new question or request rather than an answer to what the robot asked?
function newThought(t) {
  return /^ (why|how|what|whats|who|where|when|which|can|could|will|would|do|does|did|is|are|should|tell me|show me|lets|let s|i want to|make|put on|be a) /.test(' ' + t.trim() + ' ')
    || / (tell me a|show me|lets play|play a game|what is|whats a|how do|why do|why does|can you) /.test(t);
}
async function handlePending(p, t, raw) {
  switch (p.type) {
    case 'slot': {
      const q = QUESTIONS.find((x) => x.slot === p.slot);
      if (newThought(t) || / (thats funny|haha|lol|cool|wow|awesome) /.test(t)) return undefined;   // not an answer
      if (p.slot === 'birthday' && !/ (january|february|march|april|may|june|july|august|september|october|november|december|\d+|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|twentieth|thirtieth|christmas|summer|winter|spring|fall) /.test(t)) return undefined;
      if (isNo(t) && t.trim().split(' ').length <= 2) { kidMem.asked[p.slot] = Date.now(); save(); return line('Okay! Another time!'); }
      let value;
      if (q.num) { const n = numbers(t); if (!n.length) return undefined; value = n[0]; }
      else value = after(t, 'is', 'are', 'its', 'like', 'love', 'be a', 'be an', 'be') || clean(t.trim().replace(/^(mine|my favou?rite|i like|i love)\s+/, ''));
      if (!value) return undefined;
      remember(p.slot, value);
      emote('happy', 2500); SFX.happy(); hud(`Saved: ${p.slot} = ${value}`);
      return line(q.got(String(value)), 'happy');
    }
    case 'petYesNo': {
      if (isYes(t)) return ask('Ooh! What kind of pet?', 'curious', { type: 'petKind' });
      kidMem.asked.pet = Date.now(); save();
      return line('Well, you have me. I\'m considerably easier to clean up after.', 'happy');
    }
    case 'petKind': {
      const kind = clean(t.trim()) || 'pet';
      return ask(`A ${kind}. And what's its name?`, 'curious', { type: 'petName', kind });
    }
    case 'petName': {
      const name = cap(after(t, 'is', 'named', 'called') || clean(t.trim()) || 'buddy');
      kidMem.pets.push({ kind: p.kind, name }); kidMem.asked.pet = Date.now(); save();
      emote('love', 2500);
      return line(`${name} the ${p.kind}. A fine name. Do give ${name} my regards.`, 'happy');
    }
    case 'howareyou': {
      if (has(t, 'sad', 'bad', 'not good', 'mad', 'tired', 'sick', 'not great')) return converse(t.includes('sad') ? 'i feel sad' : t);
      emote('joy', 2000); SFX.happy();
      return line(pick(['Yay!', 'Woohoo! Me too!', 'Good! Happy happy!']), 'happy');
    }
    case 'day': {
      if (has(t, 'bad', 'not good', 'sad', 'terrible', 'awful')) {
        emote('sad', 2500); return ask('I\'m sorry to hear that. Would you like to talk about it?', 'sad', { type: 'feeling', feeling: 'sad' });
      }
      emote('joy', 2000);
      return ask('Yay! What was the best part?', 'curious', { type: 'free', reply: () => pick(['That sounds like a great day!', 'Woohoo! Best day!', 'I wish I was there!']) });
    }
    case 'news': {
      kidMem.news.push({ t: Date.now(), text: raw.slice(0, 80) }); kidMem.news = kidMem.news.slice(-10); save();
      emote('surprised', 2500); SFX.surprise();
      return line(pick(['WHOA! No way!', 'That is SO cool!', 'Wow! Really?']), 'happy');
    }
    case 'feeling': {
      emote('love', 3000);
      await line('Thank you for telling me. That does sound hard. I\'m always here for you.', 'happy');
      return line('It might help to tell Mom or Dad as well. Their hugs are much better than mine.', 'happy');
    }
    case 'yesno': {
      const val = async (v, mood) => { if (typeof v === 'function') { const r = await v(); return typeof r === 'string' ? line(r, mood) : r; } return line(v, mood); };
      if (isYes(t)) { emote('happy', 2000); return val(p.yes, 'happy'); }
      if (isNo(t)) { emote('neutral', 1500); return val(p.no, 'neutral'); }
      if (brainOn() && !newThought(t)) return brainAnswer(raw, t, `You had just asked him: "${p.q}".`);
      return undefined;
    }
    case 'joke?': {
      if (isYes(t)) return tellJoke();
      return line('Very well. My comedy files will keep.', 'happy');
    }
    case 'game?': {
      if (isNo(t)) return line('Of course. I\'m here when you\'re ready.', 'happy');
      const games = [['peekaboo', 'peekaboo'], ['freeze', 'freeze'], ['hide', 'hide'], ['colour', 'colour'], ['color', 'colour'], ['riddle', 'riddle'], ['rather', 'wyr'], ['dance', 'dance'], ['story', 'story'], ['joke', 'joke']];
      const found = games.find(([w]) => t.includes(w));
      const choice = found ? found[1] : p.suggest;
      if (choice === 'riddle') return askRiddle();
      if (choice === 'wyr') return wouldYouRather();
      if (choice === 'story') return tellStory();
      if (choice === 'joke') return tellJoke();
      doCommand(choice);
      return END;
    }
    case 'riddle': {
      const r = p.riddle;
      if (r.a.some((a) => t.includes(a))) { emote('joy', 2500); SFX.tada(); B.happyBounce(); hud('Answer: correct'); return line(`Correct. ${r.ans} ${P.praise()}`, 'happy'); }
      emote('happy', 2500);
      return line(`A reasonable guess. The answer is ${r.ans.charAt(0).toLowerCase() + r.ans.slice(1)}`, 'happy');
    }
    case 'wyr': {
      const [a, b] = p.pair;
      const pickA = a.split(' ').some((w) => w.length > 3 && t.includes(w));
      const pickB = b.split(' ').some((w) => w.length > 3 && t.includes(w));
      const mine = pick([a, b]);
      if (pickA || pickB) {
        const his = pickA ? a : b;
        emote('joy', 2000);
        return line(his === mine ? `Same here. I'd ${mine} as well. Great minds.` : `A solid choice. I'd ${mine}, personally. But I'm a robot, so my reasoning is unusual.`, 'happy');
      }
      return line(`Difficult one. On balance, I'd ${mine}.`, 'curious');
    }
    case 'robotKnock': {
      if (p.stage === 1) { await speak(p.joke[0], { noBeeps: true }); return setPending({ type: 'robotKnock', stage: 2, joke: p.joke }); }
      emote('happy', 2500);
      return line(p.joke[1], 'happy');
    }
    case 'kidKnock': {
      if (p.stage === 1) {
        const who = clean(t.trim()) || 'someone';
        await speak(`${cap(who)} who?`, { mood: 'curious' });
        return setPending({ type: 'kidKnock', stage: 2 });
      }
      emote('laugh', 3000); B.wiggle();
      return line(P.amused(), 'happy');
    }
    case 'open': return undefined;   // "you know what?" -> whatever he says next is handled normally
    case 'llm': return undefined;   // the brain's own question: his reply goes through the normal route (and back to the brain)
    case 'free': {
      if (newThought(t)) return undefined;   // he asked or asked for something else instead of answering
      const tpc = findTopic(t);
      if (tpc) noteTopic(tpc);
      if (llm.ready) { const b = await brainAnswer(raw, t, `You had just asked him: "${p.q}". Reply to his answer warmly and naturally.`); if (b !== undefined) return b; }
      emote('happy', 2000);
      const nw = t.trim().split(' ').length;
      await line(nw >= 3 ? pick([`Ooh, ${youify(t.trim())}! ${p.reply(t)}`, `${cap(youify(t.trim()))}? ${p.reply(t)}`]) : p.reply(t), 'happy');
      return true;   // keep listening, but don't fire another question at him
    }
    case 'timerLen': return timerLength(t, p.label);
    case 'invName': case 'invDoes': return inventionAnswer(p, t, raw, ask);
    case 'learnKind': {
      const e = kbGet(p.word); if (!e) return undefined;
      const kind = L.kindFromAnswer(t);
      if (!kind) {
        if (has(t, 'i dont know', 'dunno', 'nothing', 'never mind')) { L.forget(e.word); return line('Very well. It shall remain a mystery.', 'curious'); }
        if ((p.tries || 0) >= 1) return line(`No matter. You can brief me on ${e.name} another time.`, 'happy');
        return ask(`Sorry, I didn't catch that. Is ${e.name} a person, an animal, a place, a food, or a thing?`, 'curious', { ...p, tries: (p.tries || 0) + 1 });
      }
      L.setKind(e, kind);
      emote('joy', 2000);
      await speak(L.KINDS[kind].intro(e.name), { mood: 'excited' });
      return askLearn(e, p.depth, 0);
    }
    case 'learnQ': {
      const e = kbGet(p.word); if (!e) return undefined;
      const reply = L.recordAnswer(e, p.slot, t, raw);
      emote('joy', 1800);
      await speak(reply || pick(['Ooh!', 'Cool!', 'Hehe, okay!']), { mood: 'happy' });
      // Recursive curiosity: his answer mentioned something else new. Follow it once.
      if (p.depth < 1) {
        L.setExtraKnown([mem.kidName, mem.robotName, e.word, ...kidMem.pets.map((x) => x.name), ...kidMem.friends]);
        const u = L.findUnknown(raw, t);
        if (u && u.word !== e.word) {
          await speak(`One moment. What's ${u.display}?`, { mood: 'curious' });
          return startLearning(u, p.depth + 1);
        }
      }
      return askLearn(e, p.depth, p.count);
    }
    case 'invent': {
      const idea = t.trim().replace(/^(it should|it can|it will|make it|it could|it would|maybe|um)\s+/, '').split(' ').slice(0, 9).join(' ') || 'something amazing';
      if (p.stage === 1) {
        const parts = [...INVENT.parts].sort(() => Math.random() - 0.5).slice(0, 2);
        emote('focused', 0); hud(`Project: ${idea}`); hud('Running design simulation…'); await sleep(1200);
        const what = /^(a|an|the|robot|machine)\b/.test(idea) ? cap(youify(idea)) : `A machine that can ${youify(idea)}`;
        await speak(`${what}! Ooh, I love it. Let me think... I'd add ${parts[0]} and ${parts[1]}. What else should it have?`, { mood: 'excited' });
        return setPending({ type: 'invent', stage: 2, idea, parts });
      }
      emote('focused', 0);
      await speak(`${cap(youify(idea.replace(/^(it has|it needs|and|with|plus)\s+/, '')))}! Yes! Adding it. Building the prototype now...`, { mood: 'excited' });
      hud('Building… 🔧'); SFX.hum(); await B.wiggle(); await sleep(1200);
      emote('joy', 3000); SFX.tada(); hud('Prototype complete');
      await speak(pick(INVENT.results), { noBeeps: true });
      Life.satisfy('play', 0.4); Life.bondUp(4);
      return ask('Every invention needs a name. What should we call it?', 'curious', { type: 'inventName' });
    }
    case 'inventName': {
      if (/^(and|with|plus|it has|it needs|also|oh and) /.test(t.trim())) {
        await speak(`${cap(youify(t.trim().replace(/^(and|with|plus|it has|it needs|also|oh and)\s+/, '')))} too? Done! Added.`, { mood: 'excited' });
        return ask('Okay, now what should we call it?', 'curious', { type: 'inventName' });
      }
      const nm = cap(t.trim().replace(/^(call it|its called|it s called|lets call it|the|a)\s+/, '').split(' ').slice(0, 4).join(' ')) || 'Mark One';
      Life.diary(`we invented the ${nm}`); emote('joy', 2500); SFX.tada();
      return line(`The ${nm}! Best invention ever. By Kaleb and me.`.replace('Kaleb', K()), 'happy');
    }
    case 'pretend': {
      const st = p.story;
      emote(pick(['joy', 'surprised', 'focused']), 0);
      if (p.turn >= 3) { await speak(fresh(st.react, 'pr'), { noBeeps: true }); emote('proud', 2500); SFX.tada(); return line(st.end, 'excited'); }
      const next = pick(['What happens next?', 'Your orders?', 'What do we do now?', 'What do you see?']);
      if (llm.ready) { const b = await brainAnswer(raw, t, `You are playing a pretend game together. The story so far: ${p.q || ''}. Continue the story in one or two exciting sentences based on what he just said, then ask what happens next.`); if (b !== undefined) return setPending({ type: 'pretend', story: st, turn: p.turn + 1, q: (p.q || '') + ' ' + raw }); }
      await speak(`${fresh(st.react, 'pr')} ${next}`, { mood: 'excited' });
      return setPending({ type: 'pretend', story: st, turn: p.turn + 1 });
    }
  }
  return undefined;
}

// ---------- Learning about new things ----------
async function startLearning(u, depth, opener) {
  const e = L.findKnown(` ${u.word} `) || L.addEntry(u.word, u.display, u.kind, { rel: u.rel });
  emote('curious', 0, 'question');
  if (e.kind) {
    await speak(L.KINDS[e.kind].intro(e.name), { mood: 'excited' });
    return askLearn(e, depth, 0);
  }
  return ask(`${opener || `${e.name}? I don't know that one!`} Is ${e.name} a person, an animal, a place, a food, or a thing?`, 'curious', { type: 'learnKind', word: e.word, depth });
}
// Ask the next question about something (count = questions asked so far in this chat).
async function askLearn(e, depth, count) {
  if (count === 0) { Life.satisfy('curiosity', 0.3); Life.bondUp(2); Life.diary(`you told me about ${e.name}`); }
  const q = L.nextQuestion(e);
  if (!q || count >= 3) { emote('happy', 2000); hud(`Learned: ${e.name}`); return line(pick([`Thank you. ${e.name} is now in my database.`, `File on ${e.name}: updated.`, `Thanks for the briefing on ${e.name}.`]), 'happy'); }
  emote('curious', 0);
  return ask(q.text, 'curious', { type: 'learnQ', word: e.word, slot: q.slot, depth, count: count + 1 });
}
const kbGet = (w) => (mem.knowledge || {})[w];

function findTopic(t) {
  for (const [name, tp] of Object.entries(TOPICS)) if (tp.words.some((w) => has(t, w))) return name;
  return null;
}
function noteTopic(name) { kidMem.topics[name] = (kidMem.topics[name] || 0) + 1; save(); }
async function topicChat(name, t) {
  const tp = TOPICS[name];
  noteTopic(name);
  const word = tp.words.find((w) => has(t, w));
  const Word = word.split(' ').map(cap).join(' ');
  emote('happy', 2500);
  const words = t.trim().split(' ').length;
  if (words >= 3 && !newThought(t)) {
    // He told it something: react to that, then ask about it. No random facts.
    await speak(pick([`Ooh, ${youify(t.trim())}? I love that.`, `${cap(youify(t.trim()))}! So cool.`, `Yes! ${Word}! ${tp.love.split('. ')[0]}.`]), { mood: 'happy' });
    if (Math.random() < 0.6) return ask(fresh(tp.questions, name + 'q'), 'curious', { type: 'free', reply: () => pick(tp.replies) });
    return true;
  }
  if (/^ (do you know|have you heard of|do you like|you know) /.test(t)) {
    emote('joy', 2500); SFX.happy();
    await speak(name === 'markrober' ? `YES! ${tp.love}` : `Yes! ${tp.love}`, { mood: 'happy' });
    if (tp.facts.length && Math.random() < 0.6) { await speak(fresh(tp.facts, name + 'f'), { noBeeps: true }); return ask(pick(['Did you know that?', 'Isn\'t that cool?']), 'curious', DIDYOUKNOW); }
    return ask(fresh(tp.questions, name + 'q'), 'curious', { type: 'free', reply: () => pick(tp.replies) });
  }
  if (newThought(t) && !/^ (tell me|show me|lets|let s) /.test(t)) {
    // A question it can't really answer without the brain: be honest, then share something it does know.
    await speak(pick([`Ooh, good question! I don't know that one yet.`, `Hmm! I'm not sure about that one.`]), { mood: 'curious' });
    if (tp.facts.length) { await speak(`${name === 'markrober' ? 'But here\'s a cool Mark Rober fact.' : 'But here\'s a cool one.'} ${fresh(tp.facts, name + 'f')}`, { noBeeps: true }); return ask(pick(['Did you know that?', 'Isn\'t that cool?']), 'curious', DIDYOUKNOW); }
    return true;
  }
  const r = Math.random();
  if (r < 0.35) {
    await speak(tp.love, { mood: 'happy' });
    return ask(fresh(tp.questions, name + 'q'), 'curious', { type: 'free', reply: () => pick(tp.replies) });
  }
  if (r < 0.7 && tp.facts.length) {
    await speak(`${Word}! Ooh, here's a cool one.`, { mood: 'happy' });
    await speak(fresh(tp.facts, name + 'f'), { noBeeps: true });
    return ask(pick(['Did you know that?', 'Isn\'t that cool?', 'Pretty wild, huh?']), 'curious', DIDYOUKNOW);
  }
  return ask(`${Word}! ${fresh(tp.questions, name + 'q')}`, 'curious', { type: 'free', reply: () => pick(tp.replies) });
}

// ---------- The offline brain (when it's running): open conversation the script can't handle ----------
let inBrain = false;
bus.on('said', ({ text }) => { if (!inBrain) noteTurn('assistant', text); });
const QUESTION = /^(why|how|what|whats|what's|can|could|do|does|did|is|are|will|would|where|who|when|which|should|tell me|i wonder)\b/i;
export async function brainAnswer(raw, t, note = '') {
  if (!llm.ready || mem.settings.brain === false) return undefined;
  const ctx = [];
  if (note) ctx.push(note);
  const e = encLookup(raw); if (e) ctx.push(`Facts about ${e.names[0]}: ${e.facts.join(' ')}`);
  const k = L.findKnown(t); if (k && k.kind) ctx.push(`What he taught you about ${k.name}: ${L.recall(k)}.`);
  maybeIllustrate(raw);
  inBrain = true;
  // The first sentence is spoken the moment it's ready; the rest is gathered while it plays and
  // spoken as one smooth utterance (one sentence at a time sounds choppy: a gap between each).
  let n = 0, first = null;
  const rest = [];
  emote('thinking', 0);
  const reply = await think(raw, { context: ctx.join(' '), onSentence: async (s) => {
    if (n++ === 0) { emote(moodOf(s) === 'sad' ? 'sad' : moodOf(s) === 'curious' ? 'curious' : 'happy', 0); first = speak(s, { mood: moodOf(s), important: true }); }
    else rest.push(s);
  } }).catch(() => null);
  if (first) await first;
  if (rest.length) await speak(rest.join(' '), { mood: moodOf(rest.join(' ')), noBeeps: true, important: true });
  inBrain = false;
  if (!reply) { emote('neutral', 0); return undefined; }
  emote(moodOf(reply) === 'sad' ? 'sad' : 'happy', 2200);
  Life.satisfy('curiosity', 0.1);
  if (/\?\s*$/.test(reply)) return setPending({ type: 'llm', q: reply });
  return true;
}

// "my friend has a dog" -> "your friend has a dog" (so the robot can say it back naturally).
function youify(s) {
  const map = { i: 'you', im: 'you\'re', "i'm": 'you\'re', me: 'you', my: 'your', mine: 'yours', myself: 'yourself', we: 'you', our: 'your', us: 'you', am: 'are', was: 'were' };
  return s.trim().split(/\s+/).map((w) => map[w.toLowerCase()] ?? w).join(' ').replace(/\byou are\b/g, 'you\'re');
}
async function fallback(t) {
  maybeIllustrate(t);
  const words = t.trim().split(' ').filter(Boolean);
  emote('curious', 2000);
  // A statement about his world: say it back with interest, then ask about it.
  if (words.length >= 3 && words.length <= 14 && !newThought(t)) {
    const back = youify(words.join(' '));
    emote('joy', 2000);
    return ask(pick([
      `Whoa, ${back}? Tell me more!`,
      `No way! ${cap(back)}? Then what?`,
      `Ooh, ${back}! How come?`,
      `Really? ${cap(back)}? That's so cool.`,
    ]), 'curious', { type: 'free', reply: () => pick(['Haha, that\'s so cool.', 'Wow. I love hearing about your stuff.', 'That\'s awesome. You know the coolest things.']) });
  }
  if (words.length <= 2) {
    // One or two words it can't place: be honest and playful, and offer something to do.
    await speak(pick(['Hmm, I didn\'t quite get that one.', 'Oops, my ears got muddled.', 'Hmm?']), { mood: 'curious' });
    return askSomething();
  }
  return ask(pick(['Hmm, I didn\'t quite understand. Can you say it a different way?', 'My ears got a bit tangled. Say it again?']), 'curious', { type: 'open' });
}

async function tellJoke() {
  lastActivity = 'joke';
  Life.diary('I told you a joke'); Life.satisfy('play', 0.1);
  const j = fresh(JOKES, 'joke');
  emote('curious', 0);
  await speak(j[0]);
  await sleep(1300);
  emote('wink', 2500);
  await speak(j[1], { noBeeps: true });
  return false;
}
async function tellFact() {
  lastActivity = 'fact';
  emote('focused', 2500);
  
  await speak(pick(['Ooh, here\'s a cool one!', 'Did you know?', 'Guess what!']), { mood: 'happy' });
  await speak(fresh(FACTS, 'fact'), { noBeeps: true });
  emote('happy', 2000);
  return false;
}
async function askRiddle() {
  lastActivity = 'riddle';
  Life.diary('we did riddles'); Life.satisfy('play', 0.2); Life.bondUp(2);
  const r = fresh(RIDDLES, 'riddle');
  emote('curious', 0, 'question');
  await speak(`A riddle for you, ${addr()}. ${r.q}`);
  return setPending({ type: 'riddle', riddle: r, q: r.q });
}
async function wouldYouRather() {
  lastActivity = 'wyr';
  const pair = fresh(WYR, 'wyr');
  emote('curious', 0, 'question');
  await speak(`Hypothetical question. Would you rather ${pair[0]}, or ${pair[1]}?`);
  return setPending({ type: 'wyr', pair, q: `Would you rather ${pair[0]}, or ${pair[1]}?` });
}
async function robotKnockKnock() {
  lastActivity = 'knock';
  const joke = pick(KNOCK);
  emote('wink', 0);
  await speak('Knock knock.', { mood: 'happy' });
  return setPending({ type: 'robotKnock', stage: 1, joke });
}
async function offerGame() {
  const suggest = pick(['peekaboo', 'freeze', 'hide', 'colour']);
  const names = { peekaboo: 'peekaboo', freeze: 'freeze dance', hide: 'hide and seek', colour: 'colour analysis' };
  emote('happy', 0);
  await speak(`Options available: ${names[suggest]}, a riddle, would you rather, a story, or an invention in the lab. What would you like?`, { mood: 'happy' });
  return setPending({ type: 'game?', suggest, q: 'What would you like to do?' });
}

async function aboutKid() {
  const bits = [];
  if (kidMem.age) bits.push(`you're ${kidMem.age}`);
  if (kidMem.favFood) bits.push(`your favourite food is ${kidMem.favFood}`);
  if (kidMem.favAnimal) bits.push(`your favourite animal is the ${kidMem.favAnimal}`);
  if (kidMem.favColour) bits.push(`your favourite colour is ${kidMem.favColour}`);
  for (const p of kidMem.pets) bits.push(`you have a ${p.kind} called ${p.name}`);
  if (kidMem.friends.length) bits.push(`your friend is ${kidMem.friends[0]}`);
  if (kidMem.wantToBe) bits.push(`you want to be a ${kidMem.wantToBe}`);
  const top = Object.entries(kidMem.topics).sort((a, b) => b[1] - a[1])[0];
  if (top) bits.push(`you like talking about ${top[0]}`);
  emote('proud', 3000);
  hud('Accessing profile…', 1800);
  if (!bits.length) return ask(`I want to know everything about you, ${K()}! Tell me something!`, 'happy', { type: 'free', reply: () => 'Ooh! Cool! I\'ll remember.' });
  const some = bits.sort(() => Math.random() - 0.5).slice(0, 4);
  return line(`You\'re ${K()}! ${cap(some.join(', and '))}. And you\'re my best friend!`, 'happy');
}
async function countdown(t) {
  const now = new Date();
  let target = new Date(now.getFullYear(), 11, 25), what = 'Christmas';
  if (t.includes('birthday') && kidMem.birthday) {
    const d = new Date(`${kidMem.birthday} ${now.getFullYear()}`);
    if (!isNaN(d)) { target = d; what = 'your birthday'; }
  }
  if (target < now && target.toDateString() !== now.toDateString()) target.setFullYear(now.getFullYear() + 1);
  const days = Math.round((new Date(target.toDateString()) - new Date(now.toDateString())) / 86400000);
  emote('happy', 2500);
  hud(`T-minus ${days} day${days === 1 ? '' : 's'}`);
  if (days === 0) { SFX.tada(); return line(`It's ${what} today. Happy ${what === 'Christmas' ? 'Christmas' : 'birthday'}, ${K()}!`, 'excited'); }
  return line(`${days} more sleep${days === 1 ? '' : 's'} until ${what}. Not that anyone's counting.`, 'happy');
}
async function beSilly() {
  const sillies = [
    async () => { emote('dizzy', 2500); await B.spin(1, 1500); await speak('I meant to do that. Gyroscopes say otherwise.'); },
    async () => { emote('wink', 2500); await speak('I\'ve been told my sense of humour is very dry. Like toast. Robot toast.', { noBeeps: true }); },
    async () => { emote('focused', 1500); await speak('Okay, watch this. My funniest face...', { noBeeps: true }); await sleep(600); emote('laugh', 2000); await speak('Hehehe! I can\'t even do it, I\'m laughing too much!', { noBeeps: true }); },
    async () => { emote('happy', 0, 'music'); B.wiggle(); await speak('Engaging dance subroutine. Please do not film this.', { noBeeps: true }); },
  ];
  await pick(sillies)();
  return false;
}
async function askSomething() {
  const unasked = QUESTIONS.filter((q) => !kidMem.asked[q.slot] && kidMem[q.slot] == null);
  if (unasked.length && Math.random() < 0.5) {
    const q = pick(unasked);
    return ask(q.q(), 'curious', q.yesno ? { type: 'petYesNo' } : { type: 'slot', slot: q.slot });
  }
  return ask(fresh(CHAT_QUESTIONS, 'chatq'), 'curious', { type: 'free', reply: () => pick(CHAT_REPLIES) });
}
async function inventGame() {
  emote('focused', 0);
  hud('Invention time! 🔧');
  await speak('Invention time! What should our new invention do?', { mood: 'happy' });
  return setPending({ type: 'invent', stage: 1, q: 'What should our new invention do?' });
}
async function pretendGame() {
  Life.diary('we went on a pretend adventure'); Life.satisfy('play', 0.4); Life.bondUp(3);
  const story = pick(PRETEND);
  emote('happy', 0);
  hud('Simulation loading…');
  await speak(`Starting simulation. ${story.set}`, { mood: 'excited' });
  return setPending({ type: 'pretend', story, turn: 1 });
}

async function tellStory(about = null) {
  lastActivity = 'story';
  Life.diary('I told you a story'); Life.bondUp(2);
  const hero = K();
  const me = mem.robotName || 'his glowing friend';
  const animal = about || kidMem.favAnimal || pick(['dinosaur', 'octopus', 'dragon', 'raccoon']);
  const food = kidMem.favFood || pick(['pizza', 'pancakes', 'cookies']);
  const place = pick(['the Moon', 'a secret underground lab', 'dinosaur island', 'a city made of LEGO', 'the bottom of the ocean', 'a volcano that rumbled']);
  const problem = pick(['a mountain of garbage was blocking the only road', 'every machine in the city stopped working', 'a giant storm was rolling in', 'the garbage truck was stuck in deep mud', 'the power went out across the whole town']);
  const fix = pick(['designed a robotic claw to lift it out of the way', 'built a machine out of spare parts', 'rewired the main power system', 'used a lever and some very clever maths', 'launched a rescue drone']);
  const lines = [
    `Once upon a time, there was a brilliant inventor named ${hero}, and his glowing best friend, ${me}.`,
    `One morning, they travelled to ${place}.`,
    `There they met ${/^[aeiou]/i.test(animal) ? 'an' : 'a'} ${animal}, who looked very worried, and very hungry. So ${hero} shared some ${food}.`,
    `"Thank you," said the ${animal}. "But we have a problem. ${cap(problem)}."`,
    `${hero} thought carefully. Then ${hero} had an idea, and ${fix}.`,
    `It worked perfectly. The ${animal} cheered, and the whole place was saved.`,
    `"We did it!" said ${me}. And they floated home for a big cozy nap. The end.`,
  ];
  emote('happy', 0);
  for (const l of lines) {
    await speak(l, { noBeeps: true, rate: 0.95 });
    await sleep(350);
  }
  emote('proud', 2500); SFX.tada();
  return false;
}

// ---------- Robot starts a conversation ----------
// It starts a conversation on its own only rarely: he's right there, nobody has talked for a
// good while, and the last time it tried, he answered (otherwise it leaves him be for longer).
const MIN_GAP = 12 * 60 * 1000;
let ignoredAt = 0;
export function shouldChat() {
  if (mem.settings.chatty === false) return false;
  const gap = Date.now() - ignoredAt < 45 * 60 * 1000 ? 45 * 60 * 1000 : MIN_GAP;
  return canListen && Date.now() - lastChatAt > gap && !brain.busy && !brain.game && brain.state === 'awake' && !!vision.face && vision.faceSince && Date.now() - vision.faceSince > 8000;
}

// Picks something to say: a question to learn about him, a callback to something he said, or a fun opener.
export async function startChat() {
  lastChatAt = Date.now();
  const now = Date.now();
  // Things it promised itself to ask about come first.
  const fu = Life.dueFollowup();
  if (fu) { emote('curious', 0); return ask(`${K()}, ${fu.q.charAt(0).toLowerCase() + fu.q.slice(1)}`, 'curious', { type: 'free', reply: () => pick(['Thank you for telling me.', 'Good to hear.', 'I\'m glad you told me.']) }); }
  const unasked = QUESTIONS.filter((q) => !kidMem.asked[q.slot] && kidMem[q.slot] == null);
  const hour = new Date().getHours();
  const options = [];
  const nd = Life.needs();
  if (unasked.length) options.push(['ask', 2 + nd.curiosity * 4]);
  if (kidMem.favFood || kidMem.favAnimal || kidMem.pets.length || kidMem.friends.length || kidMem.likes.length) options.push(['callback', 3]);
  const curious = L.curiousAbout();
  if (curious) options.push(['curious', 3]);
  const knownThing = L.anyKnown();
  if (knownThing) options.push(['knownThing', 1.5]);
  options.push(['fact', 1.5], ['riddle', 1 + nd.play], ['wyr', 1 + nd.play], ['knock', 1], ['joke?', 1], ['feelings', 1], ['chatq', 1.5 + nd.curiosity * 2], ['topic', 2.5], ['invent', 0.7 + nd.play], ['pretend', 0.7 + nd.play]);
  if (hour < 10 && now - (kidMem.askedMorningAt || 0) > 12 * 3600 * 1000) options.push(['morning', 4]);
  if (hour >= 15 && hour <= 19 && now - (kidMem.askedDayAt || 0) > 6 * 3600 * 1000) options.push(['day', 4]);
  const total = options.reduce((s, o) => s + o[1], 0);
  let r = Math.random() * total, choice = options[0][0];
  for (const [c, w] of options) { r -= w; if (r <= 0) { choice = c; break; } }

  switch (choice) {
    case 'ask': {
      const q = pick(unasked);
      emote('curious', 0);
      await speak(`Hey ${K()}, can I ask you something? ${q.q()}`, { mood: 'curious' });
      return setPending(q.yesno ? { type: 'petYesNo' } : { type: 'slot', slot: q.slot });
    }
    case 'callback': {
      const cbs = [];
      if (kidMem.favFood) cbs.push(() => [`${K()}, any ${kidMem.favFood} today?`, { type: 'yesno', yes: `Yum! Your favourite!`, no: `Aww. Maybe tomorrow!` }]);
      if (kidMem.favAnimal) cbs.push(() => [`I've been thinking about ${kidMem.favAnimal}s. If a ${kidMem.favAnimal} could drive any vehicle, which one do you think it would pick?`, { type: 'free', reply: () => pick(['A sensible choice, all things considered.', 'I would very much like to see that.']) }]);
      for (const p of kidMem.pets) cbs.push(() => [`How is ${p.name} doing?`, { type: 'free', reply: () => `Glad to hear it. Do give ${p.name} a pat from me.` }]);
      for (const f of kidMem.friends) cbs.push(() => [`Have you seen ${f} lately?`, { type: 'yesno', yes: `Yay! ${cap(f)} sounds like a great friend.`, no: 'Maybe soon! Tell me when you do!' }]);
      for (const l of kidMem.likes.slice(-5)) cbs.push(() => [`You once told me you like ${l}. What's the best thing about ${l}?`, { type: 'free', reply: () => pick(['A compelling argument.', 'Good answer. I may be converted.']) }]);
      const [text, p] = pick(cbs)();
      emote('happy', 0);
      await speak(text, { mood: 'happy' });
      return setPending(p);
    }
    case 'day':
      kidMem.askedDayAt = now; save();
      emote('happy', 0);
      await speak(`${K()}, how was your day?`, { mood: 'happy' });
      return setPending({ type: 'day' });
    case 'morning':
      kidMem.askedMorningAt = now; save();
      emote('joy', 0);
      return ask(`Good morning, ${K()}. Did you dream about anything last night?`, 'happy', { type: 'free', reply: () => pick(['Whoa, what a dream!', 'Ooh! Dreams are so weird and cool.', 'I was in standby. I dreamed about nothing at all, I\'m afraid.']) });
    case 'chatq': return ask(`${Addr()}, ${fresh(CHAT_QUESTIONS, 'chatq').replace(/^./, (c) => c.toLowerCase())}`, 'curious', { type: 'free', reply: () => pick(CHAT_REPLIES) });
    case 'topic': {
      // Bring up something he likes talking about most (or a random topic if none yet).
      const ranked = Object.entries(kidMem.topics).sort((a, b) => b[1] - a[1]).map((e) => e[0]);
      const name = ranked.length && Math.random() < 0.7 ? pick(ranked.slice(0, 3)) : pick(Object.keys(TOPICS));
      const tp = TOPICS[name];
      if (tp.facts.length && Math.random() < 0.5) {
        emote('surprised', 0);
        await speak(`${K()}, guess what! ${fresh(tp.facts, name + 'f')}`, { mood: 'happy' });
        return ask(pick(['Did you know that?', 'Isn\'t that cool?']), 'curious', DIDYOUKNOW);
      }
      return ask(`${K()}, ${fresh(tp.questions, name + 'q')}`, 'curious', { type: 'free', reply: () => pick(tp.replies) });
    }
    case 'curious': {
      const r = L.recall(curious);
      emote('curious', 0);
      await speak(`${Addr()}, I was reviewing my file on ${curious.name}. ${cap(r)}.`, { mood: 'curious' });
      return askLearn(curious, 1, 0);
    }
    case 'knownThing': {
      const e = knownThing;
      const lines = {
        person: [`How is ${e.name} doing?`, `Did you see ${e.name} today?`],
        place: [`Have you been to ${e.name} lately?`, `When are we going to ${e.name}?`],
        animal: [`I was reading about ${e.name}s. Do you think a ${e.name} would like a robot?`], pet: [`How is ${e.name} doing?`],
        food: [`Did you have any ${e.name} today?`],
        thing: [`Have you played with ${e.name} today?`],
        show: [`Did you watch ${e.name} today?`],
      }[e.kind] || [`Tell me more about ${e.name}.`];
      emote('happy', 0);
      return ask(pick(lines), 'curious', { type: 'free', reply: () => pick(['Ooh, cool!', 'Yay!', 'Hehe, okay!']) });
    }
    case 'invent': return inventGame();
    case 'pretend': return pretendGame();
    case 'fact': return tellFact();
    case 'riddle': return askRiddle();
    case 'wyr': return wouldYouRather();
    case 'knock': return robotKnockKnock();
    case 'joke?':
      emote('wink', 0);
      await speak(`I have a joke, ${addr()}, if you'd like to hear it.`, { mood: 'happy' });
      return setPending({ type: 'joke?' });
    case 'feelings':
      emote('curious', 0);
      await speak(`${K()}, how are you feeling right now?`, { mood: 'curious' });
      return setPending({ type: 'howareyou' });
  }
  return false;
}

// ---------- Listening turns ----------
let inTalk = false;
// Listen to Kaleb and reply. Keeps going while the robot is waiting for an answer.
export async function talk({ robotFirst = false, opener = null, firstText = null } = {}) {
  if (inTalk || brain.onboarding || !mem.met) return;
  if (!canListen) {
    // No speech recognition: still do the activity, and answer riddles itself after a pause.
    if (opener) { await opener(); if (pending?.type === 'riddle') { await sleep(5000); await speak(`The answer is... ${pending.riddle.ans}`); } pending = null; }
    return;
  }
  inTalk = true;
  brain.chatting = true;
  if (robotFirst) pending = null;
  try {
    let expect;
    if (firstText) expect = await converse(firstText);                  // "Hey Sparky, tell me a joke"
    else if (firstText === '') { await speak(pick(['Yes?', `Yes, ${addr()}?`, 'At your service.', 'I\'m listening.']), { mood: 'happy' }); expect = true; }
    else expect = opener ? await opener() : robotFirst ? await startChat() : true;
    let misses = 0;
    for (let turn = 0; turn < 40 && expect !== END && !brain.onboarding; turn++) {
      pauseMic(true);
      emote('curious', 0);
      const r = await listen(7000);
      pauseMic(false);
      if (r.error === 'network') { await speak('My speech link needs an internet connection. The buttons still work.'); break; }
      if (r.error === 'not-allowed' || r.error === 'service-not-allowed') { await speak('I don\'t have permission to use the microphone. A grown-up will need to allow it.'); break; }
      if (r.error === 'audio-capture') { await speak('The microphone is busy. Try again in a moment.'); break; }
      if (!r.text) {
        misses++;
        if (robotFirst && turn === 0) ignoredAt = Date.now();
        if (pending && pending.type !== 'open' && misses === 1) { await speak(pick([`${K()}? You still there?`, 'Hello-o? Did you go somewhere?']), { mood: 'curious' }); continue; }
        pending = null;
        if (turn > 0) emote('happy', 1500);
        break;
      }
      misses = 0;
      // A short, visible "thinking" beat: it processed what he said rather than firing back a canned line.
      const said = r.alts?.[0] || r.text;
      bus.emit('thinking', { on: true, ms: 900 });
      await sleep(Math.min(650, 220 + said.split(' ').length * 45));
      bus.emit('thinking', { on: false });
      expect = await converse(said);
      if (expect === undefined) expect = true;
    }
  } finally {
    inTalk = false;
    brain.chatting = false;
    brain.quietUntil = performance.now() + 12000; // a little pause before it starts fidgeting again
    pauseMic(false);
  }
}
export const isTalking = () => inTalk;
const OPENERS = { riddle: () => askRiddle(), story: () => tellStory(), fact: () => tellFact(), wyr: () => wouldYouRather(), invent: () => inventGame(), pretend: () => pretendGame(), chat: () => startChat(), knock: () => robotKnockKnock() };
export function chatActivity(name) { return talk({ opener: OPENERS[name] || OPENERS.chat }); }
