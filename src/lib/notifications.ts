/** Notificações do sino: decisão do cliente pelo link de aprovação.
 *  Gabriel (2026-12-29): ao marcar como lidas, exclui todas da lista.
 *  Lida sai da lista de vez (ids persistidos no aparelho) — a atividade,
 *  o post e a decisão continuam intactos no banco; só o aviso some.
 *  Notificação nova (id ainda não lido) aparece normalmente. */

export const NOTIFICATION_EVENTS = new Set(['post_approved', 'adjustment_requested']);

export interface NotificationLike {
  id: string;
  event: string;
}

/** Lista visível do sino: só decisões do cliente ainda não lidas. */
export function visibleNotifications<T extends NotificationLike>(
  activity: T[],
  readIds: Iterable<string>,
): T[] {
  const read = new Set(readIds);
  return activity.filter((a) => NOTIFICATION_EVENTS.has(a.event) && !read.has(a.id));
}

/** Ids a persistir ao marcar todas como lidas: os visíveis na frente
 *  (mais recentes primeiro), sem duplicar e com teto — a atividade
 *  carregada é limitada a 80 linhas, então nada limpo volta. */
export function markAllNotificationsRead(
  visible: NotificationLike[],
  readIds: string[],
  cap = 300,
): string[] {
  return [...new Set([...visible.map((n) => n.id), ...readIds])].slice(0, cap);
}
