import type { Metadata, Viewport } from 'next';
import { approvalClientIdentity } from '@/lib/approvalClient';

/* Só o portal do cliente: a aba nasce "Portal de Aprovação" e a cor do
   cliente já vem no HTML do servidor. O Safari pinta a barra do topo
   pelo theme-color/background presentes no carregamento — trocar via
   JS depois que o bundle chega é tarde demais e a faixa escura fica
   (foi o que aconteceu na rodada anterior). O servidor consulta só a
   identidade pública (nome/cor/logo, mesmo RPC público do bundle;
   nada além disso entra no HTML) e entrega theme-color + fundo SÓLIDO
   do html na cor do cliente (Safari novo ignora theme-color e amostra
   o background-color do topo; degradê não é amostrado e ainda repinta
   a cada frame de rolagem): banner encostando no topo real, sensação
   de tela infinita só em cima. Gestor/login/home intocados.
   A mesma identidade alimenta a prévia do link (Open Graph): ao colar
   o link no WhatsApp, a imagem é a logo daquele cliente composta em
   /api/og-aprovar — link novo nasce com a prévia certa (o WhatsApp
   cacheia prévia por URL, link antigo pode manter a antiga). */

const DESCRIPTION = 'Aprove os próximos conteúdos ou peça ajuste comentando.';

export async function generateViewport(
  { params }: { params: Promise<{ token: string }> },
): Promise<Viewport> {
  const client = await approvalClientIdentity((await params).token);
  return client ? { themeColor: client.color } : {};
}

export async function generateMetadata(
  { params }: { params: Promise<{ token: string }> },
): Promise<Metadata> {
  const { token } = await params;
  const client = await approvalClientIdentity(token);
  const ogTitle = client ? `Portal de Aprovação · ${client.name}` : 'Portal de Aprovação';
  const base = (process.env.NEXT_PUBLIC_SITE_URL
    || 'https://ecossistema-social-media.vercel.app').replace(/\/$/, '');
  const image = {
    // ?v=3: fura o cache de prévia genérica guardado quando o "*"
    // do negrito do WhatsApp grudava no token (23/12).
    url: `${base}/api/og-aprovar/${encodeURIComponent(token)}?v=3`,
    width: 1200,
    height: 630,
    alt: ogTitle,
  };
  return {
    metadataBase: new URL(base),
    // Aba do navegador continua só "Portal de Aprovação" (o favicon é
    // a logo do cliente, trocado no cliente); nome do cliente vai no
    // título da prévia compartilhada.
    title: { absolute: 'Portal de Aprovação' },
    description: DESCRIPTION,
    // Sem manifest no portal: o theme_color escuro do PWA do gestor não
    // pode vencer a cor do cliente na barra do Safari.
    manifest: null,
    openGraph: {
      title: ogTitle,
      description: DESCRIPTION,
      type: 'website',
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title: ogTitle,
      description: DESCRIPTION,
      images: [image.url],
    },
  };
}

export default async function ApprovalLayout(
  { children, params }: { children: React.ReactNode; params: Promise<{ token: string }> },
) {
  const client = await approvalClientIdentity((await params).token);
  return (
    <>
      {client ? (
        <style>{`html{background-color:${client.color}!important}body{background-color:var(--bg,#0b0b1e)!important}`}</style>
      ) : null}
      {children}
    </>
  );
}
