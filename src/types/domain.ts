export type ClientStage = 'Lead' | 'Onboarding' | 'Produção' | 'Aprovação' | 'Ativo' | 'Renovação';
export const CLIENT_STAGES: ClientStage[] = ['Lead', 'Onboarding', 'Produção', 'Aprovação', 'Ativo', 'Renovação'];
export type PostStatus = 'Ideia' | 'Roteiro/Copy' | 'Design/Vídeo' | 'Revisão Interna' | 'Aguardando Aprovação' | 'Aprovado' | 'Em Revisão (Ajuste Solicitado)' | 'Agendado' | 'Publicado';
export const POST_STATUSES: PostStatus[] = ['Ideia', 'Roteiro/Copy', 'Design/Vídeo', 'Revisão Interna', 'Aguardando Aprovação', 'Aprovado', 'Em Revisão (Ajuste Solicitado)', 'Agendado', 'Publicado'];
/** Rótulo de exibição da etapa (Gabriel, 28/12): o valor interno/dado
 *  continua 'Em Revisão (Ajuste Solicitado)', na tela é só 'Em Revisão'. */
export function postStatusLabel(status: string): string {
  return status === 'Em Revisão (Ajuste Solicitado)' ? 'Em Revisão' : status;
}
export const NETWORKS = ['Instagram', 'TikTok', 'LinkedIn', 'YouTube', 'Shorts (YouTube)', 'Facebook'];
export const FORMATS = ['Post', 'Carrossel', 'Mini-carrossel', 'Reels', 'Stories', 'Vídeo', 'Live'];
export interface OnboardingItem { label: string; done: boolean }
export interface ClientMeta {
  contact?: string; whatsapp?: string; email?: string; objectives?: string; audience?: string;
  briefing?: string; brandColors?: string; brandFonts?: string; logoUrl?: string;
  /** Cor de fundo da logo (hex). Ausente/'transparent' = 100% transparente (padrão). */
  logoBg?: string;
  /** Logo própria da área do cliente (portal). Vazia = usa a logo
   *  principal no portal, porém SEM a cor de fundo (logoBg). */
  portalLogoUrl?: string;
  references?: string; notesText?: string; demoKey?: string; onboarding?: OnboardingItem[];
  portalView?: Partial<PortalView>;
}
/** O que o cliente vê no portal de aprovação (Configurações → Visualização
 *  do Cliente, por cliente). Sem config = tudo visível, como sempre foi. */
export interface PortalView {
  aprovar: boolean; calendario: boolean; relatorios: boolean; pdf: boolean;
  /** Roteiro Associado nos cards de Stories/vídeo do portal. */
  roteiro: boolean;
  /** Dia de Captação: próxima captação + item em Aprovações do Mês. */
  captacao: boolean;
  /** Comentário da agência escrito no post, no card do portal. */
  comentario: boolean;
}
export const DEFAULT_PORTAL_VIEW: PortalView = {
  aprovar: true, calendario: true, relatorios: true, pdf: true, roteiro: true, captacao: true,
  comentario: true,
};
export function resolvePortalView(raw?: Partial<PortalView> | null): PortalView {
  const view: PortalView = {
    aprovar: raw?.aprovar !== false,
    calendario: raw?.calendario !== false,
    relatorios: raw?.relatorios !== false,
    pdf: raw?.pdf !== false,
    roteiro: raw?.roteiro !== false,
    captacao: raw?.captacao !== false,
    comentario: raw?.comentario !== false,
  };
  // Nunca um portal sem aba nenhuma: config corrompida volta a mostrar aprovar.
  if (!view.aprovar && !view.calendario && !view.relatorios) view.aprovar = true;
  return view;
}
const META_PREFIX = '__ECOSSISTEMA_META_V1__';
export function parseClientMeta(notes: string | null): ClientMeta {
  if (!notes) return {};
  if (notes.startsWith(META_PREFIX)) {
    try { return JSON.parse(notes.slice(META_PREFIX.length)) as ClientMeta; } catch { return { notesText: notes }; }
  }
  return { notesText: notes };
}
export function serializeClientMeta(meta: ClientMeta): string { return META_PREFIX + JSON.stringify(meta); }
export const DEFAULT_ONBOARDING: OnboardingItem[] = [
  { label: 'Briefing preenchido', done: false },
  { label: 'Acessos das redes recebidos', done: false },
  { label: 'Brandbook / identidade recebida', done: false },
  { label: 'Calendário do primeiro mês aprovado', done: false },
  { label: 'Link de aprovação enviado', done: false },
];
export interface Client { id: string; owner_id: string; name: string; handle: string | null; niche: string | null; stage: ClientStage; color: string; tone_of_voice: string | null; persona: string | null; notes: string | null; created_at: string; updated_at: string }
export interface Post { id: string; owner_id: string; client_id: string; title: string; network: string; format: string; status: PostStatus; scheduled_at: string | null; caption: string | null; hashtags: string | null; cta: string | null; media_url: string | null; checklist: string[]; created_at: string; updated_at: string }
export interface ApprovalComment { id: string; owner_id: string; client_id: string; post_id: string; author: string; body: string; pin_x: number | null; pin_y: number | null; resolved: boolean; created_at: string }
export interface ApprovalLink { id: string; owner_id: string; client_id: string; token_hash: string; expires_at: string | null; revoked_at: string | null; last_used_at: string | null; created_at: string; updated_at: string }
export interface Asset { id: string; owner_id: string; client_id: string; kind: string; title: string; content: string | null; url: string | null; created_at: string; updated_at: string }
export interface Metric { id: string; owner_id: string; client_id: string; month: string; reach: number; engagement: number; followers: number; clicks: number; leads: number; created_at: string; updated_at: string }
export interface Automation { id: string; owner_id: string; client_id: string | null; name: string; trigger_event: string; action: string; enabled: boolean; created_at: string; updated_at: string }
export interface Activity { id: string; owner_id: string; client_id: string | null; post_id: string | null; event: string; detail: string | null; created_at: string }
export interface PortalScriptSection { title: string; body: string }
export interface PortalScript {
  id: string; title: string; format: string; sections: PortalScriptSection[];
}
/** Captação como o cliente vê no portal: só o combinado (data/hora/local/
 *  pauta). Observações internas e status nunca viajam no bundle. */
export interface PortalCapture {
  id: string; title: string; date: string;
  startTime?: string | null; endTime?: string | null;
  location?: string | null; agenda?: string | null;
}
export interface ApprovalBundle {
  client: Pick<Client, 'id' | 'name' | 'handle' | 'niche' | 'color'> & { logoUrl?: string | null; logoBg?: string | null; portalLogoUrl?: string | null; portalView?: PortalView };
  pending: Post[]; approved: Post[]; metrics: Metric[]; comments: ApprovalComment[];
  scripts?: PortalScript[]; captures?: PortalCapture[];
  /** Geração do link: critério dos Relatórios (7 dias) e de Aprovações
   *  do Mês (mês vigente da geração). Ausente = banco sem o SQL novo. */
  linkCreatedAt?: string | null;
  /** Relatório por rede dos últimos 7 dias até a geração do link.
   *  Ausente = banco sem o SQL novo (portal degrada com aviso). */
  report?: import('@/lib/portalReport').PortalReportData | null;
}
export const AUTOMATION_TRIGGERS = [
  { value: 'post_created', label: 'Um post for criado' },
  { value: 'post_status_changed', label: 'Um post mudar de etapa' },
  { value: 'post_approved', label: 'Um post for aprovado' },
  { value: 'adjustment_requested', label: 'Um ajuste for solicitado' },
  { value: 'client_created', label: 'Um cliente for criado' },
  { value: 'metric_saved', label: 'Métricas forem salvas' },
] as const;
export const AUTOMATION_ACTIONS = [
  { value: 'log_activity', label: 'Registrar no histórico da agência' },
  { value: 'schedule_approved', label: 'Mover post aprovado para Agendado' },
  { value: 'add_checklist', label: 'Adicionar tarefa ao checklist do post' },
  { value: 'notify_panel', label: 'Destacar alerta no painel' },
] as const;

/** Cor de fundo da logo válida (hex) ou null = transparente. */
export function validLogoBg(raw?: string | null): string | null {
  return raw && /^#[0-9a-fA-F]{6}$/.test(raw) ? raw.toLowerCase() : null;
}
