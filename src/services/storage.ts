import { getSupabaseBrowser } from '@/lib/supabase/browser';
import type { Post } from '@/types/domain';
import { splitMediaUrls } from '@/lib/media';
import { drawDownscaled } from '@/lib/downscale';

/** Bucket das artes enviadas pelo gestor. Leitura pública (o portal do
 *  cliente exibe a arte sem login); escrita/remoção só do dono, na
 *  própria pasta `<owner_id>/...` — ver supabase/storage-setup.sql. */
export const MEDIA_BUCKET = 'media';
export const MAX_IMAGE_WIDTH = 1440;
export const TARGET_IMAGE_BYTES = 800 * 1024;

export const STORAGE_SETUP_SQL = `-- Ecossistema Social Media — setup do Supabase Storage (rodar 1 vez)
-- Cole no SQL Editor do Supabase e clique em Run. É idempotente:
-- rodar de novo não apaga arquivos nem duplica policies.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media', 'media', true, 5242880,
  array['image/webp', 'image/jpeg', 'image/png', 'image/gif', 'image/svg+xml']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Leitura pública: o portal do cliente (sem login) precisa exibir a arte.
drop policy if exists "ecossistema media leitura publica" on storage.objects;
create policy "ecossistema media leitura publica"
  on storage.objects for select
  to public
  using (bucket_id = 'media');

-- Escrita/remoção: só autenticado, e só dentro da própria pasta
-- (primeiro segmento do caminho = id do usuário).
drop policy if exists "ecossistema media upload do dono" on storage.objects;
create policy "ecossistema media upload do dono"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "ecossistema media atualiza do dono" on storage.objects;
create policy "ecossistema media atualiza do dono"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "ecossistema media remove do dono" on storage.objects;
create policy "ecossistema media remove do dono"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
`;

export class StorageSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageSetupError';
  }
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

async function ownerId(): Promise<string> {
  const { data } = await getSupabaseBrowser().auth.getUser();
  if (!data.user) throw new Error('Faça login para continuar.');
  return data.user.id;
}

function isBucketMissing(error: { message?: string } | null | undefined): boolean {
  const message = (error?.message ?? '').toLowerCase();
  return message.includes('bucket not found')
    || (message.includes('bucket') && message.includes('not found'));
}

function isMimeUnsupported(error: { message?: string } | null | undefined): boolean {
  return (error?.message ?? '').toLowerCase().includes('mime type')
    && (error?.message ?? '').toLowerCase().includes('not supported');
}

function mimeHint(): string {
  return 'O bucket “media” ainda não aceita esse formato (ex.: logo SVG). '
    + 'Rode de novo o SQL de ativação em Configurações → Gestão de Espaço '
    + '(colar no SQL Editor do Supabase e Run) — ele atualiza os formatos aceitos sem apagar nada. '
    + 'Depois tente o envio outra vez.';
}

function setupHint(): string {
  return `O bucket “${MEDIA_BUCKET}” ainda não existe no seu Supabase Storage. `
    + 'Abra Configurações → Gestão de Espaço e siga o passo único de ativação '
    + '(colar o SQL no SQL Editor do Supabase). Depois disso o upload funciona.';
}

/* ------------------------------------------------------------------ */
/* Compressão no navegador: largura máx. 1440px, WebP (fallback JPEG). */
/* Fidelidade primeiro: piso de qualidade alto e resolução nunca abaixo */
/* de 1080px de largura (arte nativa de feed/Stories) — logo e texto da */
/* arte não podem sair esmagados só para caber num alvo pequeno.       */
/* ------------------------------------------------------------------ */

export interface CompressedImage {
  blob: Blob;
  extension: 'webp' | 'jpg';
  mimeType: string;
  width: number;
  height: number;
  originalBytes: number;
  bytes: number;
}

async function loadBitmap(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch { /* cai para <img> abaixo */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não consegui ler essa imagem.'));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    // A URL pode ser revogada depois do desenho no canvas; quem chama
    // desenha imediatamente, então revogar aqui é seguro no Safari/Chrome
    // apenas após o load — mantemos um atraso curto por segurança.
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function compressImage(file: File): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Envie uma imagem (JPG, PNG, WebP ou GIF). Vídeo continua entrando por URL.');
  }
  const { source, width: srcW, height: srcH, close } = await loadBitmap(file);
  try {
    if (!srcW || !srcH) throw new Error('Não consegui ler as dimensões dessa imagem.');
    const initialScale = Math.min(1, MAX_IMAGE_WIDTH / srcW);
    // Nunca reduzir abaixo de 1080px de largura se a arte já nasce maior:
    // é a resolução nativa de feed (1080×1440) e Stories/Reels (1080×1920).
    const minScale = Math.min(initialScale, 1080 / srcW);
    const qualities = [0.92, 0.9, 0.88, 0.86]; // piso alto: logo/texto nítidos
    let fallback: { blob: Blob; width: number; height: number; mimeType: string } | null = null;

    for (let scale = initialScale; ; scale *= 0.92) {
      const width = Math.max(1, Math.round(srcW * scale));
      const height = Math.max(1, Math.round(srcH * scale));
      // Proporção exata da arte: escala uniforme, sem esticar.
      // Redução em etapas (metades + smoothing alto): um passo só de
      // fonte grande serrilha logo/texto fino da arte.
      const canvas = drawDownscaled(source, srcW, srcH, width, height);

      for (const quality of qualities) {
        let blob = await canvasToBlob(canvas, 'image/webp', quality);
        let mimeType = 'image/webp';
        if (!blob || blob.type !== 'image/webp') {
          blob = await canvasToBlob(canvas, 'image/jpeg', quality);
          mimeType = 'image/jpeg';
        }
        if (!blob) continue;
        if (blob.size <= TARGET_IMAGE_BYTES) {
          return {
            blob, width, height, mimeType,
            extension: mimeType === 'image/webp' ? 'webp' : 'jpg',
            originalBytes: file.size, bytes: blob.size,
          };
        }
        // Fora do alvo: guarda só o piso de qualidade na menor escala
        // permitida — nunca o menor arquivo a qualquer custo.
        if (quality === qualities[qualities.length - 1]) {
          fallback = { blob, width, height, mimeType };
        }
      }
      // Só passa do piso de resolução se nem o limite do bucket (5 MB)
      // couber — aí reduzir é necessidade, não economia.
      if (scale <= minScale + 1e-9
        && (!fallback || fallback.blob.size <= 4.5 * 1024 * 1024)) break;
      if (Math.round(srcW * scale) < 320) break;
    }
    if (!fallback) throw new Error('Não consegui comprimir essa imagem.');
    return {
      blob: fallback.blob, width: fallback.width, height: fallback.height,
      mimeType: fallback.mimeType,
      extension: fallback.mimeType === 'image/webp' ? 'webp' : 'jpg',
      originalBytes: file.size, bytes: fallback.blob.size,
    };
  } finally {
    close?.();
  }
}

/* ------------------------------------------------------------------ */
/* Upload                                                              */
/* ------------------------------------------------------------------ */

export interface UploadedImage {
  url: string;
  path: string;
  originalBytes: number;
  bytes: number;
  width: number;
  height: number;
}

export async function uploadImage(
  file: File,
  folder: 'posts' | 'assets',
  onStage?: (stage: 'comprimindo' | 'enviando') => void,
): Promise<UploadedImage> {
  onStage?.('comprimindo');
  const compressed = await compressImage(file);
  const owner = await ownerId();
  const path = `${owner}/${folder}/${crypto.randomUUID()}.${compressed.extension}`;
  onStage?.('enviando');
  const sb = getSupabaseBrowser();
  const { error } = await sb.storage.from(MEDIA_BUCKET).upload(path, compressed.blob, {
    contentType: compressed.mimeType,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) {
    if (isBucketMissing(error)) throw new StorageSetupError(setupHint());
    if (isMimeUnsupported(error)) throw new StorageSetupError(mimeHint());
    throw new Error(`Não consegui enviar a imagem: ${error.message}`);
  }
  const { data } = sb.storage.from(MEDIA_BUCKET).getPublicUrl(path);
  return {
    url: data.publicUrl, path,
    originalBytes: compressed.originalBytes, bytes: compressed.bytes,
    width: compressed.width, height: compressed.height,
  };
}

/* ------------------------------------------------------------------ */
/* Logo do cliente (transparência preservada)                          */
/* ------------------------------------------------------------------ */

/** Logo: NUNCA converte para JPEG/fundo branco. SVG sobe como está
 *  (vetor); PNG/WebP/GIF são redimensionados em canvas e codificados
 *  em WebP (mantém alpha) ou, sem suporte, PNG (mantém alpha). */
export async function uploadLogo(
  file: File,
  onStage?: (stage: 'comprimindo' | 'enviando') => void,
): Promise<UploadedImage> {
  /* Alguns sistemas entregam SVG sem MIME (type vazio): a extensão
     decide — vetor nunca cai no caminho raster por falta de type. */
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  const isSvg = file.type === 'image/svg+xml' || ext === 'svg';
  if (!file.type.startsWith('image/') && !['svg', 'png', 'webp', 'gif', 'jpg', 'jpeg'].includes(ext)) {
    throw new Error('Envie uma imagem de logo (PNG, WebP ou SVG com fundo transparente).');
  }
  onStage?.('comprimindo');
  let blob: Blob; let extension: string; let mimeType: string;
  let width = 0; let height = 0;
  if (isSvg) {
    if (file.size > 1024 * 1024) throw new Error('Esse SVG passa de 1 MB. Exporte uma versão menor da logo.');
    blob = file; extension = 'svg'; mimeType = 'image/svg+xml';
  } else {
    const { source, width: srcW, height: srcH, close } = await loadBitmap(file);
    try {
      if (!srcW || !srcH) throw new Error('Não consegui ler as dimensões dessa logo.');
      const scale = Math.min(1, 1080 / Math.max(srcW, srcH));
      width = Math.max(1, Math.round(srcW * scale));
      height = Math.max(1, Math.round(srcH * scale));
      // Fundo transparente, sem preencher; redução em etapas pra
      // borda da logo não serrilhar no arquivo gravado.
      const canvas = drawDownscaled(source, srcW, srcH, width, height);
      let out = await canvasToBlob(canvas, 'image/webp', 0.92);
      if (out && out.type === 'image/webp') { mimeType = 'image/webp'; extension = 'webp'; }
      else { out = await canvasToBlob(canvas, 'image/png', 1); mimeType = 'image/png'; extension = 'png'; }
      if (!out) throw new Error('Não consegui preparar essa logo.');
      blob = out;
    } finally { close?.(); }
  }
  const owner = await ownerId();
  const path = `${owner}/assets/logo-${crypto.randomUUID()}.${extension}`;
  onStage?.('enviando');
  const sb = getSupabaseBrowser();
  const { error } = await sb.storage.from(MEDIA_BUCKET).upload(path, blob, {
    contentType: mimeType, cacheControl: '31536000', upsert: false,
  });
  if (error) {
    if (isBucketMissing(error)) throw new StorageSetupError(setupHint());
    if (isMimeUnsupported(error)) throw new StorageSetupError(mimeHint());
    throw new Error(`Não consegui enviar a logo: ${error.message}`);
  }
  const { data } = sb.storage.from(MEDIA_BUCKET).getPublicUrl(path);
  return {
    url: data.publicUrl, path,
    originalBytes: file.size, bytes: blob.size, width, height,
  };
}

/** Extrai o caminho interno se a URL for do nosso bucket e da pasta do
 *  usuário. URL externa (Drive/Canva/etc.) retorna null — nunca é apagada. */
export function parseOwnStoragePath(url: string | null | undefined, owner: string): string | null {
  if (!url || !owner) return null;
  try {
    const parsed = new URL(url);
    const marker = `/storage/v1/object/public/${MEDIA_BUCKET}/`;
    const signedMarker = `/storage/v1/object/sign/${MEDIA_BUCKET}/`;
    const index = parsed.pathname.indexOf(marker);
    const signedIndex = parsed.pathname.indexOf(signedMarker);
    let raw: string | null = null;
    if (index >= 0) raw = parsed.pathname.slice(index + marker.length);
    else if (signedIndex >= 0) raw = parsed.pathname.slice(signedIndex + signedMarker.length);
    if (!raw) return null;
    const path = decodeURIComponent(raw);
    if (!path.startsWith(`${owner}/`)) return null;
    return path;
  } catch {
    return null;
  }
}

export interface BucketStatus { ok: boolean; missing: boolean; message: string }

export async function checkBucket(owner: string): Promise<BucketStatus> {
  try {
    const { error } = await getSupabaseBrowser().storage
      .from(MEDIA_BUCKET).list(owner, { limit: 1 });
    if (!error) return { ok: true, missing: false, message: `Bucket “${MEDIA_BUCKET}” ativo.` };
    if (isBucketMissing(error)) return { ok: false, missing: true, message: setupHint() };
    return { ok: false, missing: false, message: `Storage respondeu com erro: ${error.message}` };
  } catch (err) {
    return {
      ok: false, missing: false,
      message: err instanceof Error ? err.message : 'Não consegui verificar o Storage.',
    };
  }
}

/** Tamanhos (bytes) dos arquivos do usuário, por caminho completo. */
async function listOwnFileSizes(owner: string): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  const sb = getSupabaseBrowser();
  for (const folder of ['posts', 'assets']) {
    const { data, error } = await sb.storage.from(MEDIA_BUCKET)
      .list(`${owner}/${folder}`, { limit: 1000 });
    if (error) continue;
    for (const item of data ?? []) {
      const size = Number((item.metadata as { size?: number } | null)?.size ?? 0);
      if (size > 0) sizes.set(`${owner}/${folder}/${item.name}`, size);
    }
  }
  return sizes;
}

/* ------------------------------------------------------------------ */
/* Gestão de espaço / limpeza                                          */
/* ------------------------------------------------------------------ */

export interface CleanupLink {
  id: string;
  client_id: string;
  expires_at: string | null;
  revoked_at: string | null;
}

export interface EligibleMedia {
  post: Post;
  /** Arquivos do nosso bucket ligados a este post (carrossel pode ter vários). */
  paths: string[];
  pathBytes: Record<string, number>;
  bytes: number;
  referenceDate: string;
  /** media_url que sobra após remover os arquivos (URLs externas ficam). */
  remainingUrl: string | null;
}

export interface CleanupAnalysis {
  media: EligibleMedia[];
  /** Total de arquivos (um post em carrossel pode ter vários). */
  mediaFiles: number;
  mediaBytes: number;
  tokens: CleanupLink[];
  bucket: BucketStatus;
  externalMediaKept: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function postReferenceDate(post: Post): string {
  return post.scheduled_at ?? post.updated_at ?? post.created_at;
}

export function isTokenEligible(link: CleanupLink, now = Date.now()): boolean {
  const cutoff = now - 15 * DAY_MS;
  const expiredLongAgo = Boolean(link.expires_at && new Date(link.expires_at).getTime() < cutoff);
  const revokedLongAgo = Boolean(link.revoked_at && new Date(link.revoked_at).getTime() < cutoff);
  return expiredLongAgo || revokedLongAgo;
}

export async function analyzeCleanup(
  posts: Post[], links: CleanupLink[], owner: string,
): Promise<CleanupAnalysis> {
  const now = Date.now();
  const cutoff = now - 30 * DAY_MS;
  const bucket = await checkBucket(owner);
  const sizes = bucket.ok ? await listOwnFileSizes(owner) : new Map<string, number>();
  const media: EligibleMedia[] = [];
  let externalMediaKept = 0;
  for (const post of posts) {
    if (post.status !== 'Publicado' || !post.media_url) continue;
    const referenceDate = postReferenceDate(post);
    if (new Date(referenceDate).getTime() >= cutoff) continue;
    const entries = splitMediaUrls(post.media_url);
    const ownPaths: string[] = [];
    const externalEntries: string[] = [];
    for (const entry of entries) {
      const path = parseOwnStoragePath(entry, owner);
      if (path) ownPaths.push(path);
      else externalEntries.push(entry);
    }
    if (externalEntries.length) externalMediaKept += 1;
    if (!ownPaths.length) continue;
    const pathBytes: Record<string, number> = {};
    for (const path of ownPaths) pathBytes[path] = sizes.get(path) ?? 0;
    media.push({
      post, paths: ownPaths, pathBytes,
      bytes: ownPaths.reduce((sum, path) => sum + (pathBytes[path] ?? 0), 0),
      referenceDate,
      remainingUrl: externalEntries.length ? externalEntries.join('\n') : null,
    });
  }
  return {
    media,
    mediaFiles: media.reduce((sum, item) => sum + item.paths.length, 0),
    mediaBytes: media.reduce((sum, item) => sum + item.bytes, 0),
    tokens: links.filter((link) => isTokenEligible(link, now)),
    bucket,
    externalMediaKept,
  };
}

export interface CleanupSummary {
  filesRemoved: number;
  postsCleaned: number;
  tokensRemoved: number;
  bytesFreed: number;
  errors: string[];
  at: string;
}

export async function runCleanup(analysis: CleanupAnalysis): Promise<CleanupSummary> {
  const sb = getSupabaseBrowser();
  const errors: string[] = [];
  let filesRemoved = 0;
  let postsCleaned = 0;
  let bytesFreed = 0;
  let tokensRemoved = 0;

  // 1) Arquivos do Storage (em lotes), depois limpa media_url dos posts.
  const paths = analysis.media.flatMap((item) => item.paths);
  const confirmedRemoved = new Set<string>();
  const clearPaths = new Set<string>();
  if (paths.length && analysis.bucket.ok) {
    for (let i = 0; i < paths.length; i += 100) {
      const batch = paths.slice(i, i + 100);
      const { data, error } = await sb.storage.from(MEDIA_BUCKET).remove(batch);
      if (error) {
        errors.push(`Storage: ${error.message}`);
        continue;
      }
      const returned = new Set((data ?? []).map((item) => item.name));
      for (const path of batch) {
        // A API pode devolver o caminho completo ou só o nome do arquivo.
        if (returned.has(path) || returned.has(path.split('/').pop() ?? '')) {
          confirmedRemoved.add(path);
        }
        // Sem erro no lote: o que não voltou já não existia — pode limpar
        // a referência do post do mesmo jeito (sem contar como removido).
        clearPaths.add(path);
      }
    }
  } else if (paths.length && !analysis.bucket.ok) {
    errors.push(analysis.bucket.message);
  }

  filesRemoved = paths.filter((path) => confirmedRemoved.has(path)).length;
  bytesFreed = analysis.media.reduce(
    (sum, item) => sum + item.paths
      .filter((path) => confirmedRemoved.has(path))
      .reduce((inner, path) => inner + (item.pathBytes[path] ?? 0), 0),
    0,
  );

  // Só reescreve o post quando todos os arquivos dele foram tratados;
  // URLs externas do mesmo post permanecem em remainingUrl.
  const postsToClear = analysis.media.filter(
    (item) => item.paths.every((path) => clearPaths.has(path)),
  );
  const updates = await Promise.allSettled(postsToClear.map((item) => (
    sb.from('posts').update({ media_url: item.remainingUrl }).eq('id', item.post.id)
  )));
  updates.forEach((result, index) => {
    if (result.status === 'fulfilled' && !result.value.error) postsCleaned += 1;
    else {
      const reason = result.status === 'rejected'
        ? (result.reason instanceof Error ? result.reason.message : 'erro desconhecido')
        : result.value.error?.message;
      errors.push(`Post “${postsToClear[index].post.title}”: ${reason}`);
    }
  });

  // 2) Tokens expirados/revogados há mais de 15 dias.
  const tokenIds = analysis.tokens.map((link) => link.id);
  for (let i = 0; i < tokenIds.length; i += 100) {
    const batch = tokenIds.slice(i, i + 100);
    const { data, error } = await sb.from('approval_links')
      .delete().in('id', batch).select('id');
    if (error) errors.push(`Links de aprovação: ${error.message}`);
    else tokensRemoved += data?.length ?? batch.length;
  }

  const summary: CleanupSummary = {
    filesRemoved, postsCleaned, tokensRemoved, bytesFreed, errors,
    at: new Date().toISOString(),
  };

  // Registro no histórico (não bloqueia a limpeza se falhar).
  try {
    const owner = await ownerId();
    await sb.from('activity').insert({
      owner_id: owner, event: 'storage_cleanup',
      detail: `Limpeza de espaço: ${filesRemoved} arquivo(s) removido(s), `
        + `${tokensRemoved} link(s) expirado(s) apagado(s)`
        + (bytesFreed ? `, ${formatBytes(bytesFreed)} liberados` : '') + '.',
    });
  } catch { /* histórico é acessório */ }

  return summary;
}
