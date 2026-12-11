// Scrappy v4 offline support: app files network-first (updates show after a reload), cached for
// offline; the face model is cache-first. Only covers /v4/ (the old app has its own worker).
const CACHE = 'scrappy-v4-6';
const CORE = ['./', 'index.html', 'test.html', 'manifest.webmanifest',
  'js/main.js', 'js/util.js', 'js/eyes.js', 'js/voice.js', 'js/car.js', 'js/turntable.js', 'js/motion.js', 'js/camera.js', 'js/mind.js', 'js/brain.js', 'js/ui.js', 'js/hud.js', 'js/senses.js', 'js/life.js',
  '../vendor/face-api/face-api.esm.js', '../vendor/face-api/model/tiny_face_detector_model-weights_manifest.json', '../vendor/face-api/model/tiny_face_detector_model.bin', '../vendor/face-api/model/face_landmark_68_tiny_model-weights_manifest.json', '../vendor/face-api/model/face_landmark_68_tiny_model.bin', '../vendor/face-api/model/face_recognition_model-weights_manifest.json', '../vendor/face-api/model/face_recognition_model.bin',
  '../icons/icon-192.png', '../icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('scrappy-v4') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = e.request.url;
  if (u.includes('/vendor/')) { e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))); return; }
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
