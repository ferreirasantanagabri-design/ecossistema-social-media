import type { Metadata, Viewport } from 'next';
import './globals.css';

/* Mobile fixo, a pedido do Gabriel: sem zoom in/out nem arrastar para os
   lados — a interface já é responsiva e não pode se sobrepor. */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'Ecossistema Social Media',
  description: 'Gestão e aprovação de conteúdos de social media.',
  // Web app no Safari: ao adicionar à tela inicial, abre como app.
  // O ícone (apple-touch-icon) pode ser trocado em Configurações →
  // Identidade / Ícones; sem troca, vale o padrão do navegador.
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

// Ícones personalizados (Configurações → Identidade / Ícones), salvos
// neste navegador: aplica antes da pintura pra não piscar o padrão.
// - sistema: classe + variável CSS que troca todo .brand-mark;
// - webapp: favicon + apple-touch-icon (tela inicial do Safari).
const iconsScript = `(function(){try{
  var sys=localStorage.getItem('ecossistema-icon-system-v2');
  if(sys){var r=document.documentElement;
    r.style.setProperty('--custom-system-icon','url("'+sys.replace(/["\\\\]/g,function(c){return encodeURIComponent(c)})+'")');
    r.classList.add('has-system-icon');}
  var app=localStorage.getItem('ecossistema-icon-webapp-v1');
  if(app){
    var fav=document.createElement('link');
    fav.id='custom-favicon';fav.rel='icon';fav.sizes='512x512';fav.href=app;
    document.head.appendChild(fav);
    var touch=document.createElement('link');
    touch.id='custom-apple-touch-icon';touch.rel='apple-touch-icon';
    touch.sizes='180x180';touch.href=app;
    document.head.appendChild(touch);}
}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        {/* Safari antigo só entende o nome com prefixo apple- */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: iconsScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
