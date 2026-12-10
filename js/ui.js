// On-screen interaction: petting/taps on the face, Kaleb's picture panel,
// the first-time setup, and the hidden parent menu.
import { bus, sleep } from './bus.js';
import { mem, save, resetMemory, exportMemory } from './memory.js';
import { setVolume, SFX, chatter } from './sound.js';
import { listen, canListen, say, englishVoices, pickVoice } from './voice.js';
import { P } from './persona.js';
import { vision, teachFace, forgetFaces } from './vision.js';
import { battery, pauseMic } from './senses.js';
import { brain, emote, speak, getFace } from './brain.js';
import { EXPRESSIONS } from './face.js';
import { allKnown, forget, recall } from './learn.js';
import { COLOURS, applyColour } from './customize.js';
import { resetFirstMeeting } from './onboarding.js';
import { deleteInvention } from './tools.js';
import { whisper, ears } from './ears.js';
import { COSTUMES, compile } from './costumes.js';
import { perceive } from './perceive.js';
import { llm } from './llm.js';
import { levelName } from './life.js';
import * as B from './body.js';
import * as TT from './turntable.js';

const $ = (id) => document.getElementById(id);

// ---------- Petting and taps on the face ----------
export function setupTouch(canvas) {
  let start = null, path = 0, lastPt = null, lastPetEmit = 0, holdTimer = null, held = false;
  canvas.addEventListener('pointerdown', (e) => {
    start = { t: performance.now(), x: e.clientX, y: e.clientY };
    path = 0; lastPt = { x: e.clientX, y: e.clientY }; held = false;
    // Hold a finger still on the face = walkie-talkie: the robot listens.
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { if (start && path < 25) { held = true; navigator.vibrate?.(30); SFX.boop(); bus.emit('talkRequest'); } }, 650);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!start) return;
    path += Math.hypot(e.clientX - lastPt.x, e.clientY - lastPt.y);
    lastPt = { x: e.clientX, y: e.clientY };
    const now = performance.now();
    if (path > 80 && now - lastPetEmit > 900) { lastPetEmit = now; bus.emit('pet'); }
  });
  const end = (e) => {
    if (!start) return;
    const dur = performance.now() - start.t;
    clearTimeout(holdTimer);
    if (!held && path < 25 && dur < 400) {
      bus.emit('tap', { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 });
    }
    start = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', () => { start = null; clearTimeout(holdTimer); });
}

// ---------- Kaleb's picture panel ----------
const BUTTONS = [
  { icon: '🎤', label: 'Talk', cmd: '__listen' },
  { icon: '❓', label: 'Riddle', cmd: 'riddle' },
  { icon: '📖', label: 'Story', cmd: 'story' },
  { icon: '💡', label: 'Fact', cmd: 'fact' },
  { icon: '💃', label: 'Dance', cmd: 'dance' },
  { icon: '🦜', label: 'Copy me', cmd: 'parrot' },
  { icon: '🗑️', label: 'Feed', cmd: 'feed' },
  { icon: '😂', label: 'Joke', cmd: 'joke' },
  { icon: '🙈', label: 'Peekaboo', cmd: 'peekaboo' },
  { icon: '🧊', label: 'Freeze', cmd: 'freeze' },
  { icon: '🎨', label: 'Colours', cmd: 'colour' },
  { icon: '🔍', label: 'Hide', cmd: 'hide' },
  { icon: '🚛', label: 'Garbage', cmd: 'garbage' },
  { icon: '🛠️', label: 'Use tool', cmd: 'play' },
  { icon: '😴', label: 'Sleep', cmd: 'sleep' },
];

let panelTimer = null;
export function setupPanel() {
  const grid = $('panelGrid');
  for (const b of BUTTONS) {
    const el = document.createElement('button');
    el.innerHTML = `${b.icon}<span>${b.label}</span>`;
    el.addEventListener('click', (e) => { e.stopPropagation(); closePanel(); runButton(b.cmd); });
    grid.appendChild(el);
  }
  $('chin').addEventListener('click', openPanel);
  $('panel').addEventListener('click', closePanel);
}
function openPanel() {
  SFX.boop();
  $('panel').classList.remove('hidden');
  clearTimeout(panelTimer);
  panelTimer = setTimeout(closePanel, 12000);
}
function closePanel() { $('panel').classList.add('hidden'); clearTimeout(panelTimer); }

async function runButton(cmd) {
  if (cmd !== '__listen') { bus.emit('command', { cmd, from: 'button' }); return; }
  if (!canListen) { await speak('Speech recognition isn\'t available on this device. The buttons will have to do.'); return; }
  bus.emit('talkRequest');
}
bus.on('listening', ({ on }) => $('listening').classList.toggle('hidden', !on));
let heardTimer = null;
bus.on('heard', ({ text, error }) => {
  const el = $('heard');
  const msg = text ? `“${text}”` : mem.settings.showHeard && error ? `(${error})` : '';
  if (!msg) return;
  el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(heardTimer); heardTimer = setTimeout(() => el.classList.add('hidden'), 3500);
});
// Live transcript while he talks (words appear as it hears them, like an assistant would).
bus.on('earsPartial', ({ text, waiting }) => {
  const el = $('heard'); el.textContent = text + '…'; el.classList.remove('hidden'); el.classList.add('live');
  clearTimeout(heardTimer); heardTimer = setTimeout(() => el.classList.add('hidden'), 2500);
});
bus.on('earsFinal', ({ text }) => {
  const el = $('heard'); el.classList.remove('live');
  if (!text) { el.classList.add('hidden'); return; }
  el.textContent = `“${text}”`; clearTimeout(heardTimer); heardTimer = setTimeout(() => el.classList.add('hidden'), 3000);
});
// Captions: what the robot says types itself out, word by word as it speaks.
let capTimer = null, capTyper = null;
bus.on('saying', ({ text }) => {
  if (mem.settings.captions === false) return;
  const el = $('caption'); if (!el) return;
  clearInterval(capTyper); clearTimeout(capTimer);
  const words = text.split(/\s+/); let i = 0;
  el.textContent = ''; el.classList.remove('hidden');
  const per = Math.max(90, Math.min(380, 60000 / (165 * (mem.settings.voiceRate || 1))));
  capTyper = setInterval(() => { if (i >= words.length) { clearInterval(capTyper); return; } el.textContent += (i ? ' ' : '') + words[i++]; }, per);
});
bus.on('sayWord', ({ text, i }) => {
  const el = $('caption'); if (!el || mem.settings.captions === false || i == null) return;
  clearInterval(capTyper); const end = text.indexOf(' ', i + 1); el.textContent = text.slice(0, end < 0 ? text.length : end);
});
bus.on('talking', ({ on }) => {
  if (on) return; const el = $('caption'); if (!el) return;
  clearInterval(capTyper); clearTimeout(capTimer); capTimer = setTimeout(() => el.classList.add('hidden'), 1800);
});

// ---------- First-time setup ----------
export function needsSetup() { return !mem.kidName; }
export function showSetup() {
  return new Promise((resolve) => {
    $('setup').classList.remove('hidden');
    const f = $('setupForm');
    f.kidName.value = mem.kidName;
    f.onsubmit = (e) => {
      e.preventDefault();
      mem.kidName = f.kidName.value.trim();
      mem.born = mem.born || new Date().toISOString();
      save();
      $('setup').classList.add('hidden');
      resolve();
    };
  });
}

// ---------- Parent menu (press and hold the top-left corner for 2 seconds) ----------
export function setupParentMenu() {
  let t = null;
  const hc = $('hotcorner');
  hc.addEventListener('pointerdown', () => { t = setTimeout(openParent, 2000); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => hc.addEventListener(ev, () => clearTimeout(t)));
}

function field(label, html) { return `<label>${label}${html}</label>`; }

function openParent() {
  const s = mem.settings;
  const exprOpts = Object.keys(EXPRESSIONS).map((e) => `<option>${e}</option>`).join('');
  $('parentCard').innerHTML = `
    <h2>Parent menu</h2>
    <div class="status" id="pStatus">…</div>
    <div class="row">
      <button id="pConnect">${B.body.connected ? 'Body connected ✓' : 'Connect robot body'}</button>
      <button class="ghost" id="pTestDrive">Test drive</button>
      <button class="ghost" id="pTestNeck">Test neck</button>
      <button id="pTT">${TT.turntable.connected ? 'Turntable connected ✓' : 'Connect turntable'}</button>
      <button class="ghost" id="pTestTT">Test turntable</button>
      <button class="ghost" id="pClose">Close</button>
    </div>

    <label><input type="checkbox" id="pTTFlip" ${s.turntableFlip ? 'checked' : ''}>Turntable turns the wrong way (flip it)</label>
    <label><input type="checkbox" id="pTTRecon" ${s.turntableReconnect ? 'checked' : ''}>Turntable gets stuck spinning (use the slower, safer reset)</label>

    <h3>Mode</h3>
    <div class="row">
      ${field('How Lumi behaves', `<select id="pMode"><option value="droid" ${(s.mode || 'droid') !== 'talk' ? 'selected' : ''}>Droid: babble, antics and picture-button games (recommended)</option><option value="talk" ${s.mode === 'talk' ? 'selected' : ''}>Talking (experimental conversation)</option></select>`)}
    </div>
    <div class="row">
      ${field('Face', `<select id="pFace"><option value="eyes" ${!s.character || s.character === 'eyes' ? 'selected' : ''}>Solid droid eyes</option><option value="pixels" ${s.character === 'pixels' ? 'selected' : ''}>Pixel eyes (original)</option><option value="lumi" ${s.character === 'lumi' ? 'selected' : ''}>Lumi creature</option></select>`)}
      ${field('Voice for its words', `<select id="pWVoice"><option value="">Automatic (friendly voice)</option>${speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang)).map((v) => `<option ${s.wordVoice === v.name ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`)}
      ${field('Word pitch', `<input type="range" id="pWPitch" min="0.8" max="2" step="0.05" value="${s.wordPitch ?? 1.35}">`)}
      <button class="ghost" id="pWTest">Test words</button>
    </div>
    <label><input type="checkbox" id="pDWheels" ${s.droidWheels !== false ? 'checked' : ''}>Use the wheels in antics and games (little scoots, chase, searching)</label>
    <label><input type="checkbox" id="pDWords" ${s.lumiWords !== false ? 'checked' : ''}>Lumi says a few real words (his name, counting, "found you!")</label>
    <div class="row">
      ${field('Droid wheel speed', `<input type="range" id="pDSpeed" min="0.3" max="1" step="0.05" value="${s.droidSpeed ?? 0.6}">`)}
      ${field('Red light / freeze: how easily it spots moving', `<input type="range" id="pDSense" min="0.4" max="2.5" step="0.1" value="${s.redLightSense ?? 1}">`)}
    </div>
    <p class="hint">Voice words: "${mem.robotName || 'Lumi'}", "stop", "come here", "hide and seek", "dance party", "peekaboo", "good night", "wake up". Changing the mode restarts the app.</p>

    <h3>Names</h3>
    <div class="row">
      ${field('Kid\'s name', `<input id="pKid" value="${mem.kidName}">`)}
      ${field('Robot\'s name', `<input id="pRobot" value="${mem.robotName}">`)}
      ${field('Favourite colour', `<input id="pFav" value="${mem.favColor}">`)}
      ${field('It calls him', `<select id="pTitle">${['sir', 'boss', 'captain', 'chief', 'name'].map((t) => `<option value="${t}" ${s.title === t ? 'selected' : ''}>${t === 'name' ? 'Just his name' : t}</option>`).join('')}</select>`)}
    </div>

    <h3>Appearance</h3>
    <div class="row">
      ${field('Face colour', `<select id="pColour">${Object.keys(COLOURS).map((c) => `<option value="${c}">${c}</option>`).join('')}</select>`)}
      ${field('Eye size', `<input type="range" id="pEyes" min="0.75" max="1.3" step="0.05" value="${s.eyeSize || 1}">`)}
    </div>
    <div class="row">
      ${field('Costume', `<select id="pCostume"><option value="">None</option>${Object.entries(COSTUMES).map(([k, c]) => `<option value="${k}" ${mem.costume?.id === k ? 'selected' : ''}>${c.name}</option>`).join('')}</select>`)}
    </div>
    <label><input type="checkbox" id="pAutoCos" ${s.autoCostume !== false ? 'checked' : ''}>Dress up for holidays on its own (Santa hat in December, pumpkin at Halloween…)</label>
    <button class="ghost" id="pMeet">Redo first meeting (he names it again)</button>

    <h3>Voice &amp; sound</h3>
    <div class="row">
      ${field('Talking style', `<select id="pStyle"><option value="words">Assistant (words)</option><option value="mix">Words + soft tones</option><option value="beeps">Droid beeps only</option></select>`)}
      ${field('Voice', `<select id="pVoice"><option value="">Best available voice</option>${englishVoices().map((v) => `<option ${s.voiceName === v.name ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`)}
      ${field('Volume', `<input type="range" id="pVol" min="0" max="1" step="0.05" value="${s.volume}">`)}
      ${field('Voice pitch', `<input type="range" id="pPitch" min="0.8" max="2" step="0.05" value="${s.voicePitch}">`)}
    </div>
    <button class="ghost" id="pTestVoice">Test voice</button>

    <h3>Sleep &amp; safety</h3>
    <div class="row">
      ${field('Bedtime', `<input type="time" id="pBed" value="${s.bedtime}">`)}
      ${field('Wake time', `<input type="time" id="pWakeT" value="${s.wakeTime}">`)}
      ${field('Nap after (minutes alone)', `<input type="number" id="pNap" min="1" max="60" value="${s.sleepAfterMin}">`)}
      ${field('Max driving speed', `<input type="range" id="pSpeed" min="0.3" max="1" step="0.05" value="${s.maxSpeed}">`)}
    </div>

    <h3>Faces</h3>
    <div class="row">
      ${field('Name of person in front of the robot', `<input id="pFaceName" placeholder="${mem.kidName || 'Kaleb'}">`)}
      <div><button id="pTeach">Teach this face</button></div>
    </div>
    <small>Known faces: ${mem.family.map((p) => p.name).join(', ') || 'none yet'}. Teach each person 2–3 times in different light for best results.</small><br>
    <label><input type="checkbox" id="pFlip" ${vision.flipX ? 'checked' : ''}>Flip left/right eye tracking (turn on if it looks the wrong way)</label>
    <label><input type="checkbox" id="pWake" ${s.wakeWord !== false ? 'checked' : ''}>Listen for its name ("Hey ${mem.robotName || 'robot'}"), offline on the phone</label>
    <label><input type="checkbox" id="pOpenEars" ${s.openEars !== false ? 'checked' : ''}>Open ears: answer without its name when it just spoke or he's facing it</label>
    <label><input type="checkbox" id="pBrain" ${s.brain !== false ? 'checked' : ''}>Use the offline brain for open conversation (needs the brain installed in Termux)</label>
    <label><input type="checkbox" id="pHolo" ${s.holograms !== false ? 'checked' : ''}>Show holograms of what you're talking about (trucks, dinosaurs, rockets…)</label>
    <label><input type="checkbox" id="pGestures" ${s.gestures !== false ? 'checked' : ''}>React to hand signals (wave, thumbs up, high five)</label>
    <label><input type="checkbox" id="pSounds" ${s.hearSounds !== false ? 'checked' : ''}>React to sounds (music, laughing, sneezes…)</label>
    <label><input type="checkbox" id="pCaptions" ${s.captions !== false ? 'checked' : ''}>Show captions of what it says</label>
    <p class="hint">Hearing is always offline, on this phone. With the ears installed in Termux, it uses Whisper for accurate hearing.</p>
    <button class="ghost" id="pForget">Forget all faces</button>

    <h3>Test</h3>
    <div class="row">
      ${field('Expression', `<select id="pExpr">${exprOpts}</select>`)}
      <div><button class="ghost" id="pShowExpr">Show</button><button class="ghost" id="pBeeps">Droid beeps</button><button class="ghost" id="pEars">Test ears</button></div>
      <div id="pEarsOut" style="font-size:14px;opacity:.85;min-height:1.2em"></div>
    </div>
    <div class="row">
      <div><button class="ghost" id="pNeckUp">Neck up</button><button class="ghost" id="pNeckDown">Neck down</button>
      <button class="ghost" id="pFwd">Drive test</button><button class="ghost" id="pRelax">Relax servos</button></div>
    </div>

    <h3>Markers &amp; memory</h3>
    <button class="ghost" id="pMarkers">Printable markers (cards, cubes, tools)</button>
    <h3>Things it has learned</h3>
    <div id="pLearned" style="font-size:14px"></div>
    <button class="ghost" id="pExport">Copy memory backup</button>
    <button class="danger" id="pReset">Reset everything</button>
  `;
  $('pStyle').value = s.voiceStyle || 'words';
  $('parent').classList.remove('hidden');
  const upd = () => {
    $('pStatus').textContent =
      `State: ${brain.state}${brain.game ? ' (playing ' + brain.game + ')' : ''}  Mood: ${brain.happy.toFixed(2)}  Hunger: ${brain.hunger.toFixed(2)}  Boredom: ${brain.boredom.toFixed(2)}\n` +
      `Phone battery: ${Math.round(battery.level * 100)}%${battery.charging ? ' (charging)' : ''}   Robot battery: ${B.body.battery ?? '—'} V\n` +
      `Body: ${B.body.connected ? 'connected (' + B.body.name + ')' : 'not connected'}   Distance: ${B.body.distance ?? '—'} cm   Tool: ${B.body.tool || '—'}   Turntable: ${TT.turntable.connected ? 'connected' : '—'}\n` +
      `Camera: ${vision.ready ? 'on' : 'off'}   Face models: ${vision.faceReady ? 'loaded' : 'loading…'} (${vision.fps} fps)   Face: ${vision.face ? (vision.face.name || 'someone') + ' / ' + vision.face.expression : 'none'}\n` +
      `Friendship: ${levelName()} (${Math.round(mem.life?.bond || 0)} pts)   Needs: ${Object.entries(mem.life?.needs || {}).map(([k, v]) => k + ' ' + v.toFixed(2)).join(', ')}\n` +
      `Ears: ${ears.status}${ears.error ? ' (' + ears.error + ')' : ''}${whisper.ready ? ' + Whisper (' + (whisper.lastMs || '—') + ' ms)' : ' (basic: Whisper not running)'}   Brain: ${llm.ready ? 'online (' + (llm.model || 'local') + ')' : mem.settings.brain === false ? 'off' : 'not running' + (llm.lastError ? ' · ' + llm.lastError : '')}  Hands: ${perceive.hands}  Sounds: ${perceive.sounds}  Objects: ${perceive.objects}  Reading: ${perceive.reading}   Light: ${vision.brightness.toFixed(2)}  Motion: ${vision.motion.toFixed(3)}  Stats: ${JSON.stringify(mem.stats)}`;
  };
  upd();
  const iv = setInterval(upd, 1000);

  const commit = () => {
    mem.kidName = $('pKid').value.trim();
    mem.robotName = $('pRobot').value.trim();
    mem.favColor = $('pFav').value.trim().toLowerCase();
    s.voiceStyle = $('pStyle').value;
    s.title = $('pTitle').value;

    s.voiceName = $('pVoice').value; pickVoice();
    s.volume = +$('pVol').value; setVolume(s.volume);
    s.voicePitch = +$('pPitch').value;
    s.bedtime = $('pBed').value || s.bedtime;
    s.wakeTime = $('pWakeT').value || s.wakeTime;
    s.sleepAfterMin = Math.max(1, +$('pNap').value || 6);
    s.maxSpeed = +$('pSpeed').value; B.send({ c: 'speed', max: s.maxSpeed });
    vision.flipX = $('pFlip').checked; s.flipX = vision.flipX;
    s.autoCostume = $('pAutoCos').checked; s.wakeWord = $('pWake').checked; s.openEars = $('pOpenEars').checked; s.gestures = $('pGestures').checked; s.brain = $('pBrain').checked; s.holograms = $('pHolo').checked; s.hearSounds = $('pSounds').checked; s.captions = $('pCaptions').checked; s.turntableFlip = $('pTTFlip').checked; s.turntableReconnect = $('pTTRecon').checked;
    s.droidWheels = $('pDWheels').checked; s.lumiWords = $('pDWords').checked; s.droidSpeed = +$('pDSpeed').value; s.redLightSense = +$('pDSense').value;
    s.wordVoice = $('pWVoice').value; s.wordPitch = +$('pWPitch').value;
    const newMode = $('pMode').value, newFace = $('pFace').value;
    if (newMode !== (s.mode || 'droid') || newFace !== (s.character || 'eyes')) { s.mode = newMode; s.character = newFace; save(); location.reload(); return; }
    save();
  };
  $('parentCard').addEventListener('change', commit);

  $('pWTest').onclick = () => { commit(); import('./droidvoice.js').then((V) => V.robotWord(`Hi ${mem.kidName || 'buddy'}! Found you!`, mem.settings)); };
  $('pClose').onclick = () => { commit(); clearInterval(iv); $('parent').classList.add('hidden'); };
  $('pTestDrive').onclick = async () => { if (!B.body.connected) return alert('Connect the robot body first.'); await B.drive(0.4, 0.4, 400); await new Promise((r) => setTimeout(r, 600)); await B.drive(-0.4, -0.4, 400); await new Promise((r) => setTimeout(r, 600)); await B.wiggle(); };
  $('pTestNeck').onclick = async () => { if (!B.body.connected) return alert('Connect the robot body first.'); for (const a of [40, 140, 90]) { await B.servo('neck', a, 120); await new Promise((r) => setTimeout(r, 900)); } };
  $('pTT').onclick = async () => {
    try { await TT.connectTurntable({ choose: true }); $('pTT').textContent = 'Turntable connected ✓'; }
    catch (e) { alert('Could not connect: ' + e.message); }
  };
  $('pTestTT').onclick = async () => { commit(); if (!TT.turntable.connected) return alert('Connect the turntable first.'); await TT.testTurntable(); };
  $('pConnect').onclick = async () => {
    try { await B.connect({ choose: true }); $('pConnect').textContent = 'Body connected ✓'; }
    catch (e) { alert('Could not connect: ' + e.message); }
  };
  $('pTestVoice').onclick = () => { commit(); speak(`${P.greet()} ${mem.robotName || 'Your assistant'}, at your service.`); };
  $('pTeach').onclick = async () => {
    const name = $('pFaceName').value.trim() || mem.kidName;
    if (!name) { alert('Enter a name first'); return; }
    $('pTeach').textContent = 'Look at the robot…';
    try { const n = await teachFace(name); $('pTeach').textContent = `Learned ${name} (${n} samples) ✓`; }
    catch (e) { $('pTeach').textContent = 'Teach this face'; alert(e.message); }
  };
  $('pForget').onclick = () => { if (confirm('Forget every face the robot knows?')) { forgetFaces(); alert('Done'); } };
  $('pShowExpr').onclick = () => emote($('pExpr').value, 3000);
  $('pEars').onclick = async () => {
    const out = $('pEarsOut');
    if (!canListen) { out.textContent = 'This browser has no speech recognition. Use Chrome on Android.'; return; }
    out.textContent = 'Listening... say something.';
    const r = await listen(6000);
    out.textContent = r.text ? `Heard: “${r.text}”` : r.error ? `Error: ${r.error}${r.error === 'network' ? ' (needs internet)' : r.error === 'not-allowed' ? ' (mic permission blocked for this site)' : r.error === 'audio-capture' ? ' (mic busy or missing)' : ''}` : 'Heard nothing. Try closer to the phone.';
  };
  $('pBeeps').onclick = () => chatter(['happy', 'excited', 'sad', 'curious', 'angry', 'scared'][Math.floor(Math.random() * 6)]);
  $('pNeckUp').onclick = () => B.lookUp();
  $('pNeckDown').onclick = () => B.lookDown();
  $('pFwd').onclick = async () => { await B.drive(0.4, 0.4, 500); await sleep(700); await B.drive(-0.4, -0.4, 500); };
  $('pRelax').onclick = () => B.relax();
  $('pMarkers').onclick = () => window.open('markers.html', '_blank');
  const showLearned = () => {
    const list = allKnown().sort((a, b) => b.learned - a.learned);
    const k = mem.kid || {};
    const about = [k.age && `age ${k.age}`, k.favFood && `food: ${k.favFood}`, k.favAnimal && `animal: ${k.favAnimal}`, k.favColour && `colour: ${k.favColour}`, ...(k.pets || []).map((p) => `${p.kind} ${p.name}`), ...(k.friends || []).map((f) => `friend ${f}`)].filter(Boolean);
    $('pLearned').innerHTML = (about.length ? `<div style="opacity:.8;margin-bottom:6px">About ${mem.kidName || 'him'}: ${about.join(' · ')}</div>` : '') +
      (list.length ? list.map((e) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-bottom:1px solid #ffffff14"><span><b>${e.name}</b> <i>(${e.kind || '?'})</i> ${e.kind ? (recall(e) || '') : ''}</span><button class="ghost" data-forget="${e.word}" style="padding:2px 10px">✕</button></div>`).join('') : '<i>Nothing yet. It learns when he tells it about new people, places and things.</i>');
    const qs = (mem.unanswered || []).slice().reverse();
    if (qs.length) $('pLearned').innerHTML += `<h3 style="margin-top:14px">Questions it couldn't answer</h3><div style="opacity:.85">${qs.map((q) => `<div>“${q.q}” <span style="opacity:.6">${new Date(q.at).toLocaleDateString()}</span></div>`).join('')}</div><button class="ghost" id="pClearQs" style="margin-top:6px">Clear list</button>`;
    $('pLearned').querySelectorAll('[data-forget]').forEach((b) => (b.onclick = () => { forget(b.dataset.forget); showLearned(); }));
    const cq = document.getElementById('pClearQs'); if (cq) cq.onclick = () => { mem.unanswered = []; save(); showLearned(); };
    const days = Object.keys(mem.diary || {}).sort().reverse().slice(0, 7);
    if (days.length) {
      const dbox = document.createElement('div');
      dbox.innerHTML = `<h3 style="margin-top:14px">Diary (last ${days.length} days)</h3>` + days.map((d) => `<div style="margin:4px 0"><b>${d}</b>: <span></span></div>`).join('');
      dbox.querySelectorAll('span').forEach((sp, i) => (sp.textContent = (mem.diary[days[i]] || []).join(' · ')));
      $('pLearned').appendChild(dbox);
    }
    const inv = mem.inventions || [];
    if (inv.length) {
      const box = document.createElement('div');
      box.innerHTML = `<h3 style="margin-top:14px">Invention archive (${inv.length})</h3>` + inv.slice().reverse().map((x) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0"><span><b></b> <span style="opacity:.7"></span></span><button class="ghost" data-inv="${x.id}" style="padding:2px 10px">✕</button></div>`).join('');
      box.querySelectorAll('b').forEach((b, i) => (b.textContent = inv.slice().reverse()[i].name));
      box.querySelectorAll('span > span').forEach((sp, i) => (sp.textContent = inv.slice().reverse()[i].does || ''));
      box.querySelectorAll('[data-inv]').forEach((b) => (b.onclick = async () => { await deleteInvention(b.dataset.inv); showLearned(); }));
      $('pLearned').appendChild(box);
    }
  };
  showLearned();
  const curCol = s.rainbow ? 'rainbow' : Object.keys(COLOURS).find((k) => JSON.stringify(COLOURS[k]) === JSON.stringify(s.faceColour)) || 'teal';
  $('pColour').value = curCol;
  $('pColour').onchange = () => applyColour($('pColour').value);
  $('pEyes').oninput = () => { s.eyeSize = +$('pEyes').value; getFace().setEyeSize(s.eyeSize); save(); };
  $('pCostume').onchange = (e) => { const f = getFace(); const id = e.target.value || null; f?.setCostume(id ? compile(id) : null); mem.costume = { id, colour: null, by: 'kid', on: new Date().toDateString() }; save(); };
  $('pMeet').onclick = () => { resetFirstMeeting(); $('pMeet').textContent = 'Done: it will meet him again next time the app starts'; };
  $('pExport').onclick = async () => { try { await navigator.clipboard.writeText(exportMemory()); alert('Copied'); } catch (e) { prompt('Copy this:', exportMemory()); } };
  $('pReset').onclick = () => { if (confirm('Erase names, faces and settings?')) resetMemory(); };
}
