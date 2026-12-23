import type { Automation } from '@/types/domain';

/* Versículo do dia no hero da Início (Gabriel, 23/12): textos da
   Nova Almeida Atualizada (NAA), rotação diária determinística —
   o mesmo versículo o dia inteiro, em qualquer aparelho, trocando
   à meia-noite local. Configurações: ativar/desativar, modo
   automático (banco NAA abaixo) ou manual (banco próprio dele,
   inserido/editado/excluído nas Configurações). Persistência na
   linha reservada de `automations`, mesmo padrão dos presets e
   textos padrão — sem SQL novo, sincroniza entre aparelhos. */

export interface Verse { id: string; text: string; reference: string }

export interface VerseSettings {
  enabled: boolean;
  mode: 'auto' | 'manual';
  manual: Verse[];
  /* Versículo manual fixado ("usar este"): quando presente e ainda
     no banco, é ele que aparece; sem fixar, o banco manual também
     gira um por dia. */
  pinnedId?: string;
}

export const NAA_VERSES: Array<Omit<Verse, 'id'>> = [
  { text: 'Este é o dia que o Senhor fez; regozijemo-nos e alegremo-nos nele.', reference: 'Salmos 118.24' },
  { text: 'Confie no Senhor de todo o seu coração e não se apoie no seu próprio entendimento.', reference: 'Provérbios 3.5' },
  { text: 'Tudo posso naquele que me fortalece.', reference: 'Filipenses 4.13' },
  { text: 'Seja forte e corajoso; não tenha medo, nem fique assustado, porque o Senhor, seu Deus, estará com você por onde quer que você andar.', reference: 'Josué 1.9' },
  { text: 'Deus é o nosso refúgio e fortaleza, socorro bem presente nas tribulações.', reference: 'Salmos 46.1' },
  { text: 'Sabemos que todas as coisas cooperam para o bem daqueles que amam a Deus, daqueles que são chamados segundo o seu propósito.', reference: 'Romanos 8.28' },
  { text: 'Entregue o seu caminho ao Senhor, confie nele, e o mais ele fará.', reference: 'Salmos 37.5' },
  { text: 'As misericórdias do Senhor são a causa de não sermos consumidos, porque as suas misericórdias não têm fim; renovam-se cada manhã. Grande é a sua fidelidade.', reference: 'Lamentações 3.22-23' },
  { text: 'Venham a mim, todos os que estão cansados e sobrecarregados, e eu os aliviarei.', reference: 'Mateus 11.28' },
  { text: 'Estas coisas lhes tenho dito para que vocês tenham paz em mim. No mundo, vocês passam por aflições; mas tenham bom ânimo; eu venci o mundo.', reference: 'João 16.33' },
  { text: 'Porque vivemos por fé, e não pelo que vemos.', reference: '2Coríntios 5.7' },
  { text: 'Elevo os olhos para os montes: de onde me virá o socorro? O meu socorro vem do Senhor, que fez o céu e a terra.', reference: 'Salmos 121.1-2' },
  { text: 'Mas os que esperam no Senhor renovam as suas forças, sobem com asas como águias, correm e não se cansam, caminham e não se fatigam.', reference: 'Isaías 40.31' },
  { text: 'Porque eu é que sei os planos que tenho a respeito de vocês, diz o Senhor; planos de paz e não de mal, para dar-lhes um futuro e uma esperança.', reference: 'Jeremias 29.11' },
  { text: 'O Senhor é o meu pastor; nada me faltará.', reference: 'Salmos 23.1' },
  { text: 'Não tenha medo, porque eu estou com você; não fique aflito, porque eu sou o seu Deus. Eu fortalecerei você, e o ajudarei, e o sustentarei com a minha mão direita fiel.', reference: 'Isaías 41.10' },
  { text: 'Entregue as suas obras ao Senhor, e o que você tem planejado se realizará.', reference: 'Provérbios 16.3' },
  { text: 'Alegrem-se na esperança, sejam pacientes na tribulação, perseverem na oração.', reference: 'Romanos 12.12' },
  { text: 'O choro pode durar uma noite, mas a alegria vem pela manhã.', reference: 'Salmos 30.5' },
  { text: 'Busquem, pois, em primeiro lugar o Reino de Deus e a sua justiça, e todas estas coisas lhes serão acrescentadas.', reference: 'Mateus 6.33' },
  { text: 'Se Deus é por nós, quem será contra nós?', reference: 'Romanos 8.31' },
  { text: 'Aquele que habita no esconderijo do Altíssimo e descansa à sombra do Todo-Poderoso diz ao Senhor: “Meu refúgio e meu baluarte, Deus meu, em quem confio.”', reference: 'Salmos 91.1-2' },
  { text: 'Não andem ansiosos por coisa alguma; em tudo, porém, sejam conhecidas diante de Deus as petições de vocês, pela oração e pela súplica, com ações de graças.', reference: 'Filipenses 4.6' },
  { text: 'E a paz de Deus, que excede todo entendimento, guardará o coração e a mente de vocês em Cristo Jesus.', reference: 'Filipenses 4.7' },
  { text: 'O coração do homem pode fazer planos, mas a resposta certa dos lábios vem do Senhor.', reference: 'Provérbios 16.1' },
  { text: 'Ensina-nos a contar os nossos dias, para que alcancemos coração sábio.', reference: 'Salmos 90.12' },
  { text: 'Porque o Senhor dá a sabedoria; da sua boca é que vem o conhecimento e o entendimento.', reference: 'Provérbios 2.6' },
  { text: 'O amor é paciente, é benigno; o amor não arde em ciúmes, não se ufana, não se ensoberbece.', reference: '1Coríntios 13.4' },
  { text: 'Sonda-me, ó Deus, e conhece o meu coração; prova-me e conhece os meus pensamentos.', reference: 'Salmos 139.23' },
  { text: 'Lâmpada para os meus pés é a tua palavra e luz para os meus caminhos.', reference: 'Salmos 119.105' },
  { text: 'Eu sou o caminho, a verdade e a vida. Ninguém vem ao Pai senão por mim.', reference: 'João 14.6' },
];

export const VERSES_NAME = '__ECOSSISTEMA_VERSICULOS__';
export const VERSES_TRIGGER = '__ecossistema_versiculos__';
const VERSES_PREFIX = '__ECOSSISTEMA_VERSICULOS_V1__:';

export function isVersesAutomation(
  a: Pick<Automation, 'name' | 'trigger_event'>,
): boolean {
  return a.name === VERSES_NAME && a.trigger_event === VERSES_TRIGGER;
}

function cleanVerse(raw: unknown): Verse | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Partial<Verse>;
  const text = typeof v.text === 'string' ? v.text.trim().slice(0, 600) : '';
  const reference = typeof v.reference === 'string' ? v.reference.trim().slice(0, 80) : '';
  if (!text) return null;
  return {
    id: typeof v.id === 'string' && v.id ? v.id.slice(0, 64) : `v-${Math.abs(hash(text + reference))}`,
    text, reference,
  };
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

export function parseVerseSettings(automations: Automation[]): VerseSettings {
  const fallback: VerseSettings = { enabled: true, mode: 'auto', manual: [] };
  const row = automations.find(isVersesAutomation);
  if (!row || !row.action.startsWith(VERSES_PREFIX)) return fallback;
  try {
    const raw = JSON.parse(row.action.slice(VERSES_PREFIX.length)) as Partial<VerseSettings>;
    const manual = Array.isArray(raw.manual)
      ? raw.manual.map(cleanVerse).filter((v): v is Verse => Boolean(v)).slice(0, 200)
      : [];
    return {
      enabled: raw.enabled !== false,
      mode: raw.mode === 'manual' ? 'manual' : 'auto',
      manual,
      pinnedId: typeof raw.pinnedId === 'string' && manual.some((v) => v.id === raw.pinnedId)
        ? raw.pinnedId : undefined,
    };
  } catch { return fallback; }
}

export function serializeVerseSettings(s: VerseSettings): string {
  return VERSES_PREFIX + JSON.stringify({
    enabled: s.enabled, mode: s.mode,
    manual: s.manual.slice(0, 200).map((v) => ({
      id: v.id, text: v.text.slice(0, 600), reference: v.reference.slice(0, 80),
    })),
    pinnedId: s.pinnedId,
  });
}

/** Índice do dia local (dias desde a época no fuso de quem abre):
    mesmo versículo o dia inteiro, troca à meia-noite. */
export function dayIndex(date = new Date()): number {
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.floor(local.getTime() / 86400000);
}

/** Versículo que aparece hoje no hero; null = desligado ou banco
    manual vazio no modo manual (aí o hero fica só com os botões). */
export function verseOfTheDay(
  settings: VerseSettings, date = new Date(),
): { text: string; reference: string } | null {
  if (!settings.enabled) return null;
  if (settings.mode === 'manual') {
    if (!settings.manual.length) return null;
    const pinned = settings.manual.find((v) => v.id === settings.pinnedId);
    if (pinned) return pinned;
    return settings.manual[((dayIndex(date) % settings.manual.length) + settings.manual.length)
      % settings.manual.length];
  }
  return NAA_VERSES[((dayIndex(date) % NAA_VERSES.length) + NAA_VERSES.length)
    % NAA_VERSES.length];
}
