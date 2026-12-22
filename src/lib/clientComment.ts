/**
 * Comentário da agência para o cliente (22/12, Gabriel): no editor do
 * post, seletor "Comentário para o cliente?" Sim/Não (padrão Não).
 * Sim + texto = bloco "Comentário da agência" no card do portal.
 * Não = não aparece no portal, mas o texto fica guardado (alternar
 * nunca apaga o que foi escrito).
 *
 * Sem SQL novo no gestor: viaja num item técnico do checklist do post
 * (mesmo padrão de páginas/roteiro), escondido de todas as telas do
 * gestor. Como o bundle do portal já leva o checklist do post, o
 * comentário chega ao cliente mesmo antes do SQL cumulativo; só o
 * check "Comentário da agência" da Visualização do Cliente depende
 * dele para valer no link (igual Roteiro/Captação).
 */
export const CLIENT_COMMENT_PREFIX = '__ECOSSISTEMA_COMENTARIO_CLIENTE_V1__:';

export interface ClientComment {
  enabled: boolean;
  text: string;
}

/** Comentário gravado no post; null quando nunca foi mexido (padrão Não). */
export function parseClientComment(
  checklist: string[] | null | undefined,
): ClientComment | null {
  for (const item of checklist ?? []) {
    if (item.startsWith(CLIENT_COMMENT_PREFIX)) {
      try {
        const raw = JSON.parse(item.slice(CLIENT_COMMENT_PREFIX.length)) as {
          on?: unknown; text?: unknown;
        };
        return {
          enabled: raw.on === true,
          text: typeof raw.text === 'string' ? raw.text : '',
        };
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Checklist pronto para salvar: preserva o texto mesmo no Não.
 *  Sem texto e desligado, o item técnico nem nasce. */
export function withClientComment(
  checklist: string[],
  comment: ClientComment,
): string[] {
  const kept = checklist.filter((item) => !item.startsWith(CLIENT_COMMENT_PREFIX));
  if (!comment.enabled && !comment.text.trim()) return kept;
  return [...kept, `${CLIENT_COMMENT_PREFIX}${JSON.stringify({
    on: comment.enabled,
    text: comment.text,
  })}`];
}

/** Texto que o cliente lê no portal; null = nada a mostrar. */
export function visibleClientComment(
  checklist: string[] | null | undefined,
): string | null {
  const comment = parseClientComment(checklist);
  if (!comment?.enabled || !comment.text.trim()) return null;
  return comment.text.trim();
}
