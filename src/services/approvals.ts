import { getSupabaseBrowser } from '@/lib/supabase/browser';
import { resolvePortalView, validLogoBg, type ApprovalBundle } from '@/types/domain';
import { commentBodyWithPins, type AdjustmentPin } from '@/lib/pins';
import { sortPosts } from '@/lib/postOrder';
import { LINK_VAULT_KIND, parseLinkVault, serializeLinkVault } from '@/lib/linkVault';
import type { Asset } from '@/types/domain';

/** Apaga do cofre o token dos links revogados (best effort: link
 *  revogado já não abre pelo hash; cofre limpo é higiene). Nunca loga
 *  token. Sem linkId = todos os do cliente. */
async function clearLinkVault(clientId: string, keepLinkId?: string): Promise<void> {
  try {
    const supabase = getSupabaseBrowser();
    const { data } = await supabase.from('assets').select('*')
      .eq('client_id', clientId).eq('kind', LINK_VAULT_KIND);
    const stale = ((data ?? []) as Asset[])
      .map(parseLinkVault)
      .filter((entry) => entry && entry.linkId !== keepLinkId)
      .map((entry) => entry!.assetId);
    if (stale.length) await supabase.from('assets').delete().in('id', stale);
  } catch { /* cofre órfão de link revogado não abre nada */ }
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Gera um link novo e revoga os anteriores daquele cliente. Em
 *  approval_links vai só o hash; o token puro fica no cofre do gestor
 *  (assets kind 'CofreLink', RLS do dono) pra recopiar/abrir depois —
 *  nunca no portal nem em log. Ver src/lib/linkVault.ts. */
export async function generateApprovalLink(
  clientId: string, daysValid = 30, postIds?: string[],
): Promise<string> {
  const supabase = getSupabaseBrowser();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Faça login para gerar o link.');
  const selection = postIds?.length ? [...new Set(postIds)] : null;
  if (selection) {
    // Confere a coluna ANTES de revogar o link atual: sem o SQL unificado
    // rodado, nada é revogado nem gerado — só o aviso claro.
    const { error: probeError } = await supabase.from('approval_links')
      .select('post_ids').limit(1);
    if (probeError) {
      throw new Error('Para gerar link com conteúdos selecionados, rode uma vez o SQL unificado '
        + '(ecossistema-social-media-correcao-portal.sql) no SQL Editor do Supabase. '
        + 'Nenhum link foi revogado ou gerado.');
    }
  }
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const expires = new Date(Date.now() + daysValid * 24 * 60 * 60 * 1000).toISOString();
  /* Insere PRIMEIRO e verifica pelo mesmo RPC público que o portal e a
     prévia do WhatsApp usam: link que não resolve no banco nunca chega
     ao modal pra ser copiado (em 23/12 a prévia saiu genérica porque o
     RPC respondeu APPROVAL_LINK_INVALID pro token enviado — hash não
     encontrado). Só depois de verificado os anteriores são revogados,
     então uma falha no meio do caminho não mata o link vigente. */
  const { data: inserted, error } = await supabase.from('approval_links').insert({
    owner_id: auth.user.id, client_id: clientId, token_hash: tokenHash, expires_at: expires,
    ...(selection ? { post_ids: selection } : {}),
  }).select('id').single();
  if (error) throw error;
  let verified = false;
  let verifyError = '';
  for (let attempt = 1; attempt <= 3 && !verified; attempt += 1) {
    const { data, error: rpcError } = await supabase
      .rpc('get_approval_bundle', { p_token: token });
    const bundleClientId = (data as { client?: { id?: string } } | null)?.client?.id;
    verified = !rpcError && bundleClientId === clientId;
    verifyError = rpcError?.message ?? 'bundle sem o cliente esperado';
    if (!verified && attempt < 3) {
      await new Promise((resolve) => { setTimeout(resolve, 300 * attempt); });
    }
  }
  if (!verified) {
    await supabase.from('approval_links').delete().eq('id', inserted.id);
    throw new Error(`O link gerado não foi confirmado no servidor (${verifyError}). `
      + 'Nada foi revogado — tente gerar de novo.');
  }
  /* Guarda o token no cofre do gestor ANTES de revogar os anteriores:
     se o cofre falhar, apaga o link novo e nada é revogado — link
     entregue ao modal sempre pode ser recopiado depois em Links. */
  const { error: vaultError } = await supabase.from('assets').insert({
    owner_id: auth.user.id, client_id: clientId, kind: LINK_VAULT_KIND,
    title: 'Link de aprovação (cofre do gestor)',
    content: serializeLinkVault(inserted.id, token), url: null,
  });
  if (vaultError) {
    await supabase.from('approval_links').delete().eq('id', inserted.id);
    throw new Error('O link foi gerado, mas não deu pra guardar no cofre do gestor '
      + 'pra recopiar depois. Nada foi revogado — tente gerar de novo.');
  }
  const { error: revokeError } = await supabase.from('approval_links')
    .update({ revoked_at: new Date().toISOString() })
    .eq('client_id', clientId).is('revoked_at', null).neq('id', inserted.id);
  if (revokeError) throw revokeError;
  await clearLinkVault(clientId, inserted.id);
  const base = (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/$/, '');
  /* Pré-aquece a imagem da prévia (OG) ANTES de entregar o link pra
     copiar: o render frio da logo raster da Big levou 3,2s em
     23/12 10:59 e o WhatsApp descartou a imagem pela demora, mesmo
     com extração e tamanho certos. Aquecida aqui, a busca do
     WhatsApp bate no cache do CDN e nasce rápida, igual à West
     Garden. Falha no aquecimento não bloqueia o link. */
  try {
    const warm = await fetch(`${base}/api/og-aprovar/${encodeURIComponent(token)}?v=12`, {
      signal: AbortSignal.timeout(10000),
    });
    await warm.arrayBuffer();
  } catch { /* link válido mesmo sem aquecimento */ }
  return `${base}/aprovar/${token}`;
}

export async function getApprovalBundle(token: string): Promise<ApprovalBundle> {
  const { data, error } = await getSupabaseBrowser().rpc('get_approval_bundle', { p_token: token });
  if (error) throw error;
  // Normaliza o bundle: campo opcional ausente/null (ex.: logoUrl em bancos
  // sem o SQL da logo) nunca derruba o portal.
  const raw = (data ?? {}) as Partial<ApprovalBundle>;
  const client = (raw.client ?? {}) as ApprovalBundle['client'];
  return {
    client: {
      id: client.id ?? '', name: client.name ?? 'Cliente', handle: client.handle ?? null,
      niche: client.niche ?? null, color: client.color || '#11114e',
      logoUrl: typeof client.logoUrl === 'string' && client.logoUrl ? client.logoUrl : null,
      logoBg: validLogoBg(client.logoBg),
      portalLogoUrl: typeof client.portalLogoUrl === 'string' && client.portalLogoUrl ? client.portalLogoUrl : null,
      // Banco sem o SQL da Visualização do Cliente: portalView ausente =
      // tudo visível, exatamente como hoje.
      portalView: resolvePortalView(client.portalView),
    },
    // Para Aprovar / Aprovações do Mês: data de publicação e, no empate,
    // ordem do primeiro salve — editar nunca reordena pro cliente.
    pending: sortPosts(Array.isArray(raw.pending) ? raw.pending : []),
    approved: sortPosts(Array.isArray(raw.approved) ? raw.approved : []),
    metrics: Array.isArray(raw.metrics) ? raw.metrics : [],
    comments: Array.isArray(raw.comments) ? raw.comments : [],
    scripts: Array.isArray(raw.scripts) ? raw.scripts : [],
    // Banco sem o SQL cumulativo: captures ausente = portal sem captação,
    // sem quebrar nada (o gestor já agenda; o cliente vê após o SQL).
    captures: Array.isArray(raw.captures) ? raw.captures : [],
    // Relatórios 7 dias / Aprovações do Mês (29/12): banco sem o SQL
    // novo não manda linkCreatedAt/report — o portal degrada com aviso
    // claro em vez de mostrar número sem critério.
    linkCreatedAt: typeof raw.linkCreatedAt === 'string' && raw.linkCreatedAt
      ? raw.linkCreatedAt : null,
    report: raw.report && typeof raw.report === 'object'
      && Array.isArray(raw.report.accounts) ? raw.report : null,
  };
}
export async function approvePostByToken(
  token: string, postId: string, observation?: string,
): Promise<void> {
  const note = (observation ?? '').trim();
  const supabase = getSupabaseBrowser();
  if (!note) {
    const { error } = await supabase.rpc('approve_post_by_token', {
      p_token: token, p_post_id: postId,
    });
    if (error) throw error;
    return;
  }
  // Com observação: usa a sobrecarga nova do RPC (SQL
  // ecossistema-social-media-observacao-aprovacao.sql). Se o banco ainda
  // não tiver essa função, NÃO aprova sem registrar — a observação nunca
  // se perde em silêncio; o portal avisa e mantém o post aguardando.
  const { error } = await supabase.rpc('approve_post_by_token', {
    p_token: token, p_post_id: postId, p_comment: note,
  });
  if (error) {
    const msg = `${error.code ?? ''} ${error.message ?? ''}`;
    if (/PGRST202|Could not find the function|schema cache/i.test(msg)) {
      throw new Error('OBSERVATION_NOT_SAVED');
    }
    throw error;
  }
}
export async function requestAdjustmentByToken(
  token: string, postId: string, comment: string,
  pins?: AdjustmentPin[] | null,
): Promise<void> {
  const list = pins ?? [];
  const { error } = await getSupabaseBrowser().rpc('request_adjustment_by_token', {
    p_token: token, p_post_id: postId,
    // Vários pontos (com página e recado de cada um) codificados no
    // corpo; o 1º também vai em pin_x/pin_y (compatível com o banco
    // atual, sem SQL novo). Ver src/lib/pins.ts.
    p_comment: commentBodyWithPins(comment, list),
    p_pin_x: list[0]?.x ?? null, p_pin_y: list[0]?.y ?? null,
  });
  if (error) throw error;
}

export async function listApprovalLinks() {
  const supabase = getSupabaseBrowser();
  const withSelection = await supabase.from('approval_links')
    .select('id,owner_id,client_id,post_ids,expires_at,revoked_at,last_used_at,created_at,updated_at')
    .order('created_at', { ascending: false });
  if (!withSelection.error) return withSelection.data ?? [];
  // Banco ainda sem a coluna post_ids (SQL unificado não rodado): lista sem ela.
  const { data, error } = await supabase.from('approval_links')
    .select('id,owner_id,client_id,expires_at,revoked_at,last_used_at,created_at,updated_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}
export async function revokeApprovalLinks(clientId: string): Promise<void> {
  const { error } = await getSupabaseBrowser().from('approval_links')
    .update({ revoked_at: new Date().toISOString() }).eq('client_id', clientId).is('revoked_at', null);
  if (error) throw error;
  await clearLinkVault(clientId);
}

/** Revoga UM link específico (gestão de links), sem tocar nos demais.
 *  O token dele sai do cofre junto. */
export async function revokeApprovalLinkById(id: string, clientId?: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  let owner = clientId;
  if (!owner) {
    const { data } = await supabase.from('approval_links')
      .select('client_id').eq('id', id).maybeSingle();
    owner = data?.client_id as string | undefined;
  }
  const { error } = await supabase.from('approval_links')
    .update({ revoked_at: new Date().toISOString() }).eq('id', id).is('revoked_at', null);
  if (error) throw error;
  if (owner) {
    try {
      const { data } = await supabase.from('assets').select('*')
        .eq('client_id', owner).eq('kind', LINK_VAULT_KIND);
      const stale = ((data ?? []) as Asset[])
        .map(parseLinkVault)
        .filter((entry) => entry && entry.linkId === id)
        .map((entry) => entry!.assetId);
      if (stale.length) await supabase.from('assets').delete().in('id', stale);
    } catch { /* link revogado não abre; cofre órfão é só higiene */ }
  }
}
