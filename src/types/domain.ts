export type ClientStage = 'Lead' | 'Onboarding' | 'Produção' | 'Aprovação' | 'Ativo' | 'Renovação';
export type PostStatus =
  | 'Ideia' | 'Roteiro/Copy' | 'Design/Vídeo' | 'Revisão Interna'
  | 'Aguardando Aprovação' | 'Aprovado' | 'Em Revisão (Ajuste Solicitado)'
  | 'Agendado' | 'Publicado';
export const POST_STATUSES: PostStatus[] = [
  'Ideia', 'Roteiro/Copy', 'Design/Vídeo', 'Revisão Interna',
  'Aguardando Aprovação', 'Aprovado', 'Em Revisão (Ajuste Solicitado)',
  'Agendado', 'Publicado',
];

export interface Client {
  id: string; owner_id: string; name: string; handle: string | null;
  niche: string | null; stage: ClientStage; color: string;
  tone_of_voice: string | null; persona: string | null; notes: string | null;
  created_at: string; updated_at: string;
}
export interface Post {
  id: string; owner_id: string; client_id: string; title: string;
  network: string; format: string; status: PostStatus;
  scheduled_at: string | null; caption: string | null; hashtags: string | null;
  cta: string | null; media_url: string | null; checklist: string[];
  created_at: string; updated_at: string;
}
export interface ApprovalComment {
  id: string; owner_id: string; client_id: string; post_id: string;
  author: string; body: string; pin_x: number | null; pin_y: number | null;
  resolved: boolean; created_at: string;
}
export interface Asset {
  id: string; owner_id: string; client_id: string; kind: string; title: string;
  content: string | null; url: string | null; created_at: string; updated_at: string;
}
export interface Metric {
  id: string; owner_id: string; client_id: string; month: string;
  reach: number; engagement: number; followers: number; clicks: number; leads: number;
  created_at: string; updated_at: string;
}
export interface Automation {
  id: string; owner_id: string; client_id: string | null; name: string;
  trigger_event: string; action: string; enabled: boolean;
  created_at: string; updated_at: string;
}
export interface ApprovalBundle {
  client: Pick<Client, 'id' | 'name' | 'handle' | 'niche' | 'color'>;
  pending: Post[]; approved: Post[]; metrics: Metric[];
  comments: ApprovalComment[];
}
