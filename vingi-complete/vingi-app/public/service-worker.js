/*
 * Vingi Têxtil - Service Worker Moderno
 * PWA com Notificações e Cache Inteligente
 */

const CACHE_NAME = 'vingi-v3.0.0';
const API_CACHE = 'vingi-api-v1';
const IMAGE_CACHE = 'vingi-images-v1';

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/admin.html',
  '/style-modern.css',
  '/admin-modern.css',
  '/script-modern.js',
  '/admin-modern.js',
  '/manifest.json',
  '/favicon.ico',
  '/logo.png'
];

// Background sync tags
const SYNC_TAG_MESSAGE = 'sync-messages';
const SYNC_TAG_UPLOAD = 'sync-uploads';

// Install - Cache assets
self.addEventListener('install', (event) => {
  console.log('[SW] Installing...');
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] Caching static assets');
      return cache.addAll(STATIC_ASSETS).catch(err => {
        console.warn('[SW] Failed to cache some assets:', err);
      });
    })
  );
  self.skipWaiting();
});

// Activate - Clean old caches
self.addEventListener('activate', (event) => {
  console.log('[SW] Activating...');
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          })
      );
    })
  );
  self.clients.claim();
});

// Fetch - Cache strategy
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  
  // Skip chrome-extension and non-http(s) requests
  if (!url.protocol.startsWith('http')) {
    return;
  }
  
  // API requests - Network first
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request)
        .catch(() => {
          return new Response(
            JSON.stringify({ error: 'Offline - API indisponível' }),
            { 
              status: 503,
              headers: { 'Content-Type': 'application/json' }
            }
          );
        })
    );
    return;
  }
  
  // Static assets - Cache first, fallback to network
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        // Return cached and update in background
        fetch(request).then((response) => {
          if (response && response.status === 200) {
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, response.clone());
            });
          }
        }).catch(() => {});
        
        return cached;
      }
      
      // Not in cache, fetch from network
      return fetch(request).then((response) => {
        // Cache successful responses
        if (response && response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseClone);
          });
        }
        return response;
      }).catch(() => {
        // Offline and not in cache
        if (request.destination === 'document') {
          // Se o usuário estiver offline e o recurso solicitado não estiver em cache,
          // retornamos a página principal (index.html). Anteriormente o service worker
          // retornava '/index-modern.html', que não existe na estrutura atual, causando
          // falhas ao tentar carregar a página quando offline.
          return caches.match('/index.html');
        }
        return new Response('Offline', { status: 503 });
      });
    })
  );
});

// Push notification - Melhorada com vibração e badge
self.addEventListener('push', (event) => {
  console.log('[SW] Push received');
  
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Vingi Têxtil', body: 'Nova notificação' };
  }
  
  const title = data.title || 'Vingi Têxtil';
  const options = {
    body: data.body || 'Você tem uma nova mensagem',
    icon: '/icons/ios-180.png',
    badge: '/icons/ios-180.png',
    tag: data.tag || 'vingi-notification',
    renotify: true,
    requireInteraction: data.requireInteraction || false,
    silent: false,
    // Vibração: 200ms on, 100ms off, 200ms on
    vibrate: [200, 100, 200],
    timestamp: Date.now(),
    data: {
      url: data.url || '/',
      timestamp: Date.now(),
      category: data.category || 'message'
    },
    actions: [
      {
        action: 'open',
        title: '📱 Abrir Chat',
        icon: '/icons/ios-180.png'
      },
      {
        action: 'reply',
        title: '💬 Responder',
        icon: '/icons/ios-180.png'
      }
    ]
  };
  
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      // Atualizar badge count
      updateBadgeCount(1)
    ])
  );
});

// Atualizar badge do app
async function updateBadgeCount(increment = 0) {
  try {
    if ('setAppBadge' in navigator) {
      const currentBadge = await self.registration.getNotifications().then(n => n.length);
      const newBadge = currentBadge + increment;
      if (newBadge > 0) {
        await navigator.setAppBadge(newBadge);
      } else {
        await navigator.clearAppBadge();
      }
    }
  } catch (e) {
    console.log('[SW] Badge not supported');
  }
}

// Notification click - Melhorada
self.addEventListener('notificationclick', (event) => {
  console.log('[SW] Notification clicked:', event.action);
  event.notification.close();
  
  // Limpar badge
  updateBadgeCount(-1);
  
  if (event.action === 'reply') {
    // Abrir com foco no input
    const urlToOpen = (event.notification.data?.url || '/') + '?focus=input';
    event.waitUntil(openOrFocusClient(urlToOpen));
    return;
  }
  
  if (event.action === 'open' || !event.action) {
    const urlToOpen = event.notification.data?.url || '/';
    event.waitUntil(openOrFocusClient(urlToOpen));
  }
});

async function openOrFocusClient(url) {
  const clientList = await clients.matchAll({ 
    type: 'window', 
    includeUncontrolled: true 
  });
  
  // Procurar janela já aberta
  for (const client of clientList) {
    const clientUrl = new URL(client.url);
    const targetUrl = new URL(url, self.location.origin);
    
    if (clientUrl.pathname === targetUrl.pathname && 'focus' in client) {
      await client.focus();
      // Enviar mensagem para focar no input
      client.postMessage({
        type: 'FOCUS_INPUT',
        url: url
      });
      return client;
    }
  }
  
  // Abrir nova janela
  if (clients.openWindow) {
    return clients.openWindow(url);
  }
}

// Message from clients
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

console.log('[SW] Service Worker loaded');
