// service-worker.js
// Versão 1.0.0

self.addEventListener('push', (event) => {
    // Recebe o payload da notificação do backend
    const data = event.data.json();
    console.log('Push received:', data);

    const title = data.title || 'Vingi Têxtil Notificação';
    const options = {
        body: data.body || 'Novo evento no sistema de atendimento.',
        icon: data.icon || '/favicon.ico',
        badge: data.icon || '/favicon.ico',
        tag: data.tag || 'vingi-notification',
        data: {
            url: data.url || '/admin.html' // URL de destino ao clicar
        }
    };

    // Exibe a notificação
    event.waitUntil(self.registration.showNotification(title, options));
});

// Ação ao clicar na notificação
self.addEventListener('notificationclick', (event) => {
    event.notification.close();

    // Abre a URL definida no payload
    const targetUrl = event.notification.data.url;

    event.waitUntil(
        clients.matchAll({ type: 'window' }).then((windowClients) => {
            for (let i = 0; i < windowClients.length; i++) {
                const client = windowClients[i];
                if (client.url.includes(targetUrl) && 'focus' in client) {
                    return client.focus();
                }
            }
            // Se nenhuma janela estiver aberta, abre uma nova
            if (clients.openWindow) {
                return clients.openWindow(targetUrl);
            }
        })
    );
});

// Evento de instalação para cache básico (se quiser adicionar cache no futuro)
self.addEventListener('install', (event) => {
    self.skipWaiting();
    console.log('Service Worker instalado.');
});

// Evento de ativação
self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
    console.log('Service Worker ativado.');
});
