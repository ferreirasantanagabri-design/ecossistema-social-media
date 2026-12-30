'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { currentUser, signOut } from '@/services/auth';
import { generateApprovalLink, listApprovalLinks, revokeApprovalLinkById, revokeApprovalLinks } from '@/services/approvals';
import {
  deleteRow, importDemoData, loadActivity, loadWorkspace, logActivity, resolveComment, runAutomations,
  saveAsset, saveAutomation, saveClient, saveMetricRow, savePost, updatePostFields,
  type WorkspaceData,
} from '@/services/data';
import PostPreview, { formatDate } from '@/components/PostPreview';
import CanvaThumb from '@/components/CanvaThumb';
import ImageUpload from '@/components/ImageUpload';
import LogoField from '@/components/LogoField';
import ClientLogo from '@/components/ClientLogo';
import IconSettings from '@/components/IconSettings';
import DocumentsSection from '@/components/Documents';
import ScriptsSection from '@/components/Scripts';
import CredentialsSection from '@/components/Credentials';
import {
  CREDENTIAL_KIND, credentialTitle, isCredentialAsset, parseCredential,
  serializeCredential, type Credential,
} from '@/lib/credentials';
import { buildApprovalUrl, isLinkVaultAsset, parseLinkVault } from '@/lib/linkVault';
import PlanningsSection from '@/components/Plannings';
import {
  SCRIPT_KIND, emptyScript, isScriptAsset, isScriptFormat, newSection, parseScript, postScriptId,
  serializeScript, withPostScript, type VideoScript,
} from '@/lib/scripts';
import { parseClientComment, withClientComment } from '@/lib/clientComment';
import { artOpenTarget } from '@/lib/openArt';
import { NOTIFICATION_EVENTS, markAllNotificationsRead, visibleNotifications } from '@/lib/notifications';
import { activePostOptions, choicesLabel, parsePostOptions, winningChoices, winningOption, withPostOptions } from '@/lib/postOptions';
import { saveDocument, saveDocumentTemplate } from '@/services/documents';
import {
  isDocumentAsset, isTemplateAutomation, parseDocument, parseTemplate,
  type BusinessDocument, type DocKind, type DocumentTemplate,
} from '@/lib/documents';
import PushSettings from '@/components/PushSettings';
import MetricsConnect from '@/components/MetricsConnect';
import ClientMetricsConnect from '@/components/ClientMetricsConnect';
import PresetSettings from '@/components/PresetSettings';
import MessageTemplateSettings from '@/components/MessageTemplateSettings';
import VerseSettings from '@/components/VerseSettings';
import {
  VERSES_NAME, VERSES_TRIGGER, isVersesAutomation, parseVerseSettings,
  serializeVerseSettings, verseOfTheDay,
} from '@/lib/verses';
import {
  MESSAGE_TEMPLATES_NAME, MESSAGE_TEMPLATES_TRIGGER, isMessageTemplatesAutomation,
  parseMessageTemplates, renderTemplate, resolveTemplates, serializeMessageTemplates,
} from '@/lib/messageTemplates';
import {
  BUILTIN_PRESETS, DEFAULT_PRESET, PRESETS_NAME, PRESETS_TRIGGER, isPresetsAutomation,
  parseCustomPresets, parsePostPreset, presetKey, presetLabel, serializeCustomPresets,
  withPostPreset, type SizePreset,
} from '@/lib/presets';
import { syncPushSubscriptionSilently } from '@/lib/push';
import { managerDeviceHeartbeat } from '@/lib/devices';
import { PUSH_BODY_ADJUSTMENT, PUSH_BODY_APPROVED, truncateElegant } from '@/lib/pushFormat';
import { commentPins, stripPinMarker } from '@/lib/pins';
import { comparePosts, sortPosts } from '@/lib/postOrder';
import {
  PLANNING_KIND, isPlanningAsset, itemBrief, parsePlanning, planningTitle,
  postFormatFor, serializePlanning, type PlanningDoc, type PlanningItem,
} from '@/lib/plannings';
import { bigJanuary2027Planning } from '@/lib/planningSeedBig';
import {
  CAPTURE_KIND, CAPTURE_STATUSES, CAPTURE_STATUS_COLOR,
  captureDateLabel, captureTimeLabel, isCaptureAsset, parseCapture,
  serializeCapture, sortCaptures, todayKey, upcomingCaptures,
  type Capture, type CaptureStatus,
} from '@/lib/captures';
import {
  STORAGE_SETUP_SQL, analyzeCleanup, formatBytes, runCleanup,
  type CleanupAnalysis, type CleanupLink, type CleanupSummary,
} from '@/services/storage';
import Icon from '@/components/icons';
import BrandLogo from '@/components/BrandLogo';
import {
  MAX_PAGES, clampPages, mediaTextLines, parsePostPages, resolvePostMedia, visibleChecklist, withPostPages,
} from '@/lib/media';
import { ColorControl, DateControl, MonthControl, MultiSelectControl, SelectControl, TimeControl } from '@/components/controls';
import { joinNetworks, networkIcon, networkLabel, networkShortLabel, parseNetworks } from '@/lib/networks';
import {
  AUTOMATION_ACTIONS, AUTOMATION_TRIGGERS, CLIENT_STAGES, DEFAULT_ONBOARDING, FORMATS, NETWORKS,
  POST_STATUSES, parseClientMeta, postStatusLabel, validLogoBg, resolvePortalView, serializeClientMeta, type PortalView,
  type Activity, type Asset, type Automation, type Client, type ClientMeta, type Metric, type Post, type PostStatus,
} from '@/types/domain';

type View = 'dashboard' | 'clientes' | 'crm' | 'onboarding' | 'planejamento' | 'aprovacoes' | 'postagens' | 'links' | 'roteiros' | 'senhas' | 'cofre' | 'metricas' | 'documentos' | 'configuracoes';
type PlanMode = 'calendario' | 'kanban' | 'lista' | 'destrinchados';
const NAV: Array<[View, string, string]> = [
  ['dashboard', 'home', 'Início'], ['clientes', 'users', 'Clientes'],
  /* CRM e Onboarding viraram subseções dentro de Clientes (Gabriel, 23/12). */
  ['planejamento', 'calendar', 'Planejamento'],
  /* Postagens e Aprovação unificados (Gabriel, 23/12): menu único
     Posts e Aprovação, Aprovação como subárea interna (segmented). */
  ['postagens', 'send', 'Posts e Aprovação'],
  ['roteiros', 'clapper', 'Roteiros'],
  /* Senhas e Acessos virou subárea dentro de Clientes (Gabriel, 23/12). */
  /* Cofre Criativo fora da interface por enquanto (Gabriel, 2026-12-22):
     dados e seção preservados, só some dos menus — reversível. */
  ['metricas', 'chart', 'Insights'],
  /* Contratos e Orçamentos unificados (Gabriel, 2026-12-23): menu único
     com subseção interna pra cada um. */
  ['documentos', 'signature', 'Contratos e Orçamentos'],
];
const NAV_ORDER_KEY = 'ecossistema-nav-order-v1';
const MOBILE_NAV_KEY = 'ecossistema-mobile-nav-v1';
/* Barra inferior do celular: os 4 primeiros são os principais (+ Mais fixo),
   o restante fica no menu Mais. Ordem própria do mobile, independente da
   sidebar do desktop. */
const DEFAULT_MOBILE_NAV: View[] = ['dashboard', 'clientes', 'planejamento', 'postagens',
  'roteiros', 'metricas', 'documentos'];
const DASH_ORDER_KEY = 'ecossistema-dash-order-v1';
const DEFAULT_DASH_ORDER = ['kpis', 'alerta', 'funil', 'pipeline', 'semana', 'captacoes', 'fila', 'saude', 'proximos', 'atividade'];
const DASH_LABELS: Record<string, string> = {
  kpis: 'Indicadores', alerta: 'Alerta do fluxo', funil: 'Funil de clientes',
  pipeline: 'Pipeline editorial', semana: 'Próximos 7 dias', captacoes: 'Próximas captações', fila: 'Fila de aprovação',
  saude: 'Saúde dos clientes', proximos: 'Próximos conteúdos', atividade: 'Atividade recente',
};
const DEFAULT_NAV_ORDER = NAV.map(([value]) => value);
/* Ordens salvas de antes da unificação trazem 'contratos'/'orcamentos':
   viram o menu único 'documentos' na posição do primeiro dos dois,
   sem duplicar e sem quebrar o resto da ordem. */
function migrateSavedNavOrder(saved: unknown, defaults: View[]): View[] {
  if (!Array.isArray(saved)) return [];
  const mapped = saved.map((v) => (v === 'contratos' || v === 'orcamentos' ? 'documentos' : v === 'aprovacoes' ? 'postagens' : v === 'crm' || v === 'onboarding' || v === 'senhas' ? 'clientes' : v));
  return [...new Set(mapped)].filter((v): v is View => defaults.includes(v as View));
}
const NAV_SHORT: Partial<Record<View, string>> = {
  dashboard: 'Início', clientes: 'Clientes', planejamento: 'Planejar',
  postagens: 'Posts', metricas: 'Insights',
  roteiros: 'Roteiros', documentos: 'Docs',
};
const num = (v: number) => Number(v || 0).toLocaleString('pt-BR');
/* Cores de etapa e semânticas idênticas às do Ecossistema interno. */
const STATUS_COLOR: Record<string, string> = {
  Ideia: '#94a3b8', 'Roteiro/Copy': '#0ea5e9', 'Design/Vídeo': '#8b5cf6',
  'Revisão Interna': '#f59e0b', 'Aguardando Aprovação': '#db2777',
  'Em Revisão (Ajuste Solicitado)': '#dc2626', Aprovado: '#16a34a',
  Agendado: '#2563eb', Publicado: '#0d9488',
};
const STAGE_COLOR: Record<string, string> = {
  Lead: '#94a3b8', Onboarding: '#f59e0b', 'Produção': '#8b5cf6',
  'Aprovação': '#db2777', Ativo: '#16a34a', 'Renovação': '#dc2626',
};
/* Ícone de cada etapa do Kanban (referência Gestão de tarefas, Gabriel 28/12). */
const STATUS_ICON: Record<string, string> = {
  Ideia: 'sparkles', 'Roteiro/Copy': 'fileText', 'Design/Vídeo': 'clapper',
  'Revisão Interna': 'eye', 'Aguardando Aprovação': 'send',
  'Em Revisão (Ajuste Solicitado)': 'message', Aprovado: 'thumbsUp',
  Agendado: 'calendar', Publicado: 'check',
};
function StatusBadge({ status }: { status: string }) {
  const color = STATUS_COLOR[status] ?? '#94a3b8';
  return <span className="badge" style={{ background: `${color}22`, color }}><i />{postStatusLabel(status)}</span>;
}
function StageBadge({ stage }: { stage: string }) {
  const color = STAGE_COLOR[stage] ?? '#94a3b8';
  return <span className="badge" style={{ background: `${color}22`, color }}><i />{stage}</span>;
}
/** Legenda completa pronta pra colar na rede: legenda + CTA + hashtags. */
function fullCaption(post: Post): string {
  return [post.caption?.trim(), post.cta?.trim(), post.hashtags?.trim()]
    .filter(Boolean).join('\n\n');
}
/** Link direto da arte (Canva/CapCut/imagem/vídeo), quando houver. */
function artLink(post: Post): string | null {
  const media = resolvePostMedia(post.media_url, post.checklist);
  return media.canvaUrl ?? media.capcutUrl ?? media.urls[0] ?? null;
}
/** "Abrir arte" (Gabriel, 30/12): no celular, Canva abre no app se
 *  instalado (universal link iOS / intent Android com fallback web);
 *  desktop e demais links seguem web em nova aba. */
function openArt(event: React.MouseEvent, link: string) {
  const target = artOpenTarget(link, navigator.userAgent, navigator.maxTouchPoints);
  if (target.kind === 'web') return;
  event.preventDefault();
  window.location.href = target.href;
}
/** Chave local yyyy-mm-dd de um ISO (dia do calendário, sem fuso trocado). */
function dayKeyOf(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
/** Opção de seletor de cliente: logo cadastrada sem moldura ou iniciais. */
function clientOption(c: Client) {
  return {
    value: c.id, label: c.name, color: c.color, hint: c.handle ?? undefined,
    logoUrl: parseClientMeta(c.notes).logoUrl, logoBg: parseClientMeta(c.notes).logoBg, avatarText: initials(c.name),
  };
}
function brandHexes(meta: ClientMeta, fallback: string): string[] {
  const found = (meta.brandColors ?? '').match(/#[0-9a-fA-F]{3,8}/g) ?? [];
  return found.length ? [...new Set(found)].slice(0, 6) : [fallback];
}
/** Notificação = decisão do cliente pelo link (portal). Decisão manual do
 *  gestor e ações próprias não viram notificação (lib/notifications). */
function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'agora mesmo';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 1 ? 'ontem' : `há ${days} dias`;
  return formatDate(iso);
}
function isLate(post: Post): boolean {
  return Boolean(post.scheduled_at && new Date(post.scheduled_at) < new Date()
    && post.status !== 'Publicado' && post.status !== 'Aprovado' && post.status !== 'Agendado');
}
function AnimatedNumber({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const fromRef = useRef(0);
  useEffect(() => {
    const from = fromRef.current;
    if (from === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      fromRef.current = value; setShown(value); return;
    }
    const start = performance.now(); const duration = 520; let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      setShown(Math.round(from + (value - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick); else fromRef.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{num(shown)}</>;
}
function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}
/** Bloco da Início: clicável (leva à seção do dado) e reordenável pela
 *  alça ⠿. Cliques em botões/links internos não disparam a navegação do
 *  bloco — cada controle interno mantém sua própria ação. */
function DashBlock({ id, label, order, dragging, insertBefore, insertAfter, onOpen,
  onHandlePointerDown, onHandleKeyDown, children }: {
  id: string; label: string; order: number; dragging?: boolean;
  insertBefore?: boolean; insertAfter?: boolean; onOpen?: () => void;
  onHandlePointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onHandleKeyDown: (e: React.KeyboardEvent) => void; children: React.ReactNode;
}) {
  return (
    <div data-dash-block={id} style={{ order }}
      className={`dash-block${onOpen ? ' clickable' : ''}${dragging ? ' dash-dragging' : ''}${insertBefore ? ' dash-insert-before' : ''}${insertAfter ? ' dash-insert-after' : ''}`}
      onClick={(e) => {
        if (!onOpen) return;
        if ((e.target as HTMLElement).closest('button,a,input,select,textarea,label,summary,[data-no-nav]')) return;
        onOpen();
      }}>
      <button type="button" className="dash-grip" data-no-nav
        aria-label={`Arrastar bloco ${label} para reposicionar`}
        title="Arraste para reposicionar o bloco"
        onPointerDown={onHandlePointerDown} onKeyDown={onHandleKeyDown}
        onClick={(e) => e.stopPropagation()}>⠿</button>
      {children}
    </div>
  );
}
/** Indicador que desliza até o item ativo (menu, bottom nav, segmented):
 *  mede o botão ativo e anima só transform/opacity. Na primeira medição
 *  aparece já no lugar, sem deslizar desde o canto. */
function useSlidingIndicator(
  containerRef: React.RefObject<HTMLElement | null>,
  activeSelector: string,
  deps: unknown[],
) {
  const [style, setStyle] = useState<React.CSSProperties | null>(null);
  const [visible, setVisible] = useState(false);
  const [animate, setAnimate] = useState(false);
  useLayoutEffect(() => {
    function measure() {
      const container = containerRef.current;
      const el = container?.querySelector<HTMLElement>(activeSelector);
      if (!container || !el) { setVisible(false); return; }
      setStyle({
        width: el.offsetWidth, height: el.offsetHeight,
        transform: `translate(${el.offsetLeft}px, ${el.offsetTop}px)`,
      });
      setVisible(true);
      requestAnimationFrame(() => setAnimate(true));
    }
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (observer && containerRef.current) observer.observe(containerRef.current);
    const fontTimer = window.setTimeout(measure, 350);
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
      window.clearTimeout(fontTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { style, visible, animate };
}

function Segmented<T extends string>({ value, onChange, options, ariaLabel, secondary }: {
  value: T; onChange: (value: T) => void;
  options: Array<[T, string | null, string, number?, string?]>; ariaLabel: string; secondary?: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const indicator = useSlidingIndicator(ref, 'button.active', [value]);
  return (
    <div ref={ref} className={`segmented${secondary ? ' secondary' : ''}`} role="tablist" aria-label={ariaLabel}>
      {indicator.style ? (
        <span aria-hidden="true"
          className={`segmented-indicator${indicator.animate ? ' animate' : ''}`}
          style={{ ...indicator.style, opacity: indicator.visible ? 1 : 0 }} />
      ) : null}
      {options.map(([optionValue, icon, label, badge, badgeClass]) => (
        <button key={optionValue} type="button" role="tab" aria-selected={value === optionValue}
          className={value === optionValue ? 'active' : ''} onClick={() => onChange(optionValue)}>
          {icon ? <Icon name={icon} size={16} /> : null} {label}
          {badge !== undefined ? <span className={`count-badge${badgeClass ? ` ${badgeClass}` : ''}`}>{badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Saída limpa de painel (menu de foco, notificações): mantém montado
 *  por 130ms com .closing em vez de sumir de repente. */
function useExitPresence(open: boolean) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (open) { setMounted(true); setClosing(false); return undefined; }
    if (!mounted) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setMounted(false); return undefined;
    }
    setClosing(true);
    const timer = window.setTimeout(() => { setMounted(false); setClosing(false); }, 140);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return { mounted, closing };
}

/** Toast com entrada e saída animadas (não some de repente). */
function Toast({ message, error }: { message: string; error: string }) {
  const [shown, setShown] = useState<null | { text: string; kind: 'ok' | 'error'; leaving: boolean }>(null);
  useEffect(() => {
    if (message || error) {
      setShown({ text: error || message, kind: error ? 'error' : 'ok', leaving: false });
      return undefined;
    }
    setShown((current) => (current ? { ...current, leaving: true } : current));
    const timer = window.setTimeout(() => setShown(null), 220);
    return () => window.clearTimeout(timer);
  }, [message, error]);
  if (!shown) return null;
  return (
    <div key={`${shown.kind}:${shown.text}`}
      className={`toast${shown.kind === 'error' ? ' error-toast' : ''}${shown.leaving ? ' leaving' : ''}`}
      role={shown.kind === 'error' ? 'alert' : 'status'}>
      {shown.text}
    </div>
  );
}

function Modal({ title, subtitle, wide, className, onClose, children }: {
  title: string; subtitle?: string; wide?: boolean; className?: string; onClose: () => void; children: React.ReactNode;
}) {
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(0);
  const requestClose = useCallback(() => {
    if (closing) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onClose(); return; }
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, 190);
  }, [closing, onClose]);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') requestClose(); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [requestClose]);
  return (
    <div className={`modal-back${closing ? ' closing' : ''}`} role="dialog" aria-modal="true" aria-label={title}
      onMouseDown={(e) => { if (e.target === e.currentTarget) requestClose(); }}>
      <div className={`modal${wide ? ' wide' : ''}${className ? ` ${className}` : ''}${closing ? ' closing' : ''}`}>
        {/* Casca arredondada recorta; quem rola é o filho interno, pra
            barra ficar dentro do modal, sem vazar nos cantos. */}
        <div className="modal-scroll">
          <div className="modal-head">
            <div><h2>{title}</h2>
              {subtitle ? <p>{subtitle}</p> : null}</div>
            <button className="icon-btn plain modal-close" onClick={requestClose} aria-label="Fechar"><Icon name="x" size={20} /></button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return <div className="empty reveal"><span className="big"><Icon name="sparkles" size={34} /></span>
    <h2>{title}</h2><p>{text}</p>{action}</div>;
}
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso); const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface PostDraft {
  clientId: string; title: string; status: PostStatus; network: string; format: string;
  date: string; time: string; caption: string; hashtags: string; cta: string;
  mediaUrl: string; pages: number; checklist: string;
  /** Stories/vídeo: Possui Roteiro? (pré-selecionado Não) */
  hasScript: boolean; scriptId: string; newScriptTitle: string;
  /** Comentário para o cliente? (pré-selecionado Não; texto preservado) */
  hasClientComment: boolean; clientComment: string;
  /** Preset interno de dimensionamento (chave LxA; padrão 1080x1440) */
  preset: string;
  /** Post com opções de escolha: Opção 1 = arte normal; Opção 2 aqui. */
  hasOptions: boolean; optionsChoices: 1 | 2; option2MediaUrl: string; option2Pages: number;
}

/* Stepper de páginas: −/+ e número central digitável direto.
   Durante a digitação o texto fica livre (pode apagar tudo); valor válido
   atualiza o preview em tempo real e o clamp 1–20 fecha ao sair/Enter. */
function PagesStepper({ value, onChange }: { value: number; onChange: (pages: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text !== null) {
      const n = Number(text);
      onChange(text.trim() !== '' && Number.isFinite(n) && n >= 1 ? clampPages(n) : value);
    }
    setText(null);
  };
  const step = (delta: number) => { setText(null); onChange(clampPages(value + delta)); };
  return (
    <span className="pages-stepper">
      <button type="button" aria-label="Diminuir páginas" disabled={value <= 1}
        onClick={() => step(-1)}>−</button>
      <input name="pages" type="text" inputMode="numeric" pattern="[0-9]*"
        autoComplete="off" enterKeyHint="done"
        value={text ?? String(value)}
        aria-label="Quantidade de páginas ou slides"
        title="Clique e digite a quantidade de páginas"
        onFocus={(e) => { setText(String(value)); e.currentTarget.select(); }}
        onChange={(e) => {
          const raw = e.target.value.replace(/\D/g, '').slice(0, 2);
          setText(raw);
          const n = Number(raw);
          if (raw !== '' && n >= 1) onChange(clampPages(n));
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
          if (e.key === 'ArrowUp') { e.preventDefault(); step(1); }
          if (e.key === 'ArrowDown') { e.preventDefault(); step(-1); }
        }} />
      <button type="button" aria-label="Aumentar páginas" disabled={value >= MAX_PAGES}
        onClick={() => step(1)}>+</button>
    </span>
  );
}

function PostEditor({ post, initialDate, initialDraft, clients, focusClient, scripts, presets, busy, onClose, onDelete, onSave }: {
  post?: Post; initialDate?: string;
  /** Pré-preenchimento de post novo (ex.: item destrinchado jogado como post). */
  initialDraft?: Partial<PostDraft>;
  clients: Client[]; focusClient: Client | null;
  scripts: VideoScript[]; presets: SizePreset[]; busy: boolean;
  onClose: () => void; onDelete?: () => void; onSave: (draft: PostDraft) => void;
}) {
  const initialLocal = post ? toLocalInput(post.scheduled_at) : initialDate ?? '';
  const [draft, setDraft] = useState<PostDraft>({
    clientId: post?.client_id ?? focusClient?.id ?? clients[0]?.id ?? '',
    title: post?.title ?? '', status: post?.status ?? 'Ideia',
    network: post?.network ?? 'Instagram', format: post?.format ?? 'Carrossel',
    date: initialLocal.slice(0, 10), time: initialLocal.slice(11, 16),
    caption: post?.caption ?? '', hashtags: post?.hashtags ?? '', cta: post?.cta ?? '',
    mediaUrl: post?.media_url ?? '',
    /* Sem arte ainda, as páginas gravadas (ex.: slides do destrinche)
       continuam valendo — não voltam para 1 ao abrir o editor. */
    pages: Math.max(
      resolvePostMedia(post?.media_url, post?.checklist).totalPages,
      parsePostPages(post?.checklist) ?? 1),
    checklist: visibleChecklist(post?.checklist).join('\n'),
    hasScript: Boolean(postScriptId(post?.checklist)),
    scriptId: postScriptId(post?.checklist) ?? '',
    newScriptTitle: '',
    hasClientComment: parseClientComment(post?.checklist)?.enabled ?? false,
    clientComment: parseClientComment(post?.checklist)?.text ?? '',
    preset: (() => { const p = parsePostPreset(post?.checklist); return p ? presetKey(p) : presetKey(DEFAULT_PRESET); })(),
    hasOptions: parsePostOptions(post?.checklist)?.enabled ?? false,
    optionsChoices: parsePostOptions(post?.checklist)?.choices ?? 1,
    option2MediaUrl: parsePostOptions(post?.checklist)?.option2Media ?? '',
    option2Pages: parsePostOptions(post?.checklist)?.option2Pages ?? 1,
    ...(post ? {} : initialDraft ?? {}),
  });
  const [formError, setFormError] = useState('');
  const [previewOption, setPreviewOption] = useState(1);
  const set = <K extends keyof PostDraft>(key: K, value: PostDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const previewClient = clients.find((c) => c.id === draft.clientId) ?? null;
  const previewColor = previewClient?.color ?? '#11114e';
  const previewLogo = previewClient ? parseClientMeta(previewClient.notes).logoUrl : undefined;
  const previewLogoBg = previewClient ? parseClientMeta(previewClient.notes).logoBg : undefined;
  const draftMedia = resolvePostMedia(draft.mediaUrl, null, draft.pages);
  const effectivePages = draftMedia.kind === 'none' || draftMedia.kind === 'invalid'
    ? clampPages(draft.pages)
    : draftMedia.totalPages;
  function handleMediaUrl(value: string) {
    setDraft((d) => {
      const before = resolvePostMedia(d.mediaUrl, null, d.pages);
      const after = resolvePostMedia(value, null, d.pages);
      let pages = d.pages;
      if (after.kind === 'images' && after.urls.length > 1) pages = after.urls.length;
      else if (before.kind === 'images' && before.urls.length > 1 && after.kind !== 'images') pages = 1;
      else if (after.kind === 'images' && after.urls.length === 1
        && before.kind === 'images' && before.urls.length > 1) pages = 1;
      return { ...d, mediaUrl: value, pages };
    });
  }
  // Qtd. de páginas automática do Canva (22/12, Gabriel): ao colar/
  // trocar o link, detecta o nº de páginas do design e preenche.
  // Ajuste manual depois não é sobrescrito — só um novo link redetecta.
  const initialMediaUrlRef = useRef(draft.mediaUrl);
  const [canvaAutoPages, setCanvaAutoPages] = useState<{ url: string; pages: number } | null>(null);
  useEffect(() => {
    const url = draft.mediaUrl.trim();
    if (!url || url === initialMediaUrlRef.current) return;
    if (resolvePostMedia(url, null, 1).kind !== 'canva') return;
    const timer = setTimeout(() => {
      fetch(`/api/resolve-canva?pages=1&url=${encodeURIComponent(url)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const pages = Number(data?.pages);
          if (!Number.isFinite(pages) || pages < 1) return;
          setCanvaAutoPages({ url, pages });
          setDraft((d) => (d.mediaUrl.trim() === url
            ? { ...d, pages: clampPages(pages) } : d));
        })
        .catch(() => undefined);
    }, 600);
    return () => clearTimeout(timer);
  }, [draft.mediaUrl]);
  const previewScheduled = draft.date
    ? new Date(`${draft.date}T${draft.time || '00:00'}:00`).toISOString() : null;
  const previewDateLabel = draft.date && draft.time
    ? formatDate(previewScheduled)
    : draft.date
      ? `${new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' }).format(new Date(`${draft.date}T12:00:00`)).replace('.', '')} · sem hora`
      : draft.time ? `Sem data · ${draft.time}` : 'Sem data definida';

  return (
    <div className="editor-grid">
      <form className="form" onSubmit={(e) => {
        e.preventDefault();
        if (!draft.clientId) { setFormError('Selecione o cliente do post.'); return; }
        if (!draft.title.trim()) { setFormError('Dê um título ao post.'); return; }
        if (draft.date && !draft.time) { setFormError('Escolha também a hora — ou limpe a data para deixar o post sem agendamento.'); return; }
        if (!draft.date && draft.time) { setFormError('Escolha também a data — ou limpe a hora para deixar o post sem agendamento.'); return; }
        if (draft.hasClientComment && !draft.clientComment.trim()) { setFormError('Escreva o comentário para o cliente — ou volte o seletor para Não.'); return; }
        if (draft.hasOptions && !draft.mediaUrl.trim()) { setFormError('Post com opções de escolha precisa do link da arte — cada página do design vira uma opção.'); return; }
        if (draft.hasOptions && effectivePages < 2 && !draft.option2MediaUrl.trim()) { setFormError('Post com opções de escolha precisa de pelo menos 2 páginas no design — confira a quantidade de páginas/slides acima (cada página é uma opção).'); return; }
        setFormError('');
        onSave({
          ...draft,
          pages: effectivePages,
          checklist: withPostPreset(withPostPages(
            draft.checklist.split('\n').map((item) => item.trim()).filter(Boolean),
            effectivePages,
          ), draft.preset).join('\n'),
        });
      }}>
        <label>Título *<input name="title" required value={draft.title}
          onChange={(e) => set('title', e.target.value)}
          placeholder="Ex.: Carrossel — 5 erros que travam seu alcance" /></label>
        <div className="row">
          <label>Cliente *<SelectControl ariaLabel="Cliente" required panelMinWidth={340} value={draft.clientId}
            onChange={(v) => set('clientId', v)}
            options={[{ value: '', label: 'Selecione' },
              ...clients.map(clientOption)]} /></label>
          <label>Etapa<SelectControl ariaLabel="Etapa" value={draft.status}
            onChange={(v) => set('status', v as PostStatus)}
            options={POST_STATUSES.map((status) => ({ value: status, label: postStatusLabel(status), color: STATUS_COLOR[status] }))} /></label>
        </div>
        <div className="row">
          <label>Redes sociais<MultiSelectControl ariaLabel="Redes sociais do post"
            values={parseNetworks(draft.network)}
            onChange={(values) => set('network', joinNetworks(values))}
            footerHint="Pode marcar várias — o preview alterna entre elas."
            options={NETWORKS.map((n) => ({
              value: n, label: n, icon: networkIcon(n), shortLabel: networkShortLabel(n),
              hint: n === 'Shorts (YouTube)' ? 'Vídeo vertical 9:16'
                : n === 'YouTube' ? 'Player horizontal 16:9' : undefined,
            }))} /></label>
          <label>Formato<SelectControl ariaLabel="Formato" value={draft.format}
            onChange={(v) => set('format', v)}
            options={FORMATS.map((n) => ({ value: n, label: n }))} /></label>
        </div>
        <div className="row">
          <label>Data<DateControl ariaLabel="Data do post" value={draft.date}
            onChange={(v) => setDraft((d) => ({ ...d, date: v, time: v && !d.time ? '09:00' : d.time }))} /></label>
          <label>Hora<TimeControl ariaLabel="Hora do post" value={draft.time}
            onChange={(v) => set('time', v)} /></label>
        </div>
        <label>Legenda / roteiro<textarea name="caption" rows={4} value={draft.caption}
          onChange={(e) => set('caption', e.target.value)}
          placeholder="Texto completo que o cliente vai aprovar…" /></label>
        {/* Stories não tem hashtags nem CTA: os campos recolhem (valores
            digitados ficam guardados e voltam ao trocar de formato). */}
        <div className={`field-collapse${draft.format === 'Stories' ? ' closed' : ''}`}
          aria-hidden={draft.format === 'Stories'}>
          <div className="field-collapse-inner">
            <div className="row">
              <label>Hashtags<input name="hashtags" value={draft.hashtags}
                tabIndex={draft.format === 'Stories' ? -1 : undefined}
                onChange={(e) => set('hashtags', e.target.value)}
                placeholder="#marketing #conteudo" /></label>
              <label>CTA<input name="cta" value={draft.cta}
                tabIndex={draft.format === 'Stories' ? -1 : undefined}
                onChange={(e) => set('cta', e.target.value)}
                placeholder="Ex.: Chame no WhatsApp" /></label>
            </div>
          </div>
        </div>
        <div className="form" style={{ gap: 8 }}>
          <div className="media-row">
            <label>Arte / vídeo (Canva, CapCut ou URL direta)
              <textarea name="mediaUrl" rows={2} value={draft.mediaUrl}
                onChange={(e) => handleMediaUrl(e.target.value)}
                placeholder={'Link do Canva, link do CapCut (vídeo) ou URLs de imagem — várias separadas por vírgula ou linha'} />
            </label>
            <label>Qtd. de páginas/slides
              <PagesStepper value={effectivePages}
                onChange={(pages) => set('pages', pages)} />
            </label>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            {draftMedia.kind === 'capcut'
              ? 'Link do CapCut reconhecido — o vídeo roda no preview (autoplay mudo em loop, botão de som no canto) e no portal do cliente. Use Compartilhar → Copiar link ou Exportar → Compartilhar como apresentação, com visibilidade para qualquer pessoa com o link.'
              : draftMedia.kind === 'canva'
              ? `Link do Canva reconhecido${draftMedia.canvaNeedsResolve ? ' (link curto canva.link)' : ''} — o preview usa a incorporação limpa (view?embed) com ${effectivePages} página(s)${canvaAutoPages && canvaAutoPages.url === draft.mediaUrl.trim() ? ` (quantidade detectada automaticamente do Canva${canvaAutoPages.pages > effectivePages ? `; o design tem ${canvaAutoPages.pages}, acima do teto de ${effectivePages} do sistema` : ''} — pode ajustar manualmente ao lado)` : effectivePages <= 1 ? ' — se o design tiver mais páginas, aumente a Qtd. ao lado para mostrar as bolinhas no preview e no portal' : ''}. Ative o compartilhamento ‘Qualquer pessoa com o link’ no Canva para visualizar aqui.`
              : draftMedia.kind === 'images' && draftMedia.urls.length > 1
                ? `${draftMedia.urls.length} imagens detectadas — o carrossel segue essa quantidade.`
                : draftMedia.kind === 'invalid'
                  ? 'Não reconheci esse link. Use um link do Canva, do CapCut, imagem/vídeo direto (.jpg, .png, .webp, .mp4) ou várias URLs separadas por vírgula/linha.'
                  : 'Feed e Carrossel em 1080×1440 (3:4); Reels/Stories em 9:16. Sem arte, o preview mostra o cartão simulado.'}
          </p>
          {(draft.format === 'Post' || draft.format === 'Carrossel' || draft.format === 'Mini-carrossel') ? (
            <label>Dimensionamento (preset interno)
              <SelectControl ariaLabel="Preset de dimensionamento" value={draft.preset}
                onChange={(v) => set('preset', v)}
                options={[...BUILTIN_PRESETS, ...presets].map((p) => ({
                  value: presetKey(p), label: presetLabel(p),
                  hint: p.id === DEFAULT_PRESET.id ? 'Padrão' : undefined,
                }))} />
              <small className="muted">Interno: não aparece para o cliente. Novos presets em Configurações.</small>
            </label>
          ) : null}
          <ImageUpload folder="posts" disabled={busy}
            onUploaded={(url) => setDraft((d) => ({ ...d, mediaUrl: url, pages: 1 }))} />
          {draft.mediaUrl ? (
            <button type="button" className="link-action violet" style={{ justifySelf: 'start' }}
              onClick={() => setDraft((d) => ({ ...d, mediaUrl: '', pages: 1 }))}>
              Remover arte
            </button>
          ) : null}
        </div>
        <div className="form script-post-field" style={{ gap: 8 }}>
          <span className="field-label">Post com opções de escolha?</span>
          <div className="script-toggle" role="radiogroup" aria-label="Post com opções de escolha?">
            <button type="button" role="radio" aria-checked={!draft.hasOptions}
              className={!draft.hasOptions ? 'active' : ''}
              onClick={() => { set('hasOptions', false); setPreviewOption(1); }}>Não</button>
            <button type="button" role="radio" aria-checked={draft.hasOptions}
              className={draft.hasOptions ? 'active' : ''}
              onClick={() => set('hasOptions', true)}>Sim</button>
          </div>
          {draft.hasOptions ? (<>
            <span className="field-label">Quantas escolhas o cliente faz?</span>
            <div className="script-toggle" role="radiogroup" aria-label="Quantas escolhas o cliente faz?">
              <button type="button" role="radio" aria-checked={draft.optionsChoices === 1}
                className={draft.optionsChoices === 1 ? 'active' : ''}
                onClick={() => set('optionsChoices', 1)}>1 escolha</button>
              <button type="button" role="radio" aria-checked={draft.optionsChoices === 2}
                className={draft.optionsChoices === 2 ? 'active' : ''}
                onClick={() => set('optionsChoices', 2)}>2 escolhas</button>
            </div>
            <p className="muted small" style={{ margin: 0 }}>
              Um link só: <strong>cada página do design vira uma opção</strong> enumerada
              automaticamente{effectivePages >= 2
                ? <> — este design tem <strong>{effectivePages} páginas</strong>, então serão
                  as <strong>Opções 1 a {effectivePages}</strong></>
                : <> — ajuste a <strong>quantidade de páginas/slides</strong> acima
                  (mínimo 2)</>}.
              {draft.optionsChoices === 2
                ? <>No portal o cliente escolhe <strong>duas opções diferentes</strong>:
                  a <strong>principal</strong> (feed) e a <strong>secundária</strong>
                  (grupos internos), e aprova com as duas.</>
                : <>No portal o cliente alterna entre elas, escolhe a vencedora e aprova,
                  ou pede ajuste normalmente.</>} A legenda é a mesma pra todas.
            </p>
          </>) : null}
        </div>
        {isScriptFormat(draft.format) ? (
          <div className="form script-post-field" style={{ gap: 8 }}>
            <span className="field-label">Possui Roteiro?</span>
            <div className="script-toggle" role="radiogroup" aria-label="Possui roteiro?">
              <button type="button" role="radio" aria-checked={!draft.hasScript}
                className={!draft.hasScript ? 'active' : ''}
                onClick={() => set('hasScript', false)}>Não</button>
              <button type="button" role="radio" aria-checked={draft.hasScript}
                className={draft.hasScript ? 'active' : ''}
                onClick={() => set('hasScript', true)}>Sim</button>
            </div>
            {draft.hasScript ? (<>
              <label>Roteiro associado<SelectControl ariaLabel="Roteiro associado"
                value={draft.scriptId}
                onChange={(v) => setDraft((d) => ({ ...d, scriptId: v }))}
                options={[{ value: '', label: 'Criar um roteiro novo…' },
                  ...scripts.filter((sc) => sc.clientId === draft.clientId)
                    .map((sc) => ({ value: sc.id ?? '', label: sc.title, hint: sc.format }))]} /></label>
              {!draft.scriptId ? (
                <label>Título do novo roteiro<input value={draft.newScriptTitle}
                  onChange={(e) => set('newScriptTitle', e.target.value)}
                  placeholder={draft.title.trim() ? `Roteiro — ${draft.title.trim()}` : 'Ex.: Roteiro do Reels de lançamento'} /></label>
              ) : null}
              <p className="muted small" style={{ margin: 0 }}>
                O roteiro fica na seção Roteiros, associado a este post — e o cliente
                lê no portal como “Roteiro Associado” (se a Visualização do Cliente permitir).
              </p>
            </>) : null}
          </div>
        ) : null}
        <div className="form script-post-field" style={{ gap: 8 }}>
          <span className="field-label">Comentário para o cliente?</span>
          <div className="script-toggle" role="radiogroup" aria-label="Comentário para o cliente?">
            <button type="button" role="radio" aria-checked={!draft.hasClientComment}
              className={!draft.hasClientComment ? 'active' : ''}
              onClick={() => set('hasClientComment', false)}>Não</button>
            <button type="button" role="radio" aria-checked={draft.hasClientComment}
              className={draft.hasClientComment ? 'active' : ''}
              onClick={() => set('hasClientComment', true)}>Sim</button>
          </div>
          {draft.hasClientComment ? (<>
            <label>Comentário acerca deste conteúdo<textarea name="clientComment" rows={3}
              value={draft.clientComment}
              onChange={(e) => set('clientComment', e.target.value)}
              placeholder="Ex.: a ideia aqui é reforçar a promoção de sábado — qualquer dúvida, é só pedir ajuste." /></label>
            <p className="muted small" style={{ margin: 0 }}>
              Aparece no portal do cliente como “Comentário”, no card
              deste conteúdo (se a Visualização do Cliente permitir). Não é a
              legenda: é um recado seu sobre a peça.
            </p>
          </>) : draft.clientComment.trim() ? (
            <p className="muted small" style={{ margin: 0 }}>
              O comentário escrito fica guardado e não aparece no portal
              enquanto estiver no Não.
            </p>
          ) : null}
        </div>
        <label>Checklist de produção (um item por linha)
          <textarea name="checklist" rows={3} value={draft.checklist}
            onChange={(e) => set('checklist', e.target.value)}
            placeholder={'Arte revisada\nLegenda revisada\nLink testado'} /></label>
        {formError ? <p className="error" role="alert">{formError}</p> : null}
        <div className="modal-actions">
          {post && onDelete ? (
            <button type="button" className="button danger" onClick={onDelete}>Excluir</button>
          ) : null}
          <span className="spacer" />
          <button type="button" className="button ghost" onClick={onClose}>Cancelar</button>
          <button className="button" disabled={busy}>{busy ? 'Salvando…' : post ? 'Salvar post' : 'Criar post'}</button>
        </div>
      </form>
      <div className="editor-preview">
        <p className="eyebrow">Preview ao vivo</p>
        {draft.hasOptions && effectivePages >= 2 ? (
          <div className="script-toggle options-preview-toggle" role="radiogroup" aria-label="Ver opção no preview"
            style={{ marginBottom: 10 }}>
            {Array.from({ length: effectivePages }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={previewOption === n}
                className={previewOption === n ? 'active' : ''}
                onClick={() => setPreviewOption(n)}>Opção {n}</button>
            ))}
          </div>
        ) : null}
        <PostPreview
          post={{
            id: post?.id ?? 'novo', owner_id: post?.owner_id ?? '', client_id: draft.clientId,
            title: draft.title.trim() || 'Título do novo post',
            network: draft.network, format: draft.format, status: draft.status,
            scheduled_at: previewScheduled,
            caption: draft.caption.trim() || (draft.format === 'Stories'
              ? 'O texto do roteiro do Stories aparece aqui.'
              : 'A legenda que o cliente vai aprovar aparece aqui.'),
            hashtags: draft.format === 'Stories' ? '' : draft.hashtags.trim() || '#socialmedia',
            cta: draft.format === 'Stories' ? '' : draft.cta.trim() || 'Chame no WhatsApp',
            media_url: draft.mediaUrl.trim() || null,
            checklist: withPostPreset(withPostPages(
              draft.checklist.split('\n').map((item) => item.trim()).filter(Boolean),
              effectivePages,
            ), draft.preset),
            created_at: post?.created_at ?? '', updated_at: post?.updated_at ?? '',
          }}
          variant="editor"
          pagesOverride={effectivePages}
          pageOverride={draft.hasOptions && effectivePages >= 2 ? Math.min(previewOption, effectivePages) : undefined}
          onPageChange={draft.hasOptions ? setPreviewOption : undefined}
          dateLabel={previewDateLabel}
          clientName={previewClient?.name ?? 'Cliente'}
          handle={previewClient?.handle}
          color={previewColor}
          avatarUrl={previewLogo} avatarBg={previewLogoBg} />
        <p className="muted small" style={{ textAlign: 'center', margin: 0 }}>
          Atualiza conforme você digita — sem precisar salvar.
        </p>
      </div>
    </div>
  );
}

interface CleanupRecord { at: string; summary?: CleanupSummary; error?: string }
const CLEANUP_AUTO_KEY = 'ecossistema-cleanup-last-auto-v1';
const CLEANUP_MANUAL_KEY = 'ecossistema-cleanup-last-manual-v1';
function readCleanupRecord(key: string): CleanupRecord | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CleanupRecord;
    return parsed && typeof parsed.at === 'string' ? parsed : null;
  } catch { return null; }
}
function cleanupRecordText(record: CleanupRecord | null): string {
  if (!record) return 'Ainda não executada neste navegador.';
  const when = formatDate(record.at);
  if (record.error) return `${when} · falhou sem travar o painel (${record.error})`;
  const s = record.summary;
  if (!s) return when;
  return `${when} · ${s.filesRemoved} arquivo(s), ${s.tokensRemoved} link(s)`
    + (s.bytesFreed ? `, ${formatBytes(s.bytesFreed)} liberados` : '');
}


function AssetEditor({ asset, clients, focusClient, busy, onClose, onSave }: {
  asset?: Asset; clients: Client[]; focusClient: Client | null; busy: boolean;
  onClose: () => void;
  onSave: (values: { clientId: string; kind: string; title: string; content: string; url: string }) => void;
}) {
  const [clientId, setClientId] = useState(asset?.client_id ?? focusClient?.id ?? clients[0]?.id ?? '');
  const [kind, setKind] = useState(asset?.kind ?? 'Prompt de IA');
  const [title, setTitle] = useState(asset?.title ?? '');
  const [content, setContent] = useState(asset?.content ?? '');
  const [url, setUrl] = useState(asset?.url ?? '');
  const [formError, setFormError] = useState('');
  return (
    <form className="form" onSubmit={(e) => {
      e.preventDefault();
      if (!clientId) { setFormError('Selecione o cliente do ativo.'); return; }
      if (!title.trim()) { setFormError('Dê um título ao ativo.'); return; }
      setFormError('');
      onSave({ clientId, kind, title: title.trim(), content: content.trim(), url: url.trim() });
    }}>
      <div className="row">
        <label>Cliente *<SelectControl ariaLabel="Cliente" required panelMinWidth={340} value={clientId}
          onChange={setClientId}
          options={[{ value: '', label: 'Selecione' },
            ...clients.map(clientOption)]} /></label>
        <label>Tipo<SelectControl ariaLabel="Tipo de ativo" value={kind} onChange={setKind}
          options={['Prompt de IA', 'Brandbook', 'Logo', 'Referência', 'Arte', 'Documento'].map((k) => ({ value: k, label: k }))} /></label>
      </div>
      <label>Título *<input value={title} required onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Conteúdo / prompt<textarea rows={6} value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Cole o prompt, as regras da marca, o texto de referência…" /></label>
      <div className="form" style={{ gap: 8 }}>
        <label>URL do arquivo
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder="https://… ou envie a imagem abaixo" />
        </label>
        <ImageUpload folder="assets" disabled={busy} onUploaded={setUrl} />
      </div>
      {formError ? <p className="error" role="alert">{formError}</p> : null}
      <div className="modal-actions">
        <span className="spacer" />
        <button type="button" className="button ghost" onClick={onClose}>Cancelar</button>
        <button className="button" disabled={busy}>{busy ? 'Salvando…' : 'Salvar no cofre'}</button>
      </div>
    </form>
  );
}


/* Dia de Captação: cliente, dia, hora (opcional), local, pauta (vai pro
   portal), observações internas (nunca vão) e status. Roteiros/posts do
   cliente podem ser associados aqui, sem inflar o formulário. */
function CaptureEditor({ capture, initialDate, prefill, clients, focusClient, scripts, posts, busy, onClose, onDelete, onSave }: {
  capture?: Capture; initialDate?: string; prefill?: Partial<Capture>;
  clients: Client[]; focusClient: Client | null;
  scripts: VideoScript[]; posts: Post[]; busy: boolean;
  onClose: () => void; onDelete?: () => void; onSave: (values: Capture) => void;
}) {
  const [clientId, setClientId] = useState(capture?.clientId ?? prefill?.clientId ?? focusClient?.id ?? clients[0]?.id ?? '');
  const [title, setTitle] = useState(capture?.title ?? prefill?.title ?? 'Dia de captação');
  const [date, setDate] = useState(capture?.date ?? initialDate ?? prefill?.date ?? (prefill ? '' : todayKey()));
  const [startTime, setStartTime] = useState(capture?.startTime ?? '');
  const [endTime, setEndTime] = useState(capture?.endTime ?? '');
  const [location, setLocation] = useState(capture?.location ?? prefill?.location ?? '');
  const [agenda, setAgenda] = useState(capture?.agenda ?? prefill?.agenda ?? '');
  const [notes, setNotes] = useState(capture?.notes ?? prefill?.notes ?? '');
  const [status, setStatus] = useState<CaptureStatus>(capture?.status ?? 'Agendada');
  const [scriptIds, setScriptIds] = useState<string[]>(capture?.scriptIds ?? prefill?.scriptIds ?? []);
  const [postIds, setPostIds] = useState<string[]>(capture?.postIds ?? prefill?.postIds ?? []);
  const [formError, setFormError] = useState('');
  const clientScripts = scripts.filter((sc) => sc.clientId === clientId && sc.id);
  const clientPosts = posts.filter((post) => post.client_id === clientId);
  const toggle = (list: string[], setList: (v: string[]) => void, id: string) =>
    setList(list.includes(id) ? list.filter((v) => v !== id) : [...list, id]);
  const checkRow = (checked: boolean, label: string, hint: string, onClick: () => void) => (
    <button key={label + hint} type="button" role="checkbox" aria-checked={checked}
      className={`link-select-row${checked ? ' selected' : ''}`} onClick={onClick}>
      <span className="check-box" aria-hidden="true">
        {checked ? <Icon name="check" size={15} /> : null}
      </span>
      <span className="grow"><strong>{label}</strong>{hint ? <small>{hint}</small> : null}</span>
    </button>
  );
  return (
    <form className="form" onSubmit={(e) => {
      e.preventDefault();
      if (!clientId) { setFormError('Selecione o cliente da captação.'); return; }
      if (!date) { setFormError('Escolha o dia da captação.'); return; }
      if (startTime && endTime && endTime <= startTime) {
        setFormError('A hora de término precisa ser depois da de início.'); return;
      }
      setFormError('');
      onSave({
        id: capture?.id, clientId, title: title.trim() || 'Dia de captação', date,
        startTime, endTime, location: location.trim(), agenda: agenda.trim(),
        notes: notes.trim(), status,
        scriptIds: scriptIds.filter((id) => clientScripts.some((sc) => sc.id === id)),
        postIds: postIds.filter((id) => clientPosts.some((post) => post.id === id)),
      });
    }}>
      <div className="row">
        <label>Cliente *<SelectControl ariaLabel="Cliente" required panelMinWidth={340} value={clientId}
          onChange={(value) => { setClientId(value); setScriptIds([]); setPostIds([]); }}
          options={[{ value: '', label: 'Selecione' }, ...clients.map(clientOption)]} /></label>
        <label>Status<SelectControl ariaLabel="Status da captação" value={status}
          onChange={(value) => setStatus(value as CaptureStatus)}
          options={CAPTURE_STATUSES.map((st) => ({
            value: st, label: st, color: CAPTURE_STATUS_COLOR[st],
          }))} /></label>
      </div>
      <label>Título<input value={title} onChange={(e) => setTitle(e.target.value)}
        placeholder="Dia de captação" /></label>
      <div className="row">
        <label>Dia *<DateControl ariaLabel="Dia da captação" value={date} onChange={setDate} /></label>
        <label>Início (opcional)<TimeControl ariaLabel="Hora de início" value={startTime}
          onChange={setStartTime} /></label>
        <label>Término (opcional)<TimeControl ariaLabel="Hora de término" value={endTime}
          onChange={setEndTime} /></label>
      </div>
      <label>Local<input value={location} onChange={(e) => setLocation(e.target.value)}
        placeholder="Ex.: loja do centro, estúdio, endereço…" /></label>
      <label>Pauta — o que será captado
        <textarea rows={3} value={agenda} onChange={(e) => setAgenda(e.target.value)}
          placeholder="Ex.: bastidores da produção, depoimento do cliente, fotos dos produtos novos…" />
        <small className="muted">A pauta aparece pro cliente no portal (se a Visualização do Cliente permitir).</small>
      </label>
      <label>Observações internas
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="Equipamento, quem vai, o que levar… (só você vê)" />
      </label>
      {clientScripts.length ? (
        <div className="form" style={{ gap: 8 }}>
          <strong style={{ fontSize: 13 }}>Roteiros desta captação (opcional)</strong>
          <div className="link-select-list" style={{ maxHeight: 180 }}>
            {clientScripts.map((sc) => checkRow(
              scriptIds.includes(sc.id as string), sc.title, sc.format,
              () => toggle(scriptIds, setScriptIds, sc.id as string)))}
          </div>
        </div>
      ) : null}
      {clientPosts.length ? (
        <div className="form" style={{ gap: 8 }}>
          <strong style={{ fontSize: 13 }}>Posts que nascem desta captação (opcional)</strong>
          <div className="link-select-list" style={{ maxHeight: 180 }}>
            {clientPosts.map((post) => checkRow(
              postIds.includes(post.id), post.title,
              `${post.format} · ${postStatusLabel(post.status)}`,
              () => toggle(postIds, setPostIds, post.id)))}
          </div>
        </div>
      ) : null}
      {formError ? <p className="error" role="alert">{formError}</p> : null}
      <div className="modal-actions">
        {onDelete ? (
          <button type="button" className="button danger" onClick={onDelete}>
            <Icon name="trash" size={15} /> Excluir captação</button>
        ) : null}
        <span className="spacer" />
        <button type="button" className="button ghost" onClick={onClose}>Cancelar</button>
        <button className="button" disabled={busy}>
          <Icon name="camera" size={16} /> {busy ? 'Salvando…' : capture ? 'Salvar captação' : 'Agendar captação'}
        </button>
      </div>
    </form>
  );
}

const EMPTY_DATA: WorkspaceData = { clients: [], posts: [], assets: [], metrics: [], automations: [], comments: [], activity: [] };

export default function GestorPage() {
  const [ready, setReady] = useState(false);
  const [logged, setLogged] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [ownerIdState, setOwnerIdState] = useState('');
  const [data, setData] = useState<WorkspaceData>(EMPTY_DATA);
  const [links, setLinks] = useState<Array<Record<string, unknown>>>([]);
  const [view, setView] = useState<View>('dashboard');
  const [planMode, setPlanMode] = useState<PlanMode>('calendario');
  const [calMode, setCalMode] = useState<'mensal' | 'semanal'>('mensal');
  const [focusId, setFocusId] = useState<string>('all');
  const [focusOpen, setFocusOpen] = useState(false);
  const [focusSearch, setFocusSearch] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [clientStageFilter, setClientStageFilter] = useState('Todas');
  const [moreOpen, setMoreOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [navOrder, setNavOrder] = useState<View[]>(DEFAULT_NAV_ORDER);
  const [navDrag, setNavDrag] = useState<null | { value: View; x: number; y: number; insert: number }>(null);
  const navListRef = useRef<HTMLElement | null>(null);
  const [mobileNavOrder, setMobileNavOrder] = useState<View[]>(DEFAULT_MOBILE_NAV);
  const [mobileDrag, setMobileDrag] = useState<null | { value: View; x: number; y: number; insert: number }>(null);
  const mobileNavListRef = useRef<HTMLDivElement | null>(null);
  const [dashOrder, setDashOrder] = useState<string[]>(DEFAULT_DASH_ORDER);
  const [dashDrag, setDashDrag] = useState<null | { id: string; x: number; y: number; insert: number }>(null);
  const dashBlocksRef = useRef<HTMLDivElement | null>(null);
  const [crmHighlight, setCrmHighlight] = useState('');
  const [kanbanHighlight, setKanbanHighlight] = useState('');
  /* Kanban (Gabriel, 28/12): dinâmica de foco — a etapa selecionada e
     a da esquerda e a da direita ficam completas, todas as demais
     recolhidas nas laterais. Se a selecionada for uma extremidade,
     ela e as 2 ao lado dela ficam completas. */
  const [kanbanFocus, setKanbanFocus] = useState<string>('Aguardando Aprovação');
  const kanbanFocusIndex = Math.max(0, POST_STATUSES.indexOf(kanbanFocus as PostStatus));
  const kanbanWindowStart = Math.min(
    Math.max(kanbanFocusIndex - 1, 0), Math.max(POST_STATUSES.length - 3, 0));
  const kanbanExpanded = new Set(
    POST_STATUSES.slice(kanbanWindowStart, kanbanWindowStart + 3) as string[]);
  const [planDayHighlight, setPlanDayHighlight] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  /* Busca global (Gabriel, 29/12): mini pré-visualização agrupada ao
     digitar, clique/teclado leva direto ao local. */
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchIndex, setSearchIndex] = useState(0);
  const [scriptOpenTarget, setScriptOpenTarget] = useState<{ id: string; nonce: number } | null>(null);
  const [docOpenTarget, setDocOpenTarget] = useState<{ id: string; nonce: number } | null>(null);
  const [planningOpenTarget, setPlanningOpenTarget] = useState<{ id: string; itemId?: string; nonce: number } | null>(null);
  const [assetKind, setAssetKind] = useState('Todos');
  const [selectedApprovalId, setSelectedApprovalId] = useState('');
  const [approvalHighlight, setApprovalHighlight] = useState('');
  /* Destino de deep link (push) aguardando login/dados: preservado até
     aplicar, pra cair direto no post depois de entrar. */
  const [pendingTarget, setPendingTarget] = useState('');
  /* Dia destrinchado no banner do calendário: null = hoje (vigente). */
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  /* Subseção interna de Contratos e Orçamentos. */
  const [docKind, setDocKind] = useState<DocKind>('contrato');
  const [clientTab, setClientTab] = useState<'cadastro' | 'contas' | 'senhas' | 'crm' | 'onboarding'>('cadastro');
  /* Submenus de Configurações (Gabriel, 29/12): cada configuração
     correlata na sua subárea, mesmo segmented de Clientes. */
  const [configTab, setConfigTab] = useState<'geral' | 'cliente' | 'textos' | 'conteudo' | 'aparelhos' | 'automacoes' | 'espaco'>('geral');
  const [postagensFilter, setPostagensFilter] = useState<'Todos' | 'Aprovado' | 'Agendado' | 'Publicado'>('Todos');
  const [postagensSearch, setPostagensSearch] = useState('');
  /* Postagens Kanban × Geral (Gabriel, 30/12): Kanban é a vista
     principal (Aprovado/Agendado/Publicado/Revisão), botão discreto
     abre a visualização geral de hoje; preferência lembrada. */
  const [postagensMode, setPostagensMode] = useState<'kanban' | 'geral'>('kanban');
  const [postagensKanbanFocus, setPostagensKanbanFocus] = useState<string>('Aprovado');
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('eco-postagens-mode');
      if (saved === 'geral' || saved === 'kanban') setPostagensMode(saved);
    } catch { /* preferência é opcional */ }
  }, []);
  function changePostagensMode(mode: 'kanban' | 'geral') {
    setPostagensMode(mode);
    try { window.localStorage.setItem('eco-postagens-mode', mode); } catch { /* idem */ }
  }
  const [linksSearch, setLinksSearch] = useState('');
  const [monthCursor, setMonthCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [dragOver, setDragOver] = useState('');
  const [landedId, setLandedId] = useState('');
  const landedTimer = useRef(0);
  const bottomNavRef = useRef<HTMLElement | null>(null);
  const [dragGhost, setDragGhost] = useState<null | { label: string; sub: string; x: number; y: number; width: number }>(null);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const [deleteClientTarget, setDeleteClientTarget] = useState<Client | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [cleanupAnalysis, setCleanupAnalysis] = useState<CleanupAnalysis | null>(null);
  const [cleanupChecking, setCleanupChecking] = useState(false);
  const [portalClientId, setPortalClientId] = useState('');
  const [portalViewWarning, setPortalViewWarning] = useState('');
  const [cleanupPreviewOpen, setCleanupPreviewOpen] = useState(false);
  const [cleanupSummary, setCleanupSummary] = useState<CleanupSummary | null>(null);
  const [lastAutoCleanup, setLastAutoCleanup] = useState<CleanupRecord | null>(null);
  const [lastManualCleanup, setLastManualCleanup] = useState<CleanupRecord | null>(null);
  const autoCleanupCheckedRef = useRef(false);
  const activityRef = useRef<Activity[] | null>(null);
  const notifOpenRef = useRef(false);
  notifOpenRef.current = notifOpen;
  const dataRef = useRef<WorkspaceData>(EMPTY_DATA);
  dataRef.current = data;
  const loggedRef = useRef(false);
  loggedRef.current = logged;
  const dragRef = useRef<null | {
    kind: 'post' | 'client'; id: string; label: string; sub: string;
    startX: number; startY: number; x: number; y: number; width: number;
    active: boolean; pointerId: number; timer: number; over: string; scrollTimer: number;
  }>(null);
  const suppressClickRef = useRef(0);
  const dropRef = useRef<(kind: 'post' | 'client', id: string, target: string) => void>(() => {});

  const [clientModal, setClientModal] = useState<null | { client?: Client }>(null);
  const [postModal, setPostModal] = useState<null | {
    post?: Post; date?: string; draft?: Partial<PostDraft>;
    /** Item destrinchado jogado como post: vínculo gravado só ao salvar. */
    planningLink?: { planningId: string; itemId: string };
  }>(null);
  const [assetModal, setAssetModal] = useState<null | { asset?: Asset }>(null);
  const [captureModal, setCaptureModal] = useState<null | { capture?: Capture; date?: string; prefill?: Partial<Capture> }>(null);
  const [metricModal, setMetricModal] = useState<null | { metric?: Metric }>(null);
  const [autoModal, setAutoModal] = useState<null | { automation?: Automation }>(null);
  const [linkModal, setLinkModal] = useState<null | { client: Client; url: string | null; selectedIds: string[]; fresh?: boolean }>(null);
  const [linkSelect, setLinkSelect] = useState<null | { client: Client; selected: string[] }>(null);
  const [linkSelectError, setLinkSelectError] = useState('');
  const [previewPost, setPreviewPost] = useState<Post | null>(null);

  const [dataLoaded, setDataLoaded] = useState(false);
  const load = useCallback(async () => {
    const [workspace, approvalLinks] = await Promise.all([loadWorkspace(), listApprovalLinks()]);
    activityRef.current = workspace.activity;
    setData(workspace); setLinks(approvalLinks as Array<Record<string, unknown>>);
    setDataLoaded(true);
    return workspace;
  }, []);

  useEffect(() => {
    setLastAutoCleanup(readCleanupRecord(CLEANUP_AUTO_KEY));
    setLastManualCleanup(readCleanupRecord(CLEANUP_MANUAL_KEY));
    try {
      const read = JSON.parse(window.localStorage.getItem('ecossistema-notifications-read-v1') ?? '[]');
      if (Array.isArray(read)) setReadNotifIds(read.filter((id) => typeof id === 'string'));
    } catch { /* estado lido ilegível: começa do zero */ }
    try {
      const savedOrder = JSON.parse(window.localStorage.getItem(NAV_ORDER_KEY) ?? '[]');
      if (Array.isArray(savedOrder)) {
        const valid = migrateSavedNavOrder(savedOrder, DEFAULT_NAV_ORDER);
        if (valid.length) {
          const merged = [...valid];
          DEFAULT_NAV_ORDER.forEach((value, index) => {
            if (merged.includes(value)) return;
            const neighbor = [...DEFAULT_NAV_ORDER.slice(0, index)].reverse()
              .find((v) => merged.includes(v));
            merged.splice(neighbor ? merged.indexOf(neighbor) + 1 : merged.length, 0, value);
          });
          setNavOrder(merged);
        }
      }
    } catch { /* ordem salva ilegível: fica a padrão */ }
    try {
      const savedMobile = JSON.parse(window.localStorage.getItem(MOBILE_NAV_KEY) ?? '[]');
      if (Array.isArray(savedMobile) && savedMobile.length) {
        const valid = migrateSavedNavOrder(savedMobile, DEFAULT_MOBILE_NAV);
        const merged = [...valid];
        DEFAULT_MOBILE_NAV.forEach((value, index) => {
          if (merged.includes(value)) return;
          const neighbor = [...DEFAULT_MOBILE_NAV.slice(0, index)].reverse()
            .find((v) => merged.includes(v));
          merged.splice(neighbor ? merged.indexOf(neighbor) + 1 : merged.length, 0, value);
        });
        if (merged.length === DEFAULT_MOBILE_NAV.length) setMobileNavOrder(merged);
      } else {
        /* Nunca mexeu no mobile: mantém o visual de hoje (conjuntos atuais,
           na ordem salva da sidebar, se houver). */
        const savedDesktop = JSON.parse(window.localStorage.getItem(NAV_ORDER_KEY) ?? '[]');
        const base = Array.isArray(savedDesktop) && savedDesktop.length
          ? migrateSavedNavOrder(savedDesktop, DEFAULT_NAV_ORDER)
          : DEFAULT_NAV_ORDER;
        const mainSet = DEFAULT_MOBILE_NAV.slice(0, 4);
        setMobileNavOrder([
          ...base.filter((v) => mainSet.includes(v)),
          ...base.filter((v) => !mainSet.includes(v)),
        ]);
      }
    } catch { /* ordem mobile ilegível: fica a padrão */ }
    try {
      const savedDash = JSON.parse(window.localStorage.getItem(DASH_ORDER_KEY) ?? '[]');
      if (Array.isArray(savedDash)) {
        const valid = savedDash.filter((v): v is string => DEFAULT_DASH_ORDER.includes(v));
        if (valid.length) {
          const merged = [...valid];
          DEFAULT_DASH_ORDER.forEach((value, index) => {
            if (merged.includes(value)) return;
            const neighbor = [...DEFAULT_DASH_ORDER.slice(0, index)].reverse()
              .find((v) => merged.includes(v));
            merged.splice(neighbor ? merged.indexOf(neighbor) + 1 : merged.length, 0, value);
          });
          setDashOrder(merged);
        }
      }
    } catch { /* ordem da Início ilegível: fica a padrão */ }
    const saved = window.localStorage.getItem('ecossistema-theme');
    if (saved === 'dark' || saved === 'light') setTheme(saved);
    else if (window.matchMedia('(prefers-color-scheme: dark)').matches) setTheme('dark');
    (async () => {
      try {
        const user = await currentUser();
        setLogged(Boolean(user)); setUserEmail(user?.email ?? ''); setOwnerIdState(user?.id ?? '');
        if (user) await load();
      } catch (err) { setError(err instanceof Error ? err.message : 'Erro ao carregar.'); }
      finally { setReady(true); }
    })();
  }, [load]);

  // A barra de rolagem da página pertence a html/body: o tema precisa
  // estar no <html>, não só na div.app, senão o dark ganha faixa clara.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    return () => {
      delete document.documentElement.dataset.theme;
      document.documentElement.style.colorScheme = '';
    };
  }, [theme]);

  useEffect(() => {
    if (!message && !error) return;
    const t = window.setTimeout(() => { setMessage(''); setError(''); }, 5200);
    return () => window.clearTimeout(t);
  }, [message, error]);

  // Notificações sem recarregar: polling leve da tabela activity + ao
  // voltar para a aba. Novidade de aprovação sincroniza o workspace
  // (status do post muda) e avisa com toast discreto se o painel estiver fechado.
  useEffect(() => {
    if (!logged) return;
    let cancelled = false;
    let inFlight = false;
    async function poll() {
      if (inFlight) return;
      inFlight = true;
      try {
        const fresh = await loadActivity();
        if (cancelled) return;
        const known = activityRef.current;
        const freshIds = new Set(fresh.map((a) => a.id));
        const changed = !known || known.length !== fresh.length
          || known.some((a) => !freshIds.has(a.id));
        if (!changed) return;
        const knownIds = new Set((known ?? []).map((a) => a.id));
        const news = known
          ? fresh.filter((a) => NOTIFICATION_EVENTS.has(a.event) && !knownIds.has(a.id))
          : [];
        const freshData = await load();
        /* Só marca como conhecido DEPOIS de carregar (30/12): se o
           load falhar, a próxima rodada ainda vê a novidade. */
        activityRef.current = fresh;
        if (news.length && !notifOpenRef.current) {
          const first = news[0];
          const who = freshData.clients.find((c) => c.id === first.client_id)?.name;
          setMessage(news.length > 1
            ? `🔔 ${news.length} novidades de aprovação dos clientes.`
            : first.event === 'post_approved'
              ? `✅ ${who ?? 'Um cliente'} — conteúdo aprovado pelo cliente através do link.`
              : `⚠️ ${who ?? 'Um cliente'} — ajuste solicitado pelo cliente através do link.`);
        }
      } catch { /* polling silencioso: a próxima rodada tenta de novo */ }
      finally { inFlight = false; }
    }
    poll();
    const timer = window.setInterval(poll, 10000);
    const onFocus = () => { poll(); };
    const onVisible = () => { if (document.visibilityState === 'visible') poll(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [logged, load]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey
        && !['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) && !target.isContentEditable) {
        setPostModal({});
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function run(action: () => Promise<string | void>, fallback = 'Pronto!') {
    // Antes de qualquer ação: se este aparelho foi desconectado, nem executa.
    const beat = await managerDeviceHeartbeat();
    if (beat.status === 'revoked') { void handleSessionRevoked(); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await action();
      await load();
      setMessage(typeof result === 'string' && result ? result : fallback);
    } catch (err) { setError(err instanceof Error ? err.message : 'Algo deu errado.'); }
    finally { setBusy(false); }
  }
  const orderedNav = navOrder
    .map((value) => NAV.find(([v]) => v === value))
    .filter((item): item is [View, string, string] => Boolean(item));
  function persistNavOrder(order: View[]) {
    setNavOrder(order);
    try { window.localStorage.setItem(NAV_ORDER_KEY, JSON.stringify(order)); } catch { /* sem storage */ }
  }
  function moveNavItem(value: View, insert: number) {
    const from = navOrder.indexOf(value);
    if (from < 0) return;
    const next = navOrder.filter((v) => v !== value);
    const target = Math.max(0, Math.min(next.length, insert > from ? insert - 1 : insert));
    next.splice(target, 0, value);
    if (next.join() !== navOrder.join()) persistNavOrder(next);
  }
  const mobileNavItems = mobileNavOrder
    .map((value) => NAV.find(([v]) => v === value))
    .filter((item): item is [View, string, string] => Boolean(item));
  function persistMobileNavOrder(order: View[]) {
    setMobileNavOrder(order);
    try { window.localStorage.setItem(MOBILE_NAV_KEY, JSON.stringify(order)); } catch { /* sem storage */ }
  }
  function moveMobileNavItem(value: View, insert: number) {
    const from = mobileNavOrder.indexOf(value);
    if (from < 0) return;
    const next = mobileNavOrder.filter((v) => v !== value);
    const target = Math.max(0, Math.min(next.length, insert > from ? insert - 1 : insert));
    next.splice(target, 0, value);
    if (next.join() !== mobileNavOrder.join()) persistMobileNavOrder(next);
  }
  /* Arrastar na lista de Configurações (mobile): só pela alça, com
     touch-action none nela — a rolagem da página continua livre no resto. */
  function mobileNavGripDown(e: React.PointerEvent<HTMLElement>, value: View) {
    e.preventDefault();
    const insertAt = (y: number) => {
      const rows = mobileNavListRef.current
        ?.querySelectorAll<HTMLElement>('[data-mobile-nav-value]');
      if (!rows?.length) return mobileNavOrder.length;
      for (let i = 0; i < rows.length; i++) {
        const rect = rows[i].getBoundingClientRect();
        if (y < rect.top + rect.height / 2) return i;
      }
      return rows.length;
    };
    let insert = mobileNavOrder.indexOf(value);
    setMobileDrag({ value, x: e.clientX, y: e.clientY, insert });
    const onMove = (ev: PointerEvent) => {
      insert = insertAt(ev.clientY);
      setMobileDrag({ value, x: ev.clientX, y: ev.clientY, insert });
      if (ev.clientY < 90) document.querySelector('.content-scroll')?.scrollBy(0, -14);
      else if (ev.clientY > window.innerHeight - 110) document.querySelector('.content-scroll')?.scrollBy(0, 14);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setMobileDrag(null);
      moveMobileNavItem(value, insert);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }
  function navPointerDown(e: React.PointerEvent<HTMLButtonElement>, value: View) {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    if (e.button !== 0) return;
    const startX = e.clientX; const startY = e.clientY;
    let active = false;
    const insertAt = (y: number) => {
      const buttons = navListRef.current?.querySelectorAll<HTMLButtonElement>('[data-nav-value]');
      if (!buttons?.length) return navOrder.length;
      let index = buttons.length;
      buttons.forEach((btn, i) => {
        const r = btn.getBoundingClientRect();
        if (index === buttons.length && y < r.top + r.height / 2) index = i;
      });
      return index;
    };
    const onMove = (ev: PointerEvent) => {
      if (!active && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 7) return;
      active = true;
      document.body.classList.add('drag-active');
      setNavDrag({ value, x: ev.clientX, y: ev.clientY, insert: insertAt(ev.clientY) });
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('drag-active');
      if (active) {
        suppressClickRef.current = Date.now() + 350;
        moveNavItem(value, insertAt(ev.clientY));
      }
      setNavDrag(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }
  function navKeyDown(e: React.KeyboardEvent, value: View) {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const from = navOrder.indexOf(value);
    moveNavItem(value, e.key === 'ArrowUp' ? from - 1 : from + 2);
  }
  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    /* Troca de tema INSTANTÂNEA, sem transição de cores: animar
       background/color da topbar/botões/busca gerava frame lavado e
       texto duplicado no Safari/iOS. */
    setTheme(next); window.localStorage.setItem('ecossistema-theme', next);
  }
  async function copyText(text: string, ok: string) {
    try { await navigator.clipboard.writeText(text); setMessage(ok); setError(''); }
    catch { setError('Não consegui copiar automaticamente. Selecione o texto e copie manualmente.'); }
  }

  const { clients, posts, assets, metrics, automations, comments, activity } = data;
  const focusClient = focusId === 'all' ? null : clients.find((c) => c.id === focusId) ?? null;
  const activeClients = clients.filter((c) => c.stage === 'Ativo');
  const scopedClients = focusClient ? [focusClient] : clients;
  /* Ordem de exibição estável em toda a visualização de controle:
     publicação, depois primeiro salve (created_at), depois id. Editar e
     salvar de novo não muda a posição de ninguém (regra 22/12). */
  const scopedPosts = useMemo(
    () => sortPosts(posts.filter((p) => focusId === 'all' || p.client_id === focusId)),
    [posts, focusId]);
  /* Linhas reservadas de modelo de documento vivem em automations mas
     não são automações: fora da UI, das contagens e do disparo. */
  const realAutomations = automations.filter((a) => !isTemplateAutomation(a)
    && !isPresetsAutomation(a) && !isMessageTemplatesAutomation(a) && !isVersesAutomation(a));
  const customPresets = parseCustomPresets(automations);
  const messageTemplates = parseMessageTemplates(automations);
  const verseSettings = parseVerseSettings(automations);
  const dailyVerse = verseOfTheDay(verseSettings);
  const docTemplates: Record<DocKind, DocumentTemplate> = {
    contrato: parseTemplate(automations.find((a) => isTemplateAutomation(a)
      && a.name.endsWith('CONTRATO__')), 'contrato'),
    orcamento: parseTemplate(automations.find((a) => isTemplateAutomation(a)
      && a.name.endsWith('ORCAMENTO__')), 'orcamento'),
  };
  const docTemplateIds: Record<DocKind, string | undefined> = {
    contrato: automations.find((a) => isTemplateAutomation(a) && a.name.endsWith('CONTRATO__'))?.id,
    orcamento: automations.find((a) => isTemplateAutomation(a) && a.name.endsWith('ORCAMENTO__'))?.id,
  };
  const allDocuments = assets.map(parseDocument)
    .filter((doc): doc is BusinessDocument => Boolean(doc));
  const scopedDocuments = (kind: DocKind) => allDocuments.filter(
    (doc) => doc.kind === kind && (focusId === 'all' || doc.clientId === focusId));
  /* Contratos/orçamentos e roteiros moram em assets mas não são do Cofre. */
  const scopedAssets = assets.filter((a) => !isDocumentAsset(a) && !isScriptAsset(a)
    && !isCaptureAsset(a) && !isPlanningAsset(a) && !isCredentialAsset(a)
    && !isLinkVaultAsset(a)
    && (focusId === 'all' || a.client_id === focusId));
  /* Cofre do token dos links ativos: só gestor autenticado lê (assets
     com RLS do dono); portal nunca recebe. linkId -> endereço. */
  const linkVaultUrlById = new Map(
    assets.map(parseLinkVault)
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
      .map((entry) => [entry.linkId, buildApprovalUrl(entry.token)]),
  );
  const allCaptures = sortCaptures(assets.map(parseCapture)
    .filter((capture): capture is Capture => Boolean(capture)));
  const scopedCaptures = allCaptures.filter(
    (capture) => focusId === 'all' || capture.clientId === focusId);
  const nextCaptures = upcomingCaptures(scopedCaptures);
  const allScripts = assets.map(parseScript)
    .filter((script): script is VideoScript => Boolean(script));
  const scopedScripts = allScripts.filter(
    (script) => focusId === 'all' || script.clientId === focusId);
  /* Senhas e Acessos: só gestor, fora do Cofre e do portal. */
  const allCredentials = assets.map(parseCredential)
    .filter((credential): credential is Credential => Boolean(credential));
  const scopedCredentials = allCredentials.filter(
    (credential) => focusId === 'all' || credential.clientId === focusId);
  /* Planejamentos destrinchados moram em assets, mas são área interna
     da seção Planejamento — fora do Cofre e fora do portal. */
  const allPlannings = assets.map(parsePlanning)
    .filter((planning): planning is PlanningDoc => Boolean(planning));
  const scopedPlannings = allPlannings.filter(
    (planning) => focusId === 'all' || planning.clientId === focusId);
  const hasBigPlanningSeed = allPlannings
    .some((planning) => planning.seedKey === 'big-merchandising-janeiro-2027');
  const scopedMetrics = metrics.filter((m) => focusId === 'all' || m.client_id === focusId);
  const scopedComments = comments.filter((c) => focusId === 'all' || c.client_id === focusId);
  const clientById = useCallback((id: string) => clients.find((c) => c.id === id), [clients]);
  const pendingPosts = scopedPosts.filter((p) => p.status === 'Aguardando Aprovação');
  const adjustmentPosts = scopedPosts.filter((p) => p.status === 'Em Revisão (Ajuste Solicitado)');
  const approvalQueue = sortPosts([...pendingPosts, ...adjustmentPosts]);
  const selectedApproval = approvalQueue.find((p) => p.id === selectedApprovalId) ?? approvalQueue[0] ?? null;
  const latePosts = scopedPosts.filter(isLate);
  const bottleneck = POST_STATUSES
    .map((s) => ({ status: s, count: scopedPosts.filter((p) => p.status === s && s !== 'Publicado').length }))
    .sort((a, b) => b.count - a.count)[0];

  /* Início: blocos clicáveis + reordenáveis arrastando pela alça.
     A ordem salva vale por navegador; o alerta só existe quando há
     gargalo/atraso/ajuste, então a reordenação trabalha sobre os blocos
     visíveis e preserva a posição dos ocultos. */
  const showDashAlert = latePosts.length > 0 || adjustmentPosts.length > 0
    || Boolean(bottleneck && bottleneck.count >= 3);
  const renderedDash = dashOrder.filter((id) => id !== 'alerta' || showDashAlert);
  function persistDashOrder(order: string[]) {
    setDashOrder(order);
    try { window.localStorage.setItem(DASH_ORDER_KEY, JSON.stringify(order)); } catch { /* sem storage */ }
  }
  function moveDashBlock(id: string, insertRendered: number) {
    const from = renderedDash.indexOf(id);
    const rendered = renderedDash.filter((v) => v !== id);
    const adjusted = insertRendered > from ? insertRendered - 1 : insertRendered;
    const target = Math.max(0, Math.min(rendered.length, adjusted));
    const beforeId = rendered[target];
    const next = dashOrder.filter((v) => v !== id);
    if (beforeId) next.splice(next.indexOf(beforeId), 0, id);
    else if (rendered.length) next.splice(next.indexOf(rendered[rendered.length - 1]) + 1, 0, id);
    else next.push(id);
    if (next.join() !== dashOrder.join()) persistDashOrder(next);
  }
  function dashPointerDown(e: React.PointerEvent<HTMLButtonElement>, id: string) {
    if (e.button !== undefined && e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const startX = e.clientX; const startY = e.clientY;
    let active = false; let lastY = e.clientY;
    const insertAt = (x: number, y: number) => {
      const blocks = [...(dashBlocksRef.current?.querySelectorAll<HTMLElement>('[data-dash-block]') ?? [])]
        .sort((a, b) => renderedDash.indexOf(a.dataset.dashBlock ?? '')
          - renderedDash.indexOf(b.dataset.dashBlock ?? ''));
      if (!blocks.length) return renderedDash.length;
      let index = blocks.length;
      blocks.forEach((block, i) => {
        if (index !== blocks.length) return;
        const r = block.getBoundingClientRect();
        if (y < r.top || (y <= r.bottom && x < r.left + r.width / 2)) index = i;
      });
      return index;
    };
    const scrollTimer = window.setInterval(() => {
      if (!active) return;
      if (lastY < 90) document.querySelector('.content-scroll')?.scrollBy(0, -14);
      else if (lastY > window.innerHeight - 90) document.querySelector('.content-scroll')?.scrollBy(0, 14);
    }, 30);
    const onMove = (ev: PointerEvent) => {
      lastY = ev.clientY;
      if (!active && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
      active = true;
      document.body.classList.add('drag-active');
      setDashDrag({ id, x: ev.clientX, y: ev.clientY, insert: insertAt(ev.clientX, ev.clientY) });
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.clearInterval(scrollTimer);
      document.body.classList.remove('drag-active');
      if (active) {
        suppressClickRef.current = Date.now() + 350;
        moveDashBlock(id, insertAt(ev.clientX, ev.clientY));
      }
      setDashDrag(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }
  function dashKeyDown(e: React.KeyboardEvent, id: string) {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const from = renderedDash.indexOf(id);
    moveDashBlock(id, e.key === 'ArrowUp' ? from - 1 : from + 2);
  }
  function dashBlockProps(id: string, onOpen?: () => void) {
    return {
      id, label: DASH_LABELS[id] ?? id, order: dashOrder.indexOf(id), onOpen,
      dragging: dashDrag?.id === id,
      insertBefore: Boolean(dashDrag && renderedDash[dashDrag.insert] === id),
      insertAfter: Boolean(dashDrag && dashDrag.insert === renderedDash.length
        && renderedDash[renderedDash.length - 1] === id),
      onHandlePointerDown: (e: React.PointerEvent<HTMLButtonElement>) => dashPointerDown(e, id),
      onHandleKeyDown: (e: React.KeyboardEvent) => dashKeyDown(e, id),
    };
  }
  function restoreDashOrder() {
    persistDashOrder(DEFAULT_DASH_ORDER);
    setMessage('Layout padrão da Início restaurado.');
  }
  /* Navegação a partir dos dados da Início, com destaque no destino. */
  function openCrmStage(stage: string) { setCrmHighlight(stage); setClientTab('crm'); setView('crm'); }
  /* CRM/Onboarding moram dentro de Clientes: a subárea troca a view
     interna, mas o menu aceso continua sendo Clientes. */
  function openClientArea(tab: 'cadastro' | 'contas' | 'senhas' | 'crm' | 'onboarding') {
    setClientTab(tab);
    setView(tab === 'crm' ? 'crm' : tab === 'onboarding' ? 'onboarding' : 'clientes');
  }
  /* Preserva o teste de métricas: cliente "Gabriel Teste" criado uma
     vez (se já existir, reusa) pra vincular Página/Instagram de teste. */
  async function createGabrielTeste(): Promise<Client | null> {
    const existing = clients.find((c) => c.name.trim().toLowerCase() === 'gabriel teste');
    if (existing) return existing;
    const saved = await saveClient({
      name: 'Gabriel Teste', handle: '@ferreirasantanagabri', niche: 'Teste de métricas',
      stage: 'Ativo', color: '#6c5cff',
      notes: serializeClientMeta({ onboarding: DEFAULT_ONBOARDING, notesText: 'Cliente de teste das métricas Meta.' }),
    });
    await load();
    return saved;
  }
  function openKanbanStatus(status: string) {
    setKanbanFocus(status);
    setKanbanHighlight(status); setPlanMode('kanban'); setView('planejamento');
  }
  function openPlanDay(iso: string) {
    const d = new Date(`${iso}T12:00:00`);
    setMonthCursor(new Date(d.getFullYear(), d.getMonth(), 1));
    setPlanDayHighlight(iso); setPlanMode('calendario'); setCalMode('mensal');
    setView('planejamento');
  }
  function openApprovalQueue(first?: Post) {
    if (first) { setSelectedApprovalId(first.id); setApprovalHighlight(first.id); }
    setView('aprovacoes');
  }

  type SearchResult = {
    id: string; group: string; icon: string; title: string; sub: string;
    client?: Client; action: () => void;
  };
  const searchNorm = (value: string) => value.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const searchGroups: Array<{ label: string; items: SearchResult[] }> = (() => {
    const q = searchNorm(search.trim());
    if (q.length < 2) return [];
    const hit = (...parts: Array<string | null | undefined>) =>
      searchNorm(parts.filter(Boolean).join(' ')).includes(q);
    const groups = new Map<string, SearchResult[]>();
    const add = (item: SearchResult) => {
      const list = groups.get(item.group) ?? [];
      if (list.length < 5) list.push(item);
      groups.set(item.group, list);
    };
    const goClient = (client: Client) => {
      if (client.stage === 'Ativo') setFocusId(client.id);
      setClientSearch(client.name); openClientArea('cadastro');
    };
    const configEntries: Array<[string, string, string, typeof configTab, string]> = [
      ['Configurações · Geral', 'settings', 'Ordem dos menus, layout da Início, versículo e ícones', 'geral', 'configuracao geral menu inicio versiculo icone tema'],
      ['Configurações · Visualização do Cliente', 'eye', 'O que o cliente vê no portal', 'cliente', 'configuracao visualizacao cliente portal'],
      ['Configurações · Textos padrão', 'message', 'Lembrete, Urgência e Acesso', 'textos', 'configuracao textos lembrete urgencia acesso whatsapp'],
      ['Configurações · Presets de dimensionamento', 'image', 'Tamanhos internos dos posts', 'conteudo', 'configuracao preset dimensionamento tamanho'],
      ['Configurações · Aparelhos e notificações', 'bell', 'Sessões, push e aparelhos', 'aparelhos', 'configuracao aparelhos notificacoes push sessao'],
      ['Configurações · Automações', 'zap', 'Regras Se → Então e histórico', 'automacoes', 'configuracao automacoes regras'],
      ['Configurações · Espaço e limpeza', 'settings', 'Gestão de espaço do Supabase', 'espaco', 'configuracao espaco limpeza supabase backup'],
      ['Insights', 'chart', 'Métricas, audiência e relatórios', 'geral', 'insights metricas relatorios audiencia'],
      ['Links de Aprovação', 'link', 'Links ativos dos clientes', 'geral', 'links aprovacao portal'],
      ['Contas conectadas', 'chart', 'Contas Meta por cliente', 'geral', 'contas conectadas meta instagram facebook'],
      ['Senhas e Acessos', 'lock', 'Acessos por cliente e rede', 'geral', 'senhas acessos login'],
    ];
    configEntries.forEach(([title, icon, sub, tab, keys]) => {
      if (!hit(title, sub, keys)) return;
      add({ id: `cfg-${title}`, group: 'Configurações e áreas', icon, title, sub,
        action: () => {
          if (title === 'Insights') setView('metricas');
          else if (title === 'Links de Aprovação') setView('links');
          else if (title === 'Contas conectadas') openClientArea('contas');
          else if (title === 'Senhas e Acessos') openClientArea('senhas');
          else { setConfigTab(tab); setView('configuracoes'); }
        } });
    });
    clients.forEach((client) => {
      if (hit(client.name, client.handle, client.niche, client.stage)) {
        add({ id: `client-${client.id}`, group: 'Clientes', icon: 'users',
          title: client.name,
          sub: [client.handle, client.niche, client.stage].filter(Boolean).join(' · '),
          client, action: () => goClient(client) });
      }
    });
    sortPosts(posts).forEach((post) => {
      const client = clientById(post.client_id);
      if (!hit(post.title, post.caption, post.hashtags, post.format, post.network,
        postStatusLabel(post.status), client?.name)) return;
      const group = post.status === 'Ideia' ? 'Ideias'
        : post.status === 'Aguardando Aprovação'
          || post.status === 'Em Revisão (Ajuste Solicitado)' ? 'Aprovação' : 'Posts';
      add({ id: `post-${post.id}`, group, icon: group === 'Ideias' ? 'zap' : 'send',
        title: post.title || 'Post sem título',
        sub: [client?.name, post.format, post.network, postStatusLabel(post.status),
          post.scheduled_at ? new Date(post.scheduled_at).toLocaleDateString('pt-BR') : null]
          .filter(Boolean).join(' · '),
        client,
        action: () => {
          if (client) setFocusId(client.id);
          if (group === 'Aprovação') openApprovalQueue(post);
          else setPreviewPost(post);
        } });
    });
    allScripts.forEach((script) => {
      const client = clientById(script.clientId);
      if (!hit(script.title, script.format, client?.name,
        script.sections.map((section) => `${section.title} ${section.body}`).join(' '))) return;
      add({ id: `script-${script.id}`, group: 'Roteiros', icon: 'clapper',
        title: script.title || 'Roteiro sem título',
        sub: [client?.name, script.format].filter(Boolean).join(' · '), client,
        action: () => {
          if (client) setFocusId(client.id);
          setScriptOpenTarget({ id: script.id ?? '', nonce: Date.now() });
          setView('roteiros');
        } });
    });
    allDocuments.forEach((doc) => {
      const client = clientById(doc.clientId);
      if (!hit(doc.title, doc.status, client?.name,
        doc.items.map((item) => item.description).join(' '))) return;
      add({ id: `doc-${doc.id}`, group: 'Contratos e Orçamentos',
        icon: doc.kind === 'contrato' ? 'signature' : 'calculator',
        title: doc.title,
        sub: [client?.name, doc.kind === 'contrato' ? 'Contrato' : 'Orçamento', doc.status]
          .filter(Boolean).join(' · '), client,
        action: () => {
          if (client) setFocusId(client.id);
          setDocKind(doc.kind);
          setDocOpenTarget({ id: doc.id, nonce: Date.now() });
          setView('documentos');
        } });
    });
    allCaptures.forEach((capture) => {
      const client = clientById(capture.clientId);
      if (!hit(capture.title, capture.location, capture.agenda, client?.name)) return;
      add({ id: `capture-${capture.id}`, group: 'Captações', icon: 'camera',
        title: capture.title,
        sub: [client?.name, captureDateLabel(capture.date), capture.location]
          .filter(Boolean).join(' · '), client,
        action: () => {
          if (client) setFocusId(client.id);
          setCaptureModal({ capture });
        } });
    });
    allPlannings.forEach((planning) => {
      const client = clientById(planning.clientId);
      if (hit(planningTitle(planning), planning.theme, planning.monthLabel, client?.name)) {
        add({ id: `planning-${planning.id}`, group: 'Planejamentos', icon: 'calendar',
          title: planningTitle(planning),
          sub: [client?.name, 'Planejamento destrinchado'].filter(Boolean).join(' · '), client,
          action: () => {
            if (client) setFocusId(client.id);
            setPlanningOpenTarget({ id: planning.id ?? '', nonce: Date.now() });
            setPlanMode('destrinchados'); setView('planejamento');
          } });
      }
      planning.items.forEach((item) => {
        if (!hit(item.title, item.code, item.format, item.approach, client?.name)) return;
        add({ id: `planning-item-${planning.id}-${item.id}`, group: 'Planejamentos',
          icon: 'calendar', title: item.title || item.code,
          sub: [client?.name, planningTitle(planning), item.format].filter(Boolean).join(' · '),
          client,
          action: () => {
            if (client) setFocusId(client.id);
            setPlanningOpenTarget({ id: planning.id ?? '', itemId: item.id, nonce: Date.now() });
            setPlanMode('destrinchados'); setView('planejamento');
          } });
      });
    });
    allCredentials.forEach((credential) => {
      const client = clientById(credential.clientId);
      if (!hit(credential.network, credential.label, client?.name)) return;
      add({ id: `credential-${credential.id}`, group: 'Senhas e Acessos', icon: 'lock',
        title: `${credential.label || credential.network} · ${client?.name ?? ''}`.trim(),
        sub: credential.network, client,
        action: () => {
          if (client) setFocusId(client.id);
          openClientArea('senhas');
        } });
    });
    realAutomations.forEach((automation) => {
      if (!hit(automation.name, automation.trigger_event, automation.action)) return;
      add({ id: `automation-${automation.id}`, group: 'Automações', icon: 'zap',
        title: automation.name, sub: automation.enabled ? 'Ativa' : 'Pausada',
        action: () => { setConfigTab('automacoes'); setView('configuracoes'); } });
    });
    const order = ['Configurações e áreas', 'Clientes', 'Aprovação', 'Ideias', 'Posts',
      'Roteiros', 'Contratos e Orçamentos', 'Captações', 'Planejamentos',
      'Senhas e Acessos', 'Automações'];
    return order.filter((label) => groups.has(label))
      .map((label) => ({ label, items: groups.get(label) ?? [] }));
  })();
  const searchResults = searchGroups.flatMap((group) => group.items);
  function chooseSearchResult(item: SearchResult) {
    setSearchOpen(false); setSearch(''); setSearchIndex(0);
    item.action();
  }
  function openActivity(item: Activity) {
    const post = item.post_id ? posts.find((post) => post.id === item.post_id) : undefined;
    if (post && (post.status === 'Aguardando Aprovação'
      || post.status === 'Em Revisão (Ajuste Solicitado)')) {
      if (item.client_id) setFocusId(item.client_id);
      openApprovalQueue(post); return;
    }
    if (post) { setPreviewPost(post); return; }
    if (item.client_id && clientById(item.client_id)) {
      setFocusId(item.client_id); setView('clientes'); return;
    }
    setConfigTab('automacoes'); setView('configuracoes');
  }
  const firstViewRef = useRef(true);
  useEffect(() => {
    if (firstViewRef.current) { firstViewRef.current = false; return; }
    if (crmHighlight || kanbanHighlight || planDayHighlight) return;
    document.querySelector('.content-scroll')?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  useEffect(() => {
    const selector = view === 'crm' && crmHighlight ? `[data-crm-stage="${crmHighlight}"]`
      : view === 'planejamento' && kanbanHighlight ? `[data-kanban-status="${kanbanHighlight}"]`
        : view === 'planejamento' && planDayHighlight ? `[data-cal-day="${planDayHighlight}"]` : '';
    if (!selector) return;
    const t = window.setTimeout(() => {
      document.querySelector(selector)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    const clear = window.setTimeout(() => {
      setCrmHighlight(''); setKanbanHighlight(''); setPlanDayHighlight('');
    }, 3000);
    return () => { window.clearTimeout(t); window.clearTimeout(clear); };
  }, [view, crmHighlight, kanbanHighlight, planDayHighlight]);

  /* Gabriel (2026-12-29): marcar como lidas exclui todas da lista.
     A lista do sino só mostra não lidas; lida some de vez (ids
     persistidos no aparelho), sem apagar post nem decisão. */
  const notifications = visibleNotifications(activity, readNotifIds);
  const unreadNotifications = notifications;
  function clearAppBadge() {
    try {
      const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
      void nav.clearAppBadge?.();
    } catch { /* badge é enfeite */ }
  }
  function persistReadIds(ids: string[]) {
    const capped = [...new Set(ids)].slice(0, 300);
    setReadNotifIds(capped);
    try { window.localStorage.setItem('ecossistema-notifications-read-v1', JSON.stringify(capped)); } catch { /* sem storage */ }
  }
  function markNotificationRead(id: string) {
    if (!readNotifIds.includes(id)) persistReadIds([id, ...readNotifIds]);
  }
  function openNotification(item: Activity) {
    markNotificationRead(item.id);
    clearAppBadge();
    setNotifOpen(false);
    const client = item.client_id ? clientById(item.client_id) : undefined;
    const post = item.post_id ? posts.find((p) => p.id === item.post_id) : undefined;
    if (client) setFocusId(client.id);
    setView('aprovacoes');
    if (post && (post.status === 'Aguardando Aprovação'
      || post.status === 'Em Revisão (Ajuste Solicitado)')) {
      setSelectedApprovalId(post.id);
      setApprovalHighlight(post.id);
    } else if (post) {
      setApprovalHighlight('');
      setPreviewPost(post);
    }
  }
  function notificationText(item: Activity): { title: string; detail: string } {
    const client = item.client_id ? clientById(item.client_id) : undefined;
    const post = item.post_id ? posts.find((p) => p.id === item.post_id) : undefined;
    const who = client?.name ?? 'Um cliente';
    const postTitle = post?.title ?? (item.event === 'post_approved' ? item.detail : null);
    if (item.event === 'post_approved') {
      const winnerLabel = post
        ? choicesLabel(winningChoices(comments.filter((c) => c.post_id === post.id))) : null;
      return {
        title: who,
        detail: postTitle
          ? `${PUSH_BODY_APPROVED} · “${truncateElegant(postTitle, 60)}”${winnerLabel ? ` · ${winnerLabel}` : ''}`
          : PUSH_BODY_APPROVED,
      };
    }
    const comment = stripPinMarker(item.detail);
    return {
      title: who,
      detail: comment
        ? `${PUSH_BODY_ADJUSTMENT} · “${truncateElegant(comment, 90)}”`
        : postTitle
          ? `${PUSH_BODY_ADJUSTMENT} · “${truncateElegant(postTitle, 60)}”`
          : PUSH_BODY_ADJUSTMENT,
    };
  }

  /* Deep link da notificação push: /gestor?view=aprovacoes&post=<id>
     &client=<id> abre a Aprovação com o cliente em foco e o post
     selecionado/visível (preview com destaque; post já aprovado, fora
     da fila, abre no preview mesmo assim). Três cenários:
     1. app fechado (cold start): a URL traz o destino — capturado em
        pendingTarget, aplicado assim que há login (seção na hora) e de
        novo com os dados carregados (foco/post certos), URL limpa;
     2. app aberto em outra seção ou em segundo plano: o service worker
        avisa por postMessage e aqui aplica sem recarregar, buscando os
        dados frescos (status pode ter mudado com a decisão do cliente)
        e reaplicando — WindowClient.navigate() no iOS não navegava e o
        gestor ficava na seção anterior (ex.: Configurações);
     3. sem login: o destino fica preservado e o botão Entrar leva a
        /login?next=<destino>; após entrar, cai direto no post. */
  function applyPushTarget(search: string, source?: WorkspaceData) {
    const query = search.includes('?') ? search.slice(search.indexOf('?') + 1) : search;
    const params = new URLSearchParams(query);
    const validViews: View[] = ['dashboard', 'clientes', 'crm', 'onboarding', 'planejamento',
      'aprovacoes', 'postagens', 'links', 'roteiros', 'metricas', 'documentos', 'configuracoes'];
    /* Link antigo de Automações cai em Configurações, onde ela mora agora;
       Cofre Criativo saiu da interface por enquanto: cai no Início. */
    /* Rotas antigas de Contratos/Orçamentos caem na subseção certa do
       menu unificado; view=documentos&doc=orcamento também. */
    const rawView = params.get('view');
    if (rawView === 'senhas') setClientTab('senhas');
    if (rawView === 'contas' || params.has('meta_connected') || params.has('meta_error')) setClientTab('contas');
    if (rawView === 'crm') setClientTab('crm');
    if (rawView === 'onboarding') setClientTab('onboarding');
    const rawConfig = params.get('config');
    if (rawView === 'automacoes' || rawConfig === 'automacoes') setConfigTab('automacoes');
    else if (rawConfig === 'cliente' || rawConfig === 'visualizacao') setConfigTab('cliente');
    else if (rawConfig === 'textos') setConfigTab('textos');
    else if (rawConfig === 'conteudo' || rawConfig === 'presets') setConfigTab('conteudo');
    else if (rawConfig === 'aparelhos' || rawConfig === 'push') setConfigTab('aparelhos');
    else if (rawConfig === 'espaco') setConfigTab('espaco');
    else if (rawConfig === 'geral' || rawConfig === 'versiculo' || rawConfig === 'icones') setConfigTab('geral');
    if (rawView === 'contratos') setDocKind('contrato');
    else if (rawView === 'orcamentos' || params.get('doc') === 'orcamento') setDocKind('orcamento');
    else if (params.get('doc') === 'contrato') setDocKind('contrato');
    const targetView = rawView === 'automacoes'
      ? 'configuracoes'
      : rawView === 'cofre' ? 'dashboard'
        : rawView === 'contratos' || rawView === 'orcamentos' ? 'documentos'
          : rawView === 'senhas' || rawView === 'contas' ? 'clientes' : rawView;
    const clientId = params.get('client');
    const postId = params.get('post');
    const nextView = validViews.includes(targetView as View)
      ? targetView as View
      : (postId || clientId ? 'aprovacoes' : null);
    if (!nextView) return;
    clearAppBadge();
    const workspace = source ?? dataRef.current;
    const post = postId ? workspace.posts.find((item) => item.id === postId) : undefined;
    const client = clientId
      ? workspace.clients.find((item) => item.id === clientId)
      : post ? workspace.clients.find((item) => item.id === post.client_id) : undefined;
    // Fecha painéis/modais que esconderiam o destino.
    setNotifOpen(false); setMoreOpen(false); setFocusOpen(false);
    setManualOpen(false); setPostModal(null); setClientModal(null);
    setAssetModal(null); setCaptureModal(null); setMetricModal(null); setAutoModal(null);
    setLinkModal(null); setLinkSelect(null); setPreviewPost(null);
    if (client) setFocusId(client.id);
    else if (clientId && source) setFocusId('all');
    setView(nextView);
    if (post && (post.status === 'Aguardando Aprovação'
      || post.status === 'Em Revisão (Ajuste Solicitado)')) {
      setSelectedApprovalId(post.id);
      setApprovalHighlight(post.id);
    } else if (post) {
      // Já aprovado (ou outra etapa): fora da fila, mas o preview abre.
      setSelectedApprovalId('');
      setApprovalHighlight('');
      setPreviewPost(post);
    } else if (postId && source) {
      setApprovalHighlight('');
      setMessage('O post dessa notificação não está mais disponível.');
    }
  }
  const applyPushTargetRef = useRef(applyPushTarget);
  applyPushTargetRef.current = applyPushTarget;

  // Cold start: captura o destino da URL uma vez.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') || params.get('post') || params.get('client')) {
      setPendingTarget(window.location.search);
    }
  }, []);

  // Aplica o destino pendente: seção assim que há login, foco/post
  // quando os dados chegam; só então limpa URL e pendência.
  useEffect(() => {
    if (!pendingTarget || !ready || !logged) return;
    applyPushTargetRef.current(pendingTarget, dataLoaded ? dataRef.current : undefined);
    if (dataLoaded) {
      setPendingTarget('');
      window.history.replaceState(null, '', '/gestor');
    }
  }, [pendingTarget, ready, logged, dataLoaded]);

  // App aberto/segundo plano: o SW avisa o destino por postMessage.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type === 'ecossistema-push-received') {
        // Push chegou com o app aberto: sino/status/vencedora na hora.
        if (loggedRef.current) load().catch(() => undefined);
        return;
      }
      if (!data || data.type !== 'ecossistema-push-open') return;
      try { event.ports?.[0]?.postMessage({ type: 'ecossistema-push-open-ack' }); }
      catch { /* sem porta, aplica do mesmo jeito */ }
      const target = typeof data.url === 'string' && data.url.startsWith('/')
        && !data.url.startsWith('//') ? data.url : '/gestor?view=aprovacoes';
      const search = target.includes('?')
        ? target.slice(target.indexOf('?')) : '?view=aprovacoes';
      if (!loggedRef.current) { setPendingTarget(search); return; }
      // Na hora, com o que já está na tela; depois com dados frescos.
      applyPushTargetRef.current(search);
      load()
        .then((workspace) => applyPushTargetRef.current(search, workspace))
        .catch(() => undefined);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [load]);

  // Post do deep link visível: rola até o preview selecionado (no
  // celular ele fica depois da fila) e mantém o destaque por instantes.
  useEffect(() => {
    if (view !== 'aprovacoes' || !approvalHighlight) return undefined;
    const scrollTimer = window.setTimeout(() => {
      const el = document.querySelector('[data-approval-preview]')
        ?? document.querySelector(
          `[data-approval-post="${approvalHighlight.replace(/"/g, '')}"]`);
      el?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto' : 'smooth',
        block: 'center',
      });
    }, 180);
    const clearTimer = window.setTimeout(() => setApprovalHighlight(''), 4500);
    return () => { window.clearTimeout(scrollTimer); window.clearTimeout(clearTimer); };
  }, [view, approvalHighlight, selectedApprovalId]);

  /* Push: sincronização silenciosa da assinatura deste aparelho ao abrir
     o painel (nunca pede permissão) + quando o service worker avisa que
     o navegador trocou o endpoint. Sem SQL rodado, falha em silêncio e o
     estado aparece explicado em Configurações → Notificações push. */
  /* Aparelhos com acesso: heartbeat deste navegador a cada 20s + ao focar
     a aba. Se o gestor desconectou este aparelho em Configurações, o
     heartbeat volta 'revoked' e aqui a sessão cai pra tela de login com
     aviso — desconectar é de verdade, não só parar o push. Sem o SQL de
     aparelhos, o heartbeat degrada em silêncio e nada muda. */
  const sessionRevokedRef = useRef(false);
  const handleSessionRevoked = useCallback(async () => {
    if (sessionRevokedRef.current) return;
    sessionRevokedRef.current = true;
    try { await signOut(); } catch { /* sessão local cai de qualquer jeito */ }
    setLogged(false);
    setOwnerIdState('');
    setError('Este aparelho foi desconectado em Configurações → Aparelhos e '
      + 'notificações. Entre de novo com e-mail e senha para voltar.');
  }, []);
  useEffect(() => {
    if (!logged || !ownerIdState) return undefined;
    let cancelled = false;
    async function beat() {
      const result = await managerDeviceHeartbeat();
      if (!cancelled && result.status === 'revoked') void handleSessionRevoked();
    }
    void beat();
    const timer = window.setInterval(beat, 20000);
    const onFocus = () => { void beat(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [logged, ownerIdState, handleSessionRevoked]);

  useEffect(() => {
    if (!logged || !ownerIdState) return;
    void syncPushSubscriptionSilently(ownerIdState);
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string })?.type === 'ecossistema-push-resubscribed') {
        void syncPushSubscriptionSilently(ownerIdState);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [logged, ownerIdState]);

  /* Gestão de espaço: análise do que pode limpar + limpeza manual com
     prévia/confirmação e rotina automática silenciosa (1x a cada 24h). */
  const refreshCleanupAnalysis = useCallback(async (): Promise<CleanupAnalysis | null> => {
    if (!ownerIdState) return null;
    setCleanupChecking(true);
    try {
      const analysis = await analyzeCleanup(posts, links as unknown as CleanupLink[], ownerIdState);
      setCleanupAnalysis(analysis);
      return analysis;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui verificar o espaço.');
      return null;
    } finally { setCleanupChecking(false); }
  }, [ownerIdState, posts, links]);

  useEffect(() => {
    if (view === 'configuracoes' && logged && ownerIdState) refreshCleanupAnalysis();
    // Só ao abrir Configurações; o botão "Verificar agora" atualiza depois.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, logged, ownerIdState]);

  async function openCleanupPreview() {
    const analysis = await refreshCleanupAnalysis();
    if (analysis) setCleanupPreviewOpen(true);
  }
  async function confirmCleanup() {
    if (!cleanupAnalysis) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const summary = await runCleanup(cleanupAnalysis);
      const record: CleanupRecord = { at: summary.at, summary };
      try { window.localStorage.setItem(CLEANUP_MANUAL_KEY, JSON.stringify(record)); } catch { /* sem storage */ }
      setLastManualCleanup(record);
      setCleanupSummary(summary);
      setCleanupPreviewOpen(false);
      await load();
      setMessage(`Limpeza concluída: ${summary.filesRemoved} arquivo(s) e ${summary.tokensRemoved} link(s) removidos.`);
      refreshCleanupAnalysis();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'A limpeza falhou. Nada foi apagado além do já confirmado.');
    } finally { setBusy(false); }
  }

  // Rotina silenciosa: ao abrir o painel, no máximo 1 vez a cada 24h
  // (timestamp no navegador). Não bloqueia a UI; falha não quebra o app
  // nem fica tentando em loop — a próxima tentativa é no dia seguinte.
  useEffect(() => {
    if (!ready || !logged || !ownerIdState || autoCleanupCheckedRef.current) return;
    autoCleanupCheckedRef.current = true;
    const last = readCleanupRecord(CLEANUP_AUTO_KEY);
    if (last && Date.now() - new Date(last.at).getTime() < 24 * 60 * 60 * 1000) return;
    const startedAt = new Date().toISOString();
    try {
      window.localStorage.setItem(CLEANUP_AUTO_KEY, JSON.stringify({ at: startedAt }));
    } catch { /* sem storage: roda mesmo assim, uma vez por abertura */ }
    (async () => {
      try {
        const analysis = await analyzeCleanup(posts, links as unknown as CleanupLink[], ownerIdState);
        if (!analysis.media.length && !analysis.tokens.length) {
          const record: CleanupRecord = {
            at: startedAt,
            summary: { filesRemoved: 0, postsCleaned: 0, tokensRemoved: 0, bytesFreed: 0, errors: [], at: startedAt },
          };
          try { window.localStorage.setItem(CLEANUP_AUTO_KEY, JSON.stringify(record)); } catch { /* idem */ }
          setLastAutoCleanup(record);
          return;
        }
        const summary = await runCleanup(analysis);
        const record: CleanupRecord = { at: summary.at, summary };
        try { window.localStorage.setItem(CLEANUP_AUTO_KEY, JSON.stringify(record)); } catch { /* idem */ }
        setLastAutoCleanup(record);
        if (summary.filesRemoved || summary.tokensRemoved || summary.postsCleaned) await load();
      } catch (err) {
        const record: CleanupRecord = {
          at: startedAt,
          error: err instanceof Error ? err.message : 'erro desconhecido',
        };
        try { window.localStorage.setItem(CLEANUP_AUTO_KEY, JSON.stringify(record)); } catch { /* idem */ }
        setLastAutoCleanup(record);
      }
    })();
    // Roda uma vez por abertura do painel, com os dados já carregados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, logged, ownerIdState]);

  async function changePostStatus(post: Post, status: PostStatus, manual = false) {
    if (post.status === status) return;
    await run(async () => {
      await updatePostFields(post.id, { status });
      await logActivity(
        manual ? 'post_manual_decision' : 'post_status_changed',
        manual
          ? `Decisão manual do gestor (não foi o cliente pelo link): “${post.title}” → ${postStatusLabel(status)}`
          : `“${post.title}” → ${postStatusLabel(status)}`,
        post.client_id, post.id);
      const updated = { ...post, status };
      let fired = await runAutomations(realAutomations, 'post_status_changed',
        { clientId: post.client_id, post: updated, detail: `“${post.title}” mudou para ${postStatusLabel(status)}` });
      if (status === 'Aprovado') {
        fired = [...fired, ...await runAutomations(realAutomations, 'post_approved',
          { clientId: post.client_id, post: updated, detail: `“${post.title}” foi aprovado${manual ? ' manualmente pelo gestor' : ''}` })];
      }
      if (status === 'Em Revisão (Ajuste Solicitado)') {
        fired = [...fired, ...await runAutomations(realAutomations, 'adjustment_requested',
          { clientId: post.client_id, post: updated, detail: `Ajuste solicitado em “${post.title}”${manual ? ' (registro manual do gestor)' : ''}` })];
      }
      return fired.length
        ? `Status atualizado. Automação disparada: ${[...new Set(fired)].join(', ')}.`
        : 'Status atualizado.';
    });
  }

  /* Arrastar de verdade (mouse + toque): alça ⠿ ou pressionar-e-segurar no
     card. Atualização otimista com rollback se o Supabase recusar. */
  async function dropDragged(kind: 'post' | 'client', id: string, target: string) {
    if (kind === 'post') {
      const post = posts.find((item) => item.id === id);
      const status = target as PostStatus;
      if (!post || post.status === status) return;
      if ((status === 'Publicado' || status === 'Em Revisão (Ajuste Solicitado)')
        && !window.confirm(`Mover “${post.title}” para ${postStatusLabel(status)}?`)) return;
      const previous = data;
      setData((d) => ({ ...d, posts: d.posts.map((item) => item.id === id ? { ...item, status } : item) }));
      setLandedId(id);
      window.clearTimeout(landedTimer.current);
      landedTimer.current = window.setTimeout(() => setLandedId(''), 780);
      setError(''); setMessage(`“${post.title}” → ${postStatusLabel(status)}`);
      try {
        await updatePostFields(post.id, { status });
        await logActivity('post_status_changed', `“${post.title}” → ${postStatusLabel(status)} (arrastado no Kanban)`, post.client_id, post.id);
        const updated = { ...post, status };
        let fired = await runAutomations(realAutomations, 'post_status_changed',
          { clientId: post.client_id, post: updated, detail: `“${post.title}” mudou para ${postStatusLabel(status)}` });
        if (status === 'Aprovado') {
          fired = [...fired, ...await runAutomations(realAutomations, 'post_approved',
            { clientId: post.client_id, post: updated, detail: `“${post.title}” foi aprovado` })];
        }
        if (status === 'Em Revisão (Ajuste Solicitado)') {
          fired = [...fired, ...await runAutomations(realAutomations, 'adjustment_requested',
            { clientId: post.client_id, post: updated, detail: `Ajuste solicitado em “${post.title}”` })];
        }
        await load();
        if (fired.length) setMessage(`Status atualizado. Automação disparada: ${[...new Set(fired)].join(', ')}.`);
      } catch (err) {
        setData(previous);
        setMessage('');
        setError(err instanceof Error ? `Não consegui mover o post: ${err.message}` : 'Não consegui mover o post.');
      }
      return;
    }
    const client = clients.find((item) => item.id === id);
    const stage = target as Client['stage'];
    if (!client || client.stage === stage) return;
    const previous = data;
    const leftActiveFocus = focusId === client.id && client.stage === 'Ativo' && stage !== 'Ativo';
    if (leftActiveFocus) setFocusId('all');
    setData((d) => ({ ...d, clients: d.clients.map((item) => item.id === id ? { ...item, stage } : item) }));
    setLandedId(id);
    window.clearTimeout(landedTimer.current);
    landedTimer.current = window.setTimeout(() => setLandedId(''), 780);
    setError(''); setMessage(leftActiveFocus
      ? `${client.name} agora está em ${stage}. Como saiu de Ativo, o foco voltou para Agência / Geral — ele continua em Clientes e no CRM.`
      : `${client.name} agora está em ${stage}.`);
    try {
      await saveClient({ ...client, stage });
      await logActivity('client_stage_changed', `${client.name} → ${stage} (arrastado no CRM)`, client.id);
      await load();
    } catch (err) {
      setData(previous);
      if (leftActiveFocus) setFocusId(client.id);
      setMessage('');
      setError(err instanceof Error ? `Não consegui mover o cliente: ${err.message}` : 'Não consegui mover o cliente.');
    }
  }
  dropRef.current = dropDragged;
  const focusPanel = useExitPresence(focusOpen);
  /* Menu do Cliente em foco fecha clicando fora ou com Esc (antes só
     fechava no próprio botão/seleção e ficava sobre o conteúdo). */
  useEffect(() => {
    if (!focusOpen) return undefined;
    function onDown(event: MouseEvent) {
      if (!(event.target as HTMLElement).closest('.focus-wrap')) setFocusOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setFocusOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [focusOpen]);
  const notifPanel = useExitPresence(notifOpen);
  const navIndicator = useSlidingIndicator(navListRef, 'button.active', [view, collapsed, navOrder, ready, logged]);
  const bottomIndicator = useSlidingIndicator(bottomNavRef, 'button.active', [view, mobileNavOrder, ready, logged]);

  useEffect(() => {
    function finishDrag(commit: boolean) {
      const drag = dragRef.current;
      if (!drag) return;
      window.clearTimeout(drag.timer); window.clearInterval(drag.scrollTimer);
      dragRef.current = null;
      document.body.classList.remove('drag-active');
      setDragGhost(null); setDragOver('');
      if (drag.active) {
        suppressClickRef.current = Date.now() + 350;
        if (commit && drag.over) dropRef.current(drag.kind, drag.id, drag.over);
      }
    }
    function onMove(e: PointerEvent) {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      drag.x = e.clientX; drag.y = e.clientY;
      if (!drag.active) {
        const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
        if (e.pointerType === 'mouse' && dist > 7) activateDrag();
        else if (dist > 12) { window.clearTimeout(drag.timer); window.clearInterval(drag.scrollTimer); dragRef.current = null; }
        return;
      }
      e.preventDefault();
      setDragGhost({ label: drag.label, sub: drag.sub, x: e.clientX, y: e.clientY, width: drag.width });
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-drop-kind]');
      const over = el && el.dataset.dropKind === drag.kind ? (el.dataset.dropValue ?? '') : '';
      drag.over = over;
      setDragOver(over ? `${drag.kind}:${over}` : '');
      if (e.clientY < 120) document.querySelector('.content-scroll')?.scrollBy(0, -16);
      else if (e.clientY > window.innerHeight - 150) document.querySelector('.content-scroll')?.scrollBy(0, 16);
      /* Kanban horizontal: perto da borda do board, rola pro lado. */
      const board = document.querySelector('.kanban-board');
      if (board) {
        const r = board.getBoundingClientRect();
        if (e.clientY > r.top && e.clientY < r.bottom) {
          if (e.clientX < r.left + 64) board.scrollBy(-18, 0);
          else if (e.clientX > r.right - 64) board.scrollBy(18, 0);
        }
      }
    }
    function activateDrag() {
      const drag = dragRef.current;
      if (!drag || drag.active) return;
      drag.active = true;
      document.body.classList.add('drag-active');
      // Auto-scroll contínuo perto das bordas: no mobile as colunas são
      // empilhadas e arrastar até outra etapa exige rolar a página.
      drag.scrollTimer = window.setInterval(() => {
        const current = dragRef.current;
        if (!current?.active) return;
        if (current.y < 120) document.querySelector('.content-scroll')?.scrollBy(0, -16);
        else if (current.y > window.innerHeight - 150) document.querySelector('.content-scroll')?.scrollBy(0, 16);
        else return;
        const el = document.elementFromPoint(current.x, current.y)?.closest<HTMLElement>('[data-drop-kind]');
        const over = el && el.dataset.dropKind === current.kind ? (el.dataset.dropValue ?? '') : '';
        current.over = over;
        setDragOver(over ? `${current.kind}:${over}` : '');
      }, 30);
      setDragGhost({ label: drag.label, sub: drag.sub, x: drag.x, y: drag.y, width: drag.width });
      try { navigator.vibrate?.(25); } catch { /* sem vibração */ }
    }
    function onUp(e: PointerEvent) {
      if (dragRef.current && e.pointerId === dragRef.current.pointerId) finishDrag(true);
    }
    function onCancel(e: PointerEvent) {
      if (dragRef.current && e.pointerId === dragRef.current.pointerId) finishDrag(false);
    }
    function onTouchMove(e: TouchEvent) {
      if (dragRef.current?.active) e.preventDefault();
    }
    // activateDrag é usada por startDrag via ref global simples
    (window as unknown as { __ecoActivateDrag?: () => void }).__ecoActivateDrag = activateDrag;
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  function startDrag(
    e: React.PointerEvent, kind: 'post' | 'client', id: string, label: string, sub: string,
  ) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    const handle = target.closest('[data-drag-handle]');
    if (!handle && target.closest('button, a, input, textarea, select, details, summary, [data-no-drag]')) {
      // O card de post é um <button>: nele, pressionar-e-segurar vale.
      if (!(kind === 'post' && target.closest('.post-mini, .postagem-card'))) return;
    }
    const card = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const drag = {
      kind, id, label, sub,
      startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY,
      width: Math.min(Math.max(card.width, 220), 320),
      active: false, pointerId: e.pointerId, timer: 0, over: '', scrollTimer: 0,
    };
    dragRef.current = drag;
    if (handle) {
      e.preventDefault();
      (window as unknown as { __ecoActivateDrag?: () => void }).__ecoActivateDrag?.();
    } else if (e.pointerType !== 'mouse') {
      drag.timer = window.setTimeout(() => {
        (window as unknown as { __ecoActivateDrag?: () => void }).__ecoActivateDrag?.();
      }, 380);
    }
  }
  function guardClick(e: React.MouseEvent) {
    if (Date.now() < suppressClickRef.current) {
      e.preventDefault(); e.stopPropagation();
    }
  }
  async function remove(table: string, id: string, label: string) {
    if (!window.confirm(`Excluir ${label}? Essa ação não tem desfazer.`)) return;
    await run(async () => { await deleteRow(table, id); }, `${label} excluído.`);
  }

  /* ----- Planejamentos destrinchados (dentro de Planejamento) ----- */
  async function savePlanningDoc(planning: PlanningDoc): Promise<boolean> {
    setBusy(true); setError('');
    try {
      await saveAsset({
        id: planning.id, client_id: planning.clientId, kind: PLANNING_KIND,
        title: planningTitle(planning), content: serializePlanning(planning), url: null,
      });
      await load();
      setMessage('Planejamento destrinchado salvo.');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui salvar o planejamento.');
      return false;
    } finally { setBusy(false); }
  }
  function deletePlanningDoc(planning: PlanningDoc) {
    if (!planning.id) return;
    void run(async () => { await deleteRow('assets', planning.id as string); },
      'Planejamento destrinchado excluído. Posts já gerados continuam no Planejamento.');
  }
  /* Roteiro preenchido cena a cena a partir do item destrinchado
     (mesma construção no lote e no "Jogar como post"). */
  function planningScriptContent(planning: PlanningDoc, item: PlanningItem, clientId: string) {
    const abertura = item.scenes.find((sc) => /abertura/i.test(sc.label));
    const encerramento = item.scenes.find((sc) => /encerramento/i.test(sc.label));
    return serializeScript({
      ...emptyScript(clientId, 'Reels'),
      title: `Roteiro — ${item.title}`,
      sections: [
        newSection('Objetivo', item.direction || item.approach || ''),
        newSection('Gancho / Abertura (0–3s)', abertura?.content ?? ''),
        newSection('Desenvolvimento / Cenas',
          item.scenes.map((sc) => `${sc.label}: ${sc.content}`).join('\n')),
        newSection('Fala / Texto na tela',
          [abertura?.content, encerramento?.content].filter(Boolean).join('\n')),
        newSection('CTA', ''),
        newSection('Observações de produção', [
          item.captureNotes ? `Captação: ${item.captureNotes}` : '',
          item.priorityLabel ? `Prioridade: ${item.priorityLabel}` : '',
          item.substitutable ? `Substituível? ${item.substitutable}` : '',
          item.notes,
          `Do planejamento destrinchado ${planningTitle(planning)} · Semana ${item.weekNumber}`,
        ].filter(Boolean).join('\n')),
      ],
    });
  }
  /* Valores do post nascido de um item destrinchado (lote e individual
     compartilham: cliente do planejamento, brief completo, páginas,
     Revisão Interna e nenhuma data inventada). */
  function planningPostValues(
    planning: PlanningDoc, item: PlanningItem, scriptId: string | null,
  ) {
    return {
      client_id: planning.clientId,
      title: item.title,
      network: 'Instagram',
      format: postFormatFor(item),
      status: 'Revisão Interna' as PostStatus,
      scheduled_at: null,
      caption: itemBrief(planning, item, clientById(planning.clientId)?.name),
      hashtags: '', cta: '', media_url: '',
      checklist: withPostPages(
        withPostScript(item.checklist.map((c) => c.label), scriptId),
        item.slides.length || 1),
    };
  }
  /* Associar/trocar o cliente de um planejamento já salvo. Posts já
     gerados NÃO se movem (ficam no cliente antigo); só os próximos
     nascem no novo. Se sair do Cliente em foco, avisa sem sumir mudo. */
  async function changePlanningClient(
    planning: PlanningDoc, clientId: string,
  ): Promise<boolean> {
    if (!planning.id || clientId === planning.clientId) return false;
    const oldName = clientById(planning.clientId)?.name ?? 'cliente anterior';
    const newName = clientById(clientId)?.name ?? 'novo cliente';
    const generated = planning.items.filter(
      (item) => item.generatedPostId
        && posts.some((post) => post.id === item.generatedPostId)).length;
    setBusy(true); setError('');
    try {
      const next = { ...structuredClone(planning), clientId };
      await saveAsset({
        id: planning.id, client_id: clientId, kind: PLANNING_KIND,
        title: planningTitle(next), content: serializePlanning(next), url: null,
      });
      await load();
      const outOfFocus = focusId !== 'all' && focusId !== clientId;
      setMessage(
        `Planejamento associado a ${newName} (antes: ${oldName}).`
        + (generated
          ? ` ${generated} post(s) já gerado(s) continuam em ${oldName}; os próximos nascem em ${newName}.`
          : '')
        + (outOfFocus
          ? ` Ele saiu do recorte do Cliente em foco atual — troque o foco para ${newName} (ou Agência/Geral) para vê-lo.`
          : ''));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui trocar o cliente do planejamento.');
      return false;
    } finally { setBusy(false); }
  }
  /* "Jogar como post": abre o editor existente pré-preenchido a partir
     do item destrinchado. Nada é criado aqui — post, roteiro e vínculo
     só nascem ao salvar no editor; fechar sem salvar não deixa fantasma. */
  function throwPlanningItemAsPost(planning: PlanningDoc, item: PlanningItem) {
    const values = planningPostValues(planning, item, null);
    setPostModal({
      planningLink: planning.id ? { planningId: planning.id, itemId: item.id } : undefined,
      draft: {
        clientId: values.client_id,
        title: values.title,
        status: values.status,
        network: values.network,
        format: values.format,
        date: '', time: '',
        caption: values.caption,
        hashtags: '', cta: '', mediaUrl: '',
        pages: item.slides.length || 1,
        checklist: item.checklist.map((c) => c.label).join('\n'),
        hasScript: item.kind === 'reel',
        scriptId: '',
        newScriptTitle: item.kind === 'reel' ? `Roteiro — ${item.title}` : '',
      },
    });
  }
  /* Gera posts reais a partir dos itens destrinchados: Revisão Interna,
     sem data inventada, nada vai ao cliente. Anti-duplicação pelo
     generatedPostId gravado no item (post apagado libera gerar de novo).
     Reel nasce com roteiro associado preenchido cena a cena. */
  async function generatePlanningContents(
    planning: PlanningDoc, itemIds: string[],
  ): Promise<boolean> {
    setBusy(true); setError(''); setMessage('');
    const next = structuredClone(planning);
    let created = 0; let skipped = 0; const failures: string[] = [];
    try {
      for (const itemId of itemIds) {
        const item = next.items.find((i) => i.id === itemId);
        if (!item) continue;
        if (item.generatedPostId && posts.some((post) => post.id === item.generatedPostId)) {
          skipped += 1; continue;
        }
        try {
          let scriptId: string | null = null;
          if (item.kind === 'reel') {
            const script = await saveAsset({
              client_id: planning.clientId, kind: SCRIPT_KIND,
              title: `Roteiro — ${item.title}`,
              content: planningScriptContent(planning, item, planning.clientId),
              url: null,
            });
            scriptId = script.id;
          }
          const post = await savePost(planningPostValues(planning, item, scriptId));
          item.generatedPostId = post.id;
          item.generatedScriptId = scriptId;
          created += 1;
          await logActivity('post_created',
            `Post “${post.title}” gerado do planejamento destrinchado (${planningTitle(planning)})`,
            post.client_id, post.id).catch(() => undefined);
        } catch (err) {
          failures.push(`${item.title}: ${err instanceof Error ? err.message : 'erro ao gerar'}`);
        }
      }
      if (created > 0) {
        await saveAsset({
          id: next.id, client_id: next.clientId, kind: PLANNING_KIND,
          title: planningTitle(next), content: serializePlanning(next), url: null,
        });
      }
      await load();
      if (failures.length) {
        setError(`Gerei ${created} conteúdo(s), mas falhou: ${failures.join(' · ')}`);
        return created > 0;
      }
      setMessage(created
        ? `${created} conteúdo(s) gerado(s) em Revisão Interna, sem data — defina as datas no Planejamento.${skipped ? ` ${skipped} já existia(m) e não duplicou.` : ''}`
        : 'Nada novo para gerar: os conteúdos selecionados já têm post.');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui gerar os conteúdos.');
      return false;
    } finally { setBusy(false); }
  }
  /* Captação a partir de um Reel destrinchado: abre o modal existente
     pré-preenchido; a data quem escolhe é o Gabriel (nunca automática). */
  function openCaptureFromPlanning(planning: PlanningDoc, item: PlanningItem) {
    setCaptureModal({
      prefill: {
        clientId: planning.clientId,
        title: `Captação — ${item.title}`,
        date: '',
        agenda: [
          item.captureNotes ? `Orientação: ${item.captureNotes}` : '',
          item.scenes.length
            ? `Cenas:\n${item.scenes.map((s) => `${s.label}: ${s.content}`).join('\n')}` : '',
        ].filter(Boolean).join('\n\n'),
        notes: [
          `Do planejamento destrinchado ${planningTitle(planning)} · Semana ${item.weekNumber}`,
          item.priorityLabel ? `Prioridade: ${item.priorityLabel}` : '',
          item.substitutable ? `Substituível? ${item.substitutable}` : '',
          item.notes,
        ].filter(Boolean).join('\n'),
        scriptIds: item.generatedScriptId ? [item.generatedScriptId] : [],
        postIds: item.generatedPostId ? [item.generatedPostId] : [],
      },
    });
  }
  /* Exemplo da Big (janeiro/2027) semeado uma única vez, vinculado ao
     cliente Big existente. Idempotente: seedKey no asset + trava local;
     recarregar não duplica e excluir não faz voltar neste navegador.
     Sem cliente Big, nada é criado — o exemplo fica para importar. */
  const bigSeedCheckedRef = useRef(false);
  useEffect(() => {
    if (!dataLoaded || !logged || bigSeedCheckedRef.current) return;
    bigSeedCheckedRef.current = true;
    const { clients: currentClients, assets: currentAssets } = dataRef.current;
    const already = currentAssets.map(parsePlanning)
      .some((planning) => planning?.seedKey === 'big-merchandising-janeiro-2027');
    let flagged = false;
    try {
      flagged = window.localStorage.getItem('ecossistema-big-planning-seed-v1') === '1';
      if (already) window.localStorage.setItem('ecossistema-big-planning-seed-v1', '1');
    } catch { /* sem storage: vale a checagem no banco */ }
    if (already || flagged) return;
    const normalize = (name: string) => name.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const big = currentClients.find((c) => normalize(c.name).includes('big merchandising'));
    if (!big) return;
    const seed = bigJanuary2027Planning(big.id);
    saveAsset({
      client_id: big.id, kind: PLANNING_KIND,
      title: planningTitle(seed), content: serializePlanning(seed), url: null,
    }).then(async () => {
      try { window.localStorage.setItem('ecossistema-big-planning-seed-v1', '1'); } catch { /* ok */ }
      await load();
      setMessage('Planejamento da Big (janeiro/2027) destrinchado dentro de Planejamento › Destrinchados.');
    }).catch(() => { bigSeedCheckedRef.current = false; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataLoaded, logged]);
  function askDeleteClient(client: Client) {
    setClientModal(null);
    setDeleteConfirmText('');
    setDeleteClientTarget(client);
  }
  async function confirmDeleteClient() {
    const client = deleteClientTarget;
    if (!client || deleteConfirmText.trim() !== client.name) return;
    const previous = data;
    const wasFocus = focusId === client.id;
    setDeleteClientTarget(null);
    setDeleteConfirmText('');
    if (wasFocus) setFocusId('all');
    setData((d) => ({
      clients: d.clients.filter((c) => c.id !== client.id),
      posts: d.posts.filter((p) => p.client_id !== client.id),
      assets: d.assets.filter((a) => a.client_id !== client.id),
      metrics: d.metrics.filter((m) => m.client_id !== client.id),
      automations: d.automations.filter((a) => a.client_id !== client.id),
      comments: d.comments.filter((c) => c.client_id !== client.id),
      activity: d.activity.filter((a) => a.client_id !== client.id),
    }));
    setLinks((current) => current.filter((l) => l.client_id !== client.id));
    setError(''); setMessage(`Cliente ${client.name} excluído.`);
    try {
      // FKs com on delete cascade: posts, ativos, métricas, links e
      // comentários de aprovação e automações do cliente vão junto.
      await deleteRow('clients', client.id);
      await load();
    } catch (err) {
      setData(previous);
      if (wasFocus) setFocusId(client.id);
      setMessage('');
      setError(err instanceof Error
        ? `Não consegui excluir ${client.name}: ${err.message}`
        : `Não consegui excluir ${client.name}. Nada foi apagado.`);
      load().catch(() => { /* mantém o rollback local */ });
    }
  }
  /** Conteúdos que podem entrar no link: Aguardando Aprovação (marcados por
   *  padrão) + Revisão Interna (desmarcados; ao enviar viram Aguardando). */
  function linkEligiblePosts(client: Client): Post[] {
    return posts
      .filter((post) => post.client_id === client.id
        && (post.status === 'Aguardando Aprovação' || post.status === 'Revisão Interna'))
      .sort(comparePosts);
  }
  function openLinkModal(client: Client, preselected?: string[]) {
    const eligible = linkEligiblePosts(client);
    const selected = preselected
      ? eligible.filter((post) => preselected.includes(post.id)).map((post) => post.id)
      : eligible.filter((post) => post.status === 'Aguardando Aprovação').map((post) => post.id);
    setLinkSelectError('');
    setLinkModal(null);
    setLinkSelect({ client, selected });
  }
  async function confirmGenerateLink() {
    if (!linkSelect) return;
    const { client, selected } = linkSelect;
    if (!selected.length) {
      setLinkSelectError('Selecione pelo menos um conteúdo para gerar o link.');
      return;
    }
    setBusy(true); setError(''); setMessage(''); setLinkSelectError('');
    try {
      // Gera o link vinculado à seleção primeiro (se o SQL unificado ainda
      // não rodou, nada é revogado nem promovido — só o aviso).
      const url = await generateApprovalLink(client.id, 30, selected);
      const promoted = posts.filter((post) => selected.includes(post.id)
        && post.status === 'Revisão Interna');
      for (const post of promoted) {
        await updatePostFields(post.id, { status: 'Aguardando Aprovação' });
        await logActivity('post_sent_to_approval',
          `“${post.title}” saiu da Revisão Interna para Aguardando Aprovação ao gerar o link de ${client.name}`,
          client.id, post.id);
      }
      await logActivity('approval_link_generated',
        `Link de aprovação gerado para ${client.name} com ${selected.length} conteúdo(s) selecionado(s)`,
        client.id);
      await load();
      setLinkSelect(null);
      setLinkModal({ client, url, selectedIds: selected, fresh: true });
    } catch (err) {
      setLinkSelectError(err instanceof Error ? err.message : 'Não foi possível gerar o link.');
    } finally { setBusy(false); }
  }
  function openApprovalLinkFlow() {
    setFocusOpen(false);
    if (focusClient) { openLinkModal(focusClient); return; }
    setLinkPickerOpen(true);
  }
  function approvalText(client: Client, onlyIds?: string[]): string {
    const pending = sortPosts(posts.filter((p) => p.client_id === client.id
      && p.status === 'Aguardando Aprovação'
      && (!onlyIds || onlyIds.includes(p.id))));
    const tpl = resolveTemplates(messageTemplates, client.id);
    if (!pending.length) return renderTemplate(tpl.approval,
      { cliente: client.name, quantidade: 0 });
    const blocks = pending.map((p, i) => [
      `${i + 1}. ${p.title}`,
      `📅 ${formatDate(p.scheduled_at)} · ${networkLabel(p.network)} · ${p.format}`,
      p.caption ? `${p.format === 'Stories' ? 'Roteiro' : 'Legenda'}: ${p.caption}` : '',
      p.format !== 'Stories' && p.hashtags ? `Hashtags: ${p.hashtags}` : '',
      p.format !== 'Stories' && p.cta ? `CTA: ${p.cta}` : '',
      ...mediaTextLines(p),
    ].filter(Boolean).join('\n'));
    /* Texto padrão dele manda; {{conteudos}} recebe a lista detalhada.
       Sem a variável no texto, a lista entra no fim pra nada se perder. */
    const rendered = renderTemplate(tpl.approval, {
      cliente: client.name, quantidade: pending.length, conteudos: blocks.join('\n\n'),
    });
    return /\{\{\s*conteudos\s*\}\}/i.test(tpl.approval)
      ? rendered
      : `${rendered}\n\n${blocks.join('\n\n')}`;
  }
  function reminderText(client: Client, link?: string): string {
    const waiting = posts.filter((p) => p.client_id === client.id
      && p.status === 'Aguardando Aprovação').length;
    return renderTemplate(resolveTemplates(messageTemplates, client.id).reminder,
      { cliente: client.name, quantidade: waiting, link });
  }
  /* Urgência (Gabriel, 23/12): prazo concreto do conteúdo programado —
     data/hora do post aguardando mais próximo, quando houver. Só copia,
     nada envia sozinho. */
  function urgencyText(client: Client, link?: string, onlyIds?: string[]): string {
    const waiting = sortPosts(posts.filter((p) => p.client_id === client.id
      && p.status === 'Aguardando Aprovação'
      && (!onlyIds || onlyIds.includes(p.id))));
    const dated = waiting.filter((p) => p.scheduled_at)
      .sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)));
    const next = dated[0];
    const when = next?.scheduled_at ? new Date(next.scheduled_at) : null;
    const now = new Date();
    const isToday = !!when && when.getFullYear() === now.getFullYear()
      && when.getMonth() === now.getMonth() && when.getDate() === now.getDate();
    return renderTemplate(resolveTemplates(messageTemplates, client.id).urgency, {
      cliente: client.name, quantidade: waiting.length, link,
      data: when ? `${isToday ? 'Hoje: ' : ''}${new Intl.DateTimeFormat('pt-BR',
        { weekday: 'long', day: 'numeric', month: 'long' }).format(when)}` : 'a data combinada',
      hora: when ? when.toLocaleTimeString('pt-BR',
        { hour: '2-digit', minute: '2-digit' }) : 'o horário combinado',
      conteudos: waiting.map((p, i) =>
        `${i + 1}. ${p.title} · ${formatDate(p.scheduled_at)}`).join('\n'),
    });
  }

  /** Card de post na linha do interno: ponto do cliente, chip rede·formato,
   *  comentário do cliente, barra de checklist na cor da etapa. */
  function PostCard({ post, showFoot = true, variant = 'full', statusChip = false }: {
    post: Post; showFoot?: boolean; variant?: 'full' | 'kanban' | 'week'; statusChip?: boolean;
  }) {
    const client = clientById(post.client_id);
    if (variant === 'week') {
      /* Card semanal na linha da referência (Gabriel, 28/12): topo com
         ícone da rede + formato + logo minimizada do cliente (no lugar
         do @, soma Gabriel 28/12), miniatura grande da arte com
         horário e status em pills sobre a base, compacto no dia. */
      const media = resolvePostMedia(post.media_url, post.checklist);
      const opts = activePostOptions(post);
      const winner = opts ? winningOption(comments.filter((c) => c.post_id === post.id)) : null;
      const hasThumb = media.kind === 'images' || media.kind === 'canva'
        || media.kind === 'capcut' || media.kind === 'video';
      const time = post.scheduled_at
        ? new Date(post.scheduled_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : null;
      const statusColor = STATUS_COLOR[post.status] ?? '#94a3b8';
      const pills = (
        <span className="week-card-pills">
          {time ? <span className="week-pill time">{time}</span> : null}
          <span className="week-pill status" style={{ color: statusColor }}>
            <i style={{ background: statusColor }} />{postStatusLabel(post.status)}
          </span>
        </span>
      );
      return (
        <button type="button" className={`post-mini week-card${landedId === post.id ? ' landed' : ''}`}
          title={`${post.title} — ${client?.name ?? ''} · ${networkLabel(post.network)} · ${post.format} — ${postStatusLabel(post.status)}`}
          onClick={(e) => { guardClick(e); if (Date.now() >= suppressClickRef.current) setPostModal({ post }); }}
          onPointerDown={(e) => startDrag(e, 'post', post.id, post.title, post.format)}>
          <span className="week-card-top">
            <span className="week-card-nets" title={networkLabel(post.network)}>
              {parseNetworks(post.network).map((n) => (
                <Icon key={n} name={networkIcon(n)} size={15} />
              ))}
            </span>
            <strong className="week-card-format">{post.format}</strong>
            <span className="week-card-logo" title={client?.name ?? ''} aria-hidden="true"
              style={client && !parseClientMeta(client.notes).logoUrl ? { background: client.color } : undefined}>
              {client && parseClientMeta(client.notes).logoUrl
                ? <ClientLogo src={parseClientMeta(client.notes).logoUrl as string}
                    bg={parseClientMeta(client.notes).logoBg} />
                : initials(client?.name ?? '?')}
            </span>
          </span>
          {hasThumb ? (
            <span className="week-thumb" aria-hidden="true">
              {media.kind === 'images' && media.urls[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={media.urls[0]} alt="" loading="lazy" decoding="async" />
              ) : media.kind === 'canva' && media.canvaUrl ? (
                <CanvaThumb url={media.canvaUrl} variant="kanban"
                  color={client?.color ?? '#11114e'} />
              ) : (
                <span className="postagem-thumb-tile"
                  style={{ background: client?.color ?? '#11114e' }}>
                  <Icon name="clapper" size={26} />
                  <small>{media.kind === 'capcut' ? 'Vídeo no CapCut' : 'Vídeo'}</small>
                </span>
              )}
              {opts ? (
                <span className="kanban-thumb-badge week-opts-badge">
                  {winner ? choicesLabel(winningChoices(comments.filter((c) => c.post_id === post.id)))! : `Opções 1–${opts.count}`}
                </span>
              ) : null}
              {pills}
            </span>
          ) : (
            <span className="week-card-text">
              <span className="week-card-excerpt">
                {post.caption?.trim() || post.title}
              </span>
              {pills}
            </span>
          )}
          <span className="week-card-title">{post.title}</span>
        </button>
      );
    }
    if (variant === 'kanban') {
      /* Card rico do Kanban (referência Gestão de tarefas, Gabriel
         28/12): miniatura da arte, cliente com logo, redes com ícone,
         data e formato — só dado que existe, sem responsável inventado. */
      const media = resolvePostMedia(post.media_url, post.checklist);
      const meta = client ? parseClientMeta(client.notes) : null;
      const opts = activePostOptions(post);
      const winner = opts ? winningOption(comments.filter((c) => c.post_id === post.id)) : null;
      const hasThumb = media.kind === 'images' || media.kind === 'canva'
        || media.kind === 'capcut' || media.kind === 'video';
      return (
        <button type="button" className={`post-mini kanban-card${landedId === post.id ? ' landed' : ''}`}
          onClick={(e) => { guardClick(e); if (Date.now() >= suppressClickRef.current) setPostModal({ post }); }}
          onPointerDown={(e) => startDrag(e, 'post', post.id, post.title, post.format)}>
          {hasThumb ? (
            <span className="kanban-thumb" aria-hidden="true">
              {media.kind === 'images' && media.urls[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={media.urls[0]} alt="" loading="lazy" decoding="async" />
              ) : media.kind === 'canva' && media.canvaUrl ? (
                <CanvaThumb url={media.canvaUrl} variant="kanban"
                  color={client?.color ?? '#11114e'} />
              ) : (
                <span className="postagem-thumb-tile"
                  style={{ background: client?.color ?? '#11114e' }}>
                  <Icon name="clapper" size={26} />
                  <small>{media.kind === 'capcut' ? 'Vídeo no CapCut' : 'Vídeo'}</small>
                </span>
              )}
              {opts ? (
                <span className="kanban-thumb-badge">
                  {winner ? choicesLabel(winningChoices(comments.filter((c) => c.post_id === post.id)))! : `Opções 1–${opts.count}`}
                </span>
              ) : null}
            </span>
          ) : null}
          <span className="title-row">
            <span className="title grow">{post.title}</span>
            <span className="drag-handle" data-drag-handle aria-hidden="true" title="Arrastar para outra etapa">⠿</span>
          </span>
          {client ? (
            <span className="kanban-client-row">
              <span className="avatar small kanban-avatar" style={{ background: client.color }}>
                {meta?.logoUrl ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} /> : initials(client.name)}
              </span>
              <span className="kanban-client">{client.name}</span>
              {postScriptId(post.checklist) ? (
                <span className="net-chip script-chip"><Icon name="clapper" size={12} /> Roteiro</span>
              ) : null}
            </span>
          ) : null}
          <span className="kanban-card-foot">
            <span className="kanban-networks" title={networkLabel(post.network)}>
              {parseNetworks(post.network).map((n) => (
                <span key={n} className="kanban-net" title={n}>
                  <Icon name={networkIcon(n)} size={15} />
                </span>
              ))}
              <span className="kanban-format">{post.format}</span>
            </span>
            {post.scheduled_at ? (
              <span className={`kanban-date${isLate(post) ? ' late' : ''}`}>
                <Icon name="calendar" size={13} /> {formatDate(post.scheduled_at)}
              </span>
            ) : (
              <span className="kanban-date muted">Sem data</span>
            )}
          </span>
          {!hasThumb && opts ? (
            <span className="meta">
              <span className="net-chip">
                {winner ? choicesLabel(winningChoices(comments.filter((c) => c.post_id === post.id)))! : `Opções 1–${opts.count}`}
              </span>
            </span>
          ) : null}
          {statusChip ? (
            <span className="kanban-status-row"><StatusBadge status={post.status} /></span>
          ) : null}
        </button>
      );
    }
    const openComment = comments.find((c) => c.post_id === post.id && !c.resolved);
    const checklist = visibleChecklist(post.checklist);
    return (
      <div>
        <button type="button" className={`post-mini${landedId === post.id ? ' landed' : ''}`}
          onClick={(e) => { guardClick(e); if (Date.now() >= suppressClickRef.current) setPostModal({ post }); }}
          onPointerDown={(e) => startDrag(e, 'post', post.id, post.title, `${networkLabel(post.network)} · ${post.format}`)}>
          <span className="title-row">
            <span className="client-dot" style={{ background: client?.color ?? '#11114e' }} />
            <span className="title grow">{post.title}</span>
            <span className="drag-handle" data-drag-handle aria-hidden="true" title="Arrastar para outra etapa">⠿</span>
          </span>
          <span className="meta">
            <span className="net-chip">{networkLabel(post.network)} · {post.format}</span>
            {activePostOptions(post) ? (
              <span className="net-chip">
                {(() => { const w = winningOption(comments.filter((c) => c.post_id === post.id));
                  return w ? choicesLabel(winningChoices(comments.filter((c) => c.post_id === post.id)))! : `Opções 1–${activePostOptions(post)!.count}`; })()}
              </span>
            ) : null}
            <span className={isLate(post) ? 'late' : undefined}>
              {formatDate(post.scheduled_at)}{isLate(post) ? ' · atrasado' : ''}
            </span>
            {client && !focusClient ? <span>{client.name}</span> : null}
            {postScriptId(post.checklist) ? (
              <span className="net-chip script-chip"><Icon name="clapper" size={12} /> Roteiro</span>
            ) : null}
          </span>
          {openComment ? (
            <span className={`comment-block ${post.status === 'Em Revisão (Ajuste Solicitado)' ? 'adjust' : 'ok'}`}>
              💬 {openComment.body}
            </span>
          ) : null}
          {checklist.length ? (
            <span className="check-meta"><span>Checklist · {checklist.length} item(ns)</span><span>{postStatusLabel(post.status)}</span></span>
          ) : null}
        </button>
        {showFoot ? (
          <div className="post-foot" style={{ marginTop: 8 }}>
            <StatusBadge status={post.status} />
            {post.status === 'Aguardando Aprovação' ? (
              <button type="button" className="link-action pink"
                onClick={() => { setSelectedApprovalId(post.id); setView('aprovacoes'); }}>
                Ver na fila →
              </button>
            ) : (
              <button type="button" className="link-action violet" onClick={() => setPreviewPost(post)}>
                Preview →
              </button>
            )}
          </div>
        ) : null}
      </div>
    );
  }

  if (!ready) return <main className="login-wrap"><div className="login-card" aria-busy="true">
    <BrandLogo variant="themed" />
    <p className="muted" style={{ textAlign: 'center' }}>Carregando seu ecossistema…</p>
    <div className="skeleton-stack" aria-hidden="true">
      <span className="skeleton" style={{ width: '72%' }} />
      <span className="skeleton" style={{ width: '100%' }} />
      <span className="skeleton" style={{ width: '54%' }} />
    </div></div></main>;
  if (!logged) return <main className="login-wrap"><div className="login-card">
    <BrandLogo variant="themed" />
    <p className="eyebrow">Ecossistema Social Media</p>
    <h1>Área do gestor</h1>
    <p className="muted">{pendingTarget
      ? 'Faça login para abrir direto a notificação que você tocou.'
      : 'Faça login para abrir o ecossistema completo.'}</p>
    {error ? <p className="error">{error}</p> : null}
    <Link className="button" style={{ marginTop: 14 }}
      href={pendingTarget
        ? `/login?next=${encodeURIComponent(`/gestor${pendingTarget}`)}`
        : '/login'}>Entrar</Link></div></main>;

  const latestMetricByClient = scopedClients.map((c) => metrics.find((m) => m.client_id === c.id)).filter(Boolean) as Metric[];
  const totals = latestMetricByClient.reduce((acc, m) => ({
    reach: acc.reach + m.reach, engagement: acc.engagement + m.engagement,
    followers: acc.followers + m.followers, clicks: acc.clicks + m.clicks, leads: acc.leads + m.leads,
  }), { reach: 0, engagement: 0, followers: 0, clicks: 0, leads: 0 });
  const upcoming = scopedPosts
    .filter((p) => p.scheduled_at && new Date(p.scheduled_at) >= new Date() && p.status !== 'Publicado')
    .sort(comparePosts)
    .slice(0, 6);
  const approvalCount = pendingPosts.length + adjustmentPosts.length;
  const crmCounts = CLIENT_STAGES.map((stage) => ({
    stage, count: scopedClients.filter((c) => c.stage === stage).length,
  }));
  const crmMax = Math.max(1, ...crmCounts.map((c) => c.count));
  const kanbanCounts = POST_STATUSES.map((status) => ({
    status, count: scopedPosts.filter((p) => p.status === status).length,
  }));
  const kanbanMax = Math.max(1, ...kanbanCounts.map((c) => c.count));
  const onboardingTotals = scopedClients.reduce((acc, client) => {
    const items = parseClientMeta(client.notes).onboarding;
    const list = items?.length ? items : DEFAULT_ONBOARDING;
    return { done: acc.done + list.filter((i) => i.done).length, total: acc.total + list.length };
  }, { done: 0, total: 0 });
  const onboardingPct = onboardingTotals.total
    ? Math.round((onboardingTotals.done / onboardingTotals.total) * 100) : 0;
  const focusMeta = focusClient ? parseClientMeta(focusClient.notes) : null;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const next7Days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(startOfToday); day.setDate(day.getDate() + i);
    const count = scopedPosts.filter((post) => {
      if (!post.scheduled_at) return false;
      const d = new Date(post.scheduled_at);
      return d.getFullYear() === day.getFullYear() && d.getMonth() === day.getMonth()
        && d.getDate() === day.getDate();
    }).length;
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      label: i === 0 ? 'Hoje' : day.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
      dayNum: day.getDate(), count,
      iso: `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`,
    };
  });
  const next7Max = Math.max(1, ...next7Days.map((d) => d.count));
  const next7Total = next7Days.reduce((acc, d) => acc + d.count, 0);
  const monthPosts = scopedPosts.filter((post) => {
    if (!post.scheduled_at) return false;
    const d = new Date(post.scheduled_at);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }).length;
  const publishedCount = scopedPosts.filter((post) => post.status === 'Publicado').length;
  const healthClients = (focusClient ? [focusClient] : activeClients).map((client) => {
    const clientPosts = posts.filter((post) => post.client_id === client.id);
    const onboarding = parseClientMeta(client.notes).onboarding;
    const list = onboarding?.length ? onboarding : DEFAULT_ONBOARDING;
    return {
      client,
      waiting: clientPosts.filter((post) => post.status === 'Aguardando Aprovação').length,
      adjustments: clientPosts.filter((post) => post.status === 'Em Revisão (Ajuste Solicitado)').length,
      late: clientPosts.filter(isLate).length,
      ready: clientPosts.filter((post) => ['Aprovado', 'Agendado', 'Publicado'].includes(post.status)).length,
      total: clientPosts.length,
      onboardingPct: list.length ? Math.round((list.filter((i) => i.done).length / list.length) * 100) : 0,
    };
  }).sort((a, b) => (b.late + b.adjustments) - (a.late + a.adjustments) || b.waiting - a.waiting);
  const todayLabel = now.toLocaleDateString('pt-BR',
    { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="app" data-theme={theme}>
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
        <div className="brand"><BrandLogo variant="sidebar" collapsed={collapsed} /></div>
        <nav className="nav" aria-label="Módulos" ref={navListRef}>
          {navIndicator.style ? (
            <span aria-hidden="true"
              className={`nav-indicator${navIndicator.animate ? ' animate' : ''}`}
              style={{ ...navIndicator.style, width: undefined, opacity: navIndicator.visible ? 1 : 0 }} />
          ) : null}
          {orderedNav.map(([value, icon, label], index) => (
            <button key={value} data-nav-value={value}
              className={`${view === value || (value === 'postagens' && (view === 'aprovacoes' || view === 'links')) || (value === 'clientes' && (view === 'crm' || view === 'onboarding')) ? 'active' : ''}${navDrag?.value === value ? ' nav-dragging' : ''}${navDrag && navDrag.insert === index ? ' nav-insert-before' : ''}${navDrag && navDrag.insert === orderedNav.length && index === orderedNav.length - 1 ? ' nav-insert-after' : ''}`}
              title={collapsed ? `${label} — arraste para reordenar` : 'Arraste para reordenar o menu'}
              aria-label={label}
              onPointerDown={(e) => navPointerDown(e, value)}
              onKeyDown={(e) => navKeyDown(e, value)}
              onClick={() => { if (Date.now() >= suppressClickRef.current) setView(value); }}>
              <Icon name={icon} size={20} /><span className="nav-label">{label}</span>
              {value === 'postagens' && approvalCount > 0 ? <span className="count">{approvalCount}</span> : null}
              <span className="nav-grip" aria-hidden="true">⠿</span>
            </button>
          ))}
        </nav>
        {navDrag ? (() => {
          const item = NAV.find(([v]) => v === navDrag.value);
          return item ? (
            <div className="nav-drag-ghost" style={{ left: navDrag.x, top: navDrag.y }} aria-hidden="true">
              <Icon name={item[1]} size={18} />{collapsed ? '' : item[2]}
            </div>
          ) : null;
        })() : null}
        <div className="side-foot">
          <button className={view === 'configuracoes' ? 'active' : ''}
            title="Configurações" aria-label="Configurações"
            onClick={() => setView('configuracoes')}>
            <Icon name="settings" size={19} /></button>
          <button className="side-logout" title="Sair" aria-label="Sair"
            aria-hidden={collapsed} tabIndex={collapsed ? -1 : 0}
            onClick={() => run(async () => { await signOut(); setLogged(false); }, 'Você saiu.')}>
            <Icon name="logout" size={19} /></button>
          <button className="side-collapse" onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? 'Expandir' : 'Recolher'} aria-label={collapsed ? 'Expandir' : 'Recolher'}>
            <Icon name="panel" size={19} /></button>
        </div>
      </aside>

      <main className={`main ${collapsed ? 'wide' : ''}`}>
        <header className="topbar">
          <div className="mobile-brand" aria-hidden="true">
            <span className="mobile-brand-inner">
              <BrandLogo variant="mobile" />
            </span>
          </div>
          <div className="topbar-row">
            <div className="focus-wrap">
              <button type="button" className="focus-pill" onClick={() => setFocusOpen(!focusOpen)}
                aria-haspopup="listbox" aria-expanded={focusOpen}>
                <span className={`focus-avatar${focusMeta?.logoUrl ? ' has-logo' : ''}`}
                  style={focusClient && !focusMeta?.logoUrl ? { background: focusClient.color } : undefined}>
                  {focusClient
                    ? (focusMeta?.logoUrl
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <ClientLogo src={focusMeta.logoUrl} bg={focusMeta.logoBg} /> : initials(focusClient.name))
                    : <Icon name="briefcase" size={17} />}
                </span>
                <span>
                  <span className="micro">Cliente em foco</span>
                  <span className="name">{focusClient
                    ? focusClient.name
                    : <><span className="only-desktop">Agência / Geral</span><span className="only-mobile">Agência</span></>}</span>
                </span>
                <Icon name="chevron" size={17} />
              </button>
              {focusPanel.mounted ? (
                <div className={`focus-menu${focusPanel.closing ? ' closing' : ''}`} role="listbox" aria-label="Cliente em foco">
                  <button type="button" onClick={() => { setFocusId('all'); setFocusOpen(false); setFocusSearch(''); }}>
                    <span className="avatar small" style={{ background: '#11114e' }}><Icon name="briefcase" size={16} /></span>
                    <span className="grow"><strong style={{ fontSize: 14 }}>Agência / Geral</strong>
                      <small>Gargalos e prazos de todos os clientes</small></span>
                    {!focusClient ? <Icon name="check" size={16} /> : null}
                  </button>
                  <div className="focus-menu-head">
                    <span>Clientes ativos</span>
                    <span className="badge green"><i />{activeClients.length} ativo(s)</span>
                  </div>
                  {activeClients.length > 6 ? (
                    <div className="focus-search">
                      <Icon name="search" size={15} />
                      <input aria-label="Buscar cliente ativo" placeholder="Buscar cliente ativo…"
                        value={focusSearch} onChange={(e) => setFocusSearch(e.target.value)} />
                    </div>
                  ) : null}
                  <div className="focus-menu-list">
                    {activeClients
                      .filter((c) => `${c.name} ${c.handle ?? ''} ${c.niche ?? ''}`
                        .toLowerCase().includes(focusSearch.trim().toLowerCase()))
                      .map((c) => {
                        const meta = parseClientMeta(c.notes);
                        const waiting = posts.filter((post) => post.client_id === c.id
                          && post.status === 'Aguardando Aprovação').length;
                        return (
                          <button key={c.id} type="button"
                            onClick={() => { setFocusId(c.id); setFocusOpen(false); setFocusSearch(''); }}>
                            <span className={`avatar small${meta.logoUrl ? ' has-logo' : ''}`} style={meta.logoUrl ? undefined : { background: c.color }}>
                              {meta.logoUrl ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} /> : initials(c.name)}
                            </span>
                            <span className="grow"><strong style={{ fontSize: 14 }}>{c.name}</strong>
                              <small>{[c.handle, c.niche].filter(Boolean).join(' · ') || 'Cliente ativo'}</small></span>
                            {waiting ? <span className="badge pink">{waiting} aguardando</span> : null}
                            {focusId === c.id ? <Icon name="check" size={16} /> : null}
                          </button>
                        );
                      })}
                    {activeClients.length === 0 ? (
                      <p className="focus-menu-empty">
                        Nenhum cliente em <strong>Ativo</strong> ainda. Leads e clientes em
                        onboarding/produção ficam em <strong>Clientes</strong> e no CRM — aqui
                        só entra quem está rodando.
                      </p>
                    ) : activeClients.every((c) => !`${c.name} ${c.handle ?? ''} ${c.niche ?? ''}`
                      .toLowerCase().includes(focusSearch.trim().toLowerCase())) ? (
                      <p className="focus-menu-empty">Nenhum cliente ativo com “{focusSearch}”.</p>
                    ) : null}
                  </div>
                  <button type="button" className="add-client"
                    onClick={() => { setFocusOpen(false); setFocusSearch(''); setView('clientes'); }}>
                    <Icon name="users" size={16} /> Ver todos / cadastrar clientes
                  </button>
                </div>
              ) : null}
            </div>
            <div className="global-search">
              <div className="search-pill">
                <Icon name="search" size={17} />
                <input aria-label="Busca global" placeholder="Buscar tudo…"
                  role="combobox" aria-expanded={searchOpen && search.trim().length >= 2}
                  aria-controls="global-search-results"
                  aria-activedescendant={searchResults[searchIndex]
                    ? `global-search-${searchResults[searchIndex].id}` : undefined}
                  value={search}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => window.setTimeout(() => setSearchOpen(false), 140)}
                  onChange={(e) => {
                    setSearch(e.target.value); setSearchOpen(true); setSearchIndex(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault(); setSearchOpen(true);
                      if (!searchResults.length) return;
                      const next = e.key === 'ArrowDown'
                        ? (searchIndex + 1) % searchResults.length
                        : (searchIndex - 1 + searchResults.length) % searchResults.length;
                      setSearchIndex(next);
                      window.requestAnimationFrame(() => document
                        .getElementById(`global-search-${searchResults[next].id}`)
                        ?.scrollIntoView({ block: 'nearest' }));
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      const item = searchResults[searchIndex] ?? searchResults[0];
                      if (item) chooseSearchResult(item);
                      else if (search.trim()) { setSearchOpen(false); setView('planejamento'); }
                    } else if (e.key === 'Escape') {
                      e.preventDefault(); setSearchOpen(false); setSearch(''); setSearchIndex(0);
                    }
                  }} />
                {search ? (
                  <button type="button" className="global-search-clear" aria-label="Limpar busca"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { setSearch(''); setSearchIndex(0); }}>
                    <Icon name="x" size={14} />
                  </button>
                ) : null}
              </div>
              {searchOpen && search.trim().length >= 2 ? (
                <div className="global-search-panel" id="global-search-results" role="listbox"
                  aria-label="Resultados da busca">
                  {searchGroups.length ? searchGroups.map((group) => (
                    <div className="global-search-group" key={group.label}>
                      <p>{group.label}</p>
                      {group.items.map((item) => {
                        const index = searchResults.indexOf(item);
                        const meta = item.client ? parseClientMeta(item.client.notes) : null;
                        return (
                          <button type="button" key={item.id}
                            id={`global-search-${item.id}`} role="option"
                            aria-selected={index === searchIndex}
                            className={index === searchIndex ? 'active' : ''}
                            onMouseDown={(e) => e.preventDefault()}
                            onMouseEnter={() => setSearchIndex(index)}
                            onClick={() => chooseSearchResult(item)}>
                            <span className="global-search-thumb"
                              style={item.client ? { background: `${item.client.color}22`, color: item.client.color } : undefined}>
                              {meta?.logoUrl
                                ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} />
                                : item.client ? initials(item.client.name)
                                  : <Icon name={item.icon} size={18} />}
                            </span>
                            <span className="global-search-copy">
                              <strong>{item.title}</strong>
                              <small>{item.sub}</small>
                            </span>
                            <Icon name="chevronRight" size={16} />
                          </button>
                        );
                      })}
                    </div>
                  )) : (
                    <div className="global-search-empty">
                      Nada bate com “{search.trim()}”. Enter busca no Planejamento.
                    </div>
                  )}
                </div>
              ) : null}
            </div>
            <span className="spacer" />
            <button type="button" className="button green link-cta"
              aria-label="Links de Aprovação" onClick={() => setView('links')}>
              <Icon name="link" size={16} />
              <span>Links de Aprovação</span>
            </button>
            <button type="button" className="icon-btn bell-btn" aria-haspopup="dialog"
              aria-expanded={notifOpen}
              aria-label={unreadNotifications.length
                ? `Notificações, ${unreadNotifications.length} não lida(s)` : 'Notificações'}
              onClick={() => { setFocusOpen(false); setNotifOpen((o) => !o); }}>
              <Icon name="bell" size={19} />
              {unreadNotifications.length ? (
                <span className="bell-badge">
                  {unreadNotifications.length > 9 ? '9+' : unreadNotifications.length}
                </span>
              ) : null}
            </button>
            <button className="icon-btn theme-btn" onClick={toggleTheme} aria-label="Alternar tema">
              <span key={theme} className="theme-icon">
                <Icon name={theme === 'light' ? 'moon' : 'sun'} size={18} />
              </span></button>
            <button type="button" className="button post-cta" disabled={busy} aria-label="Novo post"
              onClick={() => setPostModal({})}>
              <Icon name="plus" size={17} />
              <span className="only-desktop">Novo post</span><span className="only-mobile">Post</span>
            </button>
          </div>
          {focusClient && focusMeta
            && (focusMeta.brandFonts || focusClient.tone_of_voice || focusClient.stage !== 'Ativo') ? (
            <div className="focus-strip">
              {focusMeta.brandFonts ? <span>Fonte: {focusMeta.brandFonts}</span> : null}
              {focusClient.tone_of_voice ? <span className="truncate">Tom de voz: {focusClient.tone_of_voice}</span> : null}
              {focusClient.stage !== 'Ativo' ? (
                <span className="badge amber"><i />Etapa {focusClient.stage} — fora do seletor de ativos; gerencie em Clientes/CRM</span>
              ) : null}
            </div>
          ) : null}
        </header>

        <div className="content-scroll"><div className="content">
        {view === 'dashboard' && (
          <section className="reveal" key="dashboard">
            <div className="dash-hero">
              <div className="dash-hero-main">
                <p className="dash-hero-eyebrow">
                  {todayLabel.charAt(0).toUpperCase() + todayLabel.slice(1)}
                  {userEmail ? ` · ${userEmail}` : ''}
                </p>
                <h1>{greeting()}{focusClient ? `! Foco em ${focusClient.name}` : '! Visão da agência'}</h1>
                <p className="dash-hero-sub">
                  {focusClient
                    ? `${pendingPosts.length} post(s) aguardando aprovação · ${next7Total} nos próximos 7 dias · onboarding ${onboardingPct}%`
                    : `${activeClients.length} cliente(s) ativo(s) de ${clients.length} no cadastro · ${pendingPosts.length} aguardando aprovação · ${next7Total} post(s) nos próximos 7 dias`}
                </p>
                <div className="dash-hero-chips">
                  <button type="button" onClick={() => { setClientStageFilter('Ativo'); setView('clientes'); }}>
                    <strong><AnimatedNumber value={activeClients.length} /></strong> clientes ativos
                  </button>
                  <button type="button" onClick={() => {
                    const d = new Date(); setMonthCursor(new Date(d.getFullYear(), d.getMonth(), 1));
                    setPlanMode('calendario'); setCalMode('mensal'); setView('planejamento');
                  }}>
                    <strong><AnimatedNumber value={monthPosts} /></strong> posts no mês
                  </button>
                  <button type="button" onClick={() => setView('metricas')}>
                    <strong><AnimatedNumber value={publishedCount} /></strong> publicados
                  </button>
                  <button type="button" onClick={() => openClientArea('crm')}>
                    <strong>{onboardingPct}%</strong> onboarding
                  </button>
                </div>
              </div>
              {/* Gabriel, 23/12: sem botões no hero — o versículo do
                  dia ocupa o lugar deles, elegante. Desligado nas
                  Configurações, a coluna some e o hero respira. */}
              {dailyVerse ? (
                <div className="dash-hero-actions">
                  <blockquote className="hero-verse">
                    <p>“{dailyVerse.text}”</p>
                    {dailyVerse.reference ? (
                      <footer>{dailyVerse.reference}{verseSettings.mode === 'auto' ? ' · NAA' : ''}</footer>
                    ) : null}
                  </blockquote>
                </div>
              ) : null}
            </div>

            {clients.length === 0 ? (
              <Empty title="Seu ecossistema está pronto para começar"
                text="Cadastre o primeiro cliente ou carregue a demonstração fictícia para conhecer cada módulo."
                action={<div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
                  <button className="button" onClick={() => setClientModal({})}>Novo cliente</button>
                  <button className="button ghost" disabled={busy} onClick={() => run(async () => {
                    const created = await importDemoData(clients);
                    return `${created} cliente(s) de demonstração importados.`;
                  })}>Carregar demonstração</button></div>} />
            ) : (<>
              <div className="dash-layout-bar">
                <span>⠿ arraste os blocos para reorganizar a Início · clique num bloco para abrir a seção dele</span>
                {dashOrder.join() !== DEFAULT_DASH_ORDER.join() ? (
                  <button type="button" className="link-action violet" onClick={restoreDashOrder}>
                    Restaurar layout padrão
                  </button>
                ) : null}
              </div>
              <div className="dash-blocks" ref={dashBlocksRef}>
              <DashBlock {...dashBlockProps('kpis')}>
              <div className="grid metrics dash-kpis">
                <button type="button" className="kpi big reveal" style={{ animationDelay: '0ms' }}
                  onClick={() => openApprovalQueue(pendingPosts[0])}>
                  <small style={{ color: 'var(--pink)' }}>Aguardando aprovação</small>
                  <strong style={{ color: 'var(--pink)' }}><AnimatedNumber value={pendingPosts.length} /></strong>
                  <span className="hint">na fila do cliente aprovar →</span>
                  <span className="kpi-bar"><i style={{ width: `${scopedPosts.length ? Math.min(100, (pendingPosts.length / scopedPosts.length) * 100) : 0}%`, background: 'var(--pink)' }} /></span>
                </button>
                <button type="button" className="kpi big reveal" style={{ animationDelay: '40ms' }}
                  onClick={() => openApprovalQueue(adjustmentPosts[0])}>
                  <small style={{ color: 'var(--red)' }}>Ajustes solicitados</small>
                  <strong style={{ color: 'var(--red)' }}><AnimatedNumber value={adjustmentPosts.length} /></strong>
                  <span className="hint">cliente pediu mudança na peça →</span>
                  <span className="kpi-bar"><i style={{ width: `${scopedPosts.length ? Math.min(100, (adjustmentPosts.length / scopedPosts.length) * 100) : 0}%`, background: 'var(--red)' }} /></span>
                </button>
                <button type="button" className="kpi big reveal" style={{ animationDelay: '80ms' }}
                  onClick={() => { setPlanMode('calendario'); setCalMode('semanal'); setView('planejamento'); }}>
                  <small style={{ color: 'var(--accent2)' }}>Próximos 7 dias</small>
                  <strong style={{ color: 'var(--accent2)' }}><AnimatedNumber value={next7Total} /></strong>
                  <span className="hint">posts com data na semana →</span>
                  <span className="kpi-bar"><i style={{ width: `${monthPosts ? Math.min(100, (next7Total / monthPosts) * 100) : 0}%`, background: 'var(--accent2)' }} /></span>
                </button>
                <button type="button" className="kpi big reveal" style={{ animationDelay: '120ms' }}
                  onClick={() => { setPlanMode('lista'); setView('planejamento'); }}>
                  <small style={{ color: latePosts.length ? 'var(--red)' : 'var(--green)' }}>Atrasados</small>
                  <strong style={{ color: latePosts.length ? 'var(--red)' : 'var(--green)' }}><AnimatedNumber value={latePosts.length} /></strong>
                  <span className="hint">{latePosts.length ? 'data vencida ainda no fluxo →' : 'tudo em dia por aqui ✓'}</span>
                  <span className="kpi-bar"><i style={{ width: `${scopedPosts.length ? Math.min(100, (latePosts.length / scopedPosts.length) * 100) : 0}%`, background: latePosts.length ? 'var(--red)' : 'var(--green)' }} /></span>
                </button>
              </div>
              </DashBlock>

              {showDashAlert ? (
                <DashBlock {...dashBlockProps('alerta')}>
                <button type="button" className="dash-alert" onClick={() => {
                  if (adjustmentPosts.length) openApprovalQueue(adjustmentPosts[0]);
                  else if (bottleneck && bottleneck.count >= 3) openKanbanStatus(bottleneck.status);
                  else { setPlanMode('lista'); setView('planejamento'); }
                }}>
                  <Icon name="zap" size={17} />
                  <span>
                    <strong>Atenção ao fluxo:</strong>{' '}
                    {[latePosts.length ? `${latePosts.length} atrasado(s)` : '',
                      adjustmentPosts.length ? `${adjustmentPosts.length} ajuste(s) esperando você` : '',
                      bottleneck && bottleneck.count >= 3 ? `gargalo em “${postStatusLabel(bottleneck.status)}” (${bottleneck.count} posts)` : '']
                      .filter(Boolean).join(' · ')}
                  </span>
                  <span className="dash-alert-cta">Resolver →</span>
                </button>
                </DashBlock>
              ) : null}

              <DashBlock {...dashBlockProps('funil', () => openClientArea('crm'))}>
                <article className="card home-graph">
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <h2>Funil de clientes · {focusClient ? focusClient.name : 'todos os clientes'}</h2>
                    <button type="button" className="link-action violet" onClick={() => openClientArea('crm')}>
                      Abrir CRM →
                    </button>
                  </div>
                  <p className="muted small" style={{ margin: '0 0 14px' }}>
                    {scopedClients.length} cliente(s) no funil · {activeClients.length} ativo(s) no seletor ·
                    onboarding {onboardingTotals.done}/{onboardingTotals.total} itens ({onboardingPct}%)
                  </p>
                  <div className="graph-rows">
                    {crmCounts.map(({ stage, count }) => (
                      <button key={stage} type="button" className="graph-row"
                        aria-label={`${stage}: ${count} cliente(s). Abrir CRM nesta etapa`}
                        onClick={() => openCrmStage(stage)}>
                        <span className="graph-label">
                          <i style={{ background: STAGE_COLOR[stage] }} />{stage}
                        </span>
                        <span className="graph-track">
                          <span className="graph-fill" style={{
                            width: `${count ? Math.max(7, (count / crmMax) * 100) : 0}%`,
                            background: STAGE_COLOR[stage],
                          }} />
                        </span>
                        <strong>{count}</strong>
                      </button>
                    ))}
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <strong style={{ fontSize: 13 }}>Progresso de onboarding</strong>
                      <span className="muted small">{onboardingPct}%</span>
                    </div>
                    <div className="progress" style={{ marginTop: 7 }}>
                      <i style={{ width: `${onboardingPct}%`, background: 'var(--green)' }} />
                    </div>
                  </div>
                  <div className="chips" style={{ marginTop: 14 }}>
                    <button type="button" className="chip" onClick={() => setView('clientes')}>
                      <Icon name="users" size={14} /> Cadastro de clientes
                    </button>
                    {scopedClients.slice(0, 5).map((client) => (
                      <button key={client.id} type="button" className="chip"
                        onClick={() => { setFocusId(client.id); setView('clientes'); }}>
                        <span className="client-dot" style={{ background: client.color, marginTop: 0 }} />
                        {client.name} · {client.stage}
                      </button>
                    ))}
                  </div>
                </article>
              </DashBlock>

              <DashBlock {...dashBlockProps('pipeline', () => { setPlanMode('kanban'); setView('planejamento'); })}>
                <article className="card home-graph">
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <h2>Pipeline editorial · {focusClient ? focusClient.name : 'todos os clientes'}</h2>
                    <button type="button" className="link-action violet"
                      onClick={() => { setPlanMode('kanban'); setView('planejamento'); }}>
                      Abrir Kanban →
                    </button>
                  </div>
                  <p className="muted small" style={{ margin: '0 0 14px' }}>
                    {scopedPosts.length} post(s) no fluxo · {pendingPosts.length} aguardando aprovação
                    {adjustmentPosts.length ? ` · ${adjustmentPosts.length} ajuste(s) solicitado(s)` : ''}
                    {bottleneck?.count ? ` · gargalo: ${postStatusLabel(bottleneck.status)}` : ''}
                  </p>
                  <div className="mini-pipeline">
                    {kanbanCounts.map(({ status, count }) => (
                      <button key={status} type="button" className="mini-stage"
                        aria-label={`${postStatusLabel(status)}: ${count} post(s). Abrir Kanban nesta etapa`}
                        onClick={() => openKanbanStatus(status)}>
                        <span className="bar" style={{ display: 'block', background: STATUS_COLOR[status] }} />
                        <strong>{count}</strong>
                        <span>{postStatusLabel(status)}</span>
                        <span className="mini-track">
                          <span className="graph-fill" style={{
                            width: `${count ? Math.max(9, (count / kanbanMax) * 100) : 0}%`,
                            background: STATUS_COLOR[status],
                          }} />
                        </span>
                      </button>
                    ))}
                  </div>
                </article>
              </DashBlock>

              <DashBlock {...dashBlockProps('semana', () => { setPlanMode('calendario'); setCalMode('semanal'); setView('planejamento'); })}>
                  <article className="card">
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                      <h2>Próximos 7 dias</h2>
                      <button type="button" className="link-action violet" onClick={() => setView('planejamento')}>
                        Calendário →
                      </button>
                    </div>
                    <p className="muted small" style={{ margin: '0 0 16px' }}>
                      {next7Total} post(s) com data na semana{focusClient ? ` de ${focusClient.name}` : ''}.
                    </p>
                    <div className="week-chart">
                      {next7Days.map((day, i) => (
                        <button key={i} type="button" className={`week-day${i === 0 ? ' today' : ''}`}
                          aria-label={`${day.label} dia ${day.dayNum}: ${day.count} post(s). Abrir calendário neste dia`}
                          onClick={() => openPlanDay(day.iso)}>
                          <strong>{day.count}</strong>
                          <span className="week-bar-wrap">
                            <span className="week-bar" style={{
                              height: `${day.count ? Math.max(14, (day.count / next7Max) * 100) : 4}%`,
                            }} />
                          </span>
                          <span className="week-label">{day.label}</span>
                          <span className="week-num">{day.dayNum}</span>
                        </button>
                      ))}
                    </div>
                  </article>
              </DashBlock>

              <DashBlock {...dashBlockProps('captacoes', () => { setPlanMode('calendario'); setView('planejamento'); })}>
                  <article className="card capture-card">
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                      <h2>📸 Próximas captações</h2>
                      <button type="button" className="button ghost small"
                        onClick={(e) => { e.stopPropagation(); setCaptureModal({}); }}>
                        <Icon name="plus" size={14} /> Captação
                      </button>
                    </div>
                    <p className="muted small" style={{ margin: '0 0 14px' }}>
                      {nextCaptures.length
                        ? `${nextCaptures.length} captação(ões) agendada(s)${focusClient ? ` de ${focusClient.name}` : ''} — o cliente vê a próxima no portal.`
                        : `Nenhuma captação agendada${focusClient ? ` para ${focusClient.name}` : ''}. Marque o dia de gravar/fotografar e o cliente fica ciente pelo portal.`}
                    </p>
                    {nextCaptures.length ? (
                      <div className="grid" style={{ gap: 8 }}>
                        {nextCaptures.slice(0, 4).map((capture) => {
                          const client = clientById(capture.clientId);
                          const time = captureTimeLabel(capture);
                          return (
                            <button key={capture.id} type="button" className="queue-row capture-row"
                              onClick={(e) => { e.stopPropagation(); setCaptureModal({ capture }); }}>
                              <span className="capture-icon" aria-hidden="true">
                                <Icon name="camera" size={17} />
                              </span>
                              <span className="grow">
                                <strong>{capture.title}</strong>
                                <small>
                                  {client?.name ?? 'Cliente'} · {captureDateLabel(capture.date)}
                                  {time ? ` · ${time}` : ''}
                                  {capture.location ? ` · ${capture.location}` : ''}
                                </small>
                                {capture.agenda ? <small className="clamp2">{capture.agenda}</small> : null}
                              </span>
                              <span className="badge capture-badge"><i />{capture.status}</span>
                            </button>
                          );
                        })}
                        {nextCaptures.length > 4 ? (
                          <button type="button" className="link-action violet" style={{ justifySelf: 'start' }}
                            onClick={() => { setPlanMode('calendario'); setView('planejamento'); }}>
                            + {nextCaptures.length - 4} no calendário →
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
              </DashBlock>

              <DashBlock {...dashBlockProps('proximos', () => setView('planejamento'))}>
                  <article className="card">
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
                      <h2>Próximos conteúdos</h2>
                      <button className="button ghost small" onClick={() => setView('planejamento')}>Ver planejamento</button>
                    </div>
                    {upcoming.length === 0
                      ? <p className="muted" style={{ margin: 0 }}>Nada agendado para os próximos dias. Que tal criar o próximo post?</p>
                      : <div className="grid two">{upcoming.map((post) => <PostCard key={post.id} post={post} />)}</div>}
                  </article>
              </DashBlock>

              <DashBlock {...dashBlockProps('fila', () => openApprovalQueue(approvalQueue[0]))}>
                  <article className="card">
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                      <h2>Fila de aprovação</h2>
                      <button type="button" className="link-action violet" onClick={() => setView('aprovacoes')}>
                        Abrir fila →
                      </button>
                    </div>
                    {approvalQueue.length === 0 ? (
                      <p className="muted" style={{ margin: 0 }}>
                        Nenhum post esperando o cliente. Mova um post para “Aguardando Aprovação”
                        e gere o link para ele entrar aqui.
                      </p>
                    ) : (
                      <div className="grid" style={{ gap: 8 }}>
                        {approvalQueue.slice(0, 5).map((post) => {
                          const client = clientById(post.client_id);
                          return (
                            <button key={post.id} type="button" className="queue-row"
                              onClick={() => { setSelectedApprovalId(post.id); setView('aprovacoes'); }}>
                              <span className="client-dot" style={{ background: client?.color ?? '#11114e', marginTop: 0 }} />
                              <span className="grow">
                                <strong>{post.title}</strong>
                                <small>{client?.name ?? 'Cliente'} · {formatDate(post.scheduled_at)} · {networkLabel(post.network)}</small>
                              </span>
                              <StatusBadge status={post.status} />
                            </button>
                          );
                        })}
                        {approvalQueue.length > 5 ? (
                          <button type="button" className="link-action violet" style={{ justifySelf: 'start' }}
                            onClick={() => setView('aprovacoes')}>
                            + {approvalQueue.length - 5} na fila →
                          </button>
                        ) : null}
                      </div>
                    )}
                  </article>
              </DashBlock>

              <DashBlock {...dashBlockProps('saude', () => setView('clientes'))}>
                  <article className="card">
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                      <h2>Saúde dos clientes {focusClient ? '' : 'ativos'}</h2>
                      <button type="button" className="link-action violet" onClick={() => setView('clientes')}>
                        Todos os clientes →
                      </button>
                    </div>
                    {healthClients.length === 0 ? (
                      <p className="muted" style={{ margin: 0 }}>
                        Nenhum cliente Ativo ainda. Arraste um cliente para Ativo no CRM e ele
                        passa a aparecer aqui e no seletor de foco.
                      </p>
                    ) : (
                      <div className="grid" style={{ gap: 14 }}>
                        {healthClients.slice(0, 6).map((h) => {
                          const meta = parseClientMeta(h.client.notes);
                          const pct = h.total ? Math.round((h.ready / h.total) * 100) : 0;
                          const tone = h.late || h.adjustments ? 'var(--red)'
                            : h.waiting ? 'var(--amber)' : 'var(--green)';
                          return (
                            <div key={h.client.id} className="health-row">
                              <button type="button" className="health-main"
                                onClick={() => { setFocusId(h.client.id); setView('planejamento'); }}>
                                <span className={`avatar${meta.logoUrl ? ' has-logo' : ''}`} style={meta.logoUrl ? undefined : { background: h.client.color }}>
                                  {meta.logoUrl ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} /> : initials(h.client.name)}
                                </span>
                                <span className="grow">
                                  <strong style={{ fontSize: 14 }}>
                                    <i className="health-dot" style={{ background: tone }} />{h.client.name}
                                  </strong>
                                  <small>
                                    {h.waiting} aguardando · {h.adjustments} ajuste(s) · {h.late} atrasado(s)
                                    {' '}· onboarding {h.onboardingPct}%
                                  </small>
                                  <span className="progress thin" style={{ marginTop: 7 }}>
                                    <i style={{ width: `${pct}%`, background: h.client.color }} />
                                  </span>
                                  <small>{h.ready}/{h.total} posts prontos ou publicados · {pct}%</small>
                                </span>
                              </button>
                              <button type="button" className="icon-btn" disabled={busy}
                                aria-label={`Gerar Link de Aprovação de ${h.client.name}`}
                                title="Gerar Link de Aprovação (WhatsApp)"
                                onClick={() => openLinkModal(h.client)}>
                                <Icon name="link" size={16} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </article>
              </DashBlock>

              <DashBlock {...dashBlockProps('atividade', () => setView('configuracoes'))}>
                  <article className="card">
                    <h2 style={{ marginBottom: 12 }}>Atividade recente</h2>
                    {activity.length === 0
                      ? <p className="muted" style={{ margin: 0 }}>Aprovações, ajustes e automações aparecem aqui conforme acontecem.</p>
                      : <div className="grid" style={{ gap: 4 }}>{activity.slice(0, 8).map((item) => (
                        <button key={item.id} type="button" className="activity-row"
                          onClick={() => openActivity(item)}>
                          <span className="activity-dot"><Icon name="zap" size={15} /></span>
                          <span className="grow">
                            <span style={{ fontSize: 14 }}>{stripPinMarker(item.detail) || item.event}</span>
                            <small>{item.client_id ? `${clientById(item.client_id)?.name ?? 'Cliente'} · ` : ''}{relativeTime(item.created_at)}</small>
                          </span>
                          {item.event === 'automation_alert' ? <span className="badge amber">alerta</span> : null}
                        </button>))}</div>}
                  </article>
              </DashBlock>
              </div>
              {dashDrag ? (
                <div className="nav-drag-ghost" style={{ left: dashDrag.x, top: dashDrag.y }} aria-hidden="true">
                  ⠿ {DASH_LABELS[dashDrag.id] ?? dashDrag.id}
                </div>
              ) : null}
            </>)}
          </section>
        )}

        {view === 'clientes' && (() => {
          const term = clientSearch.trim().toLowerCase();
          const visibleClients = clients.filter((c) =>
            (clientStageFilter === 'Todas' || c.stage === clientStageFilter)
            && (!term || `${c.name} ${c.handle ?? ''} ${c.niche ?? ''} ${parseClientMeta(c.notes).contact ?? ''}`
              .toLowerCase().includes(term)));
          const waitingTotal = posts.filter((post) => post.status === 'Aguardando Aprovação').length;
          return (
          <section className="reveal" key="clientes">
            <div className="section-head">
              <div><h1>Clientes</h1>
                <p>Cadastro completo de todos os clientes e leads — o seletor “Cliente em foco” mostra só os Ativos.</p></div>
              <button className="button" onClick={() => setClientModal({})}>
                <Icon name="plus" size={17} /> Novo cliente</button>
            </div>
            <div style={{ marginBottom: 16 }}>
              <Segmented value={clientTab} onChange={openClientArea} ariaLabel="Área de clientes"
                options={[['cadastro', 'users', 'Cadastro'],
                  ['contas', 'chart', 'Contas conectadas'],
                  ['senhas', 'lock', 'Senhas e Acessos'],
                  ['crm', 'kanban', 'CRM'],
                  ['onboarding', 'clipboard', 'Onboarding']]} />
            </div>
            {clientTab === 'contas' ? (
              <article className="card">
                <h2 style={{ marginTop: 0 }}>Contas conectadas</h2>
                <p className="hint" style={{ fontSize: 13 }}>
                  Contas das redes ligadas pra métricas e relatórios, agrupadas por
                  cliente. Conecte, vincule, desvincule ou desconecte por aqui —
                  o cadastro de cada cliente continua limpo.
                </p>
                <ClientMetricsConnect client={null} clients={clients} overview
                  focusClientId={focusId}
                  onEditClient={(c) => setClientModal({ client: c })}
                  notify={(text) => { setMessage(text); setError(''); }}
                  fail={(text) => setError(text)}
                  onChanged={() => { void load(); }}
                  onCreateTestClient={createGabrielTeste} />
              </article>
            ) : clientTab === 'senhas' ? (
              <CredentialsSection clients={clients} focusClient={focusClient}
                credentials={scopedCredentials} templates={messageTemplates} busy={busy}
                notify={(text) => { setMessage(text); setError(''); }}
                fail={(text) => setError(text)}
                onSave={async (credential) => {
                  setBusy(true); setError(''); setMessage('');
                  try {
                    await saveAsset({
                      id: credential.id, client_id: credential.clientId, kind: CREDENTIAL_KIND,
                      title: credentialTitle(credential),
                      content: serializeCredential(credential), url: null,
                    });
                    await load();
                    setMessage(credential.id ? 'Acesso atualizado.' : 'Acesso criado.');
                    return true;
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Não consegui salvar o acesso.');
                    return false;
                  } finally { setBusy(false); }
                }}
                onDelete={(credential) => {
                  if (!credential.id) return;
                  void run(async () => { await deleteRow('assets', credential.id as string); },
                    'Acesso excluído.');
                }} />
            ) : (<>
            <div className="registry-stats">
              <button type="button" className="registry-stat" onClick={() => setClientStageFilter('Todas')}>
                <strong><AnimatedNumber value={clients.length} /></strong><span>no cadastro</span>
              </button>
              <button type="button" className="registry-stat" onClick={() => setClientStageFilter('Ativo')}>
                <strong style={{ color: 'var(--green)' }}><AnimatedNumber value={activeClients.length} /></strong>
                <span>ativos (no seletor)</span>
              </button>
              <button type="button" className="registry-stat" onClick={() => openClientArea('crm')}>
                <strong style={{ color: 'var(--amber)' }}><AnimatedNumber value={clients.length - activeClients.length} /></strong>
                <span>em outras etapas · CRM</span>
              </button>
              <button type="button" className="registry-stat" onClick={() => setView('aprovacoes')}>
                <strong style={{ color: 'var(--pink)' }}><AnimatedNumber value={waitingTotal} /></strong>
                <span>posts aguardando aprovação</span>
              </button>
            </div>
            <div className="registry-toolbar">
              <div className="search-pill registry-search">
                <Icon name="search" size={17} />
                <input aria-label="Buscar cliente" placeholder="Buscar por nome, @, nicho ou contato…"
                  value={clientSearch} onChange={(e) => setClientSearch(e.target.value)} />
              </div>
              <label className="registry-filter">Etapa
                <SelectControl ariaLabel="Filtrar por etapa" value={clientStageFilter}
                  onChange={setClientStageFilter}
                  options={[{ value: 'Todas', label: `Todas as etapas (${clients.length})` },
                    ...CLIENT_STAGES.map((stage) => ({
                      value: stage,
                      label: `${stage} (${clients.filter((c) => c.stage === stage).length})`,
                      color: STAGE_COLOR[stage],
                    }))]} />
              </label>
              <span className="muted small">{visibleClients.length} de {clients.length} cliente(s)</span>
            </div>
            {clients.length === 0 ? (
              <Empty title="Nenhum cliente cadastrado"
                text="Cadastre o primeiro cliente ou lead. Quando ele chegar em Ativo no CRM, passa a aparecer no seletor Cliente em foco."
                action={<button className="button" style={{ marginTop: 16 }} onClick={() => setClientModal({})}>Novo cliente</button>} />
            ) : visibleClients.length === 0 ? (
              <Empty title="Nada por aqui com esse filtro"
                text="Nenhum cliente bate com a busca/etapa escolhida."
                action={<button className="button ghost" style={{ marginTop: 16 }}
                  onClick={() => { setClientSearch(''); setClientStageFilter('Todas'); }}>Limpar busca e filtro</button>} />
            ) : (
              <div className="registry-grid">
                {visibleClients.map((client) => {
                  const meta = parseClientMeta(client.notes);
                  const onboarding = meta.onboarding?.length ? meta.onboarding : DEFAULT_ONBOARDING;
                  const done = onboarding.filter((i) => i.done).length;
                  const clientPosts = posts.filter((post) => post.client_id === client.id);
                  const waiting = clientPosts.filter((post) => post.status === 'Aguardando Aprovação').length;
                  const adjustments = clientPosts.filter((post) => post.status === 'Em Revisão (Ajuste Solicitado)').length;
                  return (
                    <article key={client.id} className={`client-card registry-card ${focusId === client.id ? 'selected' : ''}`}>
                      <header>
                        <span className={`avatar large${meta.logoUrl ? ' has-logo' : ''}`} style={meta.logoUrl ? undefined : { background: client.color }}>
                          {meta.logoUrl ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} /> : initials(client.name)}
                        </span>
                        <div className="grow">
                          <strong style={{ fontSize: 16 }}>{client.name}</strong>
                          <small>{[client.handle, client.niche].filter(Boolean).join(' · ') || 'Sem @ / nicho cadastrado'}</small>
                        </div>
                        <StageBadge stage={client.stage} />
                      </header>
                      <small style={{ margin: 0 }}>
                        {[meta.contact, meta.whatsapp, meta.email].filter(Boolean).join(' · ') || 'Contato não cadastrado'}
                      </small>
                      <div>
                        <div className="row" style={{ justifyContent: 'space-between' }}>
                          <strong style={{ fontSize: 13 }}>Onboarding</strong>
                          <span className="muted small">{done}/{onboarding.length}</span>
                        </div>
                        <div className="progress" style={{ marginTop: 7 }}>
                          <i style={{ width: `${onboarding.length ? (done / onboarding.length) * 100 : 0}%`, background: client.color }} />
                        </div>
                      </div>
                      <div className="chips">
                        <span className="badge">{clientPosts.length} post(s)</span>
                        {waiting ? <span className="badge pink"><i />{waiting} aguardando aprovação</span> : null}
                        {adjustments ? <span className="badge red"><i />{adjustments} ajuste(s)</span> : null}
                        {focusId === client.id ? <span className="badge green"><i />Em foco</span> : null}
                      </div>
                      <div className="row">
                        <button type="button" className="button small grow"
                          onClick={() => { setFocusId(client.id); setView('planejamento'); }}>
                          Abrir workspace →
                        </button>
                        <button type="button" className="button green small grow" disabled={busy}
                          onClick={() => openLinkModal(client)}>
                          <Icon name="link" size={14} /> Gerar Link de Aprovação
                        </button>
                      </div>
                      <div className="row">
                        <button type="button" className="button ghost small" onClick={() => setClientModal({ client })}>
                          <Icon name="pencil" size={14} /> Editar</button>
                        <button type="button" className="button ghost small" onClick={() => openClientArea('crm')}>
                          <Icon name="kanban" size={14} /> Ver no CRM</button>
                        <button type="button" className="button danger small" onClick={() => askDeleteClient(client)}>
                          <Icon name="trash" size={14} /> Excluir</button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            </>)}
          </section>
          );
        })()}

        {view === 'crm' && (
          <section className="reveal" key="crm">
            <div className="section-head">
              <div><h1>Clientes</h1>
                <p>CRM: arraste os clientes entre as etapas pela alça ⠿ ou pressionando e segurando — ou mude a etapa editando o cliente.</p></div>
              <button className="button" onClick={() => setClientModal({})}>
                <Icon name="plus" size={17} /> Novo cliente / lead</button>
            </div>
            <div style={{ marginBottom: 16 }}>
              <Segmented value={clientTab} onChange={openClientArea} ariaLabel="Área de clientes"
                options={[['cadastro', 'users', 'Cadastro'],
                  ['contas', 'chart', 'Contas conectadas'],
                  ['senhas', 'lock', 'Senhas e Acessos'],
                  ['crm', 'kanban', 'CRM'],
                  ['onboarding', 'clipboard', 'Onboarding']]} />
            </div>
            {scopedClients.length === 0
              ? <Empty title="Nenhum cliente por aqui"
                  text="Cadastre o primeiro cliente ou lead para começar o onboarding."
                  action={<button className="button" style={{ marginTop: 16 }} onClick={() => setClientModal({})}>Novo cliente</button>} />
              : <div className="stage-columns crm">
                {CLIENT_STAGES.map((stage) => {
                  const column = scopedClients.filter((c) => c.stage === stage
                    && `${c.name} ${c.handle ?? ''} ${c.niche ?? ''}`.toLowerCase().includes(search.toLowerCase()));
                  return (
                    <section key={stage} data-drop-kind="client" data-drop-value={stage}
                      data-crm-stage={stage}
                      className={`stage-col ${dragOver === `client:${stage}` ? 'over' : ''}${crmHighlight === stage ? ' highlight' : ''}`}>
                      <header><StageBadge stage={stage} /><span className="badge">{column.length}</span></header>
                      {column.length === 0
                        ? <div className="stage-empty">Nenhum cliente aqui. Arraste um card para esta etapa.</div>
                        : column.map((client) => {
                          const meta = parseClientMeta(client.notes);
                          const onboarding = meta.onboarding?.length ? meta.onboarding : DEFAULT_ONBOARDING;
                          const done = onboarding.filter((i) => i.done).length;
                          return (
                            <article key={client.id} className={`client-card draggable-card ${focusId === client.id ? 'selected' : ''}${landedId === client.id ? ' landed' : ''}`}
                              onPointerDown={(e) => startDrag(e, 'client', client.id, client.name, stage)}>
                              <header>
                                <span className={`avatar${meta.logoUrl ? ' has-logo' : ''}`} style={meta.logoUrl ? undefined : { background: client.color }}>
                                  {meta.logoUrl ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} /> : initials(client.name)}
                                </span>
                                <div className="grow"><strong style={{ fontSize: 14 }}>{client.name}</strong>
                                  <small>{client.handle || ''}{client.niche ? ` · ${client.niche}` : ''}</small></div>
                                <span className="drag-handle" data-drag-handle aria-hidden="true" title="Arrastar para outra etapa">⠿</span>
                              </header>
                              <div className="swatches">
                                {brandHexes(meta, client.color).map((hex) => <i key={hex} style={{ background: hex }} />)}
                              </div>
                              <small style={{ margin: 0 }}>
                                {[meta.contact, meta.whatsapp, meta.email].filter(Boolean).join(' · ') || 'Contato não cadastrado'}
                              </small>
                              {meta.objectives ? <p className="muted clamp2" style={{ margin: 0, fontSize: 13 }}>{meta.objectives}</p> : null}
                              <div>
                                <div className="row" style={{ justifyContent: 'space-between' }}>
                                  <strong style={{ fontSize: 13 }}>Onboarding</strong>
                                  <span className="muted small">{done}/{onboarding.length}</span>
                                </div>
                                <div className="progress" style={{ margin: '7px 0 10px' }}>
                                  <i style={{ width: `${onboarding.length ? (done / onboarding.length) * 100 : 0}%`, background: client.color }} />
                                </div>
                                <details>
                                  <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, color: 'var(--accent2)' }}>
                                    Ver checklist de onboarding
                                  </summary>
                                  <div className="grid" style={{ gap: 6, marginTop: 8 }}>
                                  {onboarding.map((item, index) => (
                                    <label className={`checkline ${item.done ? 'done' : ''}`} key={`${item.label}-${index}`}>
                                      <input type="checkbox" checked={item.done} onChange={(e) => {
                                        const next = onboarding.map((it, i) => i === index ? { ...it, done: e.target.checked } : it);
                                        run(async () => {
                                          await saveClient({ ...client, notes: serializeClientMeta({ ...meta, onboarding: next }) });
                                        }, 'Onboarding atualizado.');
                                      }} />
                                      <span>{item.label}</span>
                                    </label>
                                  ))}
                                  </div>
                                </details>
                              </div>
                              {(meta.briefing || client.tone_of_voice || meta.brandFonts) ? (
                                <div className="grid" style={{ gap: 6, fontSize: 13 }}>
                                  {meta.audience ? <p style={{ margin: 0 }}><strong>Público:</strong> <span className="muted">{meta.audience}</span></p> : null}
                                  {client.tone_of_voice ? <p style={{ margin: 0 }}><strong>Tom de voz:</strong> <span className="muted">{client.tone_of_voice}</span></p> : null}
                                  {meta.briefing ? <p className="clamp2" style={{ margin: 0 }}><strong>Briefing:</strong> <span className="muted">{meta.briefing}</span></p> : null}
                                  {meta.brandFonts ? <p style={{ margin: 0 }}><strong>Fontes:</strong> <span className="muted">{meta.brandFonts}</span></p> : null}
                                </div>
                              ) : <p className="muted" style={{ margin: 0, fontSize: 13 }}>Briefing e brandbook ainda vazios — edite o cliente para preencher.</p>}
                              <div className="row" style={{ justifyContent: 'space-between' }}>
                                <span className="muted small">⠿ arraste ou edite para mudar de etapa</span>
                                <button type="button" className="link-action" style={{ color: client.color }}
                                  onClick={() => { setFocusId(client.id); setView('planejamento'); }}>
                                  Abrir workspace →
                                </button>
                              </div>
                              <button className="button green wide" disabled={busy} onClick={() => openLinkModal(client)}>
                                <Icon name="link" size={15} /> Gerar Link de Aprovação (WhatsApp)
                              </button>
                              <div className="row">
                                <button className="button ghost small" onClick={() => setClientModal({ client })}>
                                  <Icon name="pencil" size={14} /> Editar / briefing</button>
                                <button className="button danger small"
                                  onClick={() => askDeleteClient(client)}>
                                  <Icon name="trash" size={14} /> Excluir</button>
                              </div>
                            </article>
                          );
                        })}
                    </section>
                  );
                })}
              </div>}
          </section>
        )}
        {view === 'onboarding' && (
          <section className="reveal" key="onboarding">
            <div className="section-head">
              <div><h1>Clientes</h1>
                <p>Onboarding: checklist e progresso de cada cliente{focusClient ? ` — foco em ${focusClient.name}` : ''}.</p></div>
              <button className="button" onClick={() => setClientModal({})}>
                <Icon name="plus" size={17} /> Novo cliente / lead</button>
            </div>
            <div style={{ marginBottom: 16 }}>
              <Segmented value={clientTab} onChange={openClientArea} ariaLabel="Área de clientes"
                options={[['cadastro', 'users', 'Cadastro'],
                  ['contas', 'chart', 'Contas conectadas'],
                  ['senhas', 'lock', 'Senhas e Acessos'],
                  ['crm', 'kanban', 'CRM'],
                  ['onboarding', 'clipboard', 'Onboarding']]} />
            </div>
            {scopedClients.length === 0
              ? <Empty title="Nenhum cliente por aqui"
                  text="Cadastre o primeiro cliente ou lead para começar o onboarding."
                  action={<button className="button" style={{ marginTop: 16 }} onClick={() => setClientModal({})}>Novo cliente</button>} />
              : <div className="grid" style={{ gap: 14 }}>
                {scopedClients.map((client) => {
                  const meta = parseClientMeta(client.notes);
                  const onboarding = meta.onboarding?.length ? meta.onboarding : DEFAULT_ONBOARDING;
                  const done = onboarding.filter((i) => i.done).length;
                  return (
                    <article key={client.id} className="card" style={{ display: 'grid', gap: 12 }}>
                      <header className="row" style={{ flexWrap: 'nowrap' }}>
                        <span className={`avatar${meta.logoUrl ? ' has-logo' : ''}`} style={meta.logoUrl ? undefined : { background: client.color }}>
                          {meta.logoUrl ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} /> : initials(client.name)}
                        </span>
                        <div className="grow"><strong style={{ fontSize: 15 }}>{client.name}</strong>
                          <small>{client.handle || ''}{client.niche ? ` · ${client.niche}` : ''} · etapa {client.stage}</small></div>
                        <strong style={{ fontSize: 14 }}>{done}/{onboarding.length}</strong>
                      </header>
                      <div className="progress">
                        <i style={{ width: `${onboarding.length ? (done / onboarding.length) * 100 : 0}%`, background: client.color }} />
                      </div>
                      <div className="grid" style={{ gap: 6 }}>
                        {onboarding.map((item, index) => (
                          <label className={`checkline ${item.done ? 'done' : ''}`} key={`${item.label}-${index}`}>
                            <input type="checkbox" checked={item.done} onChange={(e) => {
                              const next = onboarding.map((it, i) => i === index ? { ...it, done: e.target.checked } : it);
                              run(async () => {
                                await saveClient({ ...client, notes: serializeClientMeta({ ...meta, onboarding: next }) });
                              }, 'Onboarding atualizado.');
                            }} />
                            <span>{item.label}</span>
                          </label>
                        ))}
                      </div>
                      <div className="row">
                        <button type="button" className="button ghost small" onClick={() => setClientModal({ client })}>
                          <Icon name="pencil" size={14} /> Editar / briefing</button>
                        <button type="button" className="button ghost small" onClick={() => openClientArea('crm')}>
                          <Icon name="kanban" size={14} /> Ver no CRM</button>
                      </div>
                    </article>
                  );
                })}
              </div>}
          </section>
        )}
        {view === 'planejamento' && (
          <section className="reveal" key="planejamento">
            <div className="section-head">
              <div><h1>Central de Planejamento</h1>
                <p>{focusClient ? `Calendário editorial de ${focusClient.name}` : 'Calendário editorial de todos os clientes (cor = cliente)'}</p></div>
              <div className="row">
                {focusClient ? (
                  <button className="button green" disabled={busy} onClick={() => openLinkModal(focusClient)}>
                    <Icon name="link" size={16} /> Gerar Link de Aprovação (WhatsApp)</button>
                ) : null}
                <button className="button capture-button" onClick={() => setCaptureModal({})}>
                  <Icon name="camera" size={17} /> + Captação</button>
                <button className="button" onClick={() => setPostModal({})}>
                  <Icon name="plus" size={17} /> Novo post</button>
              </div>
            </div>
            <div className="row" style={{ marginBottom: 16, justifyContent: 'space-between' }}>
              <Segmented value={planMode} onChange={setPlanMode} ariaLabel="Visualização do planejamento"
                options={[['calendario', 'calendar', 'Calendário'], ['kanban', 'kanban', 'Kanban'], ['lista', 'list', 'Lista'], ['destrinchados', 'sparkles', 'Destrinchados']]} />
              {planMode === 'calendario' ? (
                <Segmented secondary value={calMode} onChange={setCalMode} ariaLabel="Período do calendário"
                  options={[['mensal', null, 'Mensal'], ['semanal', null, 'Semanal']]} />
              ) : null}
            </div>
            {planMode === 'destrinchados' ? (
              <PlanningsSection
                clients={clients} focusClient={focusClient}
                plannings={scopedPlannings} posts={posts} busy={busy}
                hasBigSeed={hasBigPlanningSeed}
                notify={(text) => { setMessage(text); setError(''); }}
                fail={(text) => setError(text)}
                copyText={copyText}
                onSave={savePlanningDoc}
                onDelete={deletePlanningDoc}
                onGenerate={generatePlanningContents}
                onChangeClient={changePlanningClient}
                onThrowAsPost={throwPlanningItemAsPost}
                onOpenPost={(post) => setPostModal({ post })}
                onCreateCapture={openCaptureFromPlanning} openTarget={planningOpenTarget}
              />
            ) : (() => {
              const visible = scopedPosts.filter((p) => `${p.title} ${p.caption ?? ''} ${p.network} ${p.format} ${clientById(p.client_id)?.name ?? ''}`
                .toLowerCase().includes(search.toLowerCase()));
              if (clients.length === 0) return <Empty title="Cadastre um cliente primeiro"
                text="O planejamento nasce vinculado a um cliente."
                action={<button className="button" style={{ marginTop: 16 }} onClick={() => setClientModal({})}>Novo cliente</button>} />;
              const visibleCaptures = scopedCaptures.filter((capture) =>
                `${capture.title} ${capture.agenda} ${capture.location} ${clientById(capture.clientId)?.name ?? ''}`
                  .toLowerCase().includes(search.toLowerCase()));
              if (planMode !== 'calendario' && visible.length === 0 && visibleCaptures.length === 0) return <Empty title="Nenhum conteúdo neste recorte"
                text="Crie o primeiro post, agende uma captação ou limpe a busca para ver tudo."
                action={(
                  <span className="row" style={{ marginTop: 16, justifyContent: 'center' }}>
                    <button className="button capture-button" onClick={() => setCaptureModal({})}>
                      <Icon name="camera" size={16} /> + Captação</button>
                    <button className="button" onClick={() => setPostModal({})}>Novo post</button>
                  </span>
                )} />;

              if (planMode === 'kanban') return (<>
                <p className="muted small" style={{ margin: '0 0 12px' }}>
                  Toque numa etapa pra focar nela e nas vizinhas · arraste pela alça ⠿
                  para mudar de etapa · toque no card para editar.
                </p>
                <div className="stage-columns kanban kanban-board">
                  {POST_STATUSES.map((status) => {
                    const column = visible.filter((p) => p.status === status);
                    const color = STATUS_COLOR[status] ?? '#94a3b8';
                    const collapsed = !kanbanExpanded.has(status);
                    const isFocus = kanbanFocus === status;
                    if (collapsed) {
                      return (
                        <section key={status} data-drop-kind="post" data-drop-value={status}
                          data-kanban-status={status}
                          className={`stage-col kanban-rail ${dragOver === `post:${status}` ? 'over' : ''}${kanbanHighlight === status ? ' highlight' : ''}`}
                          style={{ '--stage-color': color } as React.CSSProperties}>
                          <button type="button" className="kanban-rail-button"
                            aria-label={`Focar na etapa ${postStatusLabel(status)} (${column.length} post(s))`}
                            title={`Focar em ${postStatusLabel(status)}`}
                            onClick={() => setKanbanFocus(status)}>
                            <span className="kanban-stage-icon" style={{ background: color }}>
                              <Icon name={STATUS_ICON[status] ?? 'kanban'} size={15} />
                            </span>
                            <span className="kanban-rail-label">{postStatusLabel(status)}</span>
                            <span className="kanban-count">{column.length}</span>
                          </button>
                        </section>
                      );
                    }
                    return (
                      <section key={status} data-drop-kind="post" data-drop-value={status}
                        data-kanban-status={status}
                        className={`stage-col${isFocus ? ' kanban-focus' : ''} ${dragOver === `post:${status}` ? 'over' : ''}${kanbanHighlight === status ? ' highlight' : ''}`}
                        style={{ '--stage-color': color } as React.CSSProperties}>
                        <header className="kanban-col-head">
                          <button type="button" className="kanban-head-button"
                            aria-label={isFocus ? `Etapa ${postStatusLabel(status)} selecionada` : `Focar na etapa ${postStatusLabel(status)}`}
                            aria-pressed={isFocus}
                            title={isFocus ? postStatusLabel(status) : `Focar em ${postStatusLabel(status)}`}
                            onClick={() => setKanbanFocus(status)}>
                            <span className="kanban-stage-icon" style={{ background: color }}>
                              <Icon name={STATUS_ICON[status] ?? 'kanban'} size={15} />
                            </span>
                            <strong className="kanban-col-title">{postStatusLabel(status)}</strong>
                            <span className="kanban-count">{column.length}</span>
                          </button>
                        </header>
                        <div className="kanban-col-body">
                          {column.length === 0
                            ? <div className="stage-empty">Solte posts aqui</div>
                            : column.map((post) => (
                              <PostCard key={post.id} post={post} showFoot={false} variant="kanban" />
                            ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </>);

              if (planMode === 'lista') return (
                <div className="list-card">
                  <div className="list-head">
                    <span>Post / Captação</span><span>Cliente</span><span>Rede · Formato</span>
                    <span>Data</span><span>Status</span><span>Checklist</span>
                  </div>
                  {visibleCaptures.map((capture) => (
                    <button key={capture.id} type="button" className="list-row capture-list-row"
                      onClick={() => setCaptureModal({ capture })}>
                      <span className="grow">
                        <strong style={{ fontSize: 14 }}>📸 {capture.title}</strong>
                        {capture.agenda ? <small className="clamp2">{capture.agenda}</small> : null}
                      </span>
                      <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                        <span className="client-dot" style={{ background: clientById(capture.clientId)?.color ?? '#11114e', marginTop: 0 }} />
                        {clientById(capture.clientId)?.name}
                      </span>
                      <span style={{ fontSize: 14 }}>Captação
                        <small>{capture.location || 'local a definir'}</small></span>
                      <span style={{ fontSize: 14 }}>
                        {captureDateLabel(capture.date)}
                        {captureTimeLabel(capture) ? <small>{captureTimeLabel(capture)}</small> : null}
                      </span>
                      <span className="badge capture-badge"><i />{capture.status}</span>
                      <span className="muted small">
                        {capture.scriptIds.length + capture.postIds.length} vínculo(s)</span>
                    </button>
                  ))}
                  {visible.map((post) => (
                    <button key={post.id} type="button" className="list-row" onClick={() => setPostModal({ post })}>
                      <span className="grow">
                        <strong style={{ fontSize: 14 }}>{post.title}</strong>
                        {post.caption ? <small className="clamp2">{post.caption}</small> : null}
                      </span>
                      <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                        <span className="client-dot" style={{ background: clientById(post.client_id)?.color ?? '#11114e', marginTop: 0 }} />
                        {clientById(post.client_id)?.name}
                      </span>
                      <span style={{ fontSize: 14 }}>{networkLabel(post.network)}<small>{post.format}</small></span>
                      <span style={{ fontSize: 14 }} className={isLate(post) ? 'late' : undefined}>
                        {formatDate(post.scheduled_at)}{isLate(post) ? ' · atrasado' : ''}</span>
                      <StatusBadge status={post.status} />
                      <span className="muted small">{visibleChecklist(post.checklist).length} item(ns)</span>
                    </button>
                  ))}
                </div>
              );

              const isWeek = calMode === 'semanal';
              const start = isWeek
                ? (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return d; })()
                : (() => { const d = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1); d.setDate(d.getDate() - d.getDay()); return d; })();
              const days = Array.from({ length: isWeek ? 7 : 42 }, (_, i) => {
                const d = new Date(start); d.setDate(start.getDate() + i); return d;
              });
              const sameDay = (iso: string | null, day: Date) => {
                if (!iso) return false; const d = new Date(iso);
                return d.getFullYear() === day.getFullYear() && d.getMonth() === day.getMonth() && d.getDate() === day.getDate();
              };
              const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(monthCursor);
              return (
                <div>
                  {!isWeek ? (
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                      <button className="icon-btn" aria-label="Mês anterior"
                        onClick={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))}>‹</button>
                      <strong style={{ fontSize: 16 }}>{monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)}</strong>
                      <button className="icon-btn" aria-label="Próximo mês"
                        onClick={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))}>›</button>
                    </div>
                  ) : <p className="muted" style={{ marginTop: 0 }}>Semana atual, de domingo a sábado.</p>}
                  {isWeek ? (
                    <div className="week-grid">
                      {days.map((day) => {
                        const dayKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
                        const dayPosts = visible.filter((p) => sameDay(p.scheduled_at, day));
                        const dayCaptures = visibleCaptures.filter((c) => c.date === dayKey);
                        const today = sameDay(new Date().toISOString(), day);
                        return (
                          <div key={day.toISOString()}
                            data-cal-day={dayKey}
                            onClick={() => setSelectedDay(dayKey)}
                            className={`week-col ${today ? 'today' : ''}${(selectedDay ?? todayKey()) === dayKey ? ' selected' : ''}${planDayHighlight === dayKey ? ' highlight' : ''}`}>
                            <strong className="week-col-head">
                              <span>{new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(day).replace('.', '')}</span>
                              <span className={`week-day-num${today ? ' today' : ''}`}>{day.getDate()}</span>
                            </strong>
                            {dayCaptures.map((capture) => (
                              <button key={capture.id} type="button"
                                className={`capture-chip week${capture.status === 'Cancelada' ? ' cancelled' : ''}`}
                                title={`${capture.title} — ${capture.status}${capture.location ? ` · ${capture.location}` : ''}`}
                                onClick={() => setCaptureModal({ capture })}>
                                <Icon name="camera" size={14} />
                                <span className="grow">
                                  <strong>{capture.title}</strong>
                                  <small>
                                    {clientById(capture.clientId)?.name ?? 'Cliente'}
                                    {captureTimeLabel(capture) ? ` · ${captureTimeLabel(capture)}` : ''}
                                    {capture.location ? ` · ${capture.location}` : ''}
                                  </small>
                                </span>
                              </button>
                            ))}
                            {dayPosts.map((post) => (
                              <PostCard key={post.id} post={post} showFoot={false}
                                variant="week" />
                            ))}
                            <span className="row" style={{ gap: 6 }}>
                              <button className="button ghost small"
                                onClick={() => setPostModal({ date: toLocalInput(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10).toISOString()) })}>
                                <Icon name="plus" size={14} /> post
                              </button>
                              <button className="button ghost small capture-ghost"
                                aria-label={`Agendar captação em ${captureDateLabel(dayKey)}`}
                                onClick={() => setCaptureModal({ date: dayKey })}>
                                <Icon name="camera" size={14} /> captação
                              </button>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="cal-card">
                      <div className="calendar">
                        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => <div className="cal-head" key={d}>{d}</div>)}
                        {days.map((day) => {
                          const dayKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
                          const dayPosts = visible.filter((p) => sameDay(p.scheduled_at, day));
                          const dayCaptures = visibleCaptures.filter((c) => c.date === dayKey);
                          const today = sameDay(new Date().toISOString(), day);
                          const out = day.getMonth() !== monthCursor.getMonth();
                          return (
                            <div key={day.toISOString()} role="button" tabIndex={0}
                              data-cal-day={dayKey}
                              title="Selecionar este dia e destrinchar abaixo"
                              className={`cal-day ${out ? 'out' : ''} ${today ? 'today' : ''}${(selectedDay ?? todayKey()) === dayKey ? ' selected' : ''}${planDayHighlight === dayKey ? ' highlight' : ''}`}
                              onClick={() => setSelectedDay(dayKey)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') setSelectedDay(dayKey);
                              }}>
                              <span className="cal-day-top">
                                <span className="num">{day.getDate()}</span>
                                <button type="button" className="cal-capture-add"
                                  aria-label={`Agendar captação em ${captureDateLabel(dayKey)}`}
                                  title="Agendar captação neste dia"
                                  onClick={(e) => { e.stopPropagation(); setCaptureModal({ date: dayKey }); }}>
                                  <Icon name="camera" size={13} />
                                </button>
                              </span>
                              {dayCaptures.slice(0, 2).map((capture) => (
                                <button key={capture.id} type="button"
                                  className={`cal-post capture-chip${capture.status === 'Cancelada' ? ' cancelled' : ''}`}
                                  title={`📸 ${capture.title} — ${capture.status}${capture.location ? ` · ${capture.location}` : ''}`}
                                  onClick={(e) => { e.stopPropagation(); setCaptureModal({ capture }); }}>
                                  📸 {capture.startTime ? `${capture.startTime} · ` : ''}{capture.title}
                                </button>
                              ))}
                              {dayPosts.slice(0, Math.max(0, 3 - Math.min(2, dayCaptures.length))).map((post) => {
                                const client = clientById(post.client_id);
                                const meta = client ? parseClientMeta(client.notes) : null;
                                return (
                                  <button key={post.id} type="button" className="cal-post cal-chip"
                                    title={`${post.title} — ${client?.name ?? ''} · ${networkLabel(post.network)} · ${post.format} — ${postStatusLabel(post.status)}`}
                                    aria-label={`${post.title}, ${client?.name ?? ''}, ${networkLabel(post.network)}, ${post.format}, às ${new Date(post.scheduled_at as string).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
                                    style={{ background: client?.color ?? '#11114e' }}
                                    onClick={(e) => { e.stopPropagation(); setPostModal({ post }); }}>
                                    <span className="cal-chip-logo" aria-hidden="true">
                                      {meta?.logoUrl
                                        ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} />
                                        : initials(client?.name ?? '?')}
                                    </span>
                                    <span className="cal-chip-nets" aria-hidden="true">
                                      {(() => {
                                        const nets = parseNetworks(post.network);
                                        return (
                                          <>
                                            {nets[0] ? <Icon name={networkIcon(nets[0])} size={13} /> : null}
                                            {nets.length > 1 ? (
                                              <span className="cal-chip-more">+{nets.length - 1}</span>
                                            ) : null}
                                          </>
                                        );
                                      })()}
                                    </span>
                                    <span className={`cal-chip-format${post.format.length > 9 ? ' long' : post.format.length > 6 ? ' mid' : ''}`}>
                                      {post.format}
                                    </span>
                                    <span className="cal-chip-time">
                                      {new Date(post.scheduled_at as string).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                  </button>
                                );
                              })}
                              {dayPosts.length + dayCaptures.length > 3
                                ? <span className="cal-more">+{dayPosts.length + dayCaptures.length - 3} item(ns)</span> : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {(() => {
                    const focusDay = selectedDay ?? todayKey();
                    const isToday = focusDay === todayKey();
                    const [fy, fm, fd] = focusDay.split('-').map(Number);
                    const focusDate = new Date(fy, fm - 1, fd);
                    const dayLabel = new Intl.DateTimeFormat('pt-BR',
                      { weekday: 'long', day: 'numeric', month: 'long' }).format(focusDate);
                    const dayPosts = sortPosts(visible.filter((post) => dayKeyOf(post.scheduled_at) === focusDay));
                    const dayCaps = sortCaptures(visibleCaptures.filter((c) => c.date === focusDay));
                    const items = [
                      ...dayCaps.map((capture) => ({ kind: 'capture' as const, capture,
                        time: capture.startTime || '99:99', created: capture.id ?? '' })),
                      ...dayPosts.map((post) => ({ kind: 'post' as const, post,
                        time: post.scheduled_at
                          ? new Date(post.scheduled_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                          : '99:99', created: post.created_at })),
                    ].sort((a, b) => a.time.localeCompare(b.time) || a.created.localeCompare(b.created));
                    return (
                      <div className="card day-banner" aria-label={`Conteúdos de ${dayLabel}`}>
                        <div className="day-banner-head">
                          <div className="grow">
                            <h2>{isToday ? 'Hoje' : 'Dia selecionado'} · <span style={{ textTransform: 'capitalize' }}>{dayLabel}</span></h2>
                            <p className="muted small" style={{ margin: '4px 0 0' }}>
                              {items.length
                                ? `${dayPosts.length} conteúdo(s)${dayCaps.length ? ` e ${dayCaps.length} captação(ões)` : ''} ${focusClient ? `de ${focusClient.name}` : 'de todos os clientes'} neste dia, em ordem de horário.`
                                : `Nada ${focusClient ? `de ${focusClient.name}` : ''} neste dia por enquanto.`}
                            </p>
                          </div>
                          <span className="row day-banner-actions">
                            {!isToday ? (
                              <button type="button" className="button ghost small"
                                onClick={() => setSelectedDay(null)}>Voltar pra hoje</button>
                            ) : null}
                            <button type="button" className="button ghost small capture-ghost"
                              onClick={() => setCaptureModal({ date: focusDay })}>
                              <Icon name="camera" size={14} /> Captação</button>
                            <button type="button" className="button small"
                              onClick={() => setPostModal({ date: toLocalInput(new Date(fy, fm - 1, fd, 10).toISOString()) })}>
                              <Icon name="plus" size={14} /> Novo post neste dia</button>
                          </span>
                        </div>
                        {items.length === 0 ? (
                          <p className="day-empty">Dia livre por aqui. Selecione outra data no calendário
                            ou crie um post/captação neste dia pelos botões acima.</p>
                        ) : (
                          <div className="day-items">
                            {items.map((item) => item.kind === 'capture' ? (
                              <div key={`cap-${item.capture.id}`} className="day-item">
                                <span className="day-time">{item.capture.startTime ?? '—'}</span>
                                <span className="day-thumb capture">📸</span>
                                <span className="grow day-main">
                                  <strong>{item.capture.title}</strong>
                                  <small>{clientById(item.capture.clientId)?.name ?? 'Cliente'} · Captação
                                    {captureTimeLabel(item.capture) ? ` · ${captureTimeLabel(item.capture)}` : ''}
                                    {item.capture.location ? ` · ${item.capture.location}` : ''}</small>
                                  {item.capture.agenda ? <small className="clamp2">{item.capture.agenda}</small> : null}
                                </span>
                                <span className="badge capture-badge"><i />{item.capture.status}</span>
                                <span className="row day-item-actions">
                                  <button type="button" className="button ghost small"
                                    onClick={() => setCaptureModal({ capture: item.capture })}>Abrir</button>
                                </span>
                              </div>
                            ) : (() => {
                              const post = item.post;
                              const media = resolvePostMedia(post.media_url, post.checklist);
                              const client = clientById(post.client_id);
                              return (
                                <div key={post.id} className="day-item">
                                  <span className="day-time">{item.time}</span>
                                  {media.kind === 'images' && media.urls[0] ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img className="day-thumb" src={media.urls[0]} alt="" loading="lazy" />
                                  ) : media.kind === 'canva' && media.canvaUrl ? (
                                    <CanvaThumb url={media.canvaUrl} variant="day"
                                      color={client?.color ?? '#11114e'} />
                                  ) : (
                                    <span className="day-thumb tile"
                                      style={{ background: client?.color ?? '#11114e' }}>
                                      <Icon name={media.kind === 'canva' ? 'image' : 'clapper'} size={20} />
                                    </span>
                                  )}
                                  <span className="grow day-main">
                                    <strong>{post.title}</strong>
                                    <small>{client?.name ?? 'Cliente'} · {post.format} · {networkLabel(post.network)}</small>
                                    {post.caption ? <small className="clamp2">{post.caption}</small> : null}
                                  </span>
                                  <StatusBadge status={post.status} />
                                  <span className="row day-item-actions">
                                    <button type="button" className="button ghost small"
                                      onClick={() => { if (Date.now() >= suppressClickRef.current) setPreviewPost(post); }}>Abrir</button>
                                    <button type="button" className="button ghost small"
                                      onClick={() => setPostModal({ post })}>Editar</button>
                                  </span>
                                </div>
                              );
                            })())}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {visible.some((p) => !p.scheduled_at) ? (
                    <div className="card" style={{ marginTop: 16 }}>
                      <h2 style={{ marginBottom: 12 }}>Sem data definida</h2>
                      <div className="grid three">
                        {visible.filter((p) => !p.scheduled_at).map((post) => <PostCard key={post.id} post={post} />)}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })()}
          </section>
        )}

        {view === 'aprovacoes' && (
          <section className="reveal" key="aprovacoes">
            <div className="section-head">
              <div><h1>Portal de Aprovação do Cliente</h1>
                <p>Link Mágico sem senha: o cliente aprova ou pede ajuste pelo celular e o status sincroniza aqui.</p></div>
              <div className="row">
                <button className="button green" disabled={busy} onClick={openApprovalLinkFlow}>
                  <Icon name="link" size={16} /> Gerar Link de Aprovação{focusClient ? ' (WhatsApp)' : ''}</button>
              </div>
            </div>
            <div style={{ marginBottom: 16 }}>
              <Segmented value={view} onChange={(v) => setView(v)} ariaLabel="Área de posts"
                options={[['postagens', 'send', 'Postagens'],
                  ['aprovacoes', 'clipboard', 'Aprovação', approvalCount || undefined, 'badge-rosa'],
                  ['links', 'link', 'Links']]} />
            </div>
            {!focusClient && clients.length > 0 ? (
              <div className="card" style={{ marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>Enviar aprovação:</strong>
                {clients.map((c) => {
                  const waiting = posts.filter((p) => p.client_id === c.id && p.status === 'Aguardando Aprovação').length;
                  const activeLink = links.find((l) => l.client_id === c.id && !l.revoked_at
                    && (!l.expires_at || new Date(String(l.expires_at)) > new Date()));
                  return (
                    <span key={c.id} className="row" style={{ gap: 6 }}>
                      <button type="button" className="green-pill" disabled={busy} onClick={() => openLinkModal(c)}>
                        {c.name} · {waiting} aguardando{activeLink ? ' · link ativo' : ''}
                      </button>
                      <button type="button" className="button yellow small"
                        onClick={() => copyText(reminderText(c), 'Texto de lembrete copiado! É só colar no WhatsApp.')}>
                        Lembrete
                      </button>
                      <button type="button" className="button red small"
                        onClick={() => copyText(urgencyText(c), 'Texto de urgência copiado! É só colar no WhatsApp.')}>
                        Urgência
                      </button>
                      {activeLink ? (
                        <button type="button" className="button danger small" disabled={busy} onClick={() => {
                          if (window.confirm(`Revogar o link ativo de ${c.name}? O cliente não conseguirá mais abrir.`)) {
                            run(async () => { await revokeApprovalLinks(c.id); }, 'Link revogado.');
                          }
                        }}>Revogar</button>
                      ) : null}
                    </span>
                  );
                })}
              </div>
            ) : null}

            {approvalQueue.length === 0 ? (
              <div className="empty reveal">
                <span className="big" style={{ color: 'var(--green)' }}><Icon name="check" size={40} /></span>
                <h2>Nada aguardando aprovação</h2>
                <p>Só constam no link os posts do cliente em “Aguardando Aprovação”. Posts em Ideia, Roteiro/Copy, Design/Vídeo, Revisão Interna ou ajuste não aparecem em “Para Aprovar” — mova o post para “Aguardando Aprovação” no Planejamento e envie o Link Mágico.</p>
              </div>
            ) : (
              <div className="approval-layout">
                <div className="grid" style={{ gap: 12, alignContent: 'start' }}>
                  <h2>Fila de aprovação ({approvalQueue.length})</h2>
                  {approvalQueue.map((post) => {
                    const client = clientById(post.client_id);
                    const open = comments.filter((c) => c.post_id === post.id && !c.resolved).length;
                    return (
                      <div key={post.id} role="button" tabIndex={0}
                        data-approval-post={post.id}
                        className={`queue-card ${selectedApproval?.id === post.id ? 'selected' : ''}${approvalHighlight === post.id ? ' push-highlight' : ''}`}
                        onClick={() => { setSelectedApprovalId(post.id); setManualOpen(false); }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedApprovalId(post.id); setManualOpen(false);
                          }
                        }}>
                        <span className="row" style={{ flexWrap: 'nowrap' }}>
                          {(() => { const qLogo = parseClientMeta(client?.notes ?? null).logoUrl; return (
                          <span className={`avatar small${qLogo ? ' has-logo' : ''}`}
                            style={qLogo ? undefined : { background: client?.color ?? '#11114e' }}>
                            {qLogo ? <ClientLogo src={qLogo} bg={parseClientMeta(client?.notes ?? null).logoBg} /> : initials(client?.name ?? 'C')}
                          </span>); })()}
                          <span className="grow"><strong style={{ fontSize: 14 }}>{post.title}</strong>
                            <small>{client?.name} · {networkLabel(post.network)} · {post.format}</small></span>
                        </span>
                        <small style={{ margin: 0 }}>Publicação {formatDate(post.scheduled_at)}</small>
                        <span className="row">
                          <StatusBadge status={post.status} />
                          {open ? <span className="badge pink">{open} comentário(s) aberto(s)</span> : null}
                        </span>
                        <button type="button" className="button queue-open"
                          aria-label={`Abrir post ${post.title} — instruções, design e informações`}
                          onClick={(e) => { e.stopPropagation(); setPostModal({ post }); }}>
                          <Icon name="pencil" size={15} /> Abrir post
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className={`grid approval-preview-wrap${approvalHighlight && selectedApproval?.id === approvalHighlight ? ' push-highlight' : ''}`}
                  data-approval-preview={selectedApproval?.id || undefined}
                  style={{ gap: 14, alignContent: 'start' }}>
                  {selectedApproval ? (<>
                    <button type="button" className="button preview-open"
                      onClick={() => setPostModal({ post: selectedApproval })}>
                      <Icon name="pencil" size={16} /> Abrir post — instruções e design
                    </button>
                    <PostPreview post={selectedApproval}
                      clientName={clientById(selectedApproval.client_id)?.name ?? 'Cliente'}
                      handle={clientById(selectedApproval.client_id)?.handle}
                      color={clientById(selectedApproval.client_id)?.color ?? '#11114e'}
                      avatarUrl={parseClientMeta(clientById(selectedApproval.client_id)?.notes ?? null).logoUrl} avatarBg={parseClientMeta(clientById(selectedApproval.client_id)?.notes ?? null).logoBg}
                      pins={comments.filter((c) => c.post_id === selectedApproval.id)
                        .flatMap((c) => commentPins(c.body, c.pin_x, c.pin_y)
                          .map((pin) => ({ ...pin, resolved: c.resolved })))
                        .map((pin, i) => ({ ...pin, label: i + 1 }))} />
                    <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
                      Quem aprova ou pede ajuste é o cliente, pelo link. Aqui você só acompanha a fila.
                    </p>
                    <div className="manual-decision">
                      <button type="button" className="manual-toggle" aria-expanded={manualOpen}
                        onClick={() => setManualOpen((o) => !o)}>
                        ⋯ registrar decisão manual
                      </button>
                      {manualOpen ? (
                        <div className="manual-panel">
                          <p>
                            Isto registra a decisão como <strong>manual sua</strong>, não como resposta do
                            cliente pelo link. Use só se ele decidiu por fora (ex.: WhatsApp).
                          </p>
                          <div className="row" style={{ justifyContent: 'center' }}>
                            <button type="button" className="button ghost small" disabled={busy}
                              onClick={() => {
                                if (window.confirm('Registrar aprovação MANUAL deste post? Não será a aprovação do cliente pelo link.')) {
                                  setManualOpen(false);
                                  changePostStatus(selectedApproval, 'Aprovado', true);
                                }
                              }}>
                              Registrar aprovação manual
                            </button>
                            <button type="button" className="button ghost small" disabled={busy}
                              onClick={() => {
                                if (window.confirm('Registrar ajuste MANUAL deste post? Não será o pedido do cliente pelo link.')) {
                                  setManualOpen(false);
                                  changePostStatus(selectedApproval, 'Em Revisão (Ajuste Solicitado)', true);
                                }
                              }}>
                              Registrar ajuste manual
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </>) : null}
                </div>

                <article className="card" style={{ alignSelf: 'start' }}>
                  <h2 style={{ marginBottom: 14 }}>Comentários na peça</h2>
                  {scopedComments.length === 0
                    ? <p className="muted" style={{ margin: 0 }}>Quando o cliente pedir um ajuste — ou deixar uma observação ao aprovar — pelo Link Mágico, aparece aqui.</p>
                    : <div className="grid" style={{ gap: 12 }}>
                      {scopedComments.map((comment, index) => {
                        const post = posts.find((p) => p.id === comment.post_id);
                        const savedPins = commentPins(comment.body, comment.pin_x, comment.pin_y);
                        return (
                          <div key={comment.id} className="comment-bubble">
                            <div className="row" style={{ flexWrap: 'nowrap' }}>
                              {savedPins.length
                                ? <span className={`pin-num ${comment.resolved ? 'resolved' : ''}`}>{index + 1}</span>
                                : <span style={{ color: 'var(--accent2)' }}><Icon name="message" size={17} /></span>}
                              <span className="grow"><strong style={{ fontSize: 12 }}>{comment.author}</strong>
                                <small>{post?.title} · {formatDate(comment.created_at)}
                                  {savedPins.length ? ` · ${savedPins.length} ${savedPins.length === 1 ? 'ponto' : 'pontos'}` : ''}</small></span>
                              {comment.body.startsWith('✅ Observação da aprovação')
                                ? <span className="badge green">observação da aprovação</span>
                                : comment.resolved
                                  ? <span className="badge green">resolvido</span>
                                  : <span className="badge pink">aberto</span>}
                            </div>
                            <p style={{ margin: 0 }}>{stripPinMarker(comment.body)}</p>
                            {savedPins.length ? (
                              <ul className="pin-list-read">
                                {savedPins.map((pin, pinIndex) => (
                                  <li key={pinIndex}>
                                    <span className={`pin-num ${comment.resolved ? 'resolved' : ''}`}>{pinIndex + 1}</span>
                                    <span>Página {pin.page} · {pin.x}% × {pin.y}% da arte{pin.note ? ` — ${pin.note}` : ''}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                            <div className="row">
                              <button type="button" className="link-action violet" onClick={() => run(async () => {
                                await resolveComment(comment.id, !comment.resolved);
                              }, comment.resolved ? 'Comentário reaberto.' : 'Comentário marcado como resolvido.')}>
                                {comment.resolved ? 'Reabrir' : 'Marcar como resolvido'}
                              </button>
                              {post ? (
                                <button type="button" className="link-action violet"
                                  onClick={() => setPostModal({ post })}>Abrir post</button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>}
                </article>
              </div>
            )}
          </section>
        )}
        {view === 'links' && (() => {
          /* Gestão de links (Gabriel, 23/12): SÓ os ativos — nada de
             histórico de expirados/revogados. Link ativo é pra acessar
             e recopiar normalmente: o token fica no cofre do gestor
             (assets RLS do dono, nunca portal/log). Link gerado antes
             do cofre não tem token guardado — gerar novo uma vez. */
          const now = Date.now();
          const isActive = (l: Record<string, unknown>) => !l.revoked_at
            && !(l.expires_at && new Date(String(l.expires_at)).getTime() <= now);
          const term = linksSearch.trim().toLowerCase();
          const scoped = links.filter((l) => isActive(l)
            && (!focusClient || l.client_id === focusClient.id));
          const list = scoped.filter((l) => {
            if (!term) return true;
            const client = clientById(String(l.client_id));
            const ids = Array.isArray(l.post_ids) ? l.post_ids as string[] : [];
            const titles = ids.map((id) => posts.find((p) => p.id === id)?.title ?? '').join(' ');
            return `${client?.name ?? ''} ${client?.handle ?? ''} ${titles}`.toLowerCase().includes(term);
          });
          return (
            <section className="reveal" key="links">
              <div className="section-head">
                <div><h1>Links de Aprovação</h1>
                  <p>Só os links ativos{focusClient ? ` de ${focusClient.name}` : ''}. Revogue um a um ou gere um novo.</p></div>
                <div className="row">
                  <button className="button green" disabled={busy} onClick={openApprovalLinkFlow}>
                    <Icon name="link" size={16} /> Gerar Link de Aprovação{focusClient ? ' (WhatsApp)' : ''}</button>
                </div>
              </div>
              <div style={{ marginBottom: 16 }}>
                <Segmented value={view} onChange={(v) => setView(v)} ariaLabel="Área de posts"
                  options={[['postagens', 'send', 'Postagens'],
                    ['aprovacoes', 'clipboard', 'Aprovação', approvalCount || undefined, 'badge-rosa'],
                    ['links', 'link', 'Links']]} />
              </div>
              <div className="row postagens-tools" style={{ marginBottom: 16 }}>
                <label className="postagens-search">
                  <Icon name="search" size={16} />
                  <input value={linksSearch} placeholder="Buscar cliente ou conteúdo…"
                    onChange={(e) => setLinksSearch(e.target.value)} />
                </label>
              </div>
              <div className="approval-rule ok" style={{ marginBottom: 16 }}>
                <strong>Link ativo dá pra acessar e recopiar normalmente.</strong>
                <span className="muted">Clique num card pra abrir o menu do link: copiar endereço, mensagem, Lembrete e Urgência com o link, ou abrir como cliente. O endereço fica guardado só na sua conta de gestor. Link gerado antes disso: gere um novo uma vez e daí em diante recopiar sempre.</span>
              </div>
              {list.length === 0 ? (
                <div className="empty reveal">
                  <span className="big" style={{ color: 'var(--accent2)' }}><Icon name="link" size={40} /></span>
                  <h2>{scoped.length ? 'Nenhum link ativo nesta busca' : 'Nenhum link ativo'}</h2>
                  <p>{scoped.length
                    ? 'Limpe a busca para ver os links ativos.'
                    : 'Gere um Link de Aprovação e ele aparece aqui enquanto estiver ativo, pra você acompanhar, revogar ou renovar.'}</p>
                </div>
              ) : (
                <div className="grid" style={{ gap: 12 }}>
                  {list.map((l) => {
                    const client = clientById(String(l.client_id));
                    const ids = Array.isArray(l.post_ids) ? l.post_ids as string[] : null;
                    const selected = ids
                      ? ids.map((id) => posts.find((p) => p.id === id)).filter(Boolean) as Post[]
                      : null;
                    const daysLeft = l.expires_at
                      ? Math.ceil((new Date(String(l.expires_at)).getTime() - now) / 86400000) : null;
                    const meta = client ? parseClientMeta(client.notes) : null;
                    const vaultUrl = linkVaultUrlById.get(String(l.id)) ?? null;
                    const openCard = () => { if (client) setLinkModal({ client, url: vaultUrl, selectedIds: ids ?? posts.filter((pp) => pp.client_id === client.id && pp.status === 'Aguardando Aprovação').map((pp) => pp.id) }); };
                    return (
                      <article key={String(l.id)} className="card" style={{ display: 'grid', gap: 10, cursor: client ? 'pointer' : undefined }}
                        role={client ? 'button' : undefined} tabIndex={client ? 0 : undefined}
                        aria-label={client ? `Abrir Link de Aprovação de ${client.name}` : undefined}
                        onClick={openCard}
                        onKeyDown={(e) => { if (client && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openCard(); } }}>
                        <div className="row" style={{ flexWrap: 'wrap' }}>
                          <span className={`avatar small${meta?.logoUrl ? ' has-logo' : ''}`}
                            style={meta?.logoUrl ? undefined : { background: client?.color ?? '#11114e' }}>
                            {meta?.logoUrl
                              ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} />
                              : initials(client?.name ?? 'C')}
                          </span>
                          <span className="grow" style={{ minWidth: 160 }}>
                            <strong style={{ fontSize: 15 }}>{client?.name ?? 'Cliente removido'}</strong>
                            <small style={{ display: 'block' }}>{client?.handle || client?.niche || 'Link de aprovação'}</small>
                          </span>
                          <span className="badge green"><i />Ativo</span>
                        </div>
                        <div className="row" style={{ flexWrap: 'wrap', gap: '6px 18px', fontSize: 13 }}>
                          <span>Criado em <strong>{formatDate(String(l.created_at))}</strong></span>
                          <span>{l.expires_at
                            ? <>Expira em <strong>{formatDate(String(l.expires_at))}</strong>
                              {daysLeft !== null
                                ? ` (${daysLeft === 1 ? 'falta 1 dia' : `faltam ${daysLeft} dias`})` : ''}</>
                            : 'Sem expiração'}</span>
                          {l.last_used_at
                            ? <span>Último acesso do cliente <strong>{formatDate(String(l.last_used_at))}</strong></span>
                            : <span className="muted">Cliente ainda não acessou</span>}
                          {vaultUrl
                            ? <span className="muted">Endereço guardado no seu cofre — clique pra recopiar</span>
                            : <span className="muted">Link de antes do cofre — gere um novo uma vez pra recopiar sempre</span>}
                        </div>
                        <div style={{ fontSize: 13.5 }}>
                          {selected === null
                            ? <span className="muted">Link antigo, sem seleção registrada: mostra todos os conteúdos aguardando aprovação do cliente.</span>
                            : selected.length
                              ? <><strong>{selected.length} conteúdo(s) neste link:</strong>{' '}
                                {selected.map((p) => p.title).join(' · ')}</>
                              : <span className="muted">Conteúdos selecionados não estão mais no sistema.</span>}
                        </div>
                        <div className="row" style={{ flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                          {client ? (
                            <button type="button" className="button green small" disabled={busy}
                              onClick={() => openLinkModal(client, ids ?? undefined)}>
                              <Icon name="link" size={14} /> Gerar novo e copiar</button>
                          ) : null}
                          {client ? (
                            <button type="button" className="button yellow small"
                              onClick={() => copyText(reminderText(client, vaultUrl ?? undefined), 'Texto de lembrete copiado! É só colar no WhatsApp.')}>
                              Lembrete</button>
                          ) : null}
                          {client ? (
                            <button type="button" className="button red small"
                              onClick={() => copyText(urgencyText(client, vaultUrl ?? undefined, ids ?? undefined), 'Texto de urgência copiado! É só colar no WhatsApp.')}>
                              Urgência</button>
                          ) : null}
                          <button type="button" className="button danger small" disabled={busy} onClick={() => {
                            if (window.confirm(`Revogar este link de ${client?.name ?? 'cliente'}? O cliente não conseguirá mais abrir.`)) {
                              run(async () => { await revokeApprovalLinkById(String(l.id), String(l.client_id)); }, 'Link revogado.');
                            }
                          }}>Revogar este link</button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })()}
        {view === 'postagens' && (() => {
          const KANBAN_STATUSES: PostStatus[] = ['Aprovado', 'Agendado', 'Publicado',
            'Em Revisão (Ajuste Solicitado)'];
          const ready = scopedPosts.filter((post) => KANBAN_STATUSES.includes(post.status));
          const geralReady = ready.filter((post) => post.status !== 'Em Revisão (Ajuste Solicitado)');
          const term = postagensSearch.trim().toLowerCase();
          const matches = (post: Post) => !term
            || `${post.title} ${post.caption ?? ''} ${post.hashtags ?? ''} ${post.network} ${post.format} ${clientById(post.client_id)?.name ?? ''}`
              .toLowerCase().includes(term);
          const list = geralReady.filter((post) =>
            (postagensFilter === 'Todos' || post.status === postagensFilter) && matches(post));
          const countOf = (status: string) => ready.filter((post) => post.status === status).length;
          const focusIdx = Math.max(0, KANBAN_STATUSES.indexOf(postagensKanbanFocus as PostStatus));
          const windowStart = Math.min(Math.max(focusIdx - 1, 0), KANBAN_STATUSES.length - 3);
          const expanded = new Set(KANBAN_STATUSES.slice(windowStart, windowStart + 3) as string[]);
          return (
            <section className="reveal" key="postagens">
              <div className="section-head">
                <div><h1>Postagens</h1>
                  <p>{focusClient ? `Conteúdos aprovados de ${focusClient.name}` : 'Conteúdos aprovados de todos os clientes'} —
                    prontos pra agendar, legendar e publicar de fato. Copiou, colou, pum.</p></div>
              </div>
              <div style={{ marginBottom: 16 }}>
                  <Segmented value={view} onChange={(v) => setView(v)} ariaLabel="Área de posts"
                  options={[['postagens', 'send', 'Postagens'],
                    ['aprovacoes', 'clipboard', 'Aprovação', approvalCount || undefined, 'badge-rosa'],
                    ['links', 'link', 'Links']]} />
                </div>
              <div className="row postagens-tools">
                <Segmented value={postagensMode} onChange={changePostagensMode}
                  ariaLabel="Visualização das postagens"
                  options={[['kanban', 'kanban', 'Kanban'], ['geral', 'list', 'Geral']]} />
                {postagensMode === 'geral' ? (
                <Segmented value={postagensFilter} onChange={setPostagensFilter}
                  ariaLabel="Filtrar postagens por status"
                  options={[['Todos', null, 'Todos', ready.length],
                    ['Aprovado', null, 'Aprovado', countOf('Aprovado'), 'badge-aprovado'],
                    ['Agendado', null, 'Agendado', countOf('Agendado'), 'badge-agendado'],
                    ['Publicado', null, 'Publicado', countOf('Publicado'), 'badge-publicado']]} />
                ) : null}
                <label className="postagens-search">
                  <Icon name="search" size={16} />
                  <input value={postagensSearch} placeholder="Buscar título, legenda, cliente…"
                    onChange={(e) => setPostagensSearch(e.target.value)} />
                </label>
              </div>
              {(() => {
                const renderCard = (post: Post, inKanban = false) => {
                    const client = clientById(post.client_id);
                    const postOpts = activePostOptions(post);
                    const winner = postOpts
                      ? winningOption(comments.filter((c) => c.post_id === post.id)) : null;
                    const legacyWinner = winner === 2 && postOpts?.legacy;
                    const winnerPost = legacyWinner
                      ? { ...post, media_url: postOpts.option2Media } : post;
                    const media = resolvePostMedia(winnerPost.media_url,
                      legacyWinner ? withPostPages(post.checklist, postOpts!.option2Pages) : post.checklist);
                    const winnerImage = winner && postOpts && !postOpts.legacy && media.kind === 'images'
                      ? media.urls[winner - 1] : undefined;
                    const link = winner && postOpts && !postOpts.legacy && media.kind === 'images'
                      ? (winnerImage ?? artLink(winnerPost)) : artLink(winnerPost);
                    const full = fullCaption(post);
                    /* Miniatura na proporção do preset/formato do post
                       (Gabriel, 24/12 mobile; 30/12 desktop): bloco
                       uniforme, arte reduzida pra caber nele sempre na
                       proporção do preset/formato — inteira, sem corte
                       nem esticamento. */
                    const thumbPreset = parsePostPreset(post.checklist) ?? DEFAULT_PRESET;
                    const thumbRatioNum = post.format === 'Stories' || post.format === 'Reels'
                      ? 9 / 16
                      : post.format === 'Vídeo' ? 16 / 9
                      : thumbPreset.width / thumbPreset.height;
                    const thumbRatio = post.format === 'Stories' || post.format === 'Reels'
                      ? '9 / 16'
                      : post.format === 'Vídeo' ? '16 / 9'
                      : `${thumbPreset.width} / ${thumbPreset.height}`;
                    /* Atalhos da próxima etapa embaixo do preview
                       (Gabriel, 30/12): Aprovado → Agendado/Publicado,
                       Agendado → Publicado, Revisão → Aprovado,
                       Publicado → nenhum. Dinâmico pelo status. */
                    const nextStages: PostStatus[] = !inKanban ? []
                      : post.status === 'Aprovado' ? ['Agendado', 'Publicado']
                      : post.status === 'Agendado' ? ['Publicado']
                      : post.status === 'Em Revisão (Ajuste Solicitado)' ? ['Aprovado']
                      : [];
                    return (
                      <article key={post.id}
                        className={`card postagem-card${landedId === post.id ? ' landed' : ''}`}
                        onPointerDown={postagensMode === 'kanban'
                          ? (e) => startDrag(e, 'post', post.id, post.title,
                              `${client?.name ?? 'Cliente'} · ${postStatusLabel(post.status)}`)
                          : undefined}>
                        <div className="postagem-rail">
                        <button type="button" className="postagem-thumb" title="Ver preview / tela cheia"
                          style={{ '--postagem-thumb-ratio': thumbRatio,
                            '--postagem-thumb-ratio-num': thumbRatioNum } as React.CSSProperties}
                          onClick={() => setPreviewPost(post)}>
                          <span className="postagem-thumb-art">
                          {media.kind === 'images' && (winnerImage ?? media.urls[0]) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={winnerImage ?? media.urls[0]} alt="" loading="lazy" />
                          ) : media.kind === 'canva' && media.canvaUrl ? (
                            <CanvaThumb url={media.canvaUrl} variant="postagem"
                              color={client?.color ?? '#11114e'} />
                          ) : (
                            <span className="postagem-thumb-tile"
                              style={{ background: client?.color ?? '#11114e' }}>
                              <Icon name={media.kind === 'none' ? 'image' : 'clapper'} size={30} />
                              <small>{media.kind === 'canva' ? 'Arte no Canva'
                                : media.kind === 'capcut' ? 'Vídeo no CapCut'
                                : media.kind === 'video' ? 'Vídeo' : 'Sem arte anexada'}</small>
                            </span>
                          )}
                          <span className="postagem-thumb-open"><Icon name="expand" size={15} /> Preview</span>
                          </span>
                        </button>
                        </div>
                        <div className="postagem-main">
                          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <strong className="postagem-title">{post.title}</strong>
                            <span className="row" style={{ gap: 6 }}>
                              {postOpts ? (
                                <span className="badge" style={winner
                                  ? { background: '#16a34a22', color: '#16a34a' }
                                  : { background: '#d9770622', color: '#d97706' }}>
                                  <i />{winner ? choicesLabel(winningChoices(comments.filter((c) => c.post_id === post.id)))! : `Opções 1–${postOpts.count}`}
                                </span>
                              ) : null}
                              <StatusBadge status={post.status} />
                            </span>
                          </div>
                          <small className="muted">
                            {client?.name ?? 'Cliente'} · {formatDate(post.scheduled_at)} · {post.format} · {networkLabel(post.network)}
                          </small>
                          {full ? <p className="postagem-caption clamp3">{full}</p>
                            : <p className="postagem-caption muted">Sem legenda neste conteúdo.</p>}
                        </div>
                        {nextStages.length ? (
                          <div className="postagem-move-row"
                            aria-label="Mover para a próxima etapa">
                            <span className="postagem-move-label">Mover para:</span>
                            {nextStages.map((stage) => {
                              const stageLabel = postStatusLabel(stage);
                              return (
                                <button key={stage} type="button" data-no-drag
                                  className="postagem-stage-shortcut" disabled={busy}
                                  style={{ '--shortcut-color': STATUS_COLOR[stage] } as React.CSSProperties}
                                  title={`Mover para ${stageLabel}`}
                                  aria-label={`Mover “${post.title}” para ${stageLabel}`}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={() => {
                                    if ((stage === 'Publicado'
                                      || stage === 'Em Revisão (Ajuste Solicitado)')
                                      && !window.confirm(`Mover “${post.title}” para ${stageLabel}?`)) return;
                                    void changePostStatus(post, stage);
                                  }}>
                                  <span className="postagem-stage-shortcut-icon">
                                    <Icon name={STATUS_ICON[stage] ?? 'kanban'} size={15} />
                                  </span>
                                  <small>{stageLabel}</small>
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                        {/* Ações reposicionadas (Gabriel, 30/12): Editar
                            embaixo do preview, Legenda Completa e Abrir
                            Arte na fileira — bloco termina logo ali,
                            sem sobra. Amarelo do print era só posição. */}
                        <div className="row postagem-actions">
                          <button type="button" className="button ghost small postagem-action-edit"
                          onClick={() => setPostModal({ post })}>
                          <Icon name="pencil" size={14} /> Editar</button>
                          <button type="button" className="button small postagem-action-copy" disabled={!full}
                          onClick={() => copyText(full, 'Legenda completa copiada — é só colar na rede!')}>
                          <Icon name="copy" size={14} /> Copiar legenda completa</button>
                          {link ? (
                          <a className="button ghost small postagem-action-open" href={link} target="_blank" rel="noreferrer"
                          onClick={(e) => openArt(e, link)}>
                          <Icon name="link" size={14} /> Abrir arte</a>
                          ) : null}
                          {!inKanban && post.status === 'Aprovado' ? (
                          <button type="button" className="button ghost small" disabled={busy}
                          onClick={() => changePostStatus(post, 'Agendado')}>
                          Marcar Agendado</button>
                          ) : null}
                          {!inKanban && post.status !== 'Publicado' ? (
                          <button type="button" className="button ghost small" disabled={busy}
                          onClick={() => changePostStatus(post, 'Publicado')}>
                          <Icon name="check" size={14} /> Marcar Publicado</button>
                          ) : null}
                        </div>
                      </article>
                    );
                };
                if (postagensMode === 'geral') {
                  return list.length === 0 ? (
                    <Empty title={geralReady.length ? 'Nada neste filtro' : 'Nenhuma postagem aprovada ainda'}
                      text={geralReady.length
                        ? 'Troque o status ou limpe a busca para ver as outras postagens.'
                        : 'Assim que o cliente aprovar pelo link, o conteúdo aparece aqui — não some mais.'} />
                  ) : (
                    <div className="postagens-grid">{list.map((post) => renderCard(post))}</div>
                  );
                }
                return (<>
                  <p className="muted small" style={{ margin: '0 0 12px' }}>
                    Toque numa etapa pra focar nela e nas vizinhas · arraste o card
                    para mudar de etapa · toque na arte para o preview.
                  </p>
                  <div className="stage-columns kanban kanban-board postagens-kanban">
                    {KANBAN_STATUSES.map((status) => {
                      const column = ready.filter((post) => post.status === status && matches(post));
                      const color = STATUS_COLOR[status] ?? '#94a3b8';
                      const label = status === 'Em Revisão (Ajuste Solicitado)' ? 'Revisão' : status;
                      if (!expanded.has(status)) {
                        return (
                          <section key={status} data-drop-kind="post" data-drop-value={status}
                            className={`stage-col kanban-rail ${dragOver === `post:${status}` ? 'over' : ''}`}
                            style={{ '--stage-color': color } as React.CSSProperties}>
                            <button type="button" className="kanban-rail-button"
                              aria-label={`Focar em ${label} (${column.length} post(s))`}
                              title={`Focar em ${label}`}
                              onClick={() => setPostagensKanbanFocus(status)}>
                              <span className="kanban-stage-icon" style={{ background: color }}>
                                <Icon name={STATUS_ICON[status] ?? 'kanban'} size={15} />
                              </span>
                              <span className="kanban-rail-label">{label}</span>
                              <span className="kanban-count">{column.length}</span>
                            </button>
                          </section>
                        );
                      }
                      const isFocus = postagensKanbanFocus === status;
                      return (
                        <section key={status} data-drop-kind="post" data-drop-value={status}
                          className={`stage-col${isFocus ? ' kanban-focus' : ''} ${dragOver === `post:${status}` ? 'over' : ''}`}
                          style={{ '--stage-color': color } as React.CSSProperties}>
                          <header className="kanban-col-head">
                            <button type="button" className="kanban-head-button"
                              aria-label={isFocus ? `${label} selecionada` : `Focar em ${label}`}
                              aria-pressed={isFocus} title={isFocus ? label : `Focar em ${label}`}
                              onClick={() => setPostagensKanbanFocus(status)}>
                              <span className="kanban-stage-icon" style={{ background: color }}>
                                <Icon name={STATUS_ICON[status] ?? 'kanban'} size={15} />
                              </span>
                              <strong className="kanban-col-title">{label}</strong>
                              <span className="kanban-count">{column.length}</span>
                            </button>
                          </header>
                          <div className="kanban-col-body">
                            {column.length === 0
                              ? <div className="stage-empty">Solte posts aqui</div>
                              : column.map((post) => renderCard(post, true))}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                </>);
              })()}
              <p className="muted small" style={{ marginTop: 14 }}>
                Nada é publicado sozinho nas redes: aqui é copiar, colar e marcar o status quando você publicar.
              </p>
            </section>
          );
        })()}

        {view === 'cofre' && (
          <section className="reveal" key="cofre">
            <div className="section-head">
              <div><h1>Cofre de Ativos &amp; Central Criativa</h1>
                <p>Brandbook, logos, referências, artes por URL e prompts de IA, organizados por cliente.</p></div>
              <button className="button" onClick={() => setAssetModal({})}>
                <Icon name="plus" size={17} /> Novo ativo / prompt</button>
            </div>
            {focusClient && focusMeta ? (
              <article className="card" style={{ marginBottom: 16 }}>
                <div className="brandbook-grid">
                  <div>
                    <p className="eyebrow" style={{ marginBottom: 10 }}>Paleta da marca</p>
                    <div className="grid" style={{ gap: 4 }}>
                      {brandHexes(focusMeta, focusClient.color).map((hex) => (
                        <button key={hex} type="button" className="swatch-btn"
                          onClick={() => copyText(hex, `${hex} copiado!`)}>
                          <i style={{ background: hex }} /> {hex}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="eyebrow" style={{ marginBottom: 10 }}>Tipografia</p>
                    <p style={{ margin: 0, fontSize: 14 }}>{focusMeta.brandFonts || 'Não cadastrada — edite o cliente para preencher.'}</p>
                  </div>
                  <div>
                    <p className="eyebrow" style={{ marginBottom: 10 }}>Tom de voz</p>
                    <p style={{ margin: 0, fontSize: 14 }}>{focusClient.tone_of_voice || 'Não cadastrado — edite o cliente para preencher.'}</p>
                  </div>
                </div>
              </article>
            ) : null}
            <div className="chips" style={{ marginBottom: 16 }}>
              {['Todos', 'Logo', 'Brandbook', 'Referência', 'Arte', 'Documento', 'Prompt de IA'].map((kind) => (
                <button key={kind} type="button" className={`chip ${assetKind === kind ? 'active' : ''}`}
                  onClick={() => setAssetKind(kind)}>{kind}</button>))}
            </div>
            {(() => {
              const visible = scopedAssets.filter((a) => (assetKind === 'Todos' || a.kind === assetKind)
                && `${a.kind} ${a.title} ${a.content ?? ''}`.toLowerCase().includes(search.toLowerCase()));
              if (visible.length === 0) return <Empty title="Cofre vazio neste recorte"
                text="Guarde aqui o brandbook, referências e os prompts que você mais usa."
                action={<button className="button" style={{ marginTop: 16 }} onClick={() => setAssetModal({})}>Novo ativo / prompt</button>} />;
              return (
                <div className="grid three">
                  {visible.map((asset) => {
                    const client = clientById(asset.client_id);
                    const isPrompt = asset.kind === 'Prompt de IA';
                    return (
                      <article key={asset.id} className="card" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
                        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                          <span className="row" style={{ gap: 8 }}>
                            <span className="badge" style={isPrompt
                              ? { background: '#6c5cff22', color: 'var(--accent2)' }
                              : { background: `${client?.color ?? '#11114e'}22`, color: client?.color ?? '#11114e' }}>
                              <i />{asset.kind}
                            </span>
                            <span className="muted small">{client?.name}</span>
                          </span>
                          <span className="asset-actions">
                            {asset.content ? (
                              <button type="button" aria-label="Copiar conteúdo"
                                onClick={() => copyText(asset.content ?? '', 'Conteúdo copiado!')}>
                                <Icon name="copy" size={16} /></button>
                            ) : null}
                            <button type="button" aria-label="Editar ativo" onClick={() => setAssetModal({ asset })}>
                              <Icon name="pencil" size={16} /></button>
                            <button type="button" className="del" aria-label="Excluir ativo"
                              onClick={() => remove('assets', asset.id, `o ativo ${asset.title}`)}>
                              <Icon name="trash" size={16} /></button>
                          </span>
                        </div>
                        {asset.url && /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(asset.url)
                          ? /* eslint-disable-next-line @next/next/no-img-element */
                            <img src={asset.url} alt={asset.title}
                              style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 16 }} />
                          : null}
                        <strong style={{ fontSize: 15 }}>{asset.title}</strong>
                        {asset.content ? (isPrompt
                          ? <div className="prompt-box">{asset.content.length > 420 ? `${asset.content.slice(0, 420)}…` : asset.content}</div>
                          : <p className="muted clamp2" style={{ margin: 0, fontSize: 14, whiteSpace: 'pre-wrap' }}>{asset.content}</p>) : null}
                        {asset.url ? (
                          <a className="link-action violet" href={asset.url} target="_blank" rel="noreferrer"
                            style={{ wordBreak: 'break-all' }}>{asset.url} ↗</a>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              );
            })()}
            <p className="muted small" style={{ marginTop: 16 }}>
              Artes podem ser enviadas do aparelho (comprimidas antes do upload para o Supabase Storage) ou entrar por URL. A limpeza de mídias antigas fica em Configurações → Gestão de Espaço.
            </p>
          </section>
        )}

        {view === 'metricas' && (
          <section className="reveal" key="metricas">
            <MetricsConnect clients={clients} focusClientId={focusId}
              notify={(text) => { setMessage(text); setError(''); }}
              fail={(text) => setError(text)}
              onSynced={() => { void load(); }}
              onOpenClients={() => openClientArea('cadastro')} />
            <h2 style={{ margin: '28px 0 4px' }}>Relatório mensal (portal do cliente)</h2>
            <p className="hint" style={{ fontSize: 14, marginTop: 0 }}>
              O mês sincronizado da Meta alimenta este relatório e o portal.
              Lançamento manual continua valendo pra cliques/leads e ajustes.
            </p>
            {(() => {
              const months = [...new Set(scopedMetrics.map((m) => m.month))].sort().reverse();
              const latestMonth = months[0]; const previousMonth = months[1];
              const sumMonth = (month?: string) => scopedMetrics.filter((m) => m.month === month)
                .reduce((acc, m) => ({
                  reach: acc.reach + m.reach, engagement: acc.engagement + m.engagement,
                  followers: acc.followers + m.followers, clicks: acc.clicks + m.clicks, leads: acc.leads + m.leads,
                }), { reach: 0, engagement: 0, followers: 0, clicks: 0, leads: 0 });
              const current = sumMonth(latestMonth); const previous = sumMonth(previousMonth);
              const monthName = (month?: string) => month
                ? new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${month}T12:00:00`))
                : '';
              const kpis: Array<[string, number, number, string]> = [
                ['Alcance', current.reach, previous.reach, 'var(--blue)'],
                ['Engajamento', current.engagement, previous.engagement, 'var(--pink)'],
                ['Seguidores', current.followers, previous.followers, 'var(--accent2)'],
                ['Cliques', current.clicks, previous.clicks, 'var(--amber)'],
                ['Leads', current.leads, previous.leads, 'var(--green)'],
              ];
              const byMonth = new Map<string, number>();
              scopedMetrics.forEach((m) => byMonth.set(m.month, (byMonth.get(m.month) ?? 0) + m.reach));
              const rows = [...byMonth.entries()].sort().slice(-8);
              const max = Math.max(1, ...rows.map(([, v]) => v));
              const summary = `📊 Resumo executivo — ${focusClient?.name ?? 'Agência'} (${monthName(latestMonth)})\n`
                + `Alcance: ${num(current.reach)} · Engajamento: ${num(current.engagement)} · Seguidores: ${num(current.followers)} · Cliques: ${num(current.clicks)} · Leads: ${num(current.leads)}.\n`
                + `Conteúdos aguardando aprovação: ${pendingPosts.length}. Publicados no fluxo: ${scopedPosts.filter((p) => p.status === 'Publicado').length}.`;
              return (<>
                <div className="section-head">
                  <div><h1>Insights</h1>
                    <p>{focusClient ? focusClient.name : 'Consolidado da agência'}
                      {latestMonth ? ` · ${monthName(latestMonth)}` : ''}
                      {previousMonth ? ` · comparativo com ${monthName(previousMonth)}` : ''}</p></div>
                  <div className="row">
                    <button className="button ghost" onClick={() => window.print()}>
                      <Icon name="printer" size={16} /> Imprimir / Salvar PDF</button>
                    <button className="button" onClick={() => setMetricModal({})}>
                      <Icon name="plus" size={17} /> Lançar / editar mês</button>
                  </div>
                </div>
                {scopedMetrics.length === 0
                  ? <Empty title="Nenhuma métrica registrada"
                      text="Registre o primeiro mês para o dashboard e o portal do cliente ganharem vida."
                      action={<button className="button" style={{ marginTop: 16 }} onClick={() => setMetricModal({})}>Registrar mês</button>} />
                  : (<>
                    <div className="grid metrics five">
                      {kpis.map(([label, value, prev, color]) => {
                        const delta = prev > 0 ? Math.round(((value - prev) / prev) * 100) : null;
                        return (
                          <article key={label} className="kpi">
                            <small>{label}</small>
                            <strong style={{ color, fontSize: 24 }}>{num(value)}</strong>
                            {delta !== null
                              ? <span className={`delta ${delta >= 0 ? 'up' : 'down'}`}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}% vs. mês anterior</span>
                              : <span className="hint">sem comparativo ainda</span>}
                          </article>
                        );
                      })}
                    </div>
                    <div className="grid two" style={{ marginTop: 20 }}>
                      <article className="card">
                        <h2>Alcance mês a mês</h2>
                        <div className="metric-bars">
                          {rows.map(([month, value]) => (
                            <div key={month} className="metric-bar">
                              <span className="val">{num(value)}</span>
                              <span className="col" style={{
                                height: `${Math.max(3, (value / max) * 100)}%`,
                                background: focusClient?.color ?? '#11114e',
                              }} />
                              <span className="lab">
                                {new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(new Date(`${month}T12:00:00`)).replace('.', '')}
                              </span>
                            </div>
                          ))}
                        </div>
                      </article>
                      <article className="card">
                        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                          <h2>Resumo executivo para o cliente</h2>
                          <button className="button ghost small" onClick={() => copyText(summary, 'Resumo executivo copiado!')}>
                            <Icon name="copy" size={14} /> Copiar resumo</button>
                        </div>
                        <div className="summary-box">{summary}</div>
                      </article>
                    </div>
                    <div className="list-card" style={{ marginTop: 20 }}>
                      <div className="list-head metric-list">
                        <span>Mês</span><span>Cliente</span><span>Alcance</span><span>Engaj.</span>
                        <span>Seguidores</span><span>Cliques</span><span>Leads</span><span>Ações</span>
                      </div>
                      {scopedMetrics.map((metric) => (
                        <div key={metric.id} className="list-row metric-list" style={{ cursor: 'default' }}>
                          <span style={{ fontSize: 14 }}>{monthName(metric.month).charAt(0).toUpperCase() + monthName(metric.month).slice(1)}</span>
                          <span style={{ fontSize: 14 }}>{clientById(metric.client_id)?.name}</span>
                          <span>{num(metric.reach)}</span><span>{num(metric.engagement)}</span>
                          <span>{num(metric.followers)}</span><span>{num(metric.clicks)}</span><span>{num(metric.leads)}</span>
                          <span className="row" style={{ gap: 6 }}>
                            <button className="button ghost small" onClick={() => setMetricModal({ metric })}>Editar</button>
                            <button className="button danger small"
                              onClick={() => remove('metrics', metric.id, 'este registro de métricas')}>Excluir</button>
                          </span>
                        </div>
                      ))}
                    </div>
                  </>)}
              </>);
            })()}
          </section>
        )}

        {view === 'roteiros' && (
          <ScriptsSection clients={clients} focusClient={focusClient}
            scripts={scopedScripts} posts={posts} busy={busy} openTarget={scriptOpenTarget}
            notify={(text) => { setMessage(text); setError(''); }}
            fail={(text) => setError(text)}
            onSave={async (script) => {
              setBusy(true); setError(''); setMessage('');
              try {
                await saveAsset({
                  id: script.id, client_id: script.clientId, kind: SCRIPT_KIND,
                  title: script.title, content: serializeScript(script), url: null,
                });
                await load();
                setMessage(script.id ? 'Roteiro atualizado.' : 'Roteiro criado.');
                return true;
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Não consegui salvar o roteiro.');
                return false;
              } finally { setBusy(false); }
            }}
            onDelete={(script) => {
              if (script.id) remove('assets', script.id, `o roteiro ${script.title}`);
            }}
            onAssociate={async (script, postId) => {
              if (!script.id) return false;
              setBusy(true); setError('');
              try {
                for (const p of posts) {
                  const linked = postScriptId(p.checklist) === script.id;
                  if (linked && p.id !== postId) {
                    await updatePostFields(p.id, { checklist: withPostScript(p.checklist, null) });
                  }
                  if (p.id === postId && !linked) {
                    await updatePostFields(p.id, { checklist: withPostScript(p.checklist, script.id) });
                  }
                }
                await load();
                return true;
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Não consegui associar o roteiro.');
                return false;
              } finally { setBusy(false); }
            }} />
        )}

        {view === 'documentos' && (() => {
          const kind: DocKind = docKind;
          return (
            <>
            <div style={{ marginBottom: 16 }}>
              <Segmented value={kind} onChange={setDocKind}
                ariaLabel="Contratos e Orçamentos"
                options={[['contrato', 'signature',
                  'Contratos', scopedDocuments('contrato').length],
                  ['orcamento', 'calculator',
                  'Orçamentos', scopedDocuments('orcamento').length]]} />
            </div>
            <DocumentsSection key={kind} kind={kind}
              clients={clients}
              focusClient={focusClient} documents={scopedDocuments(kind)} openTarget={docOpenTarget}
              template={docTemplates[kind]} busy={busy}
              notify={(text) => { setMessage(text); setError(''); }}
              fail={(text) => setError(text)}
              onSave={async (doc) => {
                setBusy(true); setError(''); setMessage('');
                try {
                  await saveDocument(doc);
                  await load();
                  setMessage(doc.id
                    ? `${kind === 'contrato' ? 'Contrato' : 'Orçamento'} atualizado.`
                    : `${kind === 'contrato' ? 'Contrato' : 'Orçamento'} criado.`);
                  return true;
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Não consegui salvar o documento.');
                  return false;
                } finally { setBusy(false); }
              }}
              onDelete={(doc) => remove('assets', doc.id,
                `o ${kind === 'contrato' ? 'contrato' : 'orçamento'} ${doc.title}`)}
              onSaveTemplate={async (template) => {
                setBusy(true); setError(''); setMessage('');
                try {
                  await saveDocumentTemplate(kind, template, docTemplateIds[kind]);
                  await load();
                  setMessage(`Modelo de ${kind === 'contrato' ? 'contratos' : 'orçamentos'} salvo como padrão.`);
                  return true;
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Não consegui salvar o modelo.');
                  return false;
                } finally { setBusy(false); }
              }} />
            </>
          );
        })()}

        {view === 'configuracoes' && (
          <section className="reveal" key="configuracoes">
            <div className="section-head">
              <div><h1>Configurações</h1>
                <p>Cada configuração na sua subárea: geral, cliente, textos, conteúdo, aparelhos, automações e espaço.</p></div>
              {configTab === 'espaco' ? (
                <button className="button ghost" disabled={cleanupChecking}
                  onClick={() => refreshCleanupAnalysis()}>
                  {cleanupChecking ? 'Verificando…' : 'Verificar agora'}
                </button>
              ) : null}
            </div>
            <div style={{ marginBottom: 16 }}>
              <Segmented value={configTab} onChange={setConfigTab} ariaLabel="Área de configurações"
                options={[['geral', 'settings', 'Geral'],
                  ['cliente', 'eye', 'Cliente'],
                  ['textos', 'message', 'Textos'],
                  ['conteudo', 'image', 'Conteúdo'],
                  ['aparelhos', 'smartphone', 'Aparelhos'],
                  ['automacoes', 'zap', 'Automações'],
                  ['espaco', 'database', 'Espaço']]} />
            </div>
            {configTab === 'geral' ? (<>

            <article className="card" style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
              <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <span className="auto-icon"><Icon name="panel" size={20} /></span>
                <div className="grow">
                  <h2>Ordem dos menus</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
                    No desktop, arraste os itens da barra lateral para a posição que quiser
                    (ou use Alt + ↑/↓ com o item focado). A ordem fica salva neste navegador.
                    A barra inferior do celular tem ajuste próprio, nas Configurações
                    abertas pelo celular.
                  </p>
                </div>
                <button className="button ghost" disabled={navOrder.join() === DEFAULT_NAV_ORDER.join()}
                  onClick={() => { persistNavOrder(DEFAULT_NAV_ORDER); setMessage('Ordem padrão dos menus restaurada.'); }}>
                  Restaurar ordem padrão
                </button>
              </div>
              <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <span className="auto-icon"><Icon name="home" size={20} /></span>
                <div className="grow">
                  <h2>Layout da Início</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
                    Na Início, arraste os blocos (indicadores, funil, pipeline, fila…)
                    pela alça ⠿ para a posição que quiser — mouse ou toque. Clicar num
                    bloco abre a seção daquele dado. A ordem fica salva neste navegador.
                  </p>
                </div>
                <button className="button ghost" disabled={dashOrder.join() === DEFAULT_DASH_ORDER.join()}
                  onClick={restoreDashOrder}>
                  Restaurar layout padrão
                </button>
              </div>
            </article>

            <article className="card mobile-nav-config">
              <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <span className="auto-icon"><Icon name="panel" size={20} /></span>
                <div className="grow">
                  <h2>Menus da barra inferior</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
                    Arraste pela alça ⠿: os <strong>4 primeiros</strong> ficam na barra
                    inferior, ao lado do <strong>Mais</strong> (fixo). Arrastar um item
                    para dentro dos 4 coloca ele na barra — o último desce para o menu
                    Mais. Vale só neste celular e não muda o desktop.
                  </p>
                </div>
              </div>
              <div ref={mobileNavListRef}>
                <div className="mobile-nav-zone">
                  <p className="mobile-nav-zone-label">Barra inferior — 4 principais + Mais</p>
                  {mobileNavItems.slice(0, 4).map(([value, icon, label], index) => (
                    <div key={value} data-mobile-nav-value={value}
                      className={`mobile-nav-row${mobileDrag?.value === value ? ' dragging' : ''}${mobileDrag && mobileDrag.insert === index ? ' insert-before' : ''}`}>
                      <span className="mobile-nav-pos">{index + 1}</span>
                      <Icon name={icon} size={20} />
                      <span className="grow">{label}</span>
                      {value === 'postagens' && approvalCount > 0
                        ? <span className="count">{approvalCount}</span> : null}
                      <span className="mobile-nav-grip" aria-hidden="true"
                        onPointerDown={(e) => mobileNavGripDown(e, value)}>⠿</span>
                    </div>
                  ))}
                  <div className={`mobile-nav-row fixed${mobileDrag && mobileDrag.insert === 4 ? ' insert-before' : ''}`}>
                    <span className="mobile-nav-pos">5</span>
                    <Icon name="more" size={20} />
                    <span className="grow">Mais</span>
                    <span className="badge">fixo</span>
                  </div>
                </div>
                <p className="mobile-nav-zone-label plain">No menu Mais</p>
                {mobileNavItems.slice(4).map(([value, icon, label], i) => {
                  const index = i + 4;
                  return (
                    <div key={value} data-mobile-nav-value={value}
                      className={`mobile-nav-row${mobileDrag?.value === value ? ' dragging' : ''}${mobileDrag && mobileDrag.insert === index ? ' insert-before' : ''}${mobileDrag && mobileDrag.insert === mobileNavItems.length && index === mobileNavItems.length - 1 ? ' insert-after' : ''}`}>
                      <Icon name={icon} size={20} />
                      <span className="grow">{label}</span>
                      {value === 'postagens' && approvalCount > 0
                        ? <span className="count">{approvalCount}</span> : null}
                      <span className="mobile-nav-grip" aria-hidden="true"
                        onPointerDown={(e) => mobileNavGripDown(e, value)}>⠿</span>
                    </div>
                  );
                })}
              </div>
              {mobileDrag ? (() => {
                const item = NAV.find(([v]) => v === mobileDrag.value);
                return item ? (
                  <div className="nav-drag-ghost" style={{ left: mobileDrag.x, top: mobileDrag.y }} aria-hidden="true">
                    <Icon name={item[1]} size={18} />{item[2]}
                  </div>
                ) : null;
              })() : null}
              <button className="button ghost small" style={{ justifySelf: 'start' }}
                disabled={mobileNavOrder.join() === DEFAULT_MOBILE_NAV.join()}
                onClick={() => { persistMobileNavOrder(DEFAULT_MOBILE_NAV); setMessage('Barra inferior restaurada ao padrão.'); }}>
                Restaurar padrão da barra inferior
              </button>
            </article>
            <VerseSettings settings={verseSettings} busy={busy}
              onSave={async (settings) => {
                setBusy(true); setError('');
                try {
                  await saveAutomation({
                    id: automations.find(isVersesAutomation)?.id,
                    client_id: null, name: VERSES_NAME,
                    trigger_event: VERSES_TRIGGER,
                    action: serializeVerseSettings(settings), enabled: true,
                  });
                  await load();
                  setMessage('Versículo do dia atualizado.');
                  return true;
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Não consegui salvar o versículo.');
                  return false;
                } finally { setBusy(false); }
              }} />
            <IconSettings onMessage={(text) => { setMessage(text); setError(''); }} />
            </>) : null}

            {configTab === 'cliente' ? (
            <article className="card" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
              <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <span className="auto-icon"><Icon name="eye" size={20} /></span>
                <div className="grow">
                  <h2>Visualização do Cliente</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
                    O que consta na tela do portal de aprovação de cada cliente.
                    Desmarque o que ele não deve ver — a aba some do link dele.
                    Vale cliente a cliente e já vale pros links gerados.
                  </p>
                </div>
              </div>
              {clients.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                  Cadastre um cliente para personalizar a visualização dele.
                </p>
              ) : (() => {
                const portalClient = clients.find((c) => c.id === portalClientId)
                  ?? focusClient ?? clients[0];
                const portalMeta = parseClientMeta(portalClient.notes);
                const portalView = resolvePortalView(portalMeta.portalView);
                const rows: Array<[keyof PortalView, string, string, string]> = [
                  ['aprovar', 'clipboard', 'Para Aprovar',
                    'Posts aguardando aprovação, com Aprovar / Solicitar Ajuste e observação.'],
                  ['calendario', 'calendar', 'Aprovações do Mês',
                    'Conteúdos aprovados, agendados e publicados do mês em que o link foi gerado.'],
                  ['relatorios', 'chart', 'Relatórios',
                    'Últimos 7 dias até a geração do link, separados por rede (Instagram e Facebook).'],
                  ['roteiro', 'clapper', 'Roteiro Associado',
                    'Nos posts de Stories/vídeo com roteiro, o cliente lê o roteiro no card.'],
                  ['captacao', 'camera', 'Dia de Captação',
                    'A próxima captação (data, hora, local e pauta) no portal e em Aprovações do Mês.'],
                  ['comentario', 'message', 'Comentário',
                    'O comentário que você escreve no post (seletor Sim/Não) aparece no card do cliente.'],
                  ['pdf', 'printer', 'Botão Imprimir / Salvar PDF',
                    'Botão no topo e no fim do portal para o cliente imprimir ou salvar em PDF.'],
                ];
                const togglePortalView = (key: keyof PortalView) => {
                  const next = { ...portalView, [key]: !portalView[key] };
                  if (!next.aprovar && !next.calendario && !next.relatorios) {
                    setPortalViewWarning(
                      'Pelo menos uma aba precisa ficar visível — o portal não pode abrir vazio.');
                    return;
                  }
                  setPortalViewWarning('');
                  run(async () => {
                    await saveClient({
                      ...portalClient,
                      notes: serializeClientMeta({ ...portalMeta, portalView: next }),
                    });
                  }, `Visualização de ${portalClient.name} atualizada.`);
                };
                return (<>
                  <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
                    Cliente
                    <SelectControl ariaLabel="Cliente da visualização" panelMinWidth={340}
                      value={portalClient.id}
                      onChange={(value) => { setPortalClientId(value); setPortalViewWarning(''); }}
                      options={clients.map(clientOption)} />
                  </label>
                  <div className="link-select-list" style={{ maxHeight: 'none', overflow: 'visible' }}
                    role="group" aria-label={`Visualização do portal de ${portalClient.name}`}>
                    {rows.map(([key, icon, label, hint]) => {
                      const checked = portalView[key];
                      return (
                        <button key={key} type="button" role="checkbox" aria-checked={checked}
                          className={`link-select-row${checked ? ' selected' : ''}`}
                          disabled={busy} onClick={() => togglePortalView(key)}>
                          <span className="check-box" aria-hidden="true">
                            {checked ? <Icon name="check" size={15} /> : null}
                          </span>
                          <Icon name={icon} size={20} />
                          <span className="grow">
                            <strong>{label}</strong>
                            <small>{hint}</small>
                          </span>
                          <span className={`badge ${checked ? 'green' : ''}`}>
                            <i />{checked ? 'visível' : 'oculto'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {portalViewWarning
                    ? <p className="error" role="alert" style={{ margin: 0 }}>{portalViewWarning}</p>
                    : null}
                  <p className="muted small" style={{ margin: 0 }}>
                    Cliente sem personalização vê tudo, como hoje. A primeira aba
                    marcada é a que abre quando ele entra pelo link.
                  </p>
                </>);
              })()}
            </article>
            ) : null}

            {configTab === 'conteudo' ? (
            <PresetSettings custom={customPresets} busy={busy}
              onSave={async (presets) => {
                setBusy(true); setError('');
                try {
                  await saveAutomation({
                    id: automations.find(isPresetsAutomation)?.id,
                    client_id: null, name: PRESETS_NAME,
                    trigger_event: PRESETS_TRIGGER,
                    action: serializeCustomPresets(presets), enabled: true,
                  });
                  await load();
                  setMessage('Presets de dimensionamento salvos.');
                  return true;
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Não consegui salvar os presets.');
                  return false;
                } finally { setBusy(false); }
              }} />
            ) : null}

            {configTab === 'textos' ? (
            <MessageTemplateSettings templates={messageTemplates} clients={clients.map(clientOption)} busy={busy}
              onSave={async (templates) => {
                setBusy(true); setError('');
                try {
                  await saveAutomation({
                    id: automations.find(isMessageTemplatesAutomation)?.id,
                    client_id: null, name: MESSAGE_TEMPLATES_NAME,
                    trigger_event: MESSAGE_TEMPLATES_TRIGGER,
                    action: serializeMessageTemplates(templates), enabled: true,
                  });
                  await load();
                  setMessage('Textos padrão salvos — ficam assim até você digitar outra coisa.');
                  return true;
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Não consegui salvar os textos.');
                  return false;
                } finally { setBusy(false); }
              }} />

            ) : null}

            {configTab === 'aparelhos' ? (
            <PushSettings ownerId={ownerIdState}
              onSessionRevoked={() => { void handleSessionRevoked(); }}
              onMessage={(text) => { setMessage(text); setError(''); }} />
            ) : null}

            {configTab === 'automacoes' ? (
            <article className="card" style={{ display: 'grid', gap: 16, marginBottom: 16 }}>
            <div className="section-head">
              <div><h2>Automações</h2>
                <p>Regras Se acontecer X → Faça Y, disparando de verdade no fluxo e registradas no histórico. Saíram dos menus e moram aqui, em Configurações.</p></div>
              <button className="button" onClick={() => setAutoModal({})}>
                <Icon name="plus" size={17} /> Nova automação</button>
            </div>
            {realAutomations.length === 0
              ? <Empty title="Nenhuma automação criada"
                  text="Exemplo: quando um post for aprovado, mover automaticamente para Agendado."
                  action={<button className="button" style={{ marginTop: 16 }} onClick={() => setAutoModal({})}>Criar primeira automação</button>} />
              : <div className="grid two">
                {realAutomations.map((auto) => {
                  const runs = activity.filter((a) => a.detail?.startsWith(`${auto.name}:`)).length;
                  return (
                    <article key={auto.id} className={`card auto-card ${auto.enabled ? '' : 'paused'}`}>
                      <div className="row" style={{ flexWrap: 'nowrap' }}>
                        <span className="auto-icon"><Icon name="zap" size={20} /></span>
                        <strong className="grow" style={{ fontSize: 15 }}>{auto.name}</strong>
                        <button type="button" role="switch" aria-checked={auto.enabled}
                          aria-label={`${auto.enabled ? 'Pausar' : 'Ativar'} ${auto.name}`}
                          className={`switch ${auto.enabled ? 'on' : ''}`}
                          onClick={() => run(async () => {
                            await saveAutomation({ ...auto, enabled: !auto.enabled });
                          }, auto.enabled ? 'Automação pausada.' : 'Automação ativada.')}>
                          <i />
                        </button>
                      </div>
                      <p style={{ margin: 0, fontSize: 14 }}>
                        Se <span className="badge" style={{ background: '#6c5cff22', color: 'var(--accent2)' }}>
                          {AUTOMATION_TRIGGERS.find((t) => t.value === auto.trigger_event)?.label ?? auto.trigger_event}
                        </span>{' '}→ {AUTOMATION_ACTIONS.find((a) => a.value === auto.action)?.label ?? auto.action}
                      </p>
                      <small style={{ margin: 0 }}>
                        {auto.client_id ? clientById(auto.client_id)?.name : 'Todos os clientes'}
                        {' · '}Executada {runs} vez(es) · {auto.enabled ? 'ativa' : 'pausada'}
                      </small>
                      <div className="row">
                        <button className="button ghost small" onClick={() => setAutoModal({ automation: auto })}>Editar</button>
                        <button className="button danger small"
                          onClick={() => remove('automations', auto.id, `a automação ${auto.name}`)}>Excluir</button>
                      </div>
                    </article>
                  );
                })}
              </div>}
            <div className="section-head" style={{ marginTop: 28 }}>
              <div><h2>Histórico de disparos</h2>
                <p>Automações executadas e alertas gerados no painel.</p></div>
            </div>
            {activity.filter((a) => a.event.startsWith('automation')).length === 0
              ? <p className="muted">Nenhum disparo ainda. Mude um post de etapa ou aprove um conteúdo para ver a regra agir.</p>
              : <div className="grid" style={{ gap: 12 }}>
                {activity.filter((a) => a.event.startsWith('automation')).slice(0, 10).map((item) => (
                  <div key={item.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <span className="activity-dot"><Icon name="zap" size={15} /></span>
                    <div className="grow"><span style={{ fontSize: 14 }}>{item.detail}</span>
                      <small>{formatDate(item.created_at)}</small></div>
                    <span className={`badge ${item.event === 'automation_alert' ? 'amber' : 'green'}`}>
                      {item.event === 'automation_alert' ? 'alerta' : 'executada'}
                    </span>
                  </div>))}
              </div>}
        
            </article>
            ) : null}

            {configTab === 'espaco' ? (
            <article className="card" style={{ display: 'grid', gap: 16 }}>
              <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <span className="auto-icon"><Icon name="database" size={20} /></span>
                <div className="grow">
                  <h2>Gestão de Espaço e Limpeza Automática (Supabase)</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
                    Artes enviadas do aparelho são comprimidas antes do upload
                    (máx. 1440px, WebP/JPEG qualidade alta, mirando menos de 800 KB) e guardadas
                    no bucket <strong>media</strong> do Storage. A limpeza remove só
                    o arquivo de posts <strong>Publicado há mais de 30 dias</strong>
                    {' '}(pela data de publicação; sem data, pela última atualização) —
                    texto, data e histórico do post ficam intactos. Links mágicos
                    expirados ou revogados há mais de 15 dias também são apagados;
                    link válido nunca é tocado. Arte por URL externa (Drive/Canva)
                    nunca é apagada. A rotina automática roda em silêncio ao abrir
                    o painel, no máximo 1 vez a cada 24 horas.
                  </p>
                </div>
              </div>

              {cleanupAnalysis && !cleanupAnalysis.bucket.ok ? (
                <div className="approval-rule">
                  <strong>Storage ainda não ativado</strong>
                  <span className="muted">{cleanupAnalysis.bucket.message}</span>
                  <span className="muted">
                    Passo único: no Supabase, abra <strong>SQL Editor</strong>, cole o SQL
                    abaixo e clique em <strong>Run</strong>. Ele cria o bucket “media” e as
                    permissões (leitura pública da arte; envio/remoção só na sua pasta).
                    Rodar de novo não apaga nada.
                  </span>
                  <div className="row">
                    <button type="button" className="button small"
                      onClick={() => copyText(STORAGE_SETUP_SQL, 'SQL do Storage copiado! Cole no SQL Editor do Supabase.')}>
                      <Icon name="copy" size={14} /> Copiar SQL de ativação
                    </button>
                    <button type="button" className="button ghost small" disabled={cleanupChecking}
                      onClick={() => refreshCleanupAnalysis()}>
                      Já rodei — verificar de novo
                    </button>
                  </div>
                  <details>
                    <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>
                      Ver o SQL de ativação
                    </summary>
                    <pre className="prompt-box" style={{ marginTop: 10, maxHeight: 260, overflow: 'auto' }}>
                      {STORAGE_SETUP_SQL}
                    </pre>
                  </details>
                </div>
              ) : null}

              <div className="grid metrics">
                <article className="kpi">
                  <small>Arquivos elegíveis</small>
                  <strong style={{ color: 'var(--accent2)' }}>
                    {cleanupAnalysis ? cleanupAnalysis.mediaFiles : '—'}
                  </strong>
                  <span className="hint">
                    {cleanupAnalysis
                      ? `artes de posts publicados há +30 dias${cleanupAnalysis.mediaBytes ? ` · ≈ ${formatBytes(cleanupAnalysis.mediaBytes)}` : ''}`
                      : 'verificando…'}
                  </span>
                </article>
                <article className="kpi">
                  <small>Links elegíveis</small>
                  <strong style={{ color: 'var(--pink)' }}>
                    {cleanupAnalysis ? cleanupAnalysis.tokens.length : '—'}
                  </strong>
                  <span className="hint">expirados/revogados há +15 dias</span>
                </article>
                <article className="kpi">
                  <small>Última limpeza automática</small>
                  <strong style={{ fontSize: 15, lineHeight: 1.45, marginTop: 8 }}>
                    {cleanupRecordText(lastAutoCleanup)}
                  </strong>
                  <span className="hint">silenciosa, 1x a cada 24h ao abrir o painel</span>
                </article>
                <article className="kpi">
                  <small>Última limpeza manual</small>
                  <strong style={{ fontSize: 15, lineHeight: 1.45, marginTop: 8 }}>
                    {cleanupRecordText(lastManualCleanup)}
                  </strong>
                  <span className="hint">pelo botão abaixo, com prévia e confirmação</span>
                </article>
              </div>

              {cleanupAnalysis?.externalMediaKept ? (
                <p className="muted small" style={{ margin: 0 }}>
                  {cleanupAnalysis.externalMediaKept} post(s) antigo(s) usam arte por URL externa
                  (Drive/Canva) — esses arquivos não são nossos e nunca são apagados.
                </p>
              ) : null}

              {cleanupSummary ? (
                <div className={cleanupSummary.errors.length ? 'approval-rule' : 'success'} role="status">
                  <strong>
                    Resumo da última limpeza: {cleanupSummary.filesRemoved} arquivo(s) removido(s),{' '}
                    {cleanupSummary.postsCleaned} post(s) sem arte,{' '}
                    {cleanupSummary.tokensRemoved} link(s) apagado(s)
                    {cleanupSummary.bytesFreed ? ` · ${formatBytes(cleanupSummary.bytesFreed)} liberados` : ''}.
                  </strong>
                  {cleanupSummary.errors.length ? (
                    <span className="muted">
                      Erros parciais (o restante foi limpo): {cleanupSummary.errors.join(' · ')}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="row">
                <button type="button" className="button" disabled={busy || cleanupChecking}
                  onClick={openCleanupPreview}>
                  <Icon name="trash" size={16} /> Liberar Espaço Agora
                </button>
                <span className="muted small">
                  Você vê a prévia do que será apagado e confirma antes de qualquer exclusão.
                </span>
              </div>
            </article>
            ) : null}
          </section>
        )}
        </div></div>
      </main>

      {notifPanel.mounted ? (<>
        <button type="button" className={`notif-backdrop${notifPanel.closing ? ' closing' : ''}`} aria-label="Fechar notificações"
          onClick={() => setNotifOpen(false)} />
        <div className={`notif-panel${notifPanel.closing ? ' closing' : ''}`} role="dialog" aria-label="Notificações de aprovação">
          <div className="notif-head">
            <div>
              <strong>Notificações</strong>
              <small style={{ margin: 0 }}>
                {unreadNotifications.length
                  ? `${unreadNotifications.length} não lida(s) · aprovações e ajustes dos clientes`
                  : 'Aprovações e ajustes dos clientes pelo link'}
              </small>
            </div>
            <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
              {unreadNotifications.length ? (
                <button type="button" className="link-action violet"
                  onClick={() => { clearAppBadge(); persistReadIds(markAllNotificationsRead(notifications, readNotifIds)); }}>
                  Marcar todas como lidas
                </button>
              ) : null}
              <button type="button" className="icon-btn plain" aria-label="Fechar notificações"
                onClick={() => setNotifOpen(false)}><Icon name="x" size={18} /></button>
            </span>
          </div>
          {notifications.length === 0 ? (
            <div className="notif-empty">
              <span className="big"><Icon name="bell" size={30} /></span>
              <strong>Nenhuma notificação</strong>
              <p>Tudo lido por aqui. Quando um cliente aprovar um post ou solicitar ajuste pelo Link Mágico, o aviso aparece aqui.</p>
            </div>
          ) : (
            <div className="notif-list">
              {notifications.slice(0, 30).map((item) => {
                const approved = item.event === 'post_approved';
                const text = notificationText(item);
                return (
                  <div key={item.id} className="notif-item unread">
                    <button type="button" className="notif-main"
                      onClick={() => openNotification(item)}>
                      <span className={`notif-icon ${approved ? 'ok' : 'adjust'}`}>
                        <Icon name={approved ? 'check' : 'message'} size={16} />
                      </span>
                      <span className="grow">
                        <strong>{text.title}</strong>
                        <small>{text.detail}</small>
                        <small>{relativeTime(item.created_at)} · {formatDate(item.created_at)}</small>
                      </span>
                      <span className="notif-dot" aria-label="Não lida" />
                    </button>
                    <button type="button" className="notif-trash"
                      aria-label={`Excluir notificação de ${text.title}`}
                      title="Excluir notificação"
                      onClick={() => {
                        markNotificationRead(item.id);
                        if (notifications.length <= 1) clearAppBadge();
                      }}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </>) : null}
      <nav className="bottom-nav" aria-label="Módulos" ref={bottomNavRef}>
        {bottomIndicator.style ? (
          <span aria-hidden="true"
            className={`bottom-indicator${bottomIndicator.animate ? ' animate' : ''}`}
            style={{ ...bottomIndicator.style, opacity: bottomIndicator.visible ? 1 : 0 }} />
        ) : null}
        {mobileNavItems.slice(0, 4).map(([value, icon, label]) => (
          <button key={value} className={view === value || (value === 'postagens' && (view === 'aprovacoes' || view === 'links')) || (value === 'clientes' && (view === 'crm' || view === 'onboarding')) ? 'active' : ''} onClick={() => setView(value)}>
            <Icon name={icon} size={21} />{NAV_SHORT[value] ?? label}
            {value === 'postagens' && approvalCount > 0 ? <span className="count">{approvalCount}</span> : null}
          </button>
        ))}
        <button className={[...mobileNavOrder.slice(4), 'configuracoes'].includes(view === 'aprovacoes' || view === 'links' ? 'postagens' : view === 'crm' || view === 'onboarding' ? 'clientes' : view) ? 'active' : ''}
          onClick={() => setMoreOpen(true)}>
          <Icon name="more" size={21} />Mais
        </button>
      </nav>

      {dragGhost ? (
        <div className="drag-ghost" style={{
          left: dragGhost.x, top: dragGhost.y, width: dragGhost.width,
        }} aria-hidden="true">
          <strong>{dragGhost.label}</strong>
          <small>{dragGhost.sub} · solte na etapa</small>
        </div>
      ) : null}

      {linkPickerOpen ? (
        <Modal title="Gerar Link de Aprovação"
          subtitle="Para qual cliente? O link é único por cliente, sem senha."
          onClose={() => setLinkPickerOpen(false)}>
          {clients.length === 0 ? (
            <div className="empty">
              <h2>Nenhum cliente cadastrado</h2>
              <p>Cadastre um cliente primeiro para gerar o link de aprovação dele.</p>
              <button className="button" style={{ marginTop: 16 }}
                onClick={() => { setLinkPickerOpen(false); setClientModal({}); }}>
                Novo cliente
              </button>
            </div>
          ) : (
            <div className="grid" style={{ gap: 10 }}>
              {[...clients].sort((a, b) => Number(b.stage === 'Ativo') - Number(a.stage === 'Ativo')
                || a.name.localeCompare(b.name)).map((c) => {
                const waiting = posts.filter((post) => post.client_id === c.id
                  && post.status === 'Aguardando Aprovação').length;
                const inReview = posts.filter((post) => post.client_id === c.id
                  && post.status === 'Revisão Interna').length;
                const meta = parseClientMeta(c.notes);
                return (
                  <button key={c.id} type="button" className="link-picker-row" disabled={busy}
                    onClick={() => { setLinkPickerOpen(false); openLinkModal(c); }}>
                    <span className={`avatar${meta.logoUrl ? ' has-logo' : ''}`} style={meta.logoUrl ? undefined : { background: c.color }}>
                      {meta.logoUrl ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} /> : initials(c.name)}
                    </span>
                    <span className="grow">
                      <strong style={{ fontSize: 15 }}>{c.name}</strong>
                      <small>{[c.handle, c.niche].filter(Boolean).join(' · ') || c.stage}</small>
                    </span>
                    <span className="link-picker-badges">
                      <StageBadge stage={c.stage} />
                      <span className={`badge ${waiting ? 'pink' : ''}`}>{waiting} aguardando</span>
                      {inReview ? <span className="badge amber">{inReview} em revisão</span> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Modal>
      ) : null}

      {moreOpen ? (
        <Modal title="Mais módulos" onClose={() => setMoreOpen(false)}>
          <div className="more-sheet">
            {mobileNavItems.slice(4).map(([value, icon, label]) => (
              <button key={value} type="button" onClick={() => { setView(value); setMoreOpen(false); }}>
                <Icon name={icon} size={20} /> {label}
              </button>
            ))}
            <button type="button" onClick={() => { setView('configuracoes'); setMoreOpen(false); }}>
              <Icon name="settings" size={20} /> Configurações
            </button>
            <button type="button" onClick={() => { toggleTheme(); setMoreOpen(false); }}>
              <span key={theme} className="theme-icon">
                <Icon name={theme === 'light' ? 'moon' : 'sun'} size={20} />
              </span>
              {theme === 'light' ? 'Modo escuro' : 'Modo claro'}
            </button>
            <button type="button" onClick={() => { setMoreOpen(false); run(async () => { await signOut(); setLogged(false); }, 'Você saiu.'); }}>
              <Icon name="logout" size={20} /> Sair
            </button>
          </div>
        </Modal>
      ) : null}

      {deleteClientTarget && (() => {
        const client = deleteClientTarget;
        const cascade: Array<[string, number]> = [
          ['post(s) do planejamento', posts.filter((p) => p.client_id === client.id).length],
          ['ativo(s) / prompt(s) do cofre', assets.filter((a) => a.client_id === client.id && !isDocumentAsset(a) && !isScriptAsset(a) && !isCredentialAsset(a) && !isLinkVaultAsset(a)).length],
          ['contrato(s)', allDocuments.filter((d) => d.clientId === client.id && d.kind === 'contrato').length],
          ['orçamento(s)', allDocuments.filter((d) => d.clientId === client.id && d.kind === 'orcamento').length],
          ['registro(s) de métricas', metrics.filter((m) => m.client_id === client.id).length],
          ['link(s) de aprovação', links.filter((l) => l.client_id === client.id).length],
          ['comentário(s) de aprovação', comments.filter((c) => c.client_id === client.id).length],
          ['automação(ões) exclusiva(s) deste cliente', realAutomations.filter((a) => a.client_id === client.id).length],
        ];
        const confirmed = deleteConfirmText.trim() === client.name;
        return (
          <Modal title={`Excluir ${client.name}?`}
            subtitle="Essa ação apaga o cliente e tudo dele, sem desfazer."
            onClose={() => { setDeleteClientTarget(null); setDeleteConfirmText(''); }}>
            <div className="form">
              <div className="approval-rule">
                <strong>Serão apagados junto, em cascata:</strong>
                <ul className="cascade-list">
                  {cascade.map(([label, count]) => (
                    <li key={label}><strong>{count}</strong> {label}</li>
                  ))}
                  <li>Briefing, brandbook, contato e checklist de onboarding</li>
                </ul>
                <span className="muted">
                  O link de aprovação deste cliente para de funcionar na hora.
                  {focusId === client.id ? ' Como ele está em foco, a visão volta para Agência / Geral.' : ''}
                </span>
              </div>
              <label>Para confirmar, digite o nome do cliente: {client.name}
                <input value={deleteConfirmText} autoComplete="off"
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder={client.name} aria-label="Digite o nome do cliente para confirmar a exclusão" />
              </label>
              <div className="modal-actions">
                <span className="spacer" />
                <button type="button" className="button ghost"
                  onClick={() => { setDeleteClientTarget(null); setDeleteConfirmText(''); }}>
                  Cancelar
                </button>
                <button type="button" className="button danger-solid" disabled={!confirmed || busy}
                  onClick={confirmDeleteClient}>
                  <Icon name="trash" size={15} /> Excluir {client.name} para sempre
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {cleanupPreviewOpen && cleanupAnalysis ? (
        <Modal title="Liberar espaço agora?"
          subtitle="Confira a prévia — nada é apagado até você confirmar."
          onClose={() => setCleanupPreviewOpen(false)}>
          <div className="form">
            <div className="approval-rule">
              <strong>
                Serão removidos {cleanupAnalysis.mediaFiles} arquivo(s) de arte
                {cleanupAnalysis.mediaBytes ? ` (≈ ${formatBytes(cleanupAnalysis.mediaBytes)})` : ''}
                {' '}e {cleanupAnalysis.tokens.length} link(s) mágico(s) expirado(s)/revogado(s).
              </strong>
              <span className="muted">
                Só entram artes do nosso Storage de posts Publicado há mais de 30 dias e links
                expirados/revogados há mais de 15 dias. Texto, data e histórico dos posts ficam;
                a arte some do preview. URL externa e link válido nunca são tocados.
              </span>
            </div>
            {cleanupAnalysis.media.length ? (
              <div>
                <strong style={{ fontSize: 14 }}>Posts que perderão o arquivo da arte</strong>
                <ul className="cascade-list">
                  {cleanupAnalysis.media.slice(0, 12).map((item) => (
                    <li key={item.post.id}>
                      “{item.post.title}” · publicado em {formatDate(item.referenceDate)}
                      {item.bytes ? ` · ${formatBytes(item.bytes)}` : ''}
                    </li>
                  ))}
                  {cleanupAnalysis.media.length > 12
                    ? <li>…e mais {cleanupAnalysis.media.length - 12} post(s).</li> : null}
                </ul>
              </div>
            ) : null}
            {!cleanupAnalysis.media.length && !cleanupAnalysis.tokens.length ? (
              <p className="success" role="status">
                Nada para limpar agora — seu espaço já está em dia. 🎉
              </p>
            ) : null}
            {!cleanupAnalysis.bucket.ok && cleanupAnalysis.media.length ? (
              <p className="error" role="alert">
                O bucket ainda não está ativo, então os arquivos não poderão ser removidos
                nesta rodada. Os links elegíveis serão apagados normalmente.
              </p>
            ) : null}
            <div className="modal-actions">
              <span className="spacer" />
              <button type="button" className="button ghost"
                onClick={() => setCleanupPreviewOpen(false)}>Cancelar</button>
              <button type="button" className="button danger-solid"
                disabled={busy || (!cleanupAnalysis.media.length && !cleanupAnalysis.tokens.length)}
                onClick={confirmCleanup}>
                <Icon name="trash" size={15} /> {busy ? 'Limpando…' : 'Confirmar limpeza'}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      <Toast message={message} error={error} />
      {clientModal && (() => {
        const client = clientModal.client;
        const meta: ClientMeta = client ? parseClientMeta(client.notes) : { onboarding: DEFAULT_ONBOARDING };
        return (
          <Modal wide title={client ? `Editar ${client.name}` : 'Novo cliente / lead'}
            subtitle="CRM, contato, briefing e brandbook — tudo salvo no Supabase."
            onClose={() => setClientModal(null)}>
            <form className="form" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const get = (k: string) => String(f.get(k) ?? '').trim();
              run(async () => {
                const saved = await saveClient({
                  id: client?.id, name: get('name'), handle: get('handle'), niche: get('niche'),
                  stage: get('stage') as Client['stage'], color: get('color') || '#11114e',
                  tone_of_voice: get('tone'), persona: get('persona'),
                  notes: serializeClientMeta({
                    ...meta, contact: get('contact'), whatsapp: get('whatsapp'), email: get('email'),
                    objectives: get('objectives'), audience: get('audience'), briefing: get('briefing'),
                    brandColors: get('brandColors'), brandFonts: get('brandFonts'),
                    logoUrl: get('logoUrl'),
                    logoBg: validLogoBg(get('logoBg')) ?? undefined,
                    portalLogoUrl: get('portalLogoUrl') || undefined, references: get('references'), notesText: get('notesText'),
                    onboarding: meta.onboarding?.length ? meta.onboarding : DEFAULT_ONBOARDING,
                  }),
                });
                if (client && focusId === client.id && client.stage === 'Ativo' && saved.stage !== 'Ativo') {
                  setFocusId('all');
                  return `${saved.name} saiu de Ativo (${saved.stage}); o foco voltou para Agência / Geral. Ele continua em Clientes e no CRM.`;
                }
                if (!client) {
                  await logActivity('client_created', `Cliente ${saved.name} criado`, saved.id);
                  const fired = await runAutomations(realAutomations, 'client_created',
                    { clientId: saved.id, detail: `Cliente ${saved.name} criado` });
                  if (fired.length) return `Cliente criado. Automação: ${fired.join(', ')}.`;
                }
                return client ? 'Cliente atualizado.' : 'Cliente criado.';
              }).then(() => setClientModal(null));
            }}>
              <div className="form-section">
                <h3><Icon name="users" size={18} /> Cadastro &amp; CRM</h3>
                <div className="row">
                  <label>Nome *<input name="name" required defaultValue={client?.name ?? ''} placeholder="Ex.: Clínica Aurora" /></label>
                  <label>@ do perfil<input name="handle" defaultValue={client?.handle ?? ''} placeholder="@perfil" /></label>
                </div>
                <div className="row">
                  <label>Nicho<input name="niche" defaultValue={client?.niche ?? ''} placeholder="Ex.: Estética" /></label>
                  <label>Etapa do CRM<SelectControl name="stage" ariaLabel="Etapa do CRM" defaultValue={client?.stage ?? 'Lead'}
                    options={CLIENT_STAGES.map((stage) => ({ value: stage, label: stage, color: STAGE_COLOR[stage] }))} /></label>
                  <label style={{ flex: '0 0 150px' }}>Cor<ColorControl name="color" ariaLabel="Cor do cliente" eyedropper defaultValue={client?.color ?? '#11114e'} /></label>
                </div>
                <div className="row">
                  <label>Contato<input name="contact" defaultValue={meta.contact ?? ''} placeholder="Nome de quem aprova" /></label>
                  <label>WhatsApp<input name="whatsapp" defaultValue={meta.whatsapp ?? ''} placeholder="(67) 99999-9999" /></label>
                  <label>E-mail<input name="email" type="email" defaultValue={meta.email ?? ''} /></label>
                </div>
              </div>
              <div className="form-section">
                <h3><Icon name="sparkles" size={18} /> Brandbook vivo</h3>
                <div className="row">
                  <label>Cores da marca<input name="brandColors" defaultValue={meta.brandColors ?? ''} placeholder="#11114e, #6c5cff…" /></label>
                  <label>Fontes<input name="brandFonts" defaultValue={meta.brandFonts ?? ''} placeholder="Manrope / Inter" /></label>
                  <label>Tom de voz<input name="tone" defaultValue={client?.tone_of_voice ?? ''} placeholder="Ex.: acolhedor e direto" /></label>
                </div>
                <div className="row">
                  <label>Persona<input name="persona" defaultValue={client?.persona ?? ''} /></label>
                  <LogoField key={client?.id ?? 'novo'} initialValue={meta.logoUrl ?? ''} initialBg={meta.logoBg} />
                  <LogoField key={`portal-${client?.id ?? 'novo'}`} variant="portal" initialValue={meta.portalLogoUrl ?? ''} />
                  <label>Referências<input name="references" defaultValue={meta.references ?? ''} placeholder="Perfis e links de inspiração" /></label>
                </div>
              </div>
              <div className="form-section">
                <h3><Icon name="clipboard" size={18} /> Briefing &amp; objetivos</h3>
                <label>Objetivos<textarea name="objectives" rows={2} defaultValue={meta.objectives ?? ''} placeholder="O que esse cliente quer conquistar?" /></label>
                <label>Público-alvo<input name="audience" defaultValue={meta.audience ?? ''} /></label>
                <label>Briefing<textarea name="briefing" rows={4} defaultValue={meta.briefing ?? ''}
                  placeholder="Serviços, diferenciais, restrições, datas importantes…" /></label>
                <label>Observações<textarea name="notesText" rows={2} defaultValue={meta.notesText ?? ''} /></label>
              </div>
              <div className="form-section">
                <h3><Icon name="chart" size={18} /> Contas conectadas (Meta)</h3>
                {client ? (<>
                  <p className="hint" style={{ fontSize: 13, marginTop: 0 }}>
                    Resumo deste cliente — a gestão completa fica em{' '}
                    <button type="button" className="link-action violet"
                      onClick={() => { setClientModal(null); openClientArea('contas'); }}>
                      Clientes → Contas conectadas</button>.
                  </p>
                  <ClientMetricsConnect client={client} clients={clients}
                    notify={(text) => { setMessage(text); setError(''); }}
                    fail={(text) => setError(text)}
                    onChanged={() => { void load(); }} />
                </>) : (
                  <p className="hint" style={{ fontSize: 13 }}>
                    Salve o cliente primeiro; depois, editando o cadastro dele,
                    você conecta e vincula Instagram/Página aqui dentro.
                  </p>
                )}
              </div>
              <div className="modal-actions">
                {client ? (
                  <button type="button" className="button danger" onClick={() => askDeleteClient(client)}>
                    <Icon name="trash" size={15} /> Excluir cliente</button>
                ) : null}
                <span className="spacer" />
                <button type="button" className="button ghost" onClick={() => setClientModal(null)}>Cancelar</button>
                <button className="button" disabled={busy}>{busy ? 'Salvando…' : client ? 'Salvar cliente' : 'Criar cliente'}</button>
              </div>
            </form>
          </Modal>
        );
      })()}

      {postModal && (
        <Modal wide className="post-editor-modal" title={postModal.post ? 'Editar post' : 'Novo post'}
          subtitle={postModal.planningLink
            ? 'Item do planejamento destrinchado jogado como post: ponha data, hora e status aqui. O post só é criado ao salvar — fechar sem salvar não deixa nada para trás.'
            : 'Editor completo: formato, rede, data, legenda, hashtags, CTA e arte.'}
          onClose={() => setPostModal(null)}>
          <PostEditor
            key={postModal.post?.id
              ?? (postModal.planningLink
                ? `destrinchado-${postModal.planningLink.itemId}`
                : `novo-${postModal.date ?? ''}`)}
            post={postModal.post} initialDate={postModal.date}
            initialDraft={postModal.draft}
            clients={clients} focusClient={focusClient} scripts={allScripts} presets={customPresets} busy={busy}
            onClose={() => setPostModal(null)}
            onDelete={postModal.post ? () => {
              const target = postModal.post!;
              setPostModal(null); remove('posts', target.id, `o post ${target.title}`);
            } : undefined}
            onSave={(draft) => {
              const post = postModal.post;
              const planningLink = postModal.planningLink;
              let savedOk = false;
              run(async () => {
                /* Item destrinchado: roteiro novo nasce preenchido cena a
                   cena (não o roteiro vazio padrão do editor). */
                const linkedPlanning = planningLink
                  ? dataRef.current.assets.map(parsePlanning)
                    .find((doc) => doc?.id === planningLink.planningId) ?? null
                  : null;
                const linkedItem = linkedPlanning?.items
                  .find((item) => item.id === planningLink?.itemId) ?? null;
                let scriptId: string | null = null;
                if (draft.hasScript && isScriptFormat(draft.format)) {
                  if (draft.scriptId) scriptId = draft.scriptId;
                  else {
                    const created = await saveAsset({
                      client_id: draft.clientId, kind: SCRIPT_KIND,
                      title: draft.newScriptTitle.trim() || `Roteiro — ${draft.title.trim()}`,
                      content: linkedPlanning && linkedItem && linkedItem.kind === 'reel'
                        ? planningScriptContent(linkedPlanning, linkedItem, draft.clientId)
                        : serializeScript({
                          ...emptyScript(draft.clientId, draft.format),
                          title: draft.newScriptTitle.trim() || `Roteiro — ${draft.title.trim()}`,
                        }),
                      url: null,
                    });
                    scriptId = created.id;
                  }
                }
                const saved = await savePost({
                  id: post?.id, client_id: draft.clientId, title: draft.title.trim(),
                  network: draft.network, format: draft.format, status: draft.status,
                  scheduled_at: draft.date
                    ? new Date(`${draft.date}T${draft.time}:00`).toISOString() : null,
                  caption: draft.caption.trim(), hashtags: draft.hashtags.trim(),
                  cta: draft.cta.trim(), media_url: draft.mediaUrl.trim(),
                  checklist: withPostOptions(withClientComment(
                    withPostScript(draft.checklist.split('\n').map((item) => item.trim()).filter(Boolean), scriptId),
                    { enabled: draft.hasClientComment, text: draft.clientComment }),
                    { enabled: draft.hasOptions, choices: draft.optionsChoices, option2Media: draft.option2MediaUrl, option2Pages: draft.option2Pages }),
                });
                if (!post && linkedPlanning && linkedItem) {
                  /* Vínculo anti-duplicação gravado só agora, ao salvar:
                     o item passa a mostrar "Abrir post" e o lote não duplica. */
                  const nextPlanning = structuredClone(linkedPlanning);
                  const target = nextPlanning.items.find((item) => item.id === linkedItem.id);
                  if (target) {
                    target.generatedPostId = saved.id;
                    target.generatedScriptId = scriptId;
                    await saveAsset({
                      id: nextPlanning.id, client_id: nextPlanning.clientId,
                      kind: PLANNING_KIND, title: planningTitle(nextPlanning),
                      content: serializePlanning(nextPlanning), url: null,
                    });
                  }
                }
                savedOk = true;
                if (!post) {
                  await logActivity('post_created',
                    linkedItem
                      ? `Post “${saved.title}” jogado do planejamento destrinchado (${planningTitle(linkedPlanning as PlanningDoc)})`
                      : `Post “${saved.title}” criado`,
                    saved.client_id, saved.id);
                  const fired = await runAutomations(realAutomations, 'post_created',
                    { clientId: saved.client_id, post: saved, detail: `Post “${saved.title}” criado` });
                  if (fired.length) {
                    return linkedItem
                      ? `Post criado a partir do destrinche. Automação: ${fired.join(', ')}.`
                      : `Post criado. Automação: ${fired.join(', ')}.`;
                  }
                  if (linkedItem) {
                    return `Post “${saved.title}” criado a partir do planejamento destrinchado (${postStatusLabel(saved.status)}${saved.scheduled_at ? '' : ', sem data'}). O item agora mostra “Abrir post”.`;
                  }
                }
                return post ? 'Post atualizado.' : 'Post criado.';
              }).then(() => { if (savedOk) setPostModal(null); });
            }} />
        </Modal>
      )}

      {assetModal && (
        <Modal title={assetModal.asset ? 'Editar ativo' : 'Novo ativo / prompt'}
          onClose={() => setAssetModal(null)}>
          <AssetEditor
            key={assetModal.asset?.id ?? 'novo-ativo'}
            asset={assetModal.asset} clients={clients} focusClient={focusClient} busy={busy}
            onClose={() => setAssetModal(null)}
            onSave={(values) => {
              const asset = assetModal.asset;
              run(async () => {
                await saveAsset({ id: asset?.id, client_id: values.clientId, kind: values.kind,
                  title: values.title, content: values.content, url: values.url });
                return asset ? 'Ativo atualizado.' : 'Ativo salvo no cofre.';
              }).then(() => setAssetModal(null));
            }} />
        </Modal>
      )}

      {captureModal && (
        <Modal wide title={captureModal.capture ? 'Editar captação' : '📸 Novo dia de captação'}
          subtitle="Você se programa aqui e o cliente fica ciente pelo portal: data, hora, local e pauta."
          onClose={() => setCaptureModal(null)}>
          <CaptureEditor
            key={captureModal.capture?.id ?? `nova-${captureModal.date ?? ''}-${captureModal.prefill?.title ?? ''}`}
            capture={captureModal.capture} initialDate={captureModal.date}
            prefill={captureModal.prefill}
            clients={clients} focusClient={focusClient} scripts={allScripts} posts={posts}
            busy={busy}
            onClose={() => setCaptureModal(null)}
            onDelete={captureModal.capture?.id ? () => {
              const target = captureModal.capture!;
              setCaptureModal(null);
              remove('assets', target.id as string, `a captação ${target.title}`);
            } : undefined}
            onSave={(values) => {
              const existing = captureModal.capture;
              run(async () => {
                await saveAsset({
                  id: values.id, client_id: values.clientId, kind: CAPTURE_KIND,
                  title: values.title, content: serializeCapture(values), url: null,
                });
                return existing
                  ? 'Captação atualizada. O cliente já vê o combinado no portal.'
                  : 'Captação agendada! O cliente vê a próxima no portal.';
              }).then(() => setCaptureModal(null));
            }} />
        </Modal>
      )}

      {metricModal && (() => {
        const metric = metricModal.metric;
        const now = new Date();
        const defaultMonth = metric?.month?.slice(0, 7)
          ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        return (
          <Modal title={metric ? 'Editar métricas' : 'Registrar métricas do mês'}
            subtitle="Um registro por cliente/mês — salvar de novo atualiza o mesmo mês."
            onClose={() => setMetricModal(null)}>
            <form className="form" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const get = (k: string) => String(f.get(k) ?? '').trim();
              const n = (k: string) => Math.max(0, Number(get(k)) || 0);
              run(async () => {
                const saved = await saveMetricRow({
                  id: metric?.id, client_id: get('clientId'), month: `${get('month')}-01`,
                  reach: n('reach'), engagement: n('engagement'), followers: n('followers'),
                  clicks: n('clicks'), leads: n('leads'),
                });
                await logActivity('metric_saved', `Métricas de ${get('month')} salvas`, saved.client_id);
                const fired = await runAutomations(realAutomations, 'metric_saved',
                  { clientId: saved.client_id, detail: `Métricas de ${get('month')} salvas` });
                return fired.length ? `Métricas salvas. Automação: ${fired.join(', ')}.` : 'Métricas salvas.';
              }).then(() => setMetricModal(null));
            }}>
              <div className="row">
                <label>Cliente *<SelectControl name="clientId" ariaLabel="Cliente" required panelMinWidth={340}
                  defaultValue={metric?.client_id ?? focusClient?.id ?? clients[0]?.id ?? ''}
                  options={[{ value: '', label: 'Selecione' },
                    ...clients.map(clientOption)]} /></label>
                <label>Mês *<MonthControl name="month" ariaLabel="Mês das métricas" required defaultValue={defaultMonth} /></label>
              </div>
              <div className="row">
                {([['reach', 'Alcance'], ['engagement', 'Engajamento'], ['followers', 'Seguidores']] as const).map(([name, label]) => (
                  <label key={name}>{label}<input name={name} type="number" min="0" defaultValue={metric?.[name] ?? 0} /></label>))}
              </div>
              <div className="row">
                {([['clicks', 'Cliques'], ['leads', 'Leads']] as const).map(([name, label]) => (
                  <label key={name}>{label}<input name={name} type="number" min="0" defaultValue={metric?.[name] ?? 0} /></label>))}
              </div>
              <div className="modal-actions">
                <span className="spacer" />
                <button type="button" className="button ghost" onClick={() => setMetricModal(null)}>Cancelar</button>
                <button className="button" disabled={busy}>{busy ? 'Salvando…' : 'Salvar métricas'}</button>
              </div>
            </form>
          </Modal>
        );
      })()}

      {autoModal && (() => {
        const auto = autoModal.automation;
        return (
          <Modal title={auto ? 'Editar automação' : 'Nova automação Se → Então'}
            subtitle="A regra dispara de verdade quando o evento acontece no fluxo."
            onClose={() => setAutoModal(null)}>
            <form className="form" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const get = (k: string) => String(f.get(k) ?? '').trim();
              run(async () => {
                await saveAutomation({
                  id: auto?.id, name: get('name'), trigger_event: get('trigger'),
                  action: get('action'), client_id: get('clientId') || null,
                  enabled: f.get('enabled') === 'on',
                });
                return auto ? 'Automação atualizada.' : 'Automação criada e ativa.';
              }).then(() => setAutoModal(null));
            }}>
              <label>Nome da regra *<input name="name" required defaultValue={auto?.name ?? ''}
                placeholder="Ex.: Aprovado vira agendado" /></label>
              <label>SE acontecer…<SelectControl name="trigger" ariaLabel="Gatilho da automação" defaultValue={auto?.trigger_event ?? 'post_approved'}
                options={AUTOMATION_TRIGGERS.map((t) => ({ value: t.value, label: t.label }))} /></label>
              <label>ENTÃO faça…<SelectControl name="action" ariaLabel="Ação da automação" defaultValue={auto?.action ?? 'schedule_approved'}
                options={AUTOMATION_ACTIONS.map((a) => ({ value: a.value, label: a.label }))} /></label>
              <label>Vale para<SelectControl name="clientId" ariaLabel="Cliente da automação" panelMinWidth={340} defaultValue={auto?.client_id ?? ''}
                options={[{ value: '', label: 'Todos os clientes' },
                  ...clients.map(clientOption)]} /></label>
              <label className="checkline">
                <input name="enabled" type="checkbox" defaultChecked={auto?.enabled ?? true} />
                <span>Automação ativa</span>
              </label>
              <div className="modal-actions">
                <span className="spacer" />
                <button type="button" className="button ghost" onClick={() => setAutoModal(null)}>Cancelar</button>
                <button className="button" disabled={busy}>{busy ? 'Salvando…' : 'Salvar automação'}</button>
              </div>
            </form>
          </Modal>
        );
      })()}


      {linkSelect && (() => {
        const { client, selected } = linkSelect;
        const eligible = linkEligiblePosts(client);
        const toggle = (id: string) => {
          setLinkSelectError('');
          setLinkSelect({
            client,
            selected: selected.includes(id)
              ? selected.filter((x) => x !== id)
              : [...selected, id],
          });
        };
        return (
          <Modal wide title={`Link de Aprovação — ${client.name}`}
            subtitle="Escolha quais conteúdos vão neste link. Só os selecionados aparecem para o cliente."
            onClose={() => setLinkSelect(null)}>
            <div className="form">
              <div className="row" style={{ alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>
                  {selected.length} de {eligible.length} selecionado(s)
                </strong>
                <span className="spacer" />
                <button type="button" className="button ghost small" disabled={busy || !eligible.length}
                  onClick={() => { setLinkSelectError(''); setLinkSelect({ client, selected: eligible.map((post) => post.id) }); }}>
                  Selecionar todos</button>
                <button type="button" className="button ghost small" disabled={busy || !selected.length}
                  onClick={() => setLinkSelect({ client, selected: [] })}>
                  Nenhum</button>
              </div>
              {eligible.length === 0 ? (
                <div className="stage-empty">
                  Nenhum conteúdo em “Aguardando Aprovação” ou “Revisão Interna” deste cliente.
                  Mova um post para uma dessas etapas no Planejamento para ele poder entrar no link.
                </div>
              ) : (
                <div className="link-select-list" role="group" aria-label="Conteúdos do link">
                  {eligible.map((post) => {
                    const checked = selected.includes(post.id);
                    const inReview = post.status === 'Revisão Interna';
                    return (
                      <button key={post.id} type="button" role="checkbox" aria-checked={checked}
                        className={`link-select-row${checked ? ' selected' : ''}`}
                        disabled={busy} onClick={() => toggle(post.id)}>
                        <span className="check-box" aria-hidden="true">
                          {checked ? <Icon name="check" size={15} /> : null}
                        </span>
                        <span className="grow">
                          <strong>{post.title}</strong>
                          <small>{formatDate(post.scheduled_at)} · {networkLabel(post.network)} · {post.format}</small>
                          {inReview ? (
                            <small style={{ color: '#b45309', fontWeight: 700 }}>
                              ⚠ Ainda em revisão interna — ao enviar, vira “Aguardando Aprovação” no Kanban.
                            </small>
                          ) : null}
                        </span>
                        <span className={`badge ${inReview ? 'amber' : 'pink'}`}><i />{postStatusLabel(post.status)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="muted small" style={{ margin: 0 }}>
                Conteúdos aguardando que ficarem desmarcados <strong>não</strong> aparecem neste link.
                Gerar um link novo revoga o anterior do cliente.
              </p>
              {linkSelectError ? <p className="error" role="alert">{linkSelectError}</p> : null}
              <div className="modal-actions">
                <button type="button" className="button ghost" disabled={busy}
                  onClick={() => setLinkSelect(null)}>Cancelar</button>
                <span className="spacer" />
                <button type="button" className="button green" disabled={busy || !selected.length}
                  onClick={confirmGenerateLink}>
                  <Icon name="link" size={15} />
                  {busy ? 'Gerando…' : `Gerar link com ${selected.length} selecionado(s)`}
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {linkModal && (() => {
        const { client, url, selectedIds, fresh } = linkModal;
        const pending = posts.filter((p) => p.client_id === client.id && selectedIds.includes(p.id));
        const whatsappMessage = renderTemplate(
          resolveTemplates(messageTemplates, client.id).approval,
          { cliente: client.name, quantidade: pending.length, link: url ?? undefined });
        const reminderMessage = reminderText(client, url ?? undefined);
        const urgencyMessage = urgencyText(client, url ?? undefined, selectedIds);
        return (
          <Modal wide title={`Link de Aprovação — ${client.name}`}
            subtitle={fresh ? 'Link novo gerado — o anterior foi revogado. Vale por 30 dias.' : url ? 'Link ativo deste cliente — recopiar e abrir normalmente.' : 'Link ativo deste cliente.'}
            onClose={() => setLinkModal(null)}>
            <div className="form">
              <div className="client-card" style={{ boxShadow: 'none' }}>
                <header>
                  {(() => { const lLogo = parseClientMeta(client.notes).logoUrl; return (
                  <span className={`avatar${lLogo ? ' has-logo' : ''}`}
                    style={lLogo ? undefined : { background: client.color }}>
                    {lLogo ? <ClientLogo src={lLogo} bg={parseClientMeta(client.notes).logoBg} /> : initials(client.name)}
                  </span>); })()}
                  <div className="grow"><strong style={{ fontSize: 14 }}>{client.name}</strong>
                    <small>{client.handle || client.niche || 'Cliente'} · {pending.length} conteúdo(s) selecionado(s) neste link</small></div>
                  <span className={`badge ${pending.length ? 'pink' : ''}`}>{pending.length} no link</span>
                </header>
              </div>
              <div className={`approval-rule${pending.length ? ' ok' : ''}`}>
                <strong>
                  {pending.length
                    ? `${pending.length} conteúdo(s) selecionado(s) de ${client.name} entrarão em “Para Aprovar” neste link, cada um em seu card.`
                    : `Nenhum conteúdo selecionado de ${client.name} entrará em “Para Aprovar” neste link.`}
                </strong>
                <span className="muted">
                  Só os conteúdos que você selecionou aparecem neste link — outros posts aguardando
                  aprovação ficam de fora até entrarem num link novo.
                </span>
              </div>
              {url ? (<>
              <label>URL única do Link Mágico (sem senha)
                <span className="link-box"><span className="grow mono">{url}</span></span>
              </label>
              <div className="row">
                <button className="button ghost small" onClick={() => copyText(url, 'Link copiado!')}>
                  <Icon name="copy" size={14} /> Copiar link</button>
                <button className="button ghost small" disabled={busy} onClick={() => openLinkModal(client, selectedIds)}>
                  Gerar novo token</button>
              </div>
              <p className="muted small" style={{ margin: 0 }}>
                Trate o link como a senha do cliente: envie só para ele. Gerar um novo revoga este na hora.
              </p>
              </>) : (
              <div className="approval-rule">
                <strong>Este link é de antes do cofre do gestor.</strong>
                <span className="muted">Ele continua ativo pro cliente, mas o endereço não ficou guardado. Gere um novo uma vez (revoga este na hora) e daí em diante dá pra recopiar, abrir como cliente e copiar os textos com o link sempre que precisar.</span>
                <span className="row" style={{ marginTop: 8 }}>
                  <button type="button" className="button green small" disabled={busy}
                    onClick={() => openLinkModal(client, selectedIds)}>
                    <Icon name="link" size={14} /> Gerar novo e copiar</button>
                </span>
              </div>
              )}
              {pending.length ? (
                <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6, fontSize: 14 }}>
                  {pending.map((p) => <li key={p.id}>{p.title} <span className="muted">· {formatDate(p.scheduled_at)}</span></li>)}
                </ol>
              ) : (
                <div className="stage-empty">Nenhum conteúdo selecionado neste link.</div>
              )}
              <div className="grid two" style={{ gap: 12 }}>
                <button className="button green" style={{ borderRadius: 16, padding: '14px 12px' }}
                  onClick={() => copyText(whatsappMessage, 'Mensagem pronta copiada! É só colar no WhatsApp.')}>
                  Copiar mensagem pronta para WhatsApp</button>
                <button className="button yellow" style={{ borderRadius: 16, padding: '14px 12px' }}
                  onClick={() => copyText(reminderMessage, 'Texto de lembrete copiado! É só colar no WhatsApp.')}>
                  Copiar texto de Lembrete</button>
                <button className="button red" style={{ borderRadius: 16, padding: '14px 12px' }}
                  onClick={() => copyText(urgencyMessage, 'Texto de urgência copiado! É só colar no WhatsApp.')}>
                  Copiar texto de Urgência</button>
                {url ? (
                <a className="button" href={url} target="_blank" rel="noreferrer"
                  style={{ borderRadius: 16, padding: '14px 12px', background: 'transparent', color: 'var(--green)', border: '2px solid var(--green)' }}>
                  Abrir como cliente</a>
                ) : (
                <button type="button" className="button" disabled={busy}
                  onClick={() => openLinkModal(client, selectedIds)}
                  style={{ borderRadius: 16, padding: '14px 12px', background: 'transparent', color: 'var(--green)', border: '2px solid var(--green)' }}>
                  Gerar novo uma vez</button>
                )}
              </div>
              <details>
                <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>Ver textos prontos</summary>
                <div className="form" style={{ marginTop: 12 }}>
                  <label>Mensagem pronta para WhatsApp
                    <textarea className="copybox" readOnly value={whatsappMessage} /></label>
                  <label>Texto de Lembrete
                    <textarea className="copybox" readOnly value={reminderMessage} /></label>
                  <label>Texto de Urgência
                    <textarea className="copybox" readOnly value={urgencyMessage} /></label>
                </div>
              </details>
            </div>
          </Modal>
        );
      })()}

      {previewPost && (
        <Modal title="Preview do post" subtitle="Como o cliente enxerga no portal."
          onClose={() => setPreviewPost(null)}>
          <PostPreview post={previewPost}
            clientName={clientById(previewPost.client_id)?.name ?? 'Cliente'}
            handle={clientById(previewPost.client_id)?.handle}
            color={clientById(previewPost.client_id)?.color ?? '#11114e'}
            avatarUrl={parseClientMeta(clientById(previewPost.client_id)?.notes ?? null).logoUrl} avatarBg={parseClientMeta(clientById(previewPost.client_id)?.notes ?? null).logoBg}
            pins={comments.filter((c) => c.post_id === previewPost.id)
              .flatMap((c) => commentPins(c.body, c.pin_x, c.pin_y)
                .map((pin) => ({ ...pin, resolved: c.resolved })))
              .map((pin, i) => ({ ...pin, label: i + 1 }))} />
          <div className="modal-actions" style={{ marginTop: 16 }}>
            <span className="spacer" />
            <button className="button ghost" onClick={() => setPreviewPost(null)}>Fechar</button>
            <button className="button" onClick={() => { setPostModal({ post: previewPost }); setPreviewPost(null); }}>
              Editar post</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
