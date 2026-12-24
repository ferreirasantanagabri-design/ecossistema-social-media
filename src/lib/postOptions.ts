/**
 * Post com opções de escolha (24/12, Gabriel): ex. post natalino com
 * 2 artes possíveis — só uma vence. O cliente alterna Opção 1/2 no
 * portal, escolhe a vencedora e aprova, ou pede ajuste normalmente.
 *
 * Sem SQL novo: a Opção 1 é a arte normal do post (media_url +
 * páginas); a Opção 2 viaja num item técnico do checklist (mesmo
 * padrão de comentário/preset), e o bundle do portal já leva o
 * checklist — as opções chegam ao cliente sem SQL.
 *
 * A escolha vencedora volta na observação da aprovação (marcador
 * decodificável + texto visível "🏆 Opção X escolhida"), mesmo
 * caminho dos pins de ajuste. Gestor e Postagens leem a vencedora
 * dos comentários do post.
 */
export const POST_OPTIONS_PREFIX = '__ECOSSISTEMA_OPCOES_V1__:';

export interface PostOptions {
  enabled: boolean;
  option2Media: string;
  option2Pages: number;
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

/** Checklist pronto para salvar; arte da Opção 2 preservada no Não. */
export function withPostOptions(checklist: string[], options: PostOptions): string[] {
  const kept = checklist.filter((item) => !item.startsWith(POST_OPTIONS_PREFIX));
  if (!options.enabled && !options.option2Media.trim()) return kept;
  return [...kept, `${POST_OPTIONS_PREFIX}${JSON.stringify({
    on: options.enabled,
    media2: options.option2Media.trim(),
    pages2: Math.min(20, Math.max(1, Math.round(options.option2Pages || 1))),
  })}`];
}

/** Post realmente com escolha pro cliente: ligado e com as 2 artes. */
export function activePostOptions(
  post: { media_url: string | null; checklist: string[] | null },
): PostOptions | null {
  const options = parsePostOptions(post.checklist);
  if (!options?.enabled || !options.option2Media.trim() || !post.media_url?.trim()) return null;
  return options;
}

const CHOICE_MARKER = /⟦ECOSSISTEMA_ESCOLHA_V1:([12])⟧/;

/** Observação da aprovação com a opção vencedora codificada + visível. */
export function observationWithChoice(text: string, choice: 1 | 2): string {
  const clean = text.trim();
  const head = `🏆 Opção ${choice} escolhida`;
  return `${head}${clean ? `\n${clean}` : ''}\n\n⟦ECOSSISTEMA_ESCOLHA_V1:${choice}⟧`;
}

export function parseChoice(body: string | null | undefined): 1 | 2 | null {
  const match = (body ?? '').match(CHOICE_MARKER);
  return match ? (Number(match[1]) as 1 | 2) : null;
}

export function stripChoiceMarker(text: string | null | undefined): string {
  return (text ?? '').replace(CHOICE_MARKER, '').trim();
}

/** Opção vencedora a partir dos comentários do post (mais recente). */
export function winningOption(
  comments: { body: string; created_at?: string }[],
): 1 | 2 | null {
  const sorted = [...comments].sort((a, b) =>
    (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  for (const comment of sorted) {
    const choice = parseChoice(comment.body);
    if (choice) return choice;
  }
  return null;
}
