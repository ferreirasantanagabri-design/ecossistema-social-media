'use client';

import { useEffect } from 'react';

/**
 * Registra o service worker (Web Push) em qualquer página do sistema.
 * Registrar não pede permissão nenhuma: a permissão de notificação só é
 * pedida no gesto do gestor em Configurações → Notificações push.
 *
 * Também é o ouvinte global do clique na notificação: com o app já
 * aberto, o service worker avisa o destino por postMessage (no iOS,
 * WindowClient.navigate() não navega — era o bug de cair/ficar em
 * Configurações). Fora do /gestor, aqui mesmo navega pro destino;
 * dentro do /gestor, quem aplica é a página do gestor (troca de seção,
 * cliente em foco e post selecionado sem recarregar). O ack pela porta
 * da mensagem diz ao SW que a página ouviu e vai navegar.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let registration: ServiceWorkerRegistration | null = null;
    navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then((reg) => {
        registration = reg;
        // Procura SW novo ao abrir e ao voltar pro app: o clique da
        // notificação depende da versão atual do sw.js.
        void reg.update().catch(() => undefined);
      })
      .catch(() => {
        /* sem service worker o sistema segue normal, só sem push */
      });
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void registration?.update().catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (!data || data.type !== 'ecossistema-push-open') return;
      const target = typeof data.url === 'string' && data.url.startsWith('/')
        && !data.url.startsWith('//') ? data.url : '/gestor?view=aprovacoes';
      // Ack imediato: o SW não precisa tentar navigate() de reserva.
      try { event.ports?.[0]?.postMessage({ type: 'ecossistema-push-open-ack' }); }
      catch { /* sem porta, segue a navegação do mesmo jeito */ }
      if (window.location.pathname === '/gestor') return; // gestor aplica
      if (window.location.pathname === '/login') {
        // Preserva o destino: depois do login cai direto no post.
        window.location.assign(`/login?next=${encodeURIComponent(target)}`);
        return;
      }
      window.location.assign(target);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, []);
  return null;
}
