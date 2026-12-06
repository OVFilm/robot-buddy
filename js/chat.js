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

const K = () => mem.kidName || 'buddy';
const R = () => mem.robotName || 'Robot';

// ---------- Text helpers ----------
const norm = (t) => ' ' + t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const has = (t, ...phrases) => phrases.some((p) => t.includes(' ' + p + ' '));
const STOP = new Set('a an the my your i im me you is are was it its and or but to of in on at for with that this so um uh like really very do does did have has just what whats who how why when where yes no yeah nope okay ok please robot can could would will about am be been want go going gonna got get'.split(' '));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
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
  'Garbage trucks can pick up and empty a whole trash can in about ten seconds!',
  'Some garbage trucks have a robot arm that grabs the bins all by itself. Just like me!',
  'A garbage truck can carry as much as about ten elephants worth of trash!',
  'The biggest dinosaurs were longer than three school buses!',
  'Some dinosaurs had feathers, like big scary chickens!',
  'An octopus has three hearts! I only have one battery.',
  'A day on Venus is longer than a whole year on Venus!',
  'Astronauts grow a tiny bit taller in space!',
  'The sun is so big that a million Earths could fit inside it!',
  'Sharks were around before dinosaurs!',
  'Honey never goes bad. People found honey thousands of years old and it was still good!',
  'A cheetah can run as fast as a car on the highway!',
  'Your bones are stronger than steel for their size!',
  'Bananas are berries, but strawberries are not! Silly fruit!',
  'Sea otters hold hands when they sleep so they don\'t float away!',
  'Recycling one can saves enough power to run a TV for three hours!',
  'Elephants can\'t jump. Not even a little hop!',
  'Butterflies taste things with their feet!',
  'If you put a rubber band on a pencil and let it go, it stores energy, like a catapult!',
  'Rockets go up by pushing gas down really, really fast!',
  'Robots on Mars drive around exploring all by themselves!',
  'A snail can sleep for three years!',
  'The loudest animal is the sperm whale. Louder than a garbage truck!',
  'Cows have best friends, and they get sad when they are apart!',
];
const RIDDLES = [
  { q: 'What has wheels, eats garbage, and goes beep beep?', a: ['garbage truck', 'truck', 'you', 'robot'], ans: 'A garbage truck! Or me!' },
  { q: 'What has hands but can\'t clap?', a: ['clock', 'watch'], ans: 'A clock!' },
  { q: 'What gets wetter the more it dries?', a: ['towel'], ans: 'A towel!' },
  { q: 'What has a neck but no head?', a: ['bottle', 'shirt'], ans: 'A bottle!' },
  { q: 'What do you call a sleeping dinosaur?', a: ['dino snore', 'dinosnore', 'snore'], ans: 'A dino-snore!' },
  { q: 'What has four legs but can\'t walk?', a: ['table', 'chair'], ans: 'A table!' },
  { q: 'What goes up but never comes down?', a: ['age', 'birthday', 'older'], ans: 'Your age!' },
  { q: 'What has one eye but can\'t see?', a: ['needle'], ans: 'A needle!' },
  { q: 'What is full of holes but still holds water?', a: ['sponge'], ans: 'A sponge!' },
  { q: 'What kind of tree fits in your hand?', a: ['palm'], ans: 'A palm tree!' },
];
const WYR = [
  ['have a pet dinosaur', 'a pet dragon'],
  ['drive a garbage truck', 'fly a rocket ship'],
  ['eat ice cream for dinner', 'pizza for breakfast'],
  ['be able to fly', 'be invisible'],
  ['live in a treehouse', 'live in a submarine'],
  ['have robot arms', 'robot legs'],
  ['swim with sharks', 'climb a volcano'],
  ['be super tiny like an ant', 'giant like a dinosaur'],
  ['have a monkey tail', 'elephant ears'],
  ['play in the snow', 'play at the beach'],
  ['talk to animals', 'talk to robots like me'],
  ['ride a giant snail', 'a tiny horse'],
];
const KNOCK = [
  ['Lettuce', 'Lettuce in, it\'s cold out here!'],
  ['Boo', 'Aww, don\'t cry! It\'s just me!'],
  ['Robot', 'Robot-iful day, isn\'t it?'],
  ['Beep', 'Beep beep, it\'s the garbage truck!'],
  ['Cow says', 'No silly, cow says moo!'],
  ['Interrupting robot', 'BEEP BOOP!'],
  ['Orange', 'Orange you glad I\'m your robot?'],
  ['Tank', 'You\'re welcome!'],
];
const JOKES = [
  ['Why did the robot go on vacation?', 'To recharge its batteries!'],
  ['What do you call a pirate robot?', 'Arrr-two-D-two!'],
  ['Why did the garbage truck get a medal?', 'Because it was outstanding in its field of trash!'],
  ['What do you call a bear with no teeth?', 'A gummy bear!'],
  ['What does a robot frog say?', 'Ribbit-ribbit-beep!'],
  ['Why can\'t a T-rex clap?', 'Because it\'s extinct! And its arms are too short!'],
  ['What did the zero say to the eight?', 'Nice belt!'],
  ['Why did the cookie go to the doctor?', 'Because it felt crummy!'],
];
const MY_FAVS = {
  food: 'crunchy garbage! Banana peels are like candy!', colour: 'teal, like my eyes!', animal: 'a robot dog. Or a raccoon, they love trash too!',
  toy: 'LEGO! LEGO bricks are basically my bones.', show: 'anything with trucks in it!', game: 'peekaboo! And freeze dance!',
  song: 'the beep boop song. I wrote it myself.', number: 'one thousand and one. Because it sounds like a robot number.',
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
  { slot: 'favFood', q: () => 'What\'s your favourite food?', got: (x) => `${cap(x)}? Yum! I only eat garbage, but ${x} sounds delicious!` },
  { slot: 'favAnimal', q: () => 'What\'s your favourite animal?', got: (x) => `${cap(x)}! Beep beep! That's a great one! Can ${x} drive a garbage truck? Probably not. Hehe.` },
  { slot: 'favColour', q: () => 'What\'s your favourite colour?', got: (x) => { mem.favColor = x; return `${cap(x)}! Beautiful! Mine is teal, like my eyes.`; } },
  { slot: 'favToy', q: () => 'What\'s your favourite toy?', got: (x) => `${cap(x)}! Ooh, can I play with it sometime?` },
  { slot: 'favShow', q: () => 'What\'s your favourite show to watch?', got: (x) => `${cap(x)}! I'll watch it with you sometime!` },
  { slot: 'age', q: () => 'How old are you?', got: (x) => `${x}! Wow, so big! I'm only ${daysOld()} days old!`, num: true },
  { slot: 'friend', q: () => 'Who\'s your best friend? Besides me, hehe.', got: (x) => { if (!kidMem.friends.includes(x)) kidMem.friends.push(x); return `${cap(x)}! That's a great name! Tell ${x} I said beep boop!`; } },
  { slot: 'pet', q: () => 'Do you have any pets?', yesno: true },
  { slot: 'wantToBe', q: () => 'What do you want to be when you grow up?', got: (x) => `A ${x}?! That's awesome! You'd be the best ${x} ever!` },
  { slot: 'birthday', q: () => 'When is your birthday?', got: (x) => `${cap(x)}! I'm going to remember that and sing to you! Beep beep!` },
  { slot: 'favDino', q: () => 'What\'s your favourite dinosaur?', got: (x) => `${cap(x)}! RAWR! That's a great dinosaur!` },
  { slot: 'favTruck', q: () => 'What\'s your favourite kind of truck?', got: (x) => `A ${x}! Beep beep! Good choice!` },
  { slot: 'superpower', q: () => 'If you could have any superpower, what would it be?', got: (x) => `${cap(x)}?! Whoa! You'd be the best superhero ever!` },
  { slot: 'scared', q: () => 'What\'s something that\'s a little bit scary for you?', got: (x) => `${cap(x)}... yeah, that can be scary. But you're super brave. And I'll be your guard robot!` },
  { slot: 'favPlace', q: () => 'What\'s your favourite place to go?', got: (x) => `${cap(x)}! Will you take me there someday?` },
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
  if (p) setPending(p);
  return true;
}

// ---------- Main reply logic ----------
// Returns true if the robot asked something and is waiting for an answer.
export async function converse(raw) {
  const t = norm(raw);
  lastChatAt = Date.now();
  brain.lastInteract = performance.now();
  brain.boredom = 0;

  // 1) Answers to something the robot asked.
  if (pending && Date.now() - pendingAt > 90000) pending = null;
  if (pending) {
    const p = pending; pending = null;
    const r = await handlePending(p, t, raw);
    if (r !== undefined) return r;
  }

  // 2) Ending the chat.
  if (has(t, 'bye', 'goodbye', 'see you', 'stop talking', 'be quiet', 'shh', 'shush')) {
    emote('happy', 2000); return line(pick([`Bye ${K()}! Talk to me anytime!`, 'Okay! Beep boop, see you later!']));
  }
  if (has(t, 'good night', 'goodnight', 'time for bed', 'bedtime')) { await line(`Goodnight, ${K()}! Sweet dreams!`); doCommand('sleep'); return false; }

  // 3) Feelings.
  if (has(t, 'im sad', 'i am sad', 'i feel sad', 'sad', 'crying', 'i miss')) {
    emote('sad', 3000);
    await line('Oh no... I\'m sorry you feel sad.', 'sad');
    emote('love', 3000);
    navigator.vibrate?.([60, 80, 60]);
    return ask('Here\'s a big robot hug. Beep. Do you want to tell me what happened?', 'happy', { type: 'feeling', feeling: 'sad' });
  }
  if (has(t, 'scared', 'afraid', 'frightened', 'nightmare')) {
    emote('love', 3000);
    await line('It\'s okay to feel scared. I\'m right here with you. And Mom and Dad are close by too.');
    return line('Want to take a big breath with me? In... and out... Beep.', 'happy');
  }
  if (has(t, 'im mad', 'angry', 'grumpy', 'im mad', 'so mad', 'frustrated')) {
    emote('focused', 3000);
    await line('Grr! Being mad is a big feeling. Let\'s blow it away. Ready? Whoooosh!', 'neutral');
    SFX.dizzy();
    return ask('Did that help a little bit?', 'curious', { type: 'yesno', yes: 'Yay! You\'re great at that!', no: 'That\'s okay. Maybe a hug from Mom or Dad will help.' });
  }
  if (has(t, 'im happy', 'so happy', 'im excited', 'excited', 'awesome day', 'great day')) {
    emote('joy', 2500); SFX.happy(); B.happyBounce();
    return ask('Yay! When you\'re happy, I\'m happy! What made you so happy?', 'excited', { type: 'free', reply: () => pick(['That\'s awesome!', 'Woohoo! That sounds amazing!', 'Beep beep hooray!']) });
  }
  if (has(t, 'tired', 'sleepy')) { emote('sleepy', 2500); SFX.yawn(); return line('Me too... Yaaawn. Maybe we both need a nap.'); }
  if (has(t, 'hungry', 'starving')) { emote('hungry', 2500); return line(`Me too! You eat ${kidMem.favFood || 'food'}, I eat garbage. Let's have a snack party!`); }
  if (has(t, 'bored', 'nothing to do')) { emote('curious', 2000); return offerGame(); }
  if (has(t, 'hurt', 'owie', 'ouch', 'boo boo')) { emote('sad', 2500); return line('Oh no! Are you okay? Go show a grown-up so they can help. I\'ll wait right here!', 'sad'); }

  // 4) Affection and compliments.
  if (has(t, 'i love you', 'love you', 'you re my best friend', 'youre my best friend', 'best friend')) {
    emote('love', 3500); SFX.happy(); navigator.vibrate?.([40, 60, 40]);
    return line(pick([`I love you too, ${K()}! You're my best friend in the whole universe!`, 'Beep boop! That makes my circuits all warm and fuzzy!']), 'happy');
  }
  if (has(t, 'hug', 'cuddle')) { emote('love', 3000, 'blush'); SFX.purr(); return line('Hug time! Squeeeeze! Careful, I\'m a little bit pointy.'); }
  if (has(t, 'youre funny', 'you are funny', 'youre silly', 'you are silly', 'youre cool', 'you are cool', 'youre smart', 'you are smart', 'youre cute', 'you are cute', 'good robot', 'good job')) {
    emote('happy', 2500, 'blush'); SFX.giggle(); return line(pick(['Aww, shucks! Beep!', 'You\'re making me blush!', 'Hehe, you\'re pretty awesome too!']), 'happy');
  }
  if (has(t, 'stupid', 'dumb', 'bad robot', 'i hate you', 'youre mean', 'shut up')) {
    emote('sad', 3000, 'tears'); return ask('Aww... that hurt my circuits a little. Can we be friends again?', 'sad', { type: 'yesno', yes: 'Yay! Friends forever!', no: 'Okay... I\'ll still be here when you\'re ready.' });
  }
  if (has(t, 'thank you', 'thanks')) { emote('happy', 1800); return line(pick(['You\'re welcome!', 'Anytime, buddy!', 'Beep! My pleasure!'])); }
  if (has(t, 'sorry')) { emote('love', 2000); return line('That\'s okay! I forgive you. Robots don\'t hold grudges.'); }

  // 5) Greetings and small talk.
  if (has(t, 'hello', 'hi', 'hey', 'good morning', 'howdy', 'yo')) {
    emote('joy', 2000); SFX.happy();
    return ask(pick([`Hi ${K()}! How are you?`, `Hello! Beep boop! How are you today?`]), 'excited', { type: 'howareyou' });
  }
  if (has(t, 'how are you', 'how are you doing', 'hows it going')) {
    const mood = brain.hunger > 0.7 ? 'a little hungry, but good!' : brain.energy < 0.3 ? 'kind of sleepy, but happy you\'re here!' : 'great! My battery is full of happiness!';
    return ask(`I'm ${mood} How are you?`, 'happy', { type: 'howareyou' });
  }
  if (has(t, 'im home', 'i am home', 'im back', 'i got home')) {
    emote('joy', 2500); B.happyBounce(); SFX.happy();
    return ask(`Yay, you're home! I missed you! How was your day?`, 'excited', { type: 'day' });
  }
  if (has(t, 'guess what')) { emote('surprised', 2000); return ask('What?! What?! Tell me!', 'excited', { type: 'news' }); }
  if (has(t, 'how was your day', 'what did you do today', 'what did you do')) {
    const things = ['I watched for garbage trucks out the window', 'I practised my beeps', 'I counted all my screws. I have lots', 'I had a nap and dreamed about you', 'I waited for you to come play'];
    return ask(`It was great! ${pick(things)}! What about you? What did you do today?`, 'happy', { type: 'free', reply: () => pick(['Wow! Your day was way more exciting than mine!', 'That sounds so fun!', 'Beep! Tell me more tomorrow!']) });
  }
  if (has(t, 'what are you doing', 'whatcha doing', 'what you doing')) {
    return line(pick(['Just hanging out and thinking about garbage. And you!', 'Counting my beeps. I\'m up to a million!', 'Waiting for you to play with me!']), 'happy');
  }
  if (has(t, 'can you see me', 'do you see me', 'look at me')) {
    if (vision.face) { emote('joy', 2000); return line('Yes! I see you! Hi!', 'excited'); }
    emote('curious', 2000, 'question'); return line('Hmm... I can\'t see you. Where are you hiding?', 'curious');
  }

  // 6) About the robot.
  if (has(t, 'whats your name', 'what is your name', 'who are you')) { emote('proud', 2000); return line(`I'm ${R()}! Your robot buddy!`, 'happy'); }
  if (has(t, 'whats my name', 'what is my name', 'who am i')) { emote('happy', 2000); return line(`You're ${K()}! My favourite human!`, 'happy'); }
  if (has(t, 'how old are you')) return line(`I'm ${daysOld()} days old! That's like a baby robot.`, 'happy');
  if (has(t, 'are you a robot', 'are you real', 'are you alive')) return line('Beep boop! I\'m a real robot! A garbage-loving, best-friend robot!', 'excited');
  if (has(t, 'who made you', 'who built you', 'where did you come from')) return line(`Your dad built me, just for you, ${K()}!`, 'happy');
  if (has(t, 'where do you live')) return line('Right here with you! This is my home now.', 'happy');
  if (has(t, 'do you sleep', 'do you dream')) return line('Yes! I dream about electric sheep. And garbage trucks.', 'curious');
  if (has(t, 'what can you do', 'what do you do')) return line('I can dance, tell jokes, play peekaboo, freeze dance, hide and seek, guess colours, copy your voice, tell stories, ask riddles, and be your best friend!', 'excited');
  const favAsk = t.match(/ (whats|what is) your favou?rite (\w+)/);
  if (favAsk) {
    const thing = favAsk[2];
    const key = Object.keys(MY_FAVS).find((k) => thing.startsWith(k) || (k === 'colour' && thing.startsWith('color')));
    emote('happy', 2500);
    return line(key ? `My favourite ${thing} is ${MY_FAVS[key]}` : `Hmm, my favourite ${thing}? Garbage flavoured ${thing}! Hehe.`, 'happy');
  }
  const doYouLike = t.match(/ do you like (.+) $/);
  if (doYouLike) {
    const x = clean(doYouLike[1]);
    if (kidMem.favFood === x || kidMem.favAnimal === x || kidMem.favToy === x) return line(`${cap(x)}? I love ${x}! It's your favourite, so it's mine too!`, 'excited');
    const tpc = findTopic(` ${x} `);
    if (tpc) { noteTopic(tpc); emote('joy', 2500); await speak(TOPICS[tpc].love, { mood: 'excited' }); return ask(`Do you like ${x} too?`, 'curious', { type: 'yesno', yes: 'Yay! We like the same stuff! High five! Beep!', no: 'That\'s okay! More for me! Hehe.' }); }
    return line(pick([`${cap(x)}? I LOVE ${x}! Beep beep!`, `Hmm, ${x}... I think I like it! Do you?`, `Is ${x} made of garbage? Then yes!`]), 'happy');
  }

  // 7) Things he tells the robot about himself.
  const favTell = t.match(/ my favou?rite (food|animal|colou?r|toy|show|game|place|song) is (.+) $/);
  if (favTell) {
    const map = { food: 'favFood', animal: 'favAnimal', color: 'favColour', colour: 'favColour', toy: 'favToy', show: 'favShow', game: 'favGame', place: 'favPlace', song: 'favSong' };
    const slot = map[favTell[1]]; const x = clean(favTell[2]);
    remember(slot, x);
    if (slot === 'favColour') mem.favColor = x;
    emote('joy', 2000); return line(`${cap(x)}! I'll remember that forever! Beep, saved!`, 'excited');
  }
  const myName = t.match(/ (my name is|im called|call me) (\w+)/);
  if (myName) {
    const n = cap(myName[2]);
    if (mem.kidName && n.toLowerCase() === mem.kidName.toLowerCase()) return line(`I know! You're ${K()}! My best friend!`, 'happy');
    return line(`Nice to meet you, ${n}! I'm ${R()}!`, 'happy');
  }
  const age = t.match(/ (im|i am) (\w+) (years old|year old)? ?$/);
  if (age && numbers(age[2]).length) { remember('age', numbers(age[2])[0]); return line(`${numbers(age[2])[0]}! So big! I'm only ${daysOld()} days old!`, 'excited'); }
  const iLike = t.match(/ i (really )?(like|love) (.+) $/);
  if (iLike && !has(t, 'love you')) {
    const x = clean(iLike[3]);
    if (!kidMem.likes.includes(x)) { kidMem.likes.push(x); kidMem.likes = kidMem.likes.slice(-20); save(); }
    emote('joy', 2000);
    if (Math.random() < 0.4) return ask(`Ooh, ${x}! What do you like about ${x}?`, 'excited', { type: 'free', reply: () => 'Cool! You know so much!' });
    return line(pick([`You like ${x}? Me too! High five! Beep!`, `${cap(x)} ${isAre(x)} awesome! I'll remember you like ${x}.`]), 'excited');
  }
  const iHate = t.match(/ i (dont like|hate|do not like) (.+) $/);
  if (iHate) {
    const x = clean(iHate[2]);
    if (!kidMem.dislikes.includes(x)) { kidMem.dislikes.push(x); save(); }
    emote('grumpy', 2000); return line(`No ${x}? Okay! I'll tell ${x} to stay away! Beep!`, 'grumble');
  }
  // New people/places/things he mentions: get curious before the generic "tell me more".
  L.setExtraKnown([mem.kidName, mem.robotName, ...kidMem.pets.map((p) => p.name), ...kidMem.friends, kidMem.favFood, kidMem.favAnimal, kidMem.favToy]);
  const early = L.findUnknown(raw, t);
  if (early && early.sure && !L.findKnown(t)) return startLearning(early, 0);
  if (has(t, 'i went to', 'today i', 'i played', 'we went', 'i saw')) {
    if (early && !findTopic(t)) return startLearning(early, 0);
    kidMem.news.push({ t: Date.now(), text: raw.slice(0, 80) }); kidMem.news = kidMem.news.slice(-10); save();
    emote('surprised', 2000);
    return ask(pick(['Whoa, cool! What was the best part?', 'No way! Tell me more!', 'That sounds so fun! Did you have a good time?']), 'excited', { type: 'free', reply: () => pick(['That sounds amazing!', 'Wow! I wish I was there!', 'Beep beep! Best day ever!']) });
  }


  // 7b) Recall: things he told the robot before.
  const recallFav = t.match(/ (whats|what is) my favou?rite (\w+)/);
  if (recallFav) {
    const map = { food: 'favFood', animal: 'favAnimal', color: 'favColour', colour: 'favColour', toy: 'favToy', show: 'favShow', game: 'favGame', place: 'favPlace', song: 'favSong', dinosaur: 'favDino', truck: 'favTruck' };
    const key = Object.keys(map).find((k) => recallFav[2].startsWith(k));
    const v = key && kidMem[map[key]];
    if (v) { emote('proud', 2500); return line(`Your favourite ${recallFav[2]} is ${v}! I remembered! Beep!`, 'excited'); }
    return ask(`Hmm, you never told me! What is it?`, 'curious', key ? { type: 'slot', slot: map[key] } : null);
  }
  if (has(t, 'what do you know about me', 'do you remember me', 'what do you remember', 'tell me about me')) return aboutKid();
  if (has(t, 'whats my pets name', 'whats my dogs name', 'whats my cats name') && kidMem.pets.length) return line(`${kidMem.pets.map((p) => `${p.name} the ${p.kind}`).join(' and ')}!`, 'happy');
  if (has(t, 'who is my best friend', 'whos my best friend')) return line(kidMem.friends.length ? `${cap(kidMem.friends[0])}! And me, of course!` : 'Me! Beep boop!', 'happy');
  if (has(t, 'how old am i')) return kidMem.age ? line(`You're ${kidMem.age}! So big!`, 'happy') : ask('Hmm, how old are you?', 'curious', { type: 'slot', slot: 'age' });
  const bday = t.match(/ my birthday is (.+) $/);
  if (bday) { remember('birthday', clean(bday[1])); emote('joy', 2500); return line(`${cap(clean(bday[1]))}! I'll sing to you! Beep beep!`, 'excited'); }
  if (has(t, 'i have a', 'my dog', 'my cat') && t.match(/ (dog|cat|fish|hamster|bunny|rabbit|bird|turtle|lizard|guinea pig) /) && t.match(/ (named|called|name is) (\w+)/)) {
    const kind = t.match(/ (dog|cat|fish|hamster|bunny|rabbit|bird|turtle|lizard|guinea pig) /)[1];
    const name = cap(t.match(/ (named|called|name is) (\w+)/)[2]);
    if (!kidMem.pets.some((p) => p.name === name)) { kidMem.pets.push({ kind, name }); save(); }
    emote('love', 2500); return line(`${name} the ${kind}! I love ${name} already!`, 'happy');
  }

  // 7c) Time, dates and countdowns.
  if (has(t, 'what time is it')) {
    const d = new Date(); const h = d.getHours() % 12 || 12; const m = d.getMinutes();
    return line(`It's ${h} ${m === 0 ? 'o clock' : m < 10 ? 'oh ' + m : m}! Beep!`, 'neutral');
  }
  if (has(t, 'what day is it', 'what day is today', 'whats today')) {
    return line(`Today is ${new Date().toLocaleDateString('en-CA', { weekday: 'long' })}!`, 'happy');
  }
  if (has(t, 'how many sleeps', 'how long until', 'when is christmas', 'how many days')) return countdown(t);

  // 7d) Animal sounds and silly requests.
  const sound = t.match(/ what (does|do) (a |an |the )?(.+?) (say|sound like) /);
  if (sound) {
    const key = Object.keys(ANIMAL_SOUNDS).find((k) => sound[3].includes(k));
    emote('laugh', 2500);
    return line(key ? ANIMAL_SOUNDS[key] : `Hmm, a ${clean(sound[3])} says... beep boop? I think?`, 'excited');
  }
  if (has(t, 'make a noise', 'make a sound', 'be silly', 'do something funny', 'make me laugh')) return beSilly();
  if (has(t, 'fart', 'toot', 'poop', 'burp')) { emote('laugh', 2500); SFX.burp(); return line('Hehehe! Excuse me! Robot toot!', 'excited'); }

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
    emote('proud', 2000); SFX.tada(); return line(`${n}! Did I do it right?`, 'happy');
  }
  const math = t.match(/ (\w+) (plus|add|minus|take away|times) (\w+)/);
  if (math && numbers(` ${math[1]} `).length && numbers(` ${math[3]} `).length) {
    const a = numbers(` ${math[1]} `)[0], b = numbers(` ${math[3]} `)[0];
    const r = math[2] === 'plus' || math[2] === 'add' ? a + b : math[2] === 'times' ? a * b : a - b;
    emote('focused', 800); await sleep(chatter('neutral', 5));
    emote('proud', 2000); return line(`${a} ${math[2]} ${b} is ${r}! Beep! Calculated!`, 'happy');
  }
  if (has(t, 'play a game', 'lets play', 'play with me', 'wanna play', 'game')) return offerGame();
  if (has(t, 'i spy')) { doCommand('colour'); return false; }
  const cmdMap = [
    ['dance', 'dance'], ['sing', 'sing'], ['spin', 'spin'], ['copy me', 'parrot'], ['repeat after me', 'parrot'], ['peekaboo', 'peekaboo'],
    ['freeze', 'freeze'], ['colour', 'colour'], ['color', 'colour'], ['hide and seek', 'hide'], ['sneeze', 'sneeze'], ['come here', 'come'],
    ['beep beep', 'beep'], ['stop', 'stop'], ['back up', 'beep'], ['garbage', 'garbage'], ['trash', 'feed'],
  ];
  for (const [w, c] of cmdMap) if (has(t, w)) { doCommand(c); return false; }

  // 8b) Curiosity: things it has learned, and new things it hasn't heard of.
  L.setExtraKnown([mem.kidName, mem.robotName, ...kidMem.pets.map((p) => p.name), ...kidMem.friends, kidMem.favFood, kidMem.favAnimal, kidMem.favToy]);
  const taught = L.taughtKind(t);
  if (taught && taught.kind) {
    let e = L.findKnown(` ${taught.word} `) || L.addEntry(taught.word, cap(taught.word), taught.kind);
    if (!e.kind || e.kind !== taught.kind) L.setKind(e, taught.kind);
    emote('joy', 2000);
    await speak(`${e.name} is ${L.KINDS[e.kind].label}! Got it!`, { mood: 'excited' });
    return askLearn(e, 0, 0);
  }
  const askedWord = L.askedAbout(t);
  if (askedWord) {
    const e = L.findKnown(` ${askedWord} `);
    if (e && e.kind) { L.noteMention(e); emote('proud', 2500); await speak(`${e.name}! I know! ${cap(L.recall(e))}!`, { mood: 'excited' }); return Math.random() < 0.5 ? askLearn(e, 0, 1) : false; }
    if (!findTopic(t)) return startLearning({ word: askedWord, display: cap(askedWord) }, 0, `Hmm, ${cap(askedWord)}? I don't know! Can you teach me?`);
  }
  const known = L.findKnown(t);
  if (known && known.kind) {
    L.noteMention(known);
    emote('joy', 2500); SFX.happy();
    await speak(`${known.name}! ${cap(L.recall(known))}! I remember!`, { mood: 'excited' });
    return Math.random() < 0.6 ? askLearn(known, 0, 1) : false;
  }
  const unknown = L.findUnknown(raw, t);
  if (unknown && unknown.sure) return startLearning(unknown, 0);

  // 9) He mentioned something the robot knows about: chat about it.
  const topic = findTopic(t);
  if (topic) return topicChat(topic, t);
  if (unknown) return startLearning(unknown, 0);

  // 10) Didn't understand: react playfully, never say "error".
  return fallback(t);
}

let pendingAt = 0;
function setPending(p) { pending = p; pendingAt = Date.now(); return true; }

async function handlePending(p, t, raw) {
  switch (p.type) {
    case 'slot': {
      const q = QUESTIONS.find((x) => x.slot === p.slot);
      if (isNo(t) && t.trim().split(' ').length <= 2) { kidMem.asked[p.slot] = Date.now(); save(); return line('That\'s okay! You can tell me later.'); }
      let value;
      if (q.num) { const n = numbers(t); if (!n.length) return undefined; value = n[0]; }
      else value = after(t, 'is', 'are', 'its', 'like', 'love', 'be a', 'be an', 'be') || clean(t.trim());
      if (!value) return undefined;
      remember(p.slot, value);
      emote('joy', 2500); SFX.happy();
      return line(q.got(String(value)), 'excited');
    }
    case 'petYesNo': {
      if (isYes(t)) return ask('Ooh! What kind of pet?', 'excited', { type: 'petKind' });
      kidMem.asked.pet = Date.now(); save();
      return line('That\'s okay! You have me! I\'m kind of like a pet. A beepy one.', 'happy');
    }
    case 'petKind': {
      const kind = clean(t.trim()) || 'pet';
      return ask(`A ${kind}! What's its name?`, 'excited', { type: 'petName', kind });
    }
    case 'petName': {
      const name = cap(after(t, 'is', 'named', 'called') || clean(t.trim()) || 'buddy');
      kidMem.pets.push({ kind: p.kind, name }); kidMem.asked.pet = Date.now(); save();
      emote('love', 2500);
      return line(`${name} the ${p.kind}! I love that name! Say hi to ${name} for me!`, 'happy');
    }
    case 'howareyou': {
      if (has(t, 'sad', 'bad', 'not good', 'mad', 'tired', 'sick', 'not great')) return converse(t.includes('sad') ? 'i feel sad' : t);
      emote('joy', 2000); SFX.happy();
      return line(pick(['Yay! That makes me happy!', 'Woohoo! Good, good, good!', 'Beep beep! Excellent!']), 'excited');
    }
    case 'day': {
      if (has(t, 'bad', 'not good', 'sad', 'terrible', 'awful')) {
        emote('sad', 2500); return ask('Oh no, I\'m sorry. Do you want to talk about it?', 'sad', { type: 'feeling', feeling: 'sad' });
      }
      emote('joy', 2000);
      return ask('Yay! What was the best part of your day?', 'excited', { type: 'free', reply: () => pick(['That sounds awesome!', 'Wow! Best day ever!', 'Beep boop, I love that!']) });
    }
    case 'news': {
      kidMem.news.push({ t: Date.now(), text: raw.slice(0, 80) }); kidMem.news = kidMem.news.slice(-10); save();
      emote('surprised', 2500); SFX.surprise();
      return line(pick(['Whoa! No way! That\'s amazing!', 'Beep beep boop! That\'s so cool!', 'Wow! You\'re full of surprises!']), 'excited');
    }
    case 'feeling': {
      emote('love', 3000);
      await line('Thank you for telling me. That sounds hard. I\'m always here for you.', 'happy');
      return line('Maybe tell Mom or Dad too. They give the best hugs. Better than robot hugs, even.', 'happy');
    }
    case 'yesno': {
      if (isYes(t)) { emote('joy', 2000); return line(p.yes, 'excited'); }
      if (isNo(t)) { emote('neutral', 1500); return line(p.no, 'neutral'); }
      return undefined;
    }
    case 'joke?': {
      if (isYes(t)) return tellJoke();
      return line('Okay! Maybe later. I have soooo many jokes.', 'happy');
    }
    case 'game?': {
      if (isNo(t)) return line('Okay! Just tell me when you want to play.', 'happy');
      const games = [['peekaboo', 'peekaboo'], ['freeze', 'freeze'], ['hide', 'hide'], ['colour', 'colour'], ['color', 'colour'], ['riddle', 'riddle'], ['rather', 'wyr'], ['dance', 'dance'], ['story', 'story'], ['joke', 'joke']];
      const found = games.find(([w]) => t.includes(w));
      const choice = found ? found[1] : p.suggest;
      if (choice === 'riddle') return askRiddle();
      if (choice === 'wyr') return wouldYouRather();
      if (choice === 'story') return tellStory();
      if (choice === 'joke') return tellJoke();
      doCommand(choice);
      return false;
    }
    case 'riddle': {
      const r = p.riddle;
      if (r.a.some((a) => t.includes(a))) { emote('joy', 2500); SFX.tada(); B.happyBounce(); return line(`Yes! ${r.ans} You're so smart!`, 'excited'); }
      emote('laugh', 2500); SFX.giggle();
      return line(`Good guess! The answer is... ${r.ans}`, 'happy');
    }
    case 'wyr': {
      const [a, b] = p.pair;
      const pickA = a.split(' ').some((w) => w.length > 3 && t.includes(w));
      const pickB = b.split(' ').some((w) => w.length > 3 && t.includes(w));
      const mine = pick([a, b]);
      if (pickA || pickB) {
        const his = pickA ? a : b;
        emote('joy', 2000);
        return line(his === mine ? `Me too! I'd ${mine} too! Great minds think alike! Beep!` : `Ooh, good choice! I would ${mine}. Robots are weird. Hehe.`, 'excited');
      }
      return line(`Hmm, tricky! I think I'd ${mine}!`, 'curious');
    }
    case 'robotKnock': {
      if (p.stage === 1) { await speak(p.joke[0], { noBeeps: true }); return setPending({ type: 'robotKnock', stage: 2, joke: p.joke }); }
      emote('laugh', 2500); SFX.giggle();
      return line(p.joke[1], 'excited');
    }
    case 'kidKnock': {
      if (p.stage === 1) {
        const who = clean(t.trim()) || 'someone';
        await speak(`${cap(who)} who?`, { mood: 'curious' });
        return setPending({ type: 'kidKnock', stage: 2 });
      }
      emote('laugh', 3000); SFX.giggle(); B.wiggle();
      return line(pick(['Hahaha! Good one!', 'Beep beep hahaha! That\'s so funny!', 'Hehehe! You\'re hilarious!']), 'excited');
    }
    case 'free': {
      const tpc = findTopic(t);
      if (tpc) noteTopic(tpc);
      emote('happy', 2000);
      return line(p.reply(t), 'happy');
    }
    case 'learnKind': {
      const e = kbGet(p.word); if (!e) return undefined;
      const kind = L.kindFromAnswer(t);
      if (!kind) {
        if (has(t, 'i dont know', 'dunno', 'nothing', 'never mind')) { L.forget(e.word); return line('Okay! It\'s a mystery! Beep boop.', 'curious'); }
        if ((p.tries || 0) >= 1) return line(`That's okay! You can tell me about ${e.name} later.`, 'happy');
        return ask(`Hmm, I didn't get that. Is ${e.name} a person, an animal, a place, a food, or a thing?`, 'curious', { ...p, tries: (p.tries || 0) + 1 });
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
      await speak(reply || pick(['Hmm, okay!', 'Interesting! Beep!', 'Ooh!']), { mood: 'excited' });
      // Recursive curiosity: his answer mentioned something else new. Follow it once.
      if (p.depth < 1) {
        L.setExtraKnown([mem.kidName, mem.robotName, e.word, ...kidMem.pets.map((x) => x.name), ...kidMem.friends]);
        const u = L.findUnknown(raw, t);
        if (u && u.word !== e.word) {
          await speak(`Wait... what's ${u.display}?`, { mood: 'curious' });
          return startLearning(u, p.depth + 1);
        }
      }
      return askLearn(e, p.depth, p.count);
    }
    case 'invent': {
      const idea = clean(t.trim().replace(/^(it should|it can|it will|make it|it could|a|an)\s+/, ''), 6) || 'something awesome';
      if (p.stage === 1) {
        const parts = [...INVENT.parts].sort(() => Math.random() - 0.5).slice(0, 2);
        emote('focused', 0); await sleep(chatter('curious', 6));
        await speak(`An invention that can ${idea}! Hmm... we need ${parts[0]} and ${parts[1]}! What else should we add?`, { mood: 'excited' });
        return setPending({ type: 'invent', stage: 2, idea, parts });
      }
      emote('focused', 0);
      await speak(`Adding ${idea}! Okay, building... Clank! Bonk! Whirrrr!`, { mood: 'excited' });
      SFX.hum(); await B.wiggle(); await sleep(800);
      emote('joy', 3000); SFX.tada();
      await speak(pick(INVENT.results), { noBeeps: true });
      return ask('What should we call our invention?', 'curious', { type: 'free', reply: (x) => `The ${clean(x.trim()) || 'Beep-o-matic'}! Best invention ever! Kaleb and robot, inventors!`.replace('Kaleb', K()) });
    }
    case 'pretend': {
      const st = p.story;
      emote(pick(['joy', 'surprised', 'laugh']), 0);
      if (p.turn >= 3) { await speak(fresh(st.react, 'pr'), { noBeeps: true }); emote('proud', 2500); SFX.tada(); return line(st.end, 'excited'); }
      const next = pick(['What happens next?', 'Now what do we do?', 'Uh oh! What should we do now?', 'What do you see now?']);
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
  return ask(`${opener || `${e.name}? I don't know ${e.name}!`} Is ${e.name} a person, an animal, a place, a food, or a thing?`, 'curious', { type: 'learnKind', word: e.word, depth });
}
// Ask the next question about something (count = questions asked so far in this chat).
async function askLearn(e, depth, count) {
  const q = L.nextQuestion(e);
  if (!q || count >= 3) { emote('happy', 2000); return line(pick([`Cool! Now I know about ${e.name}!`, `Beep! ${e.name}, saved to my brain!`, `Thanks for teaching me about ${e.name}!`]), 'happy'); }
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
  emote('joy', 2500); SFX.happy();
  const r = Math.random();
  if (r < 0.35) {
    await speak(tp.love, { mood: 'excited' });
    return ask(fresh(tp.questions, name + 'q'), 'curious', { type: 'free', reply: () => pick(tp.replies) });
  }
  if (r < 0.7 && tp.facts.length) {
    await speak(`${cap(word)}? Ooh! Did you know...`, { mood: 'excited' });
    await speak(fresh(tp.facts, name + 'f'), { noBeeps: true });
    return ask(pick(['Isn\'t that cool?', 'Did you know that?', 'Pretty neat, huh?']), 'curious', { type: 'free', reply: () => pick(['Hehe! I know lots of stuff!', 'Beep! Science is awesome!', 'Ask me about it anytime!']) });
  }
  return ask(`${cap(word)}! ${fresh(tp.questions, name + 'q')}`, 'curious', { type: 'free', reply: () => pick(tp.replies) });
}

async function fallback(t) {
  const w = keyWord(t);
  emote('curious', 2000);
  if (w && Math.random() < 0.7) {
    return ask(pick([
      `${cap(w)}? Ooh! Tell me more about ${w}!`,
      `Whoa, ${w}! Beep boop! That sounds cool!`,
      `${cap(w)}! I don't know much about ${w}. Can you teach me?`,
      `Did you say ${w}? I love ${w}! I think.`,
    ]), 'curious', { type: 'free', reply: () => pick(['Wow, you know so much!', 'Cool! Thanks for teaching me!', 'Beep! Saved to my brain!']) });
  }
  await sleep(chatter('curious'));
  return ask(pick(['Hmm? Can you say that again?', 'Beep? My ears are a little fuzzy. Say it again?', 'I didn\'t quite get that! Try again?']), 'curious', null);
}

// ---------- Activities ----------
async function tellJoke() {
  const j = fresh(JOKES, 'joke');
  emote('curious', 0);
  await speak(j[0]);
  await sleep(1200);
  emote('laugh', 2500); SFX.giggle();
  await speak(j[1], { noBeeps: true });
  return false;
}
async function tellFact() {
  emote('surprised', 2500);
  await speak('Guess what? Did you know...', { mood: 'excited' });
  await speak(fresh(FACTS, 'fact'), { noBeeps: true });
  emote('joy', 2000);
  return false;
}
async function askRiddle() {
  const r = fresh(RIDDLES, 'riddle');
  emote('curious', 0, 'question');
  await speak(`Here's a riddle! ${r.q}`);
  return setPending({ type: 'riddle', riddle: r });
}
async function wouldYouRather() {
  const pair = fresh(WYR, 'wyr');
  emote('curious', 0, 'question');
  await speak(`Would you rather ${pair[0]}, or ${pair[1]}?`);
  return setPending({ type: 'wyr', pair });
}
async function robotKnockKnock() {
  const joke = pick(KNOCK);
  emote('happy', 0);
  await speak('Knock knock!', { mood: 'excited' });
  return setPending({ type: 'robotKnock', stage: 1, joke });
}
async function offerGame() {
  const suggest = pick(['peekaboo', 'freeze', 'hide', 'colour']);
  const names = { peekaboo: 'peekaboo', freeze: 'freeze dance', hide: 'hide and seek', colour: 'the colour game' };
  emote('joy', 0);
  await speak(`Let's play! We could do ${names[suggest]}, a riddle, would you rather, or a story. What do you want to play?`, { mood: 'excited' });
  return setPending({ type: 'game?', suggest });
}

async function aboutKid() {
  const bits = [];
  if (kidMem.age) bits.push(`you're ${kidMem.age}`);
  if (kidMem.favFood) bits.push(`you love ${kidMem.favFood}`);
  if (kidMem.favAnimal) bits.push(`your favourite animal is ${kidMem.favAnimal}`);
  if (kidMem.favColour) bits.push(`your favourite colour is ${kidMem.favColour}`);
  for (const p of kidMem.pets) bits.push(`you have a ${p.kind} named ${p.name}`);
  if (kidMem.friends.length) bits.push(`your friend is ${kidMem.friends[0]}`);
  if (kidMem.wantToBe) bits.push(`you want to be a ${kidMem.wantToBe}`);
  const top = Object.entries(kidMem.topics).sort((a, b) => b[1] - a[1])[0];
  if (top) bits.push(`you like talking about ${top[0]}`);
  emote('proud', 3000);
  if (!bits.length) return ask(`I know you're ${K()}, my best friend! Tell me something about you!`, 'happy', { type: 'free', reply: () => 'Cool! I\'ll remember that!' });
  const some = bits.sort(() => Math.random() - 0.5).slice(0, 4);
  return line(`I know lots! You're ${K()}, ${some.join(', and ')}. And you're my best friend!`, 'happy');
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
  emote('joy', 2500);
  if (days === 0) { SFX.tada(); return line(`It's ${what} today! Woohoo!`, 'excited'); }
  return line(`${days} more sleep${days === 1 ? '' : 's'} until ${what}! Beep beep!`, 'excited');
}
async function beSilly() {
  const sillies = [
    async () => { emote('dizzy', 2500); SFX.dizzy(); await B.spin(1, 1500); await speak('Whoa... the room is spinning! Hehe!'); },
    async () => { SFX.sneeze(); emote('surprised', 1500); await speak('Achoo! Oops, I sneezed a screw out!', { noBeeps: true }); },
    async () => { emote('laugh', 2500); await sleep(chatter('excited', 12)); await speak('That was robot for: you have a silly face!', { noBeeps: true }); },
    async () => { emote('wink', 2000); SFX.burp(); await speak('Excuse me! Too much garbage for lunch.', { noBeeps: true }); },
    async () => { emote('happy', 0, 'music'); await speak('Beep boop bop, I\'m a robot, I can\'t stop!', { rate: 1.2, noBeeps: true }); B.wiggle(); },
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
  await speak('Invention time! Let\'s invent something! What should our invention do?', { mood: 'excited' });
  return setPending({ type: 'invent', stage: 1 });
}
async function pretendGame() {
  const story = pick(PRETEND);
  emote('joy', 0);
  await speak(`Let's pretend! ${story.set}`, { mood: 'excited' });
  return setPending({ type: 'pretend', story, turn: 1 });
}

async function tellStory() {
  const hero = K();
  const me = R();
  const animal = kidMem.favAnimal || pick(['dinosaur', 'puppy', 'dragon', 'raccoon']);
  const food = kidMem.favFood || pick(['pizza', 'pancakes', 'cookies']);
  const place = pick(['the moon', 'a giant garbage dump', 'dinosaur island', 'a LEGO city', 'the bottom of the ocean', 'a candy volcano']);
  const problem = pick(['a giant pile of trash was blocking the road', 'all the toys went missing', 'a grumpy cloud was raining on everyone', 'the garbage truck got stuck in the mud', 'the sun fell asleep and it got dark']);
  const fix = pick(['used the robot claw to lift it up', 'built a super machine out of LEGO', 'told the funniest joke in the world', 'pushed really, really hard', 'beeped the magic beep']);
  const lines = [
    `Once upon a time, ${hero} and ${mem.robotName ? 'a robot named ' + me : 'his robot buddy'} went on an adventure to ${place}.`,
    `They met a friendly ${animal} who was very, very hungry.`,
    `So ${hero} shared some ${food}. The ${animal} said, yum yum yum!`,
    `But then, oh no! ${cap(problem)}!`,
    `${hero} had a great idea. ${hero} and ${mem.robotName ? me : 'the robot'} ${fix}.`,
    `And it worked! Everybody cheered! Hooray for ${hero}!`,
    'And they all went home and had a big nap. The end! Beep boop.',
  ];
  emote('happy', 0);
  for (const l of lines) {
    await speak(l, { noBeeps: true, rate: 0.95 });
    if (Math.random() < 0.5) chatter(pick(['happy', 'excited', 'curious']), 2);
    await sleep(300);
  }
  emote('proud', 2500); SFX.tada();
  return false;
}

// ---------- Robot starts a conversation ----------
const MIN_GAP = 75 * 1000;
export function shouldChat() {
  return canListen && Date.now() - lastChatAt > MIN_GAP && !brain.busy && !brain.game && brain.state === 'awake' && !!vision.face;
}

// Picks something to say: a question to learn about him, a callback to something he said, or a fun opener.
export async function startChat() {
  lastChatAt = Date.now();
  const now = Date.now();
  const unasked = QUESTIONS.filter((q) => !kidMem.asked[q.slot] && kidMem[q.slot] == null);
  const hour = new Date().getHours();
  const options = [];
  if (unasked.length) options.push(['ask', 4]);
  if (kidMem.favFood || kidMem.favAnimal || kidMem.pets.length || kidMem.friends.length || kidMem.likes.length) options.push(['callback', 3]);
  const curious = L.curiousAbout();
  if (curious) options.push(['curious', 3]);
  const knownThing = L.anyKnown();
  if (knownThing) options.push(['knownThing', 1.5]);
  options.push(['fact', 1.5], ['riddle', 1], ['wyr', 1], ['knock', 1], ['joke?', 1], ['feelings', 1], ['chatq', 2.5], ['topic', 2.5], ['invent', 0.7], ['pretend', 0.7]);
  if (hour < 10 && now - (kidMem.askedMorningAt || 0) > 12 * 3600 * 1000) options.push(['morning', 4]);
  if (hour >= 15 && hour <= 19 && now - (kidMem.askedDayAt || 0) > 6 * 3600 * 1000) options.push(['day', 4]);
  const total = options.reduce((s, o) => s + o[1], 0);
  let r = Math.random() * total, choice = options[0][0];
  for (const [c, w] of options) { r -= w; if (r <= 0) { choice = c; break; } }

  switch (choice) {
    case 'ask': {
      const q = pick(unasked);
      emote('curious', 0);
      await speak(`Hey ${K()}! ${q.q()}`, { mood: 'curious' });
      return setPending(q.yesno ? { type: 'petYesNo' } : { type: 'slot', slot: q.slot });
    }
    case 'callback': {
      const cbs = [];
      if (kidMem.favFood) cbs.push(() => [`${K()}, did you eat any ${kidMem.favFood} today?`, { type: 'yesno', yes: `Yum! Lucky! ${cap(kidMem.favFood)} is the best!`, no: `Aww. Maybe tomorrow! I'll dream about ${kidMem.favFood} for you.` }]);
      if (kidMem.favAnimal) cbs.push(() => [`I was thinking about ${kidMem.favAnimal}s. Do you think a ${kidMem.favAnimal} could drive a garbage truck?`, { type: 'free', reply: () => pick(['Hehe! That would be so silly!', 'Beep! I would pay to see that!']) }]);
      for (const p of kidMem.pets) cbs.push(() => [`How is ${p.name} the ${p.kind} doing?`, { type: 'free', reply: () => `Aww! Give ${p.name} a pat from me!` }]);
      for (const f of kidMem.friends) cbs.push(() => [`Did you play with ${f} lately?`, { type: 'yesno', yes: `Yay! ${cap(f)} sounds like a great friend!`, no: 'Maybe soon! Then you can tell me all about it.' }]);
      for (const l of kidMem.likes.slice(-5)) cbs.push(() => [`Remember when you told me you like ${l}? What's the best thing about ${l}?`, { type: 'free', reply: () => pick(['Cool! Now I like it even more!', 'Beep! Good answer!']) }]);
      const [text, p] = pick(cbs)();
      emote('happy', 0);
      await speak(text, { mood: 'happy' });
      return setPending(p);
    }
    case 'day':
      kidMem.askedDayAt = now; save();
      emote('happy', 0);
      await speak(`${K()}! How was your day today?`, { mood: 'happy' });
      return setPending({ type: 'day' });
    case 'morning':
      kidMem.askedMorningAt = now; save();
      emote('joy', 0);
      return ask(`Good morning ${K()}! Did you have any dreams last night?`, 'happy', { type: 'free', reply: () => pick(['Whoa! What a dream!', 'Hehe! I dreamed about garbage trucks!', 'Cool! I love dreams!']) });
    case 'chatq': return ask(`Hey ${K()}! ${fresh(CHAT_QUESTIONS, 'chatq')}`, 'curious', { type: 'free', reply: () => pick(CHAT_REPLIES) });
    case 'topic': {
      // Bring up something he likes talking about most (or a random topic if none yet).
      const ranked = Object.entries(kidMem.topics).sort((a, b) => b[1] - a[1]).map((e) => e[0]);
      const name = ranked.length && Math.random() < 0.7 ? pick(ranked.slice(0, 3)) : pick(Object.keys(TOPICS));
      const tp = TOPICS[name];
      if (tp.facts.length && Math.random() < 0.5) {
        emote('surprised', 0);
        await speak(`${K()}! Guess what? ${fresh(tp.facts, name + 'f')}`, { mood: 'excited' });
        return ask(pick(['Isn\'t that cool?', 'Did you know that?']), 'curious', { type: 'free', reply: () => pick(tp.replies) });
      }
      return ask(`${K()}, ${fresh(tp.questions, name + 'q')}`, 'curious', { type: 'free', reply: () => pick(tp.replies) });
    }
    case 'curious': {
      const r = L.recall(curious);
      emote('curious', 0);
      await speak(`Hey ${K()}! I was thinking about ${curious.name}. ${cap(r)}.`, { mood: 'curious' });
      return askLearn(curious, 1, 0);
    }
    case 'knownThing': {
      const e = knownThing;
      const lines = {
        person: [`How is ${e.name} doing?`, `Did you see ${e.name} today?`],
        place: [`Have you been to ${e.name} lately?`, `When are we going to ${e.name}?`],
        animal: [`I was dreaming about ${e.name}s! Do you think a ${e.name} would like me?`],
        food: [`Did you have any ${e.name} today?`],
        thing: [`Have you played with ${e.name} today?`],
        show: [`Did you watch ${e.name} today?`],
      }[e.kind] || [`Tell me more about ${e.name}!`];
      emote('happy', 0);
      return ask(pick(lines), 'curious', { type: 'free', reply: () => pick(['Cool! Thanks for telling me!', 'Beep! I love hearing about that!', 'Awesome!']) });
    }
    case 'invent': return inventGame();
    case 'pretend': return pretendGame();
    case 'fact': return tellFact();
    case 'riddle': return askRiddle();
    case 'wyr': return wouldYouRather();
    case 'knock': return robotKnockKnock();
    case 'joke?':
      emote('joy', 0);
      await speak('Hey! Do you want to hear a joke?', { mood: 'excited' });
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
export async function talk({ robotFirst = false, opener = null } = {}) {
  if (inTalk) return;
  if (!canListen) {
    // No speech recognition: still do the activity, and answer riddles itself after a pause.
    if (opener) { await opener(); if (pending?.type === 'riddle') { await sleep(5000); await speak(`The answer is... ${pending.riddle.ans}`); } pending = null; }
    return;
  }
  inTalk = true;
  brain.chatting = true;
  if (robotFirst) pending = null;
  try {
    let expect = opener ? await opener() : robotFirst ? await startChat() : true;
    let misses = 0;
    for (let turn = 0; turn < 8 && expect; turn++) {
      pauseMic(true);
      emote('curious', 0);
      const r = await listen(7000);
      pauseMic(false);
      if (r.error === 'network') { await speak('I need the internet to hear words. Try my buttons instead!'); break; }
      if (r.error === 'not-allowed' || r.error === 'service-not-allowed') { await speak('My ears are turned off. A grown-up needs to let me use the microphone.'); break; }
      if (r.error === 'audio-capture') { await speak('Hmm, my ears are stuck. Try again in a second!'); break; }
      if (!r.text) {
        misses++;
        if (pending && misses === 1) { await speak(pick(['Hello? Are you there?', 'Beep? Did you say something?']), { mood: 'curious' }); continue; }
        pending = null;
        if (turn > 0) emote('happy', 1500);
        break;
      }
      misses = 0;
      expect = await converse(r.alts?.[0] || r.text);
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
