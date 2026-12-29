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
  themeColor: '#f7f2ec',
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
    title: 'Kaules Studio',
    // 'default' (opaca), NÃO 'black-translucent': a barra translúcida
    // do iOS fica sobre o topo do web app e borrava o topo da logo.
    statusBarStyle: 'default',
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
  // Migração segura do ícone do sistema (v1/v2 -> v3), igual a
  // migrateLegacySystemIcon em src/lib/customIcons.ts: personalizado
  // de verdade é preservado; a logo Kaules antiga salva como
  // "personalizado" (SVG com máscara/filtro que o Safari borra no
  // tamanho pequeno) é descartada pra valer o padrão em PNG nítido.
  var markers=['02d843559e','596ba3048f','5687e6ace1','d0e91a7188',
    '83478a7429','38b49e5ebf','648b71d72d','b7d8b3a741','874cdf9837',
    'cdeb4bbd6e','57e48cbb92'];
  var isKaules=function(v){
    if(/kaules-logo/i.test(v))return true;
    if(!/^data:image\\/svg\\+xml/i.test(v))return false;
    try{var p=v.slice(v.indexOf(',')+1);
      var svg=/;base64,/i.test(v)?atob(p):decodeURIComponent(p);
      return markers.some(function(m){return svg.indexOf(m)>=0});
    }catch(e){return false}};
  var sys=localStorage.getItem('ecossistema-icon-system-v3');
  ['ecossistema-icon-system-v2','ecossistema-icon-system-v1'].forEach(function(k){
    var legacy=localStorage.getItem(k);
    if(legacy){localStorage.removeItem(k);
      if(!sys&&legacy.trim()&&!isKaules(legacy))sys=legacy;}});
  if(sys&&isKaules(sys)){localStorage.removeItem('ecossistema-icon-system-v3');sys=null;}
  if(sys)localStorage.setItem('ecossistema-icon-system-v3',sys);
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
        {/* Portal/preview: conexão pronta com embed do Canva e
            Supabase antes do JS pedir — corta DNS+TLS do caminho
            crítico da primeira arte do cliente. */}
        <link rel="preconnect" href="https://ecossistema-social-media-embed.vercel.app" />
        <link rel="preconnect" href="https://static.canva.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://www.canva.com" />
        {process.env.NEXT_PUBLIC_SUPABASE_URL ? (
          <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="anonymous" />
        ) : null}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&family=Manrope:wght@400;500;600;700;800&family=Inter:wght@400;600;700&family=Montserrat:wght@400;600;700&family=Lora:ital,wght@0,400;0,600;1,400&family=Playfair+Display:wght@600;700&display=swap"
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
