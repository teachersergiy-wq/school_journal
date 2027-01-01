/* App-shell service worker. Paths relative to registration scope (GitHub Pages subpath safe). */
const CACHE = 'school-journal-shell-v20270101-t128-lesson-homework';
const SHELL_FILES = [
  './',
  './index.html',
  './src/styles.css',
  './src/lesson-homework.css',
  './src/journal-grid.css',
  './src/themes.css',
  './src/theme.js',
  './src/settings-ui.js',
  './src/data/settings-draft.js',
  './src/data/journal-grid-desktop.js',
  './src/data/journal-grid-position.js',
  './src/data/journal-grid-load.js',
  './src/data/topic-columns.js',
  './src/topic-columns-ui.js',
  './src/data/term-columns.js',
  './src/data/quick-summary-refresh.js',
  './src/term-columns-ui.js',
  './src/data/journals.js',
  './src/data/journal-context.js',
  './src/data/sequence-nav.js',
  './src/data/lesson-list.js',
  './src/data/quick-journal.js',
  './src/data/lesson-work-type.js',
  './src/quick-journal-ui.js',
  './src/main.js',
  './src/setup-wizard-ui.js',
  './src/data/setup-readiness.js',
  './src/navigation.js',
  './src/data.js',
  './src/data/supabase-client.js',
  './src/data/supabase-repository.js',
  './app-config.js',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first for navigations and JS/CSS so updates are not stuck behind old cache
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  const dest = request.destination;
  const networkFirst = request.mode === 'navigate' || dest === 'script' || dest === 'style';

  if (networkFirst) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((c) => c.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((hit) =>
      hit ||
      fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
        }
        return response;
      })
    )
  );
});
