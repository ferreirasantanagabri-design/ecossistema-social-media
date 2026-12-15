/* Service worker do Ecossistema Social Media.
 *
 * Função única: Web Push de verdade (notificação na tela do aparelho com
 * o app fechado, quando o cliente aprova ou pede ajuste pelo link).
 * NÃO faz cache do app de propósito: o painel é sempre a versão atual do
 * servidor, sem risco de tela velha presa em cache.
 */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function parsePayload(event) {
  const fallback = {
    title: 'Ecossistema Social Media',
    body: 'Você tem uma novidade de aprovação.',
    url: '/gestor?view=aprovacoes',
    tag: 'ecossistema-aprovacao',
  };
  if (!event.data) return fallback;
  try {
    const data = event.data.json();
    return {
      title: typeof data.title === 'string' && data.title ? data.title : fallback.title,
      body: typeof data.body === 'string' && data.body ? data.body : fallback.body,
      url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : fallback.url,
      tag: typeof data.tag === 'string' && data.tag ? data.tag : fallback.tag,
    };
  } catch (e) {
    const text = event.data.text();
    return text ? { ...fallback, body: text } : fallback;
  }
}

self.addEventListener('push', (event) => {
  const payload = parsePayload(event);
  event.waitUntil((async () => {
    await self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-icons/icon-192.png',
      badge: '/pwa-icons/badge-96.png',
      tag: payload.tag,
      renotify: true,
      vibrate: [80, 40, 80],
      data: { url: payload.url },
    });
    // Badge no ícone do app quando o aparelho suporta (iOS/Android).
    try {
      if (self.navigator && 'setAppBadge' in self.navigator) {
        await self.navigator.setAppBadge();
      }
    } catch (e) { /* badge é enfeite: nunca derruba a notificação */ }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = (event.notification.data && event.notification.data.url)
    || '/gestor?view=aprovacoes';
  const targetUrl = new URL(targetPath, self.location.origin).href;
  event.waitUntil((async () => {
    try {
      if (self.navigator && 'clearAppBadge' in self.navigator) {
        await self.navigator.clearAppBadge();
      }
    } catch (e) { /* idem */ }
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      const url = new URL(client.url);
      if (url.origin !== self.location.origin) continue;
      // App já aberto (ou em segundo plano): foca e navega pro post certo.
      try {
        if ('navigate' in client) await client.navigate(targetUrl);
      } catch (e) { /* se não navegar, pelo menos foca abaixo */ }
      return client.focus();
    }
    // App fechado: abre direto na Aprovação, no post da notificação.
    return self.clients.openWindow(targetUrl);
  })());
});

/* O navegador pode trocar o endpoint da assinatura (rotação). Reassina
 * com a mesma chave e avisa as janelas abertas pra salvarem a nova no
 * banco; se o app estiver fechado, a sincronização silenciosa ao abrir
 * o painel (src/lib/push.ts) salva a assinatura atual do mesmo jeito. */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try {
      const options = event.oldSubscription && event.oldSubscription.options;
      if (!options || !options.applicationServerKey) return;
      const subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: options.applicationServerKey,
      });
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      windows.forEach((client) => client.postMessage({
        type: 'ecossistema-push-resubscribed',
        endpoint: subscription.endpoint,
      }));
    } catch (e) { /* próxima abertura do painel reassina/sincroniza */ }
  })());
});
