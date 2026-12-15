/**
 * Formato EXATO da notificação push de aprovação/ajuste (pedido do Gabriel):
 *  - Título: SÓ o nome do cliente (ex.: "Clínica Aurora (demo)").
 *  - Aprovação, corpo exato: "✅ Conteúdo aprovado pelo Cliente através do Link"
 *  - Ajuste, corpo exato:    "⚠️ Ajuste solicitado pelo Cliente através do Link."
 * Sem título do post, sem comentário, sem texto extra — nada pra cortar
 * na tela de bloqueio. Nome de cliente muito longo é truncado com
 * elegância (fronteira de palavra, reticências, nunca no meio de um
 * emoji/grafema).
 */

export const PUSH_BODY_APPROVED = '✅ Conteúdo aprovado pelo Cliente através do Link';
export const PUSH_BODY_ADJUSTMENT = '⚠️ Ajuste solicitado pelo Cliente através do Link.';

/** Teto do título: acima disso o iOS corta o nome na notificação. */
export const PUSH_TITLE_MAX_GRAPHEMES = 42;

function graphemes(text: string): string[] {
  const Segmenter = (Intl as unknown as {
    Segmenter?: new (locale: string, options: { granularity: string }) => {
      segment: (input: string) => Iterable<{ segment: string }>;
    };
  }).Segmenter;
  if (Segmenter) {
    return [...new Segmenter('pt-BR', { granularity: 'grapheme' }).segment(text)]
      .map((part) => part.segment);
  }
  return Array.from(text);
}

/**
 * Trunca sem cortar palavra nem emoji: corta na última fronteira de
 * palavra dentro do limite e fecha com "…". Se a primeira palavra já
 * passa do limite, corta por grafemas (emoji inteiro, nunca metade).
 */
export function truncateElegant(raw: string, maxGraphemes: number): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  const parts = graphemes(text);
  if (parts.length <= maxGraphemes) return text;
  const head = parts.slice(0, Math.max(1, maxGraphemes - 1)).join('');
  const lastSpace = head.lastIndexOf(' ');
  const cut = (lastSpace >= Math.floor(maxGraphemes * 0.45)
    ? head.slice(0, lastSpace)
    : head).replace(/[\s,;:·—-]+$/u, '');
  return `${cut}…`;
}

export interface PushEventInput {
  activity_id: string;
  event: string;
  client_id: string | null;
  post_id: string | null;
  client_name: string | null;
}

export interface FormattedPush {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** Payload do disparo real: título só o cliente, corpo exato, deep link. */
export function buildPushPayload(event: PushEventInput): FormattedPush {
  const who = event.client_name?.replace(/\s+/g, ' ').trim() || 'Um cliente';
  const params = new URLSearchParams({ view: 'aprovacoes' });
  if (event.post_id) params.set('post', event.post_id);
  if (event.client_id) params.set('client', event.client_id);
  return {
    title: truncateElegant(who, PUSH_TITLE_MAX_GRAPHEMES),
    body: event.event === 'post_approved' ? PUSH_BODY_APPROVED : PUSH_BODY_ADJUSTMENT,
    url: `/gestor?${params.toString()}`,
    tag: `ecossistema-${event.activity_id}`,
  };
}
