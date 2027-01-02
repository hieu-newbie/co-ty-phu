// Service Worker chuẩn PWA cho Cờ Tỷ Phú Online (tương thích thư mục con /co-ty-phu/)
// QUAN TRỌNG: Chỉ cache tài nguyên tĩnh (HTML/CSS/JS/Icon/Font).
// Tuyệt đối KHÔNG cache /socket.io/*, /api/*, /realtime/* hay kết nối Supabase.

const CACHE_NAME = 'co-ty-phu-static-v10';

function getBasePath() {
  try {
    const p = new URL(self.registration.scope).pathname;
    return p.endsWith('/') ? p : `${p}/`;
  } catch {
    return '/co-ty-phu/';
  }
}

self.addEventListener('install', (event) => {
  const base = getBasePath();
  const precacheUrls = [
    base,
    `${base}index.html`,
    `${base}manifest.webmanifest`,
    `${base}icons/icon.svg`,
    `${base}icons/icon-192x192.png`,
    `${base}icons/icon-512x512.png`,
    `${base}icons/apple-touch-icon.png`,
  ];

  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(precacheUrls))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isRealtimeOrApiRequest(url) {
  return (
    url.pathname.includes('/socket.io') ||
    url.pathname.includes('/realtime/') ||
    url.pathname.includes('/rest/') ||
    url.pathname.includes('/api/') ||
    url.pathname === '/api' ||
    url.hostname.endsWith('.supabase.co')
  );
}

function isStaticAsset(url, base) {
  if (url.origin === self.location.origin) {
    // Không bao giờ cache các module dev của Vite (/src/, /@vite/, /node_modules/)
    if (
      url.pathname.includes('/src/') ||
      url.pathname.includes('/@vite/') ||
      url.pathname.includes('/@react-refresh') ||
      url.pathname.includes('/node_modules/')
    ) {
      return false;
    }
    return (
      url.pathname.startsWith(`${base}assets/`) ||
      url.pathname.startsWith(`${base}icons/`) ||
      url.pathname.startsWith(`${base}textures/`) ||
      url.pathname.startsWith(`${base}models/`) ||
      url.pathname === `${base}manifest.webmanifest` ||
      /\.(js|css|png|jpg|jpeg|hdr|glb|svg|ico|webp|woff2?)$/i.test(url.pathname)
    );
  }
  return (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (isRealtimeOrApiRequest(url)) return;

  const base = getBasePath();

  if (request.mode === 'navigate') {
    const indexKey = `${base}index.html`;
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && url.origin === self.location.origin) {
            const cloned = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(indexKey, cloned));
          }
          return response;
        })
        .catch(() => caches.match(indexKey))
    );
    return;
  }

  if (isStaticAsset(url, base)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && (response.ok || response.type === 'opaque')) {
              const cloned = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkFetch;
      })
    );
  }
});
