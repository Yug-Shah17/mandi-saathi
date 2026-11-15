// The app shell is cached separately from dated observations in IndexedDB.
const CACHE_NAME = 'mandi-saathi-v9-pitch-enhancements';

const OFFLINE_URLS = [
  '.', 'index.html', 'style.css', 'style.css?v=5.4', 'impeccable.css',
  'app.js', 'hold.js', 'snapshot.js', 'import.js', 'data-client.js', 'demo-prices.json',
  'live-data.js', 'voice-verdict.js', 'transport-helper.js', 'pool-calculator.js',
  'ticker-pwa.js', 'share-whatsapp.js', 'manifest.json', 'icon.svg'
];

// Install: Cache essential assets and immediately take over
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(OFFLINE_URLS.map(path => new URL(path, self.registration.scope).href));
    }).then(() => self.skipWaiting())
  );
});

// Activate: Purge all old caches and claim existing clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name.startsWith('mandi-saathi-') && name !== CACHE_NAME) {
            console.log('Purging legacy cache:', name);
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch: Stale-While-Revalidate Strategy
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Allow live API calls to pass through, fallback to cache or JSON if offline
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request).catch(() => {
        return new Response(JSON.stringify({detail: 'Offline; use saved observations'}), {
          status: 503, headers: {'Content-Type': 'application/json'}
        });
      })
    );
    return;
  }

  // Network first prevents an old cached script from outliving a frontend update.
  event.respondWith(
    fetch(event.request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)));
      }
      return response;
    }).catch(async () => await caches.match(event.request) ||
      (event.request.mode === 'navigate' ? await caches.match(new URL('index.html', self.registration.scope).href) : null) ||
      new Response('Unavailable offline', {status: 503}))
  );
});
