import { cache } from 'react';
import type { Metadata, Viewport } from 'next';
import { getSupabaseServer } from '@/lib/supabase/server';

/* Só o portal do cliente: a aba nasce "Portal de Aprovação" e a cor do
   cliente já vem no HTML do servidor. O Safari pinta a barra do topo
   pelo theme-color/background presentes no carregamento — trocar via
   JS depois que o bundle chega é tarde demais e a faixa escura fica
   (foi o que aconteceu na rodada anterior). O servidor consulta só a
   cor (mesmo RPC público do bundle; nada além dela entra no HTML) e
   entrega theme-color + fundo SÓLIDO do html na cor do cliente (Safari novo
   ignora theme-color e amostra o background-color do topo; degradê
   não é amostrado e ainda repinta a cada frame de rolagem):
   banner encostando no topo real, sensação de tela infinita só em
   cima. Gestor/login/home intocados. */
/* cache(): generateViewport e o layout compartilham UMA consulta
   por requisição — antes eram duas idas ao Supabase em série
   segurando o HTML do portal (cliente esperando tela em branco). */
const clientColor = cache(async (token: string): Promise<string | null> => {
  try {
    const { data, error } = await getSupabaseServer()
      .rpc('get_approval_bundle', { p_token: decodeURIComponent(token) });
    if (error) return null;
    const color = (data as { client?: { color?: unknown } } | null)?.client?.color;
    return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null;
  } catch {
    return null;
  }
});

export async function generateViewport(
  { params }: { params: Promise<{ token: string }> },
): Promise<Viewport> {
  const color = await clientColor((await params).token);
  return color ? { themeColor: color } : {};
}

export const metadata: Metadata = {
  title: 'Portal de Aprovação',
  description: 'Aprove os próximos conteúdos ou peça ajuste comentando.',
  // Sem manifest no portal: o theme_color escuro do PWA do gestor não
  // pode vencer a cor do cliente na barra do Safari.
  manifest: null,
};

export default async function ApprovalLayout(
  { children, params }: { children: React.ReactNode; params: Promise<{ token: string }> },
) {
  const color = await clientColor((await params).token);
  return (
    <>
      {color ? (
        <style>{`html{background-color:${color}!important}body{background-color:var(--bg,#0b0b1e)!important}`}</style>
      ) : null}
      {children}
    </>
  );
}
