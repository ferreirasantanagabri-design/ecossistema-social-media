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
};

// Aplica o tema salvo no <html> antes da pintura (só no gestor), para a
// barra de rolagem do viewport — que pertence a html/body, fora da div.app —
// já nascer no tema certo, sem faixa clara no dark.
const themeScript = `(function(){try{
  if(!location.pathname.startsWith('/gestor'))return;
  var saved=localStorage.getItem('ecossistema-theme');
  var theme=saved==='dark'||saved==='light'?saved:
    (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
  document.documentElement.dataset.theme=theme;
  document.documentElement.style.colorScheme=theme;
}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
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
