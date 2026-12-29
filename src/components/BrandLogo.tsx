'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
const MINI = '/brand/kaules-logo-abreviada-v4.png'; // sidebar recolhida
/* Variantes pré-reduzidas com Lanczos (22/12): o navegador reduzindo
   1035px direto pro tamanho pequeno serrilha os traços finos;
   servindo ~2x/3x do exibido via srcset, a borda fica limpa.
   Mesma imagem/geometria — só a resolução servida muda. */
const fullSrcSet = (base: string) =>
  [272, 312, 408, 468].map((w) => `/brand/${base}-${w}.png ${w}w`).join(', ')
  + `, /brand/${base}.png 1035w`;
const FULL_SRCSET = fullSrcSet('kaules-logo-v3');
const NAVY_SRCSET = fullSrcSet('kaules-logo-escura-v3');
/* Abreviada exibida em 38x62 com cover: a largura efetiva da imagem
   é 62px CSS (62/1080 de escala). Sem variante 62/124, o desktop
   DPR 1 reduzia 186->62 de uma vez e serrilhava (medido 22/12:
   MAE 5,92 com 186 contra 4,85 com a variante exata 62). */
const MINI_SRCSET = '/brand/kaules-logo-abreviada-v4-62.png 62w, '
  + '/brand/kaules-logo-abreviada-v4-124.png 124w, '
  + '/brand/kaules-logo-abreviada-v4-186.png 186w, '
  + '/brand/kaules-logo-abreviada-v4.png 1080w';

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
  // Sidebar: morph contínuo casado com a largura (340ms, mesma
  // curva cubic-bezier(.32,.72,0,1) da sidebar). O K é a âncora:
  // ele desliza e encolhe sem pulo, a completa apaga só quando a
  // abreviada já está no mesmo tamanho/posição do K — nunca corte,
  // nunca salto, nunca as duas legíveis ao mesmo tempo.
  const [progress, setProgress] = useState(collapsed ? 1 : 0);
  const progressRef = useRef(collapsed ? 1 : 0);
  const firstRef = useRef(true);
  useEffect(() => {
    if (variant !== 'sidebar') return;
    if (firstRef.current) { firstRef.current = false; return; }
    const from = progressRef.current;
    const to = collapsed ? 1 : 0;
    if (from === to) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      progressRef.current = to; setProgress(to); return;
    }
    // solver da mesma curva da sidebar: cubic-bezier(.32,.72,0,1)
    const bez = (t: number) => {
      const x1 = 0.32, y1 = 0.72, x2 = 0, y2 = 1;
      let lo = 0, hi = 1, u = t;
      for (let i = 0; i < 24; i++) {
        u = (lo + hi) / 2;
        const x = 3 * (1 - u) ** 2 * u * x1 + 3 * (1 - u) * u ** 2 * x2 + u ** 3;
        if (x < t) lo = u; else hi = u;
      }
      return 3 * (1 - u) ** 2 * u * y1 + 3 * (1 - u) * u ** 2 * y2 + u ** 3;
    };
    const dur = 340 * Math.abs(to - from);
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const v = from + (to - from) * bez(t);
      progressRef.current = v; setProgress(v);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [variant, collapsed]);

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

  if (variant === 'sidebar') {
    const p = progress;
    const lerp = (a: number, b: number) => a + (b - a) * p;
    // âncora do K (coords do palco de 226px): 67 -> 22
    const anchor = lerp(67, 22);
    const fade = Math.min(1, Math.max(0, (p - 0.5) / 0.18));
    if (custom) {
      return (
        <span className="brand-morph" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={custom} alt="" draggable={false} suppressHydrationWarning
            className="morph-img morph-custom"
            style={{ transform: `translateX(${anchor - 67}px) scale(${lerp(1, 0.55)})` }} />
        </span>
      );
    }
    return (
      <span className="brand-morph" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={theme === 'light' ? NAVY : FULL} srcSet={theme === 'light' ? NAVY_SRCSET : FULL_SRCSET} sizes="136px" alt="" draggable={false} suppressHydrationWarning
          className="morph-img morph-full"
          style={{
            opacity: 1 - fade,
            visibility: fade >= 1 ? 'hidden' : 'visible',
            // parado (p=0): sem transform/will-change, pra camada não
            // rasterizar a logo borrada no estado final
            transform: p === 0 ? 'none'
              : `translateX(${anchor - 67}px) scale(${lerp(1, 0.46)})`,
            willChange: p === 0 ? 'auto' : 'transform, opacity',
          }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={MINI} srcSet={MINI_SRCSET} sizes="62px" alt="" draggable={false} suppressHydrationWarning
          className="morph-img morph-mini"
          style={{
            opacity: fade,
            visibility: fade <= 0 ? 'hidden' : 'visible',
            transform: p === 1 ? 'none'
              : `translateX(${anchor - 22}px) scale(${lerp(0.51, 1)})`,
            willChange: p === 1 ? 'auto' : 'transform, opacity',
          }} />
      </span>
    );
  }

  const src = custom ?? (theme === 'light' ? NAVY : FULL);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      srcSet={custom ? undefined : theme === 'light' ? NAVY_SRCSET : FULL_SRCSET}
      sizes={custom ? undefined : variant === 'mobile' ? '78px' : '156px'}
      alt="Kaules Marketing"
      draggable={false}
      suppressHydrationWarning
      className={`brand-logo-img brand-logo-${variant}${custom ? ' is-custom' : ''}`}
    />
  );
}
