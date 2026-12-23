'use client';

import { useEffect, useState } from 'react';
import Icon from './icons';
import { SelectControl } from './controls';
import {
  DEFAULT_ACCESS_TEMPLATE, DEFAULT_REMINDER_TEMPLATE, DEFAULT_URGENCY_TEMPLATE,
  renderTemplate,
  resolveTemplates, type MessageTemplates,
} from '@/lib/messageTemplates';

export interface TemplateClientOption {
  value: string; label: string; color?: string; hint?: string;
  logoUrl?: string; logoBg?: string; avatarText?: string;
}

type Props = {
  templates: MessageTemplates;
  clients: TemplateClientOption[];
  busy: boolean;
  onSave: (t: MessageTemplates) => Promise<boolean>;
};

/* Configurações → Textos padrão (Gabriel, 22/12 + por cliente 23/12):
   Links (Lembrete/Urgência) e Acesso são banners SEPARADOS e
   independentes (Gabriel, 23/12): seletor, salvar, restaurar e prévia
   próprios em cada um — mexer num não toca no outro. Cliente com texto
   próprio usa o dele; sem texto próprio, cai no geral automaticamente.
   Nada é enviado a cliente daqui — os textos só montam as mensagens
   que ele copia/compartilha na hora de enviar. */

function useTarget(templates: MessageTemplates, clients: TemplateClientOption[]) {
  const [target, setTarget] = useState('geral');
  const isGeneral = target === 'geral';
  const own = isGeneral ? undefined : templates.byClient?.[target];
  const stored = resolveTemplates(templates, isGeneral ? null : target);
  const targetName = isGeneral ? 'West Garden'
    : clients.find((c) => c.value === target)?.label ?? 'Cliente';
  return { target, setTarget, isGeneral, own, stored, targetName };
}

function TargetSelect({ templates, clients, target, setTarget, hasOwnOf }: {
  templates: MessageTemplates;
  clients: TemplateClientOption[];
  target: string;
  setTarget: (v: string) => void;
  hasOwnOf: (clientId: string) => boolean;
}) {
  return (
    <label>Texto de quem?
      <SelectControl ariaLabel="Cliente do texto padrão" panelMinWidth={340}
        value={target} onChange={setTarget}
        options={[
          { value: 'geral', label: 'Geral / padrão (vale pra quem não tem texto próprio)' },
          ...clients.map((c) => ({
            ...c,
            hint: hasOwnOf(c.value) ? 'tem texto próprio' : c.hint,
          })),
        ]} />
    </label>
  );
}

/* Salva só os campos do banner, preservando o resto (inclusive o
   outro banner e o approval guardado). */
function mergeSave(templates: MessageTemplates, target: string,
  fields: Partial<{ reminder: string; urgency: string; access: string }>): MessageTemplates {
  if (target === 'geral') return { ...templates, ...fields };
  return {
    ...templates,
    byClient: {
      ...(templates.byClient ?? {}),
      [target]: { ...(templates.byClient?.[target] ?? {}), ...fields },
    },
  };
}

function removeOwnFields(templates: MessageTemplates, target: string,
  keys: Array<'reminder' | 'urgency' | 'access'>): MessageTemplates {
  const byClient = { ...(templates.byClient ?? {}) };
  const entry = { ...(byClient[target] ?? {}) };
  for (const k of keys) delete entry[k];
  if (Object.keys(entry).length) byClient[target] = entry;
  else delete byClient[target];
  return { ...templates, byClient };
}

function LinkTemplatesCard({ templates, clients, busy, onSave }: Props) {
  const { target, setTarget, isGeneral, own, stored, targetName } = useTarget(templates, clients);
  const hasOwn = Boolean(own?.reminder?.trim() || own?.urgency?.trim());
  const [reminder, setReminder] = useState(stored.reminder);
  const [urgency, setUrgency] = useState(stored.urgency);
  const [error, setError] = useState('');

  useEffect(() => { setReminder(stored.reminder); setError(''); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [target, stored.reminder]);
  useEffect(() => { setUrgency(stored.urgency); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [target, stored.urgency]);

  const dirty = reminder !== stored.reminder || urgency !== stored.urgency;
  const example = {
    cliente: targetName, link: 'https://…/aprovar/exemplo', quantidade: 3,
    data: 'sexta-feira, 26 de dezembro', hora: '18:00',
    conteudos: '1. Post de Natal · 26 dez · 18:00',
  };

  const submit = async () => {
    if (!reminder.trim() || !urgency.trim()) {
      setError('Os textos de lembrete e urgência precisam ter conteúdo — ou restaure o padrão.'); return;
    }
    setError('');
    await onSave(mergeSave(templates, target,
      { reminder: reminder.trim(), urgency: urgency.trim() }));
  };

  return (
    <article className="card" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span className="auto-icon"><Icon name="message" size={20} /></span>
        <div className="grow">
          <h2>Textos padrão — Lembrete e Urgência</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
            Textos dos links de aprovação. Digite do seu jeito e salve:
            fica guardado e vale em todos os aparelhos até você digitar
            outra coisa. Dá pra associar um texto a um cliente específico
            no seletor — ao lembrar aquele cliente, o sistema usa o texto
            dele automaticamente; cliente sem texto próprio usa o{' '}
            <strong>Geral / padrão</strong>.
            Variáveis automáticas: <strong>{'{{cliente}}'}</strong>,{' '}
            <strong>{'{{link}}'}</strong>, <strong>{'{{quantidade}}'}</strong>,{' '}
            <strong>{'{{conteudos}}'}</strong> e, na Urgência,{' '}
            <strong>{'{{data}}'}</strong> e <strong>{'{{hora}}'}</strong> do
            conteúdo programado mais próximo (se for hoje, a data já vem
            com <strong>Hoje:</strong> na frente).
            Nada é enviado daqui — o texto só monta a
            mensagem que você copia para o WhatsApp.
          </p>
        </div>
      </div>
      <div className="form" style={{ gap: 12 }}>
        <TargetSelect templates={templates} clients={clients} target={target}
          setTarget={setTarget}
          hasOwnOf={(id) => Boolean(templates.byClient?.[id]?.reminder?.trim()
            || templates.byClient?.[id]?.urgency?.trim())} />
        {!isGeneral && !hasOwn ? (
          <p className="muted small" style={{ margin: 0 }}>
            {targetName} ainda não tem texto próprio — abaixo está o texto
            geral. Edite e salve para criar o texto dele.
          </p>
        ) : null}
        {!isGeneral && hasOwn ? (
          <p className="muted small" style={{ margin: 0 }}>
            Este é o texto próprio de {targetName} — é ele que entra ao
            lembrar esse cliente.
          </p>
        ) : null}
        <label>{isGeneral ? 'Texto padrão de Lembrete' : `Texto de Lembrete — ${targetName}`}
          <textarea className="copybox" value={reminder} rows={7}
            onChange={(e) => setReminder(e.target.value)} />
        </label>
        <label>{isGeneral ? 'Texto padrão de Urgência' : `Texto de Urgência — ${targetName}`}
          <textarea className="copybox" value={urgency} rows={7}
            onChange={(e) => setUrgency(e.target.value)} />
          <span className="muted small">
            Pra quando o conteúdo tem data e hora pra postar e o cliente
            não se tocou: prazo concreto, sem perder a elegância.
          </span>
        </label>
        {error ? <p className="error" role="alert" style={{ margin: 0 }}>{error}</p> : null}
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="button green" disabled={busy || !dirty}
            onClick={() => void submit()}>
            <Icon name="check" size={15} /> {busy ? 'Salvando…'
              : isGeneral ? 'Salvar textos' : `Salvar textos de ${targetName}`}
          </button>
          {!isGeneral && hasOwn ? (
            <button type="button" className="button ghost small" disabled={busy}
              onClick={() => { setError(''); void onSave(removeOwnFields(templates, target, ['reminder', 'urgency'])); }}>
              Remover texto próprio (voltar ao geral)
            </button>
          ) : null}
          <button type="button" className="button ghost small" disabled={busy}
            onClick={() => {
              setReminder(DEFAULT_REMINDER_TEMPLATE);
              setUrgency(DEFAULT_URGENCY_TEMPLATE); setError('');
            }}>
            Restaurar padrão de fábrica
          </button>
          {dirty ? <span className="muted small">Alterações ainda não salvas.</span> : null}
        </div>
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>
            Ver como fica (exemplo)
          </summary>
          <div className="form" style={{ marginTop: 12 }}>
            <label>Lembrete
              <textarea className="copybox" readOnly
                value={renderTemplate(reminder, example)} /></label>
            <label>Urgência
              <textarea className="copybox" readOnly
                value={renderTemplate(urgency, example)} /></label>
          </div>
        </details>
      </div>
    </article>
  );
}

function AccessTemplateCard({ templates, clients, busy, onSave }: Props) {
  const { target, setTarget, isGeneral, own, stored, targetName } = useTarget(templates, clients);
  const hasOwn = Boolean(own?.access?.trim());
  const [access, setAccess] = useState(stored.access);
  const [error, setError] = useState('');

  useEffect(() => { setAccess(stored.access); setError(''); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [target, stored.access]);

  const dirty = access !== stored.access;
  const example = {
    cliente: targetName, rede: 'Google / Gmail',
    login: 'exemplo@cliente.com.br', senha: 'senha-de-exemplo',
    email: 'exemplo@cliente.com.br',
  };

  const submit = async () => {
    if (!access.trim()) {
      setError('O texto de acesso precisa ter conteúdo — ou restaure o padrão.'); return;
    }
    setError('');
    await onSave(mergeSave(templates, target, { access: access.trim() }));
  };

  return (
    <article className="card" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span className="auto-icon"><Icon name="lock" size={20} /></span>
        <div className="grow">
          <h2>Texto padrão — Acesso</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
            Texto pra passar login e senha ao cliente, independente dos
            links de aprovação. Botão verde no card de Senhas e Acessos:
            copia o texto pronto pro WhatsApp com login e senha
            preenchidos. Nada envia sozinho.
            Variáveis automáticas: <strong>{'{{cliente}}'}</strong>,{' '}
            <strong>{'{{rede}}'}</strong>, <strong>{'{{login}}'}</strong>,{' '}
            <strong>{'{{senha}}'}</strong>, <strong>{'{{email}}'}</strong>,{' '}
            <strong>{'{{rotulo}}'}</strong> e{' '}
            <strong>{'{{observacao}}'}</strong>.
          </p>
        </div>
      </div>
      <div className="form" style={{ gap: 12 }}>
        <TargetSelect templates={templates} clients={clients} target={target}
          setTarget={setTarget}
          hasOwnOf={(id) => Boolean(templates.byClient?.[id]?.access?.trim())} />
        {!isGeneral && !hasOwn ? (
          <p className="muted small" style={{ margin: 0 }}>
            {targetName} ainda não tem texto de acesso próprio — abaixo
            está o texto geral. Edite e salve para criar o texto dele.
          </p>
        ) : null}
        {!isGeneral && hasOwn ? (
          <p className="muted small" style={{ margin: 0 }}>
            Este é o texto de acesso próprio de {targetName}.
          </p>
        ) : null}
        <label>{isGeneral ? 'Texto padrão de Acesso (passar login e senha)' : `Texto de Acesso — ${targetName}`}
          <textarea className="copybox" value={access} rows={7}
            onChange={(e) => setAccess(e.target.value)} />
        </label>
        {error ? <p className="error" role="alert" style={{ margin: 0 }}>{error}</p> : null}
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="button green" disabled={busy || !dirty}
            onClick={() => void submit()}>
            <Icon name="check" size={15} /> {busy ? 'Salvando…'
              : isGeneral ? 'Salvar texto' : `Salvar texto de ${targetName}`}
          </button>
          {!isGeneral && hasOwn ? (
            <button type="button" className="button ghost small" disabled={busy}
              onClick={() => { setError(''); void onSave(removeOwnFields(templates, target, ['access'])); }}>
              Remover texto próprio (voltar ao geral)
            </button>
          ) : null}
          <button type="button" className="button ghost small" disabled={busy}
            onClick={() => { setAccess(DEFAULT_ACCESS_TEMPLATE); setError(''); }}>
            Restaurar padrão de fábrica
          </button>
          {dirty ? <span className="muted small">Alterações ainda não salvas.</span> : null}
        </div>
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>
            Ver como fica (exemplo)
          </summary>
          <div className="form" style={{ marginTop: 12 }}>
            <label>Acesso (senha de exemplo)
              <textarea className="copybox" readOnly
                value={renderTemplate(access, example)} /></label>
          </div>
        </details>
      </div>
    </article>
  );
}

export default function MessageTemplateSettings(props: Props) {
  return (
    <>
      <LinkTemplatesCard {...props} />
      <AccessTemplateCard {...props} />
    </>
  );
}
