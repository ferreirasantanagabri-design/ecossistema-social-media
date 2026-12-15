'use client';

import { useEffect } from 'react';

/**
 * Registra o service worker (Web Push) em qualquer página do sistema.
 * Registrar não pede permissão nenhuma: a permissão de notificação só é
 * pedida no gesto do gestor em Configurações → Notificações push.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      /* sem service worker o sistema segue normal, só sem push */
    });
  }, []);
  return null;
}
