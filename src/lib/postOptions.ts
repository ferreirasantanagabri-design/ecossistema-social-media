import { resolvePostMedia } from './media';

/**
 * Post com opções de escolha (24/12, Gabriel): UM link só — cada
 * página do design é uma opção enumerada automaticamente
 * (página 1 = Opção 1, página 2 = Opção 2, …). Ex.: design com
 * 3 páginas = 3 opções, só uma vence. O cliente alterna as opções
 * no portal, escolhe a vencedora e aprova, ou pede ajuste
 * normalmente indicando a opção.
 *
 * Sem SQL novo: o liga/desliga viaja num item técnico do checklist
 * (mesmo padrão de comentário/preset) e a quantidade de opções é a
 * quantidade de páginas já gravada do post — o bundle do portal já
 * leva o checklist, então as opções chegam ao cliente sem SQL.
 *
 * Legado (primeira versão, mesmo dia): Opção 2 em arte separada
 * (`media2`). Post antigo assim continua valendo como 2 opções e o
 * dado é preservado ao salvar; post novo usa as páginas do link.
 *
 * A escolha vencedora volta na observação da aprovação (marcador
 * decodificável + texto visível "🏆 Opção X escolhida"), mesmo
 * caminho dos pins de ajuste. Gestor e Postagens leem a vencedora
 * dos comentários do post.
 */
export const POST_OPTIONS_PREFIX = '__ECOSSISTEMA_OPCOES_V1__:';

export interface PostOptions {
  enabled: boolean;
  /** Legado: arte separada da Opção 2 (preservada, não editável). */
  option2Media: string;
  option2Pages: number;
}

export interface ActivePostOptions extends PostOptions {
  /** Quantidade de opções enumeradas (páginas do design). */
  count: number;
  /** true = modelo antigo, Opção 2 em arte separada. */
  legacy: boolean;
}

export function parsePostOptions(
  checklist: string[] | null | undefined,
): PostOptions | null {
  for (const item of checklist ?? []) {
    if (item.startsWith(POST_OPTIONS_PREFIX)) {
      try {
        const raw = JSON.parse(item.slice(POST_OPTIONS_PREFIX.length)) as {
          on?: unknown; media2?: unknown; pages2?: unknown;
        };
        return {
          enabled: raw.on === true,
          option2Media: typeof raw.media2 === 'string' ? raw.media2 : '',
          option2Pages: Math.min(20, Math.max(1, Math.round(Number(raw.pages2) || 1))),
        };
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Checklist pronto para salvar; arte legada da Opção 2 preservada. */
export function withPostOptions(checklist: string[], options: PostOptions): string[] {
  const kept = checklist.filter((item) => !item.startsWith(POST_OPTIONS_PREFIX));
  if (!options.enabled && !options.option2Media.trim()) return kept;
  return [...kept, `${POST_OPTIONS_PREFIX}${JSON.stringify({
    on: options.enabled,
    media2: options.option2Media.trim(),
    pages2: Math.min(20, Math.max(1, Math.round(options.option2Pages || 1))),
  })}`];
}

/**
 * Post realmente com escolha pro cliente: ligado, com arte e com
 * pelo menos 2 páginas no mesmo link (cada página = uma opção) —
 * ou o legado com arte separada da Opção 2.
 */
export function activePostOptions(
  post: { media_url: string | null; checklist: string[] | null },
): ActivePostOptions | null {
  const options = parsePostOptions(post.checklist);
  if (!options?.enabled || !post.media_url?.trim()) return null;
  const pages = resolvePostMedia(post.media_url, post.checklist).totalPages;
  if (pages >= 2) return { ...options, count: pages, legacy: false };
  if (options.option2Media.trim()) return { ...options, count: 2, legacy: true };
  return null;
}

const CHOICE_MARKER = /⟦ECOSSISTEMA_ESCOLHA_V1:(\d{1,2})⟧/;

/** Observação da aprovação com a opção vencedora codificada + visível. */
export function observationWithChoice(text: string, choice: number): string {
  const clean = text.trim();
  const head = `🏆 Opção ${choice} escolhida`;
  return `${head}${clean ? `\n${clean}` : ''}\n\n⟦ECOSSISTEMA_ESCOLHA_V1:${choice}⟧`;
}

export function parseChoice(body: string | null | undefined): number | null {
  const match = (body ?? '').match(CHOICE_MARKER);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 1 && n <= 20 ? n : null;
}

export function stripChoiceMarker(text: string | null | undefined): string {
  return (text ?? '').replace(CHOICE_MARKER, '').trim();
}

/** Opção vencedora a partir dos comentários do post (mais recente). */
export function winningOption(
  comments: { body: string; created_at?: string }[],
): number | null {
  const sorted = [...comments].sort((a, b) =>
    (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  for (const comment of sorted) {
    const choice = parseChoice(comment.body);
    if (choice) return choice;
  }
  return null;
}
