import type { Metadata, Viewport } from 'next';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';
import './globals.css';

/* Mobile fixo, a pedido do Gabriel: sem zoom in/out nem arrastar para os
   lados — a interface já é responsiva e não pode se sobrepor. */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#11114e',
};

export const metadata: Metadata = {
  title: 'Ecossistema Social Media',
  description: 'Gestão e aprovação de conteúdos de social media.',
  // PWA: manifest com ícones Kaules, standalone e start_url no gestor.
  // É o que permite instalar na tela inicial e receber Web Push com o
  // app fechado (no iPhone, push só existe assim — iOS 16.4+).
  manifest: '/manifest.webmanifest',
  // Web app no Safari: ao adicionar à tela inicial, abre como app.
  // O ícone (apple-touch-icon) pode ser trocado em Configurações →
  // Identidade / Ícones; sem troca, vale o padrão Kaules (script abaixo,
  // que garante um único link — personalizado sempre ganha do padrão).
  appleWebApp: {
    capable: true,
    title: 'Ecossistema',
    statusBarStyle: 'black-translucent',
  },
};

// Aplica o tema salvo (ou o do sistema) no <html> antes da pintura, para a
// barra de rolagem do viewport — que pertence a html/body, fora da div.app —
// já nascer no tema certo, sem faixa clara no dark. Vale também no portal
// do cliente, que acompanha o tema do aparelho de quem abre o link.
const themeScript = `(function(){try{
  var saved=localStorage.getItem('ecossistema-theme');
  var theme=saved==='dark'||saved==='light'?saved:
    (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
  document.documentElement.dataset.theme=theme;
  document.documentElement.style.colorScheme=theme;
}catch(e){}})();`;

// Ícones (Configurações → Identidade / Ícones), salvos neste navegador:
// aplica antes da pintura pra não piscar o padrão.
// - sistema: classe + variável CSS que troca todo .brand-mark;
// - webapp: favicon + apple-touch-icon (tela inicial do Safari).
//   Personalizado ganha; sem personalização, entra o padrão Kaules
//   (/pwa-icons/*). Um único link de cada tipo, sempre — senão o Safari
//   pode pegar o padrão e ignorar o personalizado (ou vice-versa).
const iconsScript = `(function(){try{
  var sys=localStorage.getItem('ecossistema-icon-system-v2');
  if(sys){var r=document.documentElement;
    r.style.setProperty('--custom-system-icon','url("'+sys.replace(/["\\\\]/g,function(c){return encodeURIComponent(c)})+'")');
    r.classList.add('has-system-icon');}
  var app=localStorage.getItem('ecossistema-icon-webapp-v1');
  var fav=document.createElement('link');
  fav.id='app-favicon';fav.rel='icon';fav.type='image/png';
  fav.sizes=app?'512x512':'192x192';
  fav.href=app||'/pwa-icons/icon-192.png';
  document.head.appendChild(fav);
  var touch=document.createElement('link');
  touch.id='app-apple-touch-icon';touch.rel='apple-touch-icon';
  touch.sizes='180x180';
  touch.href=app||'/pwa-icons/apple-touch-icon.png';
  document.head.appendChild(touch);
}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        {/* Safari antigo só entende o nome com prefixo apple- */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: iconsScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
