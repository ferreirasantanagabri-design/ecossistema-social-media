'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Client, Post } from '@/types/domain';
import { parseClientMeta, postStatusLabel } from '@/types/domain';
import {
  emptyScript, isScriptFormat, newSection, postScriptId, scriptText,
  type VideoScript,
} from '@/lib/scripts';
import { SelectControl } from './controls';
import Icon from './icons';

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
function clientOption(c: Client) {
  return {
    value: c.id, label: c.name, color: c.color, hint: c.handle ?? undefined,
    logoUrl: parseClientMeta(c.notes).logoUrl, logoBg: parseClientMeta(c.notes).logoBg, avatarText: initials(c.name),
  };
}

export function ScriptSheet({ script, clientName }: { script: VideoScript; clientName?: string }) {
  return (
    <article className="doc-sheet script-sheet">
      <header className="doc-sheet-head">
        <p className="script-sheet-eyebrow">Roteiro · {script.format}</p>
        <h1 className="doc-sheet-title">{script.title || 'Roteiro sem título'}</h1>
        {clientName ? <p className="doc-sheet-meta">Cliente: {clientName}</p> : null}
      </header>
      {script.sections.map((section) => (
        <section key={section.id} className="script-sheet-section">
          <h2>{section.title || 'Seção'}</h2>
          {section.body.trim()
            ? section.body.trim().split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)
            : <p className="script-sheet-empty">—</p>}
        </section>
      ))}
    </article>
  );
}

export default function ScriptsSection({
  clients, focusClient, scripts, posts, busy, openTarget,
  onSave, onDelete, onAssociate, notify, fail,
}: {
  clients: Client[];
  focusClient: Client | null;
  /** roteiros já recortados pelo cliente em foco */
  scripts: VideoScript[];
  posts: Post[];
  busy: boolean;
  /** Busca global: abre direto neste roteiro. */
  openTarget?: { id: string; nonce: number } | null;
  onSave: (script: VideoScript) => Promise<boolean>;
  onDelete: (script: VideoScript) => void;
  onAssociate: (script: VideoScript, postId: string | null) => Promise<boolean>;
  notify: (message: string) => void;
  fail: (message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<VideoScript | null>(null);
  const [editorError, setEditorError] = useState('');
  const [printScript, setPrintScript] = useState<VideoScript | null>(null);
  const [assocPost, setAssocPost] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!openTarget) return;
    const target = scripts.find((script) => script.id === openTarget.id);
    if (target) { setSearch(''); setEditor(structuredClone(target)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openTarget?.nonce]);

  const clientById = (id: string) => clients.find((c) => c.id === id) ?? null;
  const linkedPost = (script: VideoScript) =>
    posts.find((p) => script.id && postScriptId(p.checklist) === script.id) ?? null;

  const visible = useMemo(() => scripts.filter((script) => {
    const haystack = `${script.title} ${script.format} ${clientById(script.clientId)?.name ?? ''}`.toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [scripts, search, clients]);

  useEffect(() => {
    if (!printScript) return undefined;
    document.body.classList.add('printing-doc');
    const timer = window.setTimeout(() => window.print(), 80);
    const done = () => { document.body.classList.remove('printing-doc'); setPrintScript(null); };
    window.addEventListener('afterprint', done);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('printing-doc');
    };
  }, [printScript]);

  async function share(script: VideoScript) {
    const text = scriptText(script, clientById(script.clientId)?.name);
    const nav = navigator as Navigator & {
      share?: (data: { title: string; text: string }) => Promise<void>;
    };
    if (nav.share) {
      try {
        await nav.share({ title: `Roteiro — ${script.title}`, text });
        notify('Roteiro compartilhado.');
        return;
      } catch { /* cancelou: cai pra cópia */ }
    }
    try {
      await navigator.clipboard.writeText(text);
      notify('Texto do roteiro copiado — é só colar onde quiser.');
    } catch {
      fail('Não consegui copiar automaticamente neste navegador.');
    }
  }

  const setSection = (index: number, patch: Partial<VideoScript['sections'][number]>) =>
    setEditor((e) => e ? {
      ...e,
      sections: e.sections.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    } : e);
  const moveSection = (index: number, delta: number) =>
    setEditor((e) => {
      if (!e) return e;
      const next = [...e.sections];
      const target = index + delta;
      if (target < 0 || target >= next.length) return e;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...e, sections: next };
    });

  return (
    <section className="reveal" key="roteiros">
      <div className="section-head">
        <div>
          <h1>Roteiros</h1>
          <p>Scripts de Stories e vídeo, cliente a cliente — associe a um post e o cliente lê no portal como “Roteiro Associado” (dá pra desligar em Configurações → Visualização do Cliente).</p>
        </div>
        <button className="button" disabled={!clients.length}
          onClick={() => {
            setEditorError('');
            setEditor(emptyScript(focusClient?.id ?? clients[0]?.id ?? ''));
          }}>
          <Icon name="plus" size={17} /> Novo roteiro
        </button>
      </div>

      <div className="card" style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
        <label className="doc-search">
          <Icon name="search" size={16} />
          <input aria-label="Buscar roteiro" placeholder="Buscar roteiro, cliente ou formato…"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {visible.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {scripts.length === 0
              ? 'Nenhum roteiro ainda. Crie o primeiro — ele já nasce com Objetivo, Gancho, Desenvolvimento, Fala/Texto na tela, CTA e Observações, tudo editável.'
              : 'Nada encontrado para essa busca.'}
          </p>
        ) : visible.map((script) => {
          const client = clientById(script.clientId);
          const linked = linkedPost(script);
          const candidates = posts.filter((p) => p.client_id === script.clientId
            && isScriptFormat(p.format));
          const chosen = assocPost[script.id ?? ''] ?? linked?.id ?? '';
          return (
            <article key={script.id} className="script-row">
              <span className="auto-icon"><Icon name="clapper" size={20} /></span>
              <div className="grow" style={{ minWidth: 0 }}>
                <strong>{script.title || 'Roteiro sem título'}</strong>
                <p className="muted small" style={{ margin: '2px 0 0' }}>
                  {client?.name ?? 'Cliente'} · {script.format} · {script.sections.length} seção(ões)
                  {linked ? <> · associado a <strong>{linked.title}</strong></> : ' · sem post associado'}
                </p>
                <div className="script-assoc">
                  <SelectControl ariaLabel={`Post associado ao roteiro ${script.title}`}
                    value={chosen}
                    onChange={(v) => setAssocPost((m) => ({ ...m, [script.id ?? '']: v }))}
                    options={[{ value: '', label: 'Sem post associado' },
                      ...candidates.map((p) => ({
                        value: p.id, label: p.title, hint: `${p.format} · ${postStatusLabel(p.status)}`,
                      }))]} />
                  <button type="button" className="button ghost small" disabled={busy || chosen === (linked?.id ?? '')}
                    onClick={async () => {
                      if (await onAssociate(script, chosen || null)) {
                        notify(chosen ? 'Roteiro associado ao post.' : 'Associação removida.');
                      }
                    }}>
                    <Icon name="link" size={14} /> Associar
                  </button>
                </div>
              </div>
              <div className="script-actions">
                <button type="button" className="button small"
                  onClick={() => { setEditorError(''); setEditor(structuredClone(script)); }}>
                  <Icon name="pencil" size={14} /> Editar
                </button>
                <button type="button" className="button ghost small"
                  onClick={() => setPrintScript(script)}>
                  <Icon name="printer" size={14} /> Imprimir / PDF
                </button>
                <button type="button" className="button ghost small" onClick={() => share(script)}>
                  <Icon name="share" size={14} /> Compartilhar
                </button>
                <button type="button" className="button danger small" onClick={() => onDelete(script)}>
                  <Icon name="trash" size={14} /> Excluir
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {editor ? (
        <div className="modal-back" role="dialog" aria-modal="true" aria-label="Editor de roteiro"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setEditor(null); }}>
          <div className="modal wide doc-modal">
            <div className="modal-scroll">
              <div className="modal-head">
                <div>
                  <h2>{editor.id ? 'Editar roteiro' : 'Novo roteiro'}</h2>
                  <p>Seções livres: renomeie, adicione, remova e reordene do seu jeito.</p>
                </div>
                <button className="icon-btn plain modal-close" onClick={() => setEditor(null)} aria-label="Fechar">
                  <Icon name="x" size={20} />
                </button>
              </div>
              <form className="form" onSubmit={async (e) => {
                e.preventDefault();
                if (!editor.clientId) { setEditorError('Selecione o cliente do roteiro.'); return; }
                if (!editor.title.trim()) { setEditorError('Dê um título ao roteiro.'); return; }
                setEditorError('');
                if (await onSave({ ...editor, title: editor.title.trim() })) setEditor(null);
              }}>
                <label>Título *<input value={editor.title} required
                  onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                  placeholder="Ex.: Reels — bastidores da execução de Natal" /></label>
                <div className="row">
                  <label>Cliente *<SelectControl ariaLabel="Cliente do roteiro" required panelMinWidth={340}
                    value={editor.clientId}
                    onChange={(v) => setEditor({ ...editor, clientId: v })}
                    options={[{ value: '', label: 'Selecione' }, ...clients.map(clientOption)]} /></label>
                  <label>Formato<SelectControl ariaLabel="Formato do roteiro" value={editor.format}
                    onChange={(v) => setEditor({ ...editor, format: v })}
                    options={['Stories', 'Reels', 'Vídeo', 'Live'].map((f) => ({ value: f, label: f }))} /></label>
                </div>
                {editor.sections.map((section, index) => (
                  <div key={section.id} className="script-section-edit">
                    <div className="script-section-head">
                      <input aria-label={`Título da seção ${index + 1}`} value={section.title}
                        onChange={(e) => setSection(index, { title: e.target.value })}
                        placeholder="Título da seção" />
                      <button type="button" className="icon-btn plain" aria-label="Subir seção"
                        disabled={index === 0} onClick={() => moveSection(index, -1)}>↑</button>
                      <button type="button" className="icon-btn plain" aria-label="Descer seção"
                        disabled={index === editor.sections.length - 1}
                        onClick={() => moveSection(index, 1)}>↓</button>
                      <button type="button" className="icon-btn plain" aria-label="Remover seção"
                        disabled={editor.sections.length <= 1}
                        onClick={() => setEditor({
                          ...editor,
                          sections: editor.sections.filter((_, i) => i !== index),
                        })}>
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                    <textarea rows={3} value={section.body}
                      aria-label={`Texto de ${section.title || 'seção'}`}
                      onChange={(e) => setSection(index, { body: e.target.value })}
                      placeholder="Escreva aqui…" />
                  </div>
                ))}
                <button type="button" className="button ghost" style={{ justifySelf: 'start' }}
                  onClick={() => setEditor({
                    ...editor, sections: [...editor.sections, newSection('Nova seção', '')],
                  })}>
                  <Icon name="plus" size={15} /> Adicionar seção
                </button>
                {editorError ? <p className="error" role="alert">{editorError}</p> : null}
                <div className="modal-actions">
                  <button type="button" className="button ghost"
                    onClick={() => setPrintScript(editor)}>
                    <Icon name="printer" size={15} /> Imprimir / PDF
                  </button>
                  <span className="spacer" />
                  <button type="button" className="button ghost" onClick={() => setEditor(null)}>Cancelar</button>
                  <button className="button" disabled={busy}>
                    {busy ? 'Salvando…' : editor.id ? 'Salvar roteiro' : 'Criar roteiro'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : null}

      {printScript ? createPortal(
        <div className="doc-print-root" aria-hidden="true">
          <ScriptSheet script={printScript}
            clientName={clientById(printScript.clientId)?.name} />
        </div>, document.body) : null}
    </section>
  );
}
