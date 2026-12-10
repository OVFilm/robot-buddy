// "What did he mean?" — the brain turns a request worded any way at all ("can you be a pirate but
// in red", "go that way a tiny bit", "put the hat thingy on") into one clear action, which is then
// carried out by the same code as the plain commands. Runs on the offline brain (Termux), on its
// own slot so it doesn't disturb the conversation's memory. If the brain isn't running, nothing
// changes: the keyword commands still work on their own.
import { llm } from './llm.js';
import { mem } from './memory.js';
import { COSTUMES } from './costumes.js';
import { COLOURS } from './customize.js';

const URL_ = 'http://127.0.0.1:8080';
const COSTUME_IDS = Object.keys(COSTUMES);
const COLOUR_NAMES = Object.keys(COLOURS);
const ACTIONS = ['costume', 'costume_colour', 'costume_off', 'robot_colour', 'drive', 'hologram', 'activity', 'timer', 'stop', 'chat'];
const DRIVES = ['forward', 'back', 'left', 'right', 'around', 'turnaround', 'come'];
const ACTIVITIES = ['joke', 'riddle', 'story', 'dance', 'spin', 'hide_and_seek', 'freeze_dance', 'peekaboo', 'invent', 'pretend', 'would_you_rather', 'knock_knock'];

const SCHEMA = {
  type: 'object',
  properties: {
    action: { enum: ACTIONS },
    costume: { enum: [...COSTUME_IDS, 'none'] },
    colour: { enum: [...COLOUR_NAMES, 'none'] },
    drive: { enum: [...DRIVES, 'none'] },
    amount: { enum: ['little', 'normal', 'far'] },
    activity: { enum: [...ACTIVITIES, 'none'] },
    thing: { type: 'string', maxLength: 40 },
    minutes: { type: 'number' },
  },
  required: ['action'],
};

function system() {
  const r = mem.robotName || 'the robot';
  return [
    `You decide what a 5-year-old wants his toy robot ${r} to do. Reply with JSON only.`,
    'action is one of: costume (wear an outfit: costume, optional colour), costume_colour (recolour the outfit it already wears: colour), costume_off,',
    'robot_colour (change the robot\'s own eye/face colour: colour), drive (move the wheels: drive, amount), hologram (show a 3D picture of a thing: thing),',
    'activity (joke, riddle, story, dance, spin, hide_and_seek, freeze_dance, peekaboo, invent, pretend, would_you_rather, knock_knock), timer (minutes), stop,',
    'or chat (anything else: talking, questions, telling it things).',
    `Costumes: ${COSTUME_IDS.map((k) => `${k} (${COSTUMES[k].name})`).join(', ')}.`,
    `Colours: ${COLOUR_NAMES.join(', ')}. He may say "read" when he means red.`,
    'Examples:',
    '"can you be a pirate but red" -> {"action":"costume","costume":"pirate","colour":"red"}',
    '"put on the Christmas one" -> {"action":"costume","costume":"santa"}',
    '"make it green" (wearing a hat) -> {"action":"costume_colour","colour":"green"}',
    '"take that silly hat off" -> {"action":"costume_off"}',
    '"go that way a tiny bit" -> {"action":"drive","drive":"forward","amount":"little"}',
    '"spin around" -> {"action":"drive","drive":"turnaround"}',
    '"what does a volcano look like" -> {"action":"hologram","thing":"volcano"}',
    '"say something funny" -> {"action":"activity","activity":"joke"}',
    '"my dog is named buster" -> {"action":"chat"}',
    '"why is the sky blue" -> {"action":"chat"}',
  ].join('\n');
}

// Only worth asking when it sounds like he wants it to DO something.
export function soundsLikeRequest(t) {
  return / (can you|could you|will you|would you|please|make|put|wear|dress|be a|be an|be the|turn|change|paint|show|lets|let s|i want|go|do a|do the|drive|move|stop|take off|take your|tell me a|say something|play|set a|timer|look like) /.test(t);
}

export async function routeIntent(raw, { wearing = null } = {}) {
  if (!llm.ready || mem.settings.brain === false) return null;
  const user = wearing ? `(It is wearing: ${COSTUMES[wearing]?.name || wearing}.) ${raw}` : raw;
  try {
    const r = await fetch(URL_ + '/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(6000),
      body: JSON.stringify({
        messages: [{ role: 'system', content: system() }, { role: 'user', content: user }],
        max_tokens: 60, temperature: 0, cache_prompt: true, id_slot: 1,
        response_format: { type: 'json_schema', json_schema: { name: 'action', schema: SCHEMA } },
      }),
    });
    const j = await r.json();
    const out = JSON.parse(j.choices?.[0]?.message?.content || '{}');
    return ACTIONS.includes(out.action) ? out : null;
  } catch (e) { return null; }
}

// The plain-words command that does the same thing, for the existing command code to carry out.
export function asCommand(a) {
  const col = a.colour && a.colour !== 'none' ? a.colour : '';
  const amt = a.amount === 'little' ? ' a little' : a.amount === 'far' ? ' really far' : '';
  switch (a.action) {
    case 'costume': return a.costume && COSTUMES[a.costume] ? `be a ${col ? col + ' ' : ''}${COSTUMES[a.costume].name}` : null;
    case 'costume_colour': return col ? `make your costume ${col}` : null;
    case 'costume_off': return 'take off your costume';
    case 'robot_colour': return col ? `turn your eyes ${col}` : null;
    case 'drive': return { forward: 'go forward', back: 'go backwards', left: 'turn left', right: 'turn right', around: 'drive around', turnaround: 'turn around', come: 'come to me' }[a.drive] ? { forward: 'go forward', back: 'go backwards', left: 'turn left', right: 'turn right', around: 'drive around', turnaround: 'turn around', come: 'come to me' }[a.drive] + amt : null;
    case 'hologram': return a.thing ? `show me a ${a.thing.toLowerCase().replace(/[^a-z0-9 -]/g, '').slice(0, 40)}` : null;
    case 'activity': return { joke: 'tell me a joke', riddle: 'tell me a riddle', story: 'tell me a story', dance: 'dance', spin: 'spin', hide_and_seek: 'hide and seek', freeze_dance: 'freeze dance', peekaboo: 'peekaboo', invent: 'lets invent something', pretend: 'lets pretend', would_you_rather: 'would you rather', knock_knock: 'knock knock' }[a.activity] || null;
    case 'timer': return a.minutes > 0 ? `set a timer for ${Math.round(a.minutes)} minutes` : null;
    case 'stop': return 'stop';
    default: return null;
  }
}
