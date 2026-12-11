// Start-up: a tap to wake Scrappy (browsers need one before sound, full screen and Bluetooth),
// then reconnect to the remembered car and turntable and hand over to the brain.
import { log, settings } from './util.js';
import { SolidEyes } from './eyes.js';
import { audio } from './voice.js';
import { connectCar } from './car.js';
import { connectTurntable } from './turntable.js';
import { startBrain } from './brain.js';
import { startTouch, startPictures, startParent } from './ui.js';

const $ = (id) => document.getElementById(id);
const eyes = new SolidEyes($('face'));
eyes.set('asleep'); eyes.setDim(0.4); eyes.assemble();

let wakeLock = null;
async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

$('start').addEventListener('click', async () => {
  $('start').hidden = true;
  audio();
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch (e) {}
  keepAwake();
  eyes.setDim(1);
  startTouch(); startPictures(); startParent();
  startBrain(eyes);
  const c = await connectCar(false), t = await connectTurntable(false);
  log(`${settings.name} awake · car ${c ? 'remembered' : 'not set up yet'} · turntable ${t ? 'remembered' : 'not set up yet'}`);
}, { once: true });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
