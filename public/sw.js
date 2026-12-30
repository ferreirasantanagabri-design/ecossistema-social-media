/* Service worker do Ecossistema Social Media.
 *
 * Função única: Web Push de verdade (notificação na tela do aparelho com
 * o app fechado, quando o cliente aprova ou pede ajuste pelo link).
 * NÃO faz cache do app de propósito: o painel é sempre a versão atual do
 * servidor, sem risco de tela velha presa em cache.
 *
 * Clique na notificação (deep link): o destino é
 * /gestor?view=aprovacoes&post=<id>&client=<id>. Com o app já aberto —
 * inclusive em outra seção, ex. Configurações — quem navega é a própria
 * página, avisada por postMessage: WindowClient.navigate() no web app
 * do iOS simplesmente não navega (só o focus() acontecia, e o gestor
 * caía/ficava na seção em que já estava). A página confirma o
 * recebimento (ack); sem ack (página antiga sem o ouvinte), tenta o
 * navigate() como reserva. App fechado: openWindow direto no destino.
 */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Sem cache do app: apaga qualquer Cache Storage que uma versão
    // antiga possa ter deixado, pra nunca servir asset velho (ex.:
    // logo Kaules anterior ao cache-bust -v2). Sem listener de fetch,
    // toda requisição vai direto pra rede.
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    } catch (e) { /* sem Cache Storage: nada a limpar */ }
    await self.clients.claim();
  })());
});

function parsePayload(event) {
  const fallback = {
    title: 'Kaules Studio',
    body: '🔔 Novidade de aprovação.',
    url: '/gestor?view=aprovacoes',
    tag: 'ecossistema-aprovacao',
  };
  if (!event.data) return fallback;
  try {
    const data = event.data.json();
    return {
      title: typeof data.title === 'string' && data.title ? data.title : fallback.title,
      body: typeof data.body === 'string' && data.body ? data.body : fallback.body,
      url: typeof data.url === 'string' && data.url.startsWith('/')
        && !data.url.startsWith('//') ? data.url : fallback.url,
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
    /* App aberto: avisa a janela pra recarregar sino/status/vencedora
       na hora, sem F5 (30/12). */
    try {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      windows.forEach((client) => client.postMessage({ type: 'ecossistema-push-received', url: payload.url }));
    } catch (e) { /* polling do gestor cobre */ }
  })());
});

/* Avisa a janela aberta do destino e espera o ack da página. Resolve
 * true se a página confirmou que vai navegar (gestor aplica na hora,
 * sem recarregar); false se ninguém ouviu (página antiga). */
function notifyWindow(client, targetPath) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (!settled) { settled = true; resolve(value); } };
    try {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => done(true);
      client.postMessage(
        { type: 'ecossistema-push-open', url: targetPath },
        [channel.port2],
      );
    } catch (e) {
      try {
        client.postMessage({ type: 'ecossistema-push-open', url: targetPath });
      } catch (e2) { done(false); return; }
    }
    setTimeout(() => done(false), 700);
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawPath = (event.notification.data && event.notification.data.url) || '';
  const targetPath = typeof rawPath === 'string' && rawPath.startsWith('/')
    && !rawPath.startsWith('//') ? rawPath : '/gestor?view=aprovacoes';
  const targetUrl = new URL(targetPath, self.location.origin).href;
  event.waitUntil((async () => {
    try {
      if (self.navigator && 'clearAppBadge' in self.navigator) {
        await self.navigator.clearAppBadge();
      }
    } catch (e) { /* idem */ }
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const sameOrigin = windows.filter((client) => {
      try { return new URL(client.url).origin === self.location.origin; }
      catch (e) { return false; }
    });
    if (sameOrigin.length > 0) {
      // App aberto ou em segundo plano: prefere a janela do gestor
      // (focada/visível primeiro), avisa o destino e foca. É a página
      // que troca de seção — navigate() aqui era o bug no iOS.
      const score = (client) => {
        let value = 0;
        try {
          if (new URL(client.url).pathname === '/gestor') value += 4;
        } catch (e) { /* url ilegível: sem ponto */ }
        if (client.focused) value += 2;
        if (client.visibilityState === 'visible') value += 1;
        return value;
      };
      const client = [...sameOrigin].sort((a, b) => score(b) - score(a))[0];
      const heard = await notifyWindow(client, targetPath);
      if (!heard && 'navigate' in client) {
        // Página sem o ouvinte (versão antiga ainda aberta): reserva.
        try { await client.navigate(targetUrl); } catch (e) { /* foca abaixo */ }
      }
      try { await client.focus(); } catch (e) { /* já está na frente */ }
      return undefined;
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
