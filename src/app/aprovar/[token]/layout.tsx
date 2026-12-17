import type { Metadata } from 'next';

/* Só o portal do cliente: a aba do navegador nasce "Portal de
   Aprovação" (o favicon vira a logo do cliente do link assim que o
   bundle carrega — ver page.tsx). Gestor/login/home intocados. */
export const metadata: Metadata = {
  title: 'Portal de Aprovação',
  description: 'Aprove os próximos conteúdos ou peça ajuste comentando.',
};

export default function ApprovalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
