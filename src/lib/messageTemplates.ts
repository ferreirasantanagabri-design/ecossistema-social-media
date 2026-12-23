import type { Automation } from '@/types/domain';

/* Textos padrão editáveis (Gabriel, 22/12): mensagem de aprovação e
   texto de cobrança/lembrete que ele digita em Configurações e
   permanecem salvos no banco (linha reservada em `automations`,
   mesmo padrão dos presets/modelos — sem SQL novo, sincroniza entre
   aparelhos) até ele digitar outra coisa. Variáveis automáticas:
   {{cliente}}, {{link}}, {{quantidade}} e {{conteudos}} (lista dos
   posts pendentes, só no texto de aprovação detalhado). Linha que
   ficar só com variável vazia (ex.: {{link}} sem link) é removida. */
export interface MessageTemplates {
  approval: string; reminder: string; urgency: string; access: string;
  /* Textos próprios por cliente (23/12): cliente sem texto próprio
     usa o geral. Guardado na mesma linha reservada, sem SQL novo. */
  byClient?: Record<string, Partial<Pick<MessageTemplates, 'approval' | 'reminder' | 'urgency' | 'access'>>>;
}

/** Texto que vale pra um cliente: o dele, se tiver; senão o geral. */
export function resolveTemplates(
  t: MessageTemplates, clientId?: string | null,
): Pick<MessageTemplates, 'approval' | 'reminder' | 'urgency' | 'access'> {
  const own = clientId ? t.byClient?.[clientId] : undefined;
  return {
    approval: own?.approval?.trim() ? own.approval : t.approval,
    reminder: own?.reminder?.trim() ? own.reminder : t.reminder,
    urgency: own?.urgency?.trim() ? own.urgency : t.urgency,
    access: own?.access?.trim() ? own.access : t.access,
  };
}

export const DEFAULT_APPROVAL_TEMPLATE =
  'Olá, {{cliente}}! ✨\n\n{{quantidade}} conteúdo(s) estão prontos para aprovação, cada um separado no link. É só abrir no celular — sem senha:\n\n{{link}}\n\nLá você aprova com um toque ou pede ajuste comentando na arte. Qualquer dúvida, me chama aqui!';

export const DEFAULT_REMINDER_TEMPLATE =
  'Olá, {{cliente}}! Passando pra lembrar que {{quantidade}} conteúdo(s) estão aguardando sua aprovação. 🙏\n\nÉ só abrir o link, aprovar com um toque ou pedir ajuste comentando na arte:\n\n{{link}}\n\nQualquer dúvida, me chama aqui!';

/* Urgência (Gabriel, 23/12): conteúdo esporádico com data/hora que ele
   queria ter postado — remete ao conteúdo em termos da data/hora mais
   próxima: "Há N Conteúdo(s) programados para a partir de *Data e
   Hora*", e o resto dá o alerta. Negrito do WhatsApp só na
   quantidade/data/hora, nunca em volta do link. Texto salvo dele
   manda; este é só o padrão de fábrica / restaurar. */
export const DEFAULT_URGENCY_TEMPLATE =
  'Olá, {{cliente}}! 🚨\n\nHá *{{quantidade}} Conteúdo(s)* programados para a partir de *{{data}} às {{hora}}* e aguardam sua aprovação. ⏰\n\nPra manter a publicação no horário, preciso da sua decisão pelo link:\n\n{{link}}\n\nSe não der tempo, a gente reagenda sem problema — só me confirma por aqui? 🙏';

/* Acesso pro cliente (Gabriel, 23/12): passar/reforçar login e senha
   pelo WhatsApp com texto pronto — só copia, nada envia sozinho. */
export const DEFAULT_ACCESS_TEMPLATE =
  'Olá, {{cliente}}! Segue o acesso do {{rede}} pra você guardar com carinho 🔐\n\nLogin: {{login}}\nSenha: {{senha}}\nE-mail associado: {{email}}\n{{rotulo}}\n{{observacao}}\n\nQualquer dúvida ou se precisar de ajuda pra entrar, me chama aqui!';

export const MESSAGE_TEMPLATES_NAME = '__ECOSSISTEMA_TEXTOS_PADRAO__';
export const MESSAGE_TEMPLATES_TRIGGER = '__ecossistema_textos_padrao__';
const TEMPLATES_PREFIX = '__ECOSSISTEMA_TEXTOS_PADRAO_V1__:';

export function isMessageTemplatesAutomation(
  a: Pick<Automation, 'name' | 'trigger_event'>,
): boolean {
  return a.name === MESSAGE_TEMPLATES_NAME && a.trigger_event === MESSAGE_TEMPLATES_TRIGGER;
}

export function parseMessageTemplates(automations: Automation[]): MessageTemplates {
  const fallback: MessageTemplates = {
    approval: DEFAULT_APPROVAL_TEMPLATE, reminder: DEFAULT_REMINDER_TEMPLATE,
    urgency: DEFAULT_URGENCY_TEMPLATE, access: DEFAULT_ACCESS_TEMPLATE,
  };
  const row = automations.find(isMessageTemplatesAutomation);
  if (!row || !row.action.startsWith(TEMPLATES_PREFIX)) return fallback;
  try {
    const raw = JSON.parse(row.action.slice(TEMPLATES_PREFIX.length)) as Partial<MessageTemplates>;
    const byClient: MessageTemplates['byClient'] = {};
    if (raw.byClient && typeof raw.byClient === 'object') {
      for (const [id, own] of Object.entries(raw.byClient)) {
        if (!own || typeof own !== 'object') continue;
        const entry: Partial<Pick<MessageTemplates, 'approval' | 'reminder' | 'urgency' | 'access'>> = {};
        if (typeof own.approval === 'string' && own.approval.trim()) entry.approval = own.approval.slice(0, 4000);
        if (typeof own.reminder === 'string' && own.reminder.trim()) entry.reminder = own.reminder.slice(0, 4000);
        if (typeof own.urgency === 'string' && own.urgency.trim()) entry.urgency = own.urgency.slice(0, 4000);
        if (typeof own.access === 'string' && own.access.trim()) entry.access = own.access.slice(0, 4000);
        if (entry.approval || entry.reminder || entry.urgency || entry.access) byClient[id] = entry;
      }
    }
    return {
      approval: typeof raw.approval === 'string' && raw.approval.trim()
        ? raw.approval.slice(0, 4000) : fallback.approval,
      reminder: typeof raw.reminder === 'string' && raw.reminder.trim()
        ? raw.reminder.slice(0, 4000) : fallback.reminder,
      urgency: typeof raw.urgency === 'string' && raw.urgency.trim()
        ? raw.urgency.slice(0, 4000) : fallback.urgency,
      access: typeof raw.access === 'string' && raw.access.trim()
        ? raw.access.slice(0, 4000) : fallback.access,
      byClient,
    };
  } catch { return fallback; }
}

export function serializeMessageTemplates(t: MessageTemplates): string {
  const byClient: MessageTemplates['byClient'] = {};
  for (const [id, own] of Object.entries(t.byClient ?? {})) {
    const entry: Partial<Pick<MessageTemplates, 'approval' | 'reminder' | 'urgency' | 'access'>> = {};
    if (own.approval?.trim()) entry.approval = own.approval.slice(0, 4000);
    if (own.reminder?.trim()) entry.reminder = own.reminder.slice(0, 4000);
    if (own.urgency?.trim()) entry.urgency = own.urgency.slice(0, 4000);
    if (own.access?.trim()) entry.access = own.access.slice(0, 4000);
    if (entry.approval || entry.reminder || entry.urgency || entry.access) byClient[id] = entry;
  }
  return TEMPLATES_PREFIX + JSON.stringify({
    approval: t.approval.slice(0, 4000), reminder: t.reminder.slice(0, 4000),
    urgency: (t.urgency ?? DEFAULT_URGENCY_TEMPLATE).slice(0, 4000),
    access: (t.access ?? DEFAULT_ACCESS_TEMPLATE).slice(0, 4000), byClient,
  });
}

export interface TemplateVars {
  cliente: string; link?: string; quantidade?: number; conteudos?: string;
  data?: string; hora?: string;
  rede?: string; login?: string; senha?: string; email?: string;
  rotulo?: string; observacao?: string;
}

/** Substitui as variáveis; linha só com variável vazia some. */
export function renderTemplate(template: string, vars: TemplateVars): string {
  const values: Record<string, string> = {
    cliente: vars.cliente,
    link: vars.link ?? '',
    quantidade: vars.quantidade == null ? '' : String(vars.quantidade),
    conteudos: vars.conteudos ?? '',
    data: vars.data ?? '',
    hora: vars.hora ?? '',
    rede: vars.rede ?? '', login: vars.login ?? '', senha: vars.senha ?? '',
    email: vars.email ?? '', rotulo: vars.rotulo ?? '',
    observacao: vars.observacao ?? '',
  };
  /* Negrito/itálico do WhatsApp em volta do link (*{{link}}*) gruda o
     "*" no endereço ao linkificar: token inválido, prévia genérica e
     portal quebrado. A formatação em volta da variável some; o resto
     do texto dele fica exatamente como digitado. */
  const unboldLink = template.replace(
    /[*_~`]+\s*(\{\{\s*link\s*\}\})\s*[*_~`]+/gi, '$1',
  );
  return unboldLink
    .split('\n')
    .map((line) => {
      const rendered = line.replace(/\{\{\s*(cliente|link|quantidade|conteudos|data|hora|rede|login|senha|email|rotulo|observacao)\s*\}\}/gi,
        (_, key: string) => values[key.toLowerCase()] ?? '');
      /* Linha que era só a variável (e ela veio vazia) não vira buraco. */
      const onlyVar = /^\s*(?:[A-Za-zÀ-ÿ ]+:\s*)?\{\{\s*(link|conteudos|login|senha|email|rotulo|observacao)\s*\}\}\s*$/i.test(line);
      return onlyVar && !rendered.trim() ? null : rendered;
    })
    .filter((line): line is string => line !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
