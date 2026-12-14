import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ecossistema Social Media',
  description: 'Gestão e aprovação de conteúdos de social media.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
