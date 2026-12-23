'use client';

import { useMemo, useState } from 'react';
import type { Client } from '@/types/domain';
import { parseClientMeta } from '@/types/domain';
import {
  ACCESS_NETWORKS, credentialTitle, emptyCredential, type Credential,
} from '@/lib/credentials';
import { networkIcon, networkShortLabel } from '@/lib/networks';
import { SelectControl } from './controls';
import { renderTemplate, resolveTemplates, type MessageTemplates } from '@/lib/messageTemplates';
import Icon from './icons';
import ClientLogo from './ClientLogo';

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
function clientOption(c: Client) {
  const meta = parseClientMeta(c.notes);
  return {
    value: c.id, label: c.name, color: c.color, hint: c.handle ?? undefined,
    logoUrl: meta.logoUrl, logoBg: meta.logoBg, avatarText: initials(c.name),
  };
}
function accessIcon(network: string): string {
  if (network === 'E-mail') return 'mail';
  if (network === 'Outro') return 'key';
  return networkIcon(network);
}

export default function CredentialsSection({
  clients, focusClient, credentials, templates, busy, onSave, onDelete, notify, fail,
}: {
  clients: Client[];
  focusClient: Client | null;
  /** acessos já recortados pelo cliente em foco */
  credentials: Credential[];
  templates: MessageTemplates;
  busy: boolean;
  onSave: (credential: Credential) => Promise<boolean>;
  onDelete: (credential: Credential) => void;
  notify: (message: string) => void;
  fail: (message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [networkFilter, setNetworkFilter] = useState('Todas');
  const [editor, setEditor] = useState<Credential | null>(null);
  const [editorError, setEditorError] = useState('');
  const [showEditorPassword, setShowEditorPassword] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const clientById = (id: string) => clients.find((c) => c.id === id) ?? null;

  /* Filtro por rede: opções automáticas, só redes que já têm acesso
     cadastrado no recorte atual (Cliente em foco), + Todas. */
  const networkOptions = useMemo(() => {
    const present = new Set(credentials.map((c) => c.network));
    return ['Todas', ...ACCESS_NETWORKS.filter((n) => present.has(n))];
  }, [credentials]);
  const activeNetwork = networkOptions.includes(networkFilter) ? networkFilter : 'Todas';

  const visible = useMemo(() => credentials.filter((credential) => {
    if (activeNetwork !== 'Todas' && credential.network !== activeNetwork) return false;
    const haystack = `${credentialTitle(credential)} ${credential.login} ${credential.email} ${clientById(credential.clientId)?.name ?? ''}`.toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [credentials, search, clients, activeNetwork]);

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify(`${label} copiado.`);
    } catch {
      fail('Não consegui copiar automaticamente neste navegador.');
    }
  }

  /* Passar/reforçar acesso pro cliente (Gabriel, 23/12): texto pronto
     pro WhatsApp, só copia — nada envia sozinho, senha nunca logada. */
  async function copyAccess(credential: Credential) {
    const client = clientById(credential.clientId);
    const text = renderTemplate(
      resolveTemplates(templates, credential.clientId).access, {
        cliente: client?.name ?? 'Cliente',
        rede: credentialTitle(credential),
        login: credential.login, senha: credential.password,
        email: credential.email,
        rotulo: credential.label ? `(${credential.label})` : '',
        observacao: credential.notes,
      });
    try {
      await navigator.clipboard.writeText(text);
      notify('Texto do acesso copiado! É só colar no WhatsApp do cliente.');
    } catch {
      fail('Não consegui copiar automaticamente neste navegador.');
    }
  }

  const fieldRow = (label: string, value: string, copyLabel: string, secret = false, id = '') => (
    <div className="cred-field">
      <span className="cred-field-label">{label}</span>
      <span className="cred-field-value">
        {secret && !revealed[id] ? '••••••••••' : value}
      </span>
      {secret ? (
        <button type="button" className="icon-btn plain" aria-label={revealed[id] ? 'Ocultar senha' : 'Mostrar senha'}
          onClick={() => setRevealed((m) => ({ ...m, [id]: !m[id] }))}>
          <Icon name={revealed[id] ? 'eyeOff' : 'eye'} size={16} />
        </button>
      ) : null}
      <button type="button" className="icon-btn plain" aria-label={`Copiar ${copyLabel.toLowerCase()}`}
        onClick={() => copy(value, copyLabel)}>
        <Icon name="copy" size={15} />
      </button>
    </div>
  );

  return (
    <section className="reveal" key="senhas">
      <div className="section-head">
        <div>
          <h1>Senhas e Acessos</h1>
          <p>Logins das redes de cada cliente, só pra você: senha sempre mascarada, nada disso aparece na área do cliente.</p>
        </div>
        <button className="button" disabled={!clients.length}
          onClick={() => {
            setEditorError(''); setShowEditorPassword(false);
            setEditor(emptyCredential(focusClient?.id ?? clients[0]?.id ?? ''));
          }}>
          <Icon name="plus" size={17} /> Novo acesso
        </button>
      </div>

      <div className="card" style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
        <div className="row" style={{ alignItems: 'end' }}>
          <label className="doc-search" style={{ flex: 1 }}>
            <Icon name="search" size={16} />
            <input aria-label="Buscar acesso" placeholder="Buscar rede, cliente, login ou e-mail…"
              value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label style={{ minWidth: 180 }}>Rede
            <SelectControl ariaLabel="Filtrar por rede" value={activeNetwork}
              onChange={setNetworkFilter}
              options={networkOptions.map((n) => ({
                value: n,
                label: n === 'Todas' ? 'Todas' : networkShortLabel(n),
                icon: n === 'Todas' ? 'key' : accessIcon(n),
              }))} />
          </label>
        </div>
        {visible.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {credentials.length === 0
              ? 'Nenhum acesso ainda. Cadastre o login e a senha de cada rede do cliente — ficam guardados só na sua conta, nunca na área do cliente.'
              : 'Nada encontrado para essa busca/filtro.'}
          </p>
        ) : visible.map((credential) => {
          const client = clientById(credential.clientId);
          const meta = client ? parseClientMeta(client.notes) : null;
          const id = credential.id ?? '';
          return (
            <article key={credential.id} className="script-row cred-row">
              <span className="auto-icon"><Icon name={accessIcon(credential.network)} size={20} /></span>
              <div className="grow" style={{ minWidth: 0 }}>
                <strong>{credentialTitle(credential)}</strong>
                <p className="muted small cred-client">
                  {client ? (
                    <span className={`cred-avatar${meta?.logoUrl ? ' has-logo' : ''}`}
                      style={!meta?.logoUrl ? { background: client.color } : undefined}>
                      {meta?.logoUrl
                        ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} />
                        : initials(client.name)}
                    </span>
                  ) : null}
                  {client?.name ?? 'Cliente'}
                  {credential.network !== 'Outro' && credential.label ? ` · ${credential.label}` : ''}
                </p>
                <div className="cred-fields">
                  {credential.login ? fieldRow('Login', credential.login, 'Login') : null}
                  {credential.password ? fieldRow('Senha', credential.password, 'Senha', true, id) : null}
                  {credential.email ? fieldRow('E-mail associado', credential.email, 'E-mail') : null}
                  {credential.notes ? (
                    <p className="muted small" style={{ margin: 0 }}>{credential.notes}</p>
                  ) : null}
                </div>
              </div>
              <div className="script-actions">
                <button type="button" className="button green small"
                  onClick={() => void copyAccess(credential)}>
                  <Icon name="send" size={14} /> Copiar texto pro WhatsApp
                </button>
                <button type="button" className="button small"
                  onClick={() => {
                    setEditorError(''); setShowEditorPassword(false);
                    setEditor(structuredClone(credential));
                  }}>
                  <Icon name="pencil" size={14} /> Editar
                </button>
                <button type="button" className="button danger small" onClick={() => onDelete(credential)}>
                  <Icon name="trash" size={14} /> Excluir
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {editor ? (
        <div className="modal-back" role="dialog" aria-modal="true" aria-label="Editor de acesso"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setEditor(null); }}>
          <div className="modal doc-modal">
            <div className="modal-scroll">
              <div className="modal-head">
                <div>
                  <h2>{editor.id ? 'Editar acesso' : 'Novo acesso'}</h2>
                  <p>Guardado só na sua conta de gestor — nunca vai pra área do cliente.</p>
                </div>
                <button className="icon-btn plain modal-close" onClick={() => setEditor(null)} aria-label="Fechar">
                  <Icon name="x" size={20} />
                </button>
              </div>
              <form className="form" autoComplete="off" onSubmit={async (e) => {
                e.preventDefault();
                if (!editor.clientId) { setEditorError('Selecione o cliente do acesso.'); return; }
                if (!editor.login.trim() && !editor.password && !editor.email.trim()) {
                  setEditorError('Preencha pelo menos login, senha ou e-mail.'); return;
                }
                setEditorError('');
                if (await onSave({
                  ...editor,
                  label: editor.label.trim(), login: editor.login.trim(),
                  email: editor.email.trim(), notes: editor.notes.trim(),
                })) setEditor(null);
              }}>
                <div className="row">
                  <label>Cliente *<SelectControl ariaLabel="Cliente do acesso" required panelMinWidth={340}
                    value={editor.clientId}
                    onChange={(v) => setEditor({ ...editor, clientId: v })}
                    options={[{ value: '', label: 'Selecione' }, ...clients.map(clientOption)]} /></label>
                  <label>Rede<SelectControl ariaLabel="Rede do acesso" value={editor.network}
                    onChange={(v) => setEditor({ ...editor, network: v })}
                    options={ACCESS_NETWORKS.map((n) => ({
                      value: n, label: networkShortLabel(n), icon: accessIcon(n),
                    }))} /></label>
                </div>
                <label>{editor.network === 'Outro' ? 'Nome do acesso' : 'Rótulo (opcional)'}
                  <input value={editor.label} autoComplete="off"
                    onChange={(e) => setEditor({ ...editor, label: e.target.value })}
                    placeholder={editor.network === 'Outro' ? 'Ex.: Canva, Meta Business, site…' : 'Ex.: perfil principal'} /></label>
                <label>Login / @<input value={editor.login} autoComplete="off"
                  onChange={(e) => setEditor({ ...editor, login: e.target.value })}
                  placeholder="Ex.: @cliente ou usuário" /></label>
                <label>Senha
                  <span className="cred-password-input">
                    <input type={showEditorPassword ? 'text' : 'password'} value={editor.password}
                      autoComplete="new-password" aria-label="Senha do acesso"
                      onChange={(e) => setEditor({ ...editor, password: e.target.value })}
                      placeholder="••••••••••" />
                    <button type="button" className="icon-btn plain"
                      aria-label={showEditorPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      onClick={() => setShowEditorPassword((v) => !v)}>
                      <Icon name={showEditorPassword ? 'eyeOff' : 'eye'} size={17} />
                    </button>
                  </span>
                </label>
                <label>E-mail associado (opcional)<input type="email" value={editor.email} autoComplete="off"
                  onChange={(e) => setEditor({ ...editor, email: e.target.value })}
                  placeholder="E-mail de recuperação / vinculado à conta" /></label>
                <label>Observação / 2FA (opcional)<textarea rows={2} value={editor.notes}
                  onChange={(e) => setEditor({ ...editor, notes: e.target.value })}
                  placeholder="Ex.: 2FA no celular do cliente; código de reserva guardado…" /></label>
                {editorError ? <p className="error" role="alert">{editorError}</p> : null}
                <div className="modal-actions">
                  <span className="spacer" />
                  <button type="button" className="button ghost" onClick={() => setEditor(null)}>Cancelar</button>
                  <button className="button" disabled={busy}>
                    {busy ? 'Salvando…' : editor.id ? 'Salvar acesso' : 'Criar acesso'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
