import type { Post } from '@/types/domain';

/**
 * Ordem dos conteúdos (regra do Gabriel, 22/12): o primeiro salve manda.
 * Fez 1, 2, 3 e salvou/editou o 1 de novo? O 1 continua primeiro —
 * `updated_at` NUNCA entra na ordenação.
 *
 * Critério principal continua sendo a data de publicação (scheduled_at,
 * sem data por último); dentro da mesma data — ou sem data — o desempate
 * é o momento da criação (created_at = primeiro salve) e, em empate de
 * created_at, o id, pra ordem ser 100% estável entre recarregamentos.
 */
export function comparePosts(a: Post, b: Post): number {
  const sa = a.scheduled_at ?? null;
  const sb = b.scheduled_at ?? null;
  if (sa && sb && sa !== sb) return sa < sb ? -1 : 1;
  if (sa && !sb) return -1;
  if (!sa && sb) return 1;
  const ca = a.created_at ?? '';
  const cb = b.created_at ?? '';
  if (ca !== cb) return ca < cb ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/** Cópia ordenada pela regra acima (não muta a lista original). */
export function sortPosts(posts: Post[]): Post[] {
  return [...posts].sort(comparePosts);
}
