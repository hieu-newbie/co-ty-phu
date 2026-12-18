// Service Worker chuẩn PWA cho Cờ Tỷ Phú Online
// QUAN TRỌNG: Chỉ cache tài nguyên tĩnh (HTML/CSS/JS/Icon/Font).
// Tuyệt đối KHÔNG cache /socket.io/* hay /api/* để bảo toàn kết nối real-time.

const CACHE_NAME = 'co-ty-phu-static-v1';

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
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
    url.pathname.startsWith('/socket.io') ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/api' ||
    url.hostname.includes('peerjs')
  );
}

function isStaticAsset(url) {
  if (url.origin === self.location.origin) {
    return (
      url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/icons/') ||
      url.pathname === '/manifest.webmanifest' ||
      /\.(js|css|png|svg|ico|webp|woff2?)$/i.test(url.pathname)
    );
  }
  // Cache font Google Fonts cho hiển thị tiếng Việt mượt mà
  return (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Bỏ qua mọi request không phải GET (POST/PUT/WebSocket upgrade...)
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Chỉ xử lý HTTP/HTTPS
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // TUYỆT ĐỐI KHÔNG cache Socket.IO hoặc API
  if (isRealtimeOrApiRequest(url)) return;

  // Với trang điều hướng HTML: ưu tiên mạng (Network-First), fallback cache khi offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && url.origin === self.location.origin) {
            const cloned = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', cloned));
          }
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Với file tĩnh (JS, CSS, Icon, Font): Cache-First kèm cập nhật nền (Stale-While-Revalidate)
  if (isStaticAsset(url)) {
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
