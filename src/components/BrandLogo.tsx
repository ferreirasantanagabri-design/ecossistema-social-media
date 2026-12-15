'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
import { readCustomIcon } from '@/lib/customIcons';

/* Logo Kaules: UMA <img> só no DOM, sempre.
 *
 * Antes eram duas imagens sobrepostas (branca + navy, ou completa +
 * abreviada) com crossfade de opacidade — no Safari/iOS isso
 * aparecia duplicado/deslocado durante troca de tema, overscroll e
 * repaint do header sticky ("Kaules" e "Marketing" duas vezes).
 * Agora o src da imagem única troca instantaneamente por tema/estado,
 * sem transição de opacidade, sem segunda camada.
 *
 * Ícone personalizado (Configurações → Identidade / Ícones) continua
 * valendo nos dois temas; applySystemIcon dispara o evento abaixo. */

const FULL = '/brand/kaules-logo-v3.png'; // branca (fundo escuro)
const NAVY = '/brand/kaules-logo-escura-v3.png'; // navy (fundo claro)
const MINI = '/brand/kaules-logo-abreviada-v3.png'; // sidebar recolhida

type Variant = 'themed' | 'sidebar' | 'mobile';

function currentTheme(): 'light' | 'dark' {
  if (typeof document !== 'undefined') {
    const t = document.documentElement.dataset.theme;
    if (t === 'light' || t === 'dark') return t;
  }
  return 'dark';
}

export default function BrandLogo({ variant, collapsed = false }: {
  variant: Variant;
  collapsed?: boolean;
}) {
  // Inicial determinístico (igual ao SSR): o layout effect sincroniza
  // com o tema real e o React troca o src — se o inicial já lesse o
  // tema do cliente, a hidratação manteria o src do servidor.
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [custom, setCustom] = useState<string | null>(null);
  // Sidebar: UMA imagem só; ao recolher/expandir ela apaga rápido
  // (120ms), troca src+tamanho já invisível e volta — nunca as duas
  // logos legíveis/sobrepostas, nunca a completa cortada no meio.
  const [shownCollapsed, setShownCollapsed] = useState(collapsed);
  const [swapping, setSwapping] = useState(false);
  useEffect(() => {
    if (variant !== 'sidebar' || shownCollapsed === collapsed) return;
    setSwapping(true);
    const t = window.setTimeout(() => {
      setShownCollapsed(collapsed);
      setSwapping(false);
    }, 130);
    return () => window.clearTimeout(t);
  }, [variant, collapsed, shownCollapsed]);

  useLayoutEffect(() => {
    const sync = () => {
      setTheme(currentTheme());
      setCustom(readCustomIcon('system'));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true, attributeFilter: ['data-theme', 'class'],
    });
    window.addEventListener('ecossistema-system-icon', sync);
    return () => {
      observer.disconnect();
      window.removeEventListener('ecossistema-system-icon', sync);
    };
  }, []);

  useEffect(() => { setTheme(currentTheme()); }, []);

  const src = custom ?? (variant === 'sidebar'
    ? (shownCollapsed ? MINI : FULL)
    : (theme === 'light' ? NAVY : FULL));

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="Kaules Marketing"
      draggable={false}
      suppressHydrationWarning
      className={`brand-logo-img brand-logo-${variant}${shownCollapsed ? ' is-collapsed' : ''}${swapping ? ' logo-swapping' : ''}${custom ? ' is-custom' : ''}`}
    />
  );
}
