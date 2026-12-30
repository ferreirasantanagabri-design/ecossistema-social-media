/**
 * Formato da notificação push de aprovação/ajuste (decisão do Gabriel
 * em 22/12/2026, substituindo o título só com o cliente):
 *  - Título: "Kaules Studio" (casa com o nome do web app instalado,
 *    pro iOS não duplicar a linha "from Kaules Studio").
 *  - Corpo: nome do cliente em linha própria, depois o texto exato:
 *    aprovação "✅ Conteúdo aprovado pelo Cliente através do Link",
 *    ajuste "⚠️ Ajuste solicitado pelo Cliente através do Link."
 * Sem título do post, sem comentário. Nome de cliente muito longo é
 * truncado com elegância (fronteira de palavra, reticências, nunca
 * no meio de um emoji/grafema).
 */

export const PUSH_TITLE = 'Kaules Studio';

export const PUSH_BODY_APPROVED = '✅ Conteúdo aprovado pelo Cliente através do Link';
export const PUSH_BODY_ADJUSTMENT = '⚠️ Ajuste solicitado pelo Cliente através do Link.';

/** Teto do nome do cliente no corpo: acima disso o iOS corta a linha. */
export const PUSH_CLIENT_MAX_GRAPHEMES = 42;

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
  detail?: string | null;
}

export interface FormattedPush {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** Payload do disparo real: título Kaules Studio, cliente + corpo exato, deep link. */
export function buildPushPayload(event: PushEventInput): FormattedPush {
  const who = event.client_name?.replace(/\s+/g, ' ').trim() || 'Um cliente';
  const params = new URLSearchParams({ view: 'aprovacoes' });
  if (event.post_id) params.set('post', event.post_id);
  if (event.client_id) params.set('client', event.client_id);
  const dual = event.event === 'post_approved'
    ? /🏆 Principal(?:\:)? Opção (\d+) · Secundária(?:\:)? Opção (\d+)/.exec(event.detail ?? '') : null;
  const winner = event.event === 'post_approved' && !dual
    ? /🏆 Opção (\d+) venceu/.exec(event.detail ?? '')?.[1] : undefined;
  const winnerLine = dual
    ? `\n🏆 Principal Opção ${dual[1]} · Secundária Opção ${dual[2]}`
    : winner ? `\n🏆 Opção ${winner} venceu` : '';
  return {
    title: PUSH_TITLE,
    body: `${truncateElegant(who, PUSH_CLIENT_MAX_GRAPHEMES)}\n${event.event === 'post_approved' ? PUSH_BODY_APPROVED : PUSH_BODY_ADJUSTMENT}${winnerLine}`,
    url: `/gestor?${params.toString()}`,
    tag: `ecossistema-${event.activity_id}`,
  };
}
