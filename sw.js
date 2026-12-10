// Offline support. App files are fetched fresh when online (so updates show up
// after a refresh) and served from the cache when offline.
const CACHE = 'robot-buddy-v30';
const MODELS = 'robot-buddy-models-v1';   // big model files: kept across app updates
const CORE = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest', 'markers.html',
  'js/main.js', 'js/bus.js', 'js/face.js', 'js/sound.js', 'js/voice.js', 'js/senses.js',
  'js/vision.js', 'js/body.js', 'js/brain.js', 'js/games.js', 'js/ui.js', 'js/memory.js', 'js/chat.js', 'js/chat-topics.js', 'js/learn.js', 'js/persona.js', 'js/hud.js', 'js/skills.js', 'js/explain.js', 'js/onboarding.js', 'js/customize.js', 'js/tools.js', 'js/intents.js', 'js/ears.js', 'js/meaning.js', 'js/life.js', 'js/costumes.js', 'js/perceive.js', 'js/perceive-talk.js', 'js/encyclopedia.js', 'js/llm.js', 'js/holo.js', 'js/holo-models.js', 'js/holo-icons.js', 'js/holo-talk.js', 'js/routines.js', 'js/senses-worker.js', 'js/senses-link.js', 'js/turntable.js', 'js/intent.js', 'js/creature.js', 'js/babble.js', 'js/keywords.js', 'js/droid.js', 'js/droid-ui.js', 'js/eyes.js', 'js/droidvoice.js',
  'assets/lumi/body.png', 'assets/lumi/sleep.png', 'assets/lumi/eyeL.png', 'assets/lumi/eyeR.png', 'assets/lumi/mouth0.png', 'assets/lumi/eye_happyL.png', 'assets/lumi/eye_happyR.png', 'assets/lumi/eye_wideL.png', 'assets/lumi/eye_wideR.png', 'assets/lumi/eye_sleepyL.png', 'assets/lumi/eye_sleepyR.png', 'assets/lumi/mouth_smile.png', 'assets/lumi/mouth_talk1.png', 'assets/lumi/mouth_talk2.png', 'assets/lumi/mouth_grin.png', 'assets/lumi/mouth_oh.png', 'assets/lumi/mouth_sad.png',
  'vendor/cv.js', 'vendor/aruco.js', 'vendor/face-api/face-api.esm.js',
  'vendor/face-api/model/tiny_face_detector_model-weights_manifest.json', 'vendor/face-api/model/tiny_face_detector_model.bin',
  'vendor/face-api/model/face_landmark_68_tiny_model-weights_manifest.json', 'vendor/face-api/model/face_landmark_68_tiny_model.bin',
  'vendor/face-api/model/face_expression_model-weights_manifest.json', 'vendor/face-api/model/face_expression_model.bin',
  'vendor/face-api/model/face_recognition_model-weights_manifest.json', 'vendor/face-api/model/face_recognition_model.bin',
  'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== MODELS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (e.request.url.startsWith('http://127.0.0.1')) return;   // the offline brain on this phone: never cache
  const u = e.request.url;
  const big = u.includes('/model/') || u.includes('/models/') || u.includes('/vendor/') || u.includes('mediapipe-models');
  if (big) {
    // Large model files rarely change: cache first, in a cache that survives app updates.
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(MODELS).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  const sameOrigin = new URL(e.request.url).origin === location.origin;
  // Always ask the server for the newest copy (skips the browser's 10-minute cache).
  const fresh = sameOrigin ? fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(e.request);
  e.respondWith(fresh.then((res) => {
    if (res.ok && sameOrigin) {
      const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
