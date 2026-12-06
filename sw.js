// Offline support. App files are fetched fresh when online (so updates show up
// after a refresh) and served from the cache when offline.
const CACHE = 'robot-buddy-v3';
const CORE = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest', 'markers.html',
  'js/main.js', 'js/bus.js', 'js/face.js', 'js/sound.js', 'js/voice.js', 'js/senses.js',
  'js/vision.js', 'js/body.js', 'js/brain.js', 'js/games.js', 'js/ui.js', 'js/memory.js', 'js/chat.js', 'js/chat-topics.js',
  'vendor/cv.js', 'vendor/aruco.js', 'vendor/face-api/face-api.esm.js',
  'vendor/face-api/model/tiny_face_detector_model-weights_manifest.json', 'vendor/face-api/model/tiny_face_detector_model.bin',
  'vendor/face-api/model/face_landmark_68_tiny_model-weights_manifest.json', 'vendor/face-api/model/face_landmark_68_tiny_model.bin',
  'vendor/face-api/model/face_expression_model-weights_manifest.json', 'vendor/face-api/model/face_expression_model.bin',
  'vendor/face-api/model/face_recognition_model-weights_manifest.json', 'vendor/face-api/model/face_recognition_model.bin',
  'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const big = e.request.url.includes('/model/') || e.request.url.includes('face-api.esm');
  if (big) {
    // Large model files rarely change: cache first.
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => {
      const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res;
    })));
    return;
  }
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok && new URL(e.request.url).origin === location.origin) {
      const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
