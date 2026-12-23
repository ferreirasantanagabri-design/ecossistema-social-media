'use client';

import { useEffect, useState } from 'react';
import Icon from './icons';
import { SelectControl } from './controls';
import {
  DEFAULT_APPROVAL_TEMPLATE, DEFAULT_REMINDER_TEMPLATE, renderTemplate,
  resolveTemplates, type MessageTemplates,
} from '@/lib/messageTemplates';

export interface TemplateClientOption {
  value: string; label: string; color?: string; hint?: string;
  logoUrl?: string; logoBg?: string; avatarText?: string;
}

/* Configurações → Textos padrão (Gabriel, 22/12 + por cliente 23/12):
   seletor Geral/padrão ou um cliente específico. Cliente com texto
   próprio usa o dele ao gerar link/cobrar; sem texto próprio, cai no
   geral automaticamente. Nada é enviado a cliente daqui — os textos
   só montam as mensagens que ele copia/compartilha na hora de enviar. */
export default function MessageTemplateSettings({ templates, clients, busy, onSave }: {
  templates: MessageTemplates;
  clients: TemplateClientOption[];
  busy: boolean;
  onSave: (t: MessageTemplates) => Promise<boolean>;
}) {
  const [target, setTarget] = useState('geral');
  const isGeneral = target === 'geral';
  const own = isGeneral ? undefined : templates.byClient?.[target];
  const hasOwn = Boolean(own?.approval?.trim() || own?.reminder?.trim());
  const stored = resolveTemplates(templates, isGeneral ? null : target);
  const [approval, setApproval] = useState(stored.approval);
  const [reminder, setReminder] = useState(stored.reminder);
  const [error, setError] = useState('');

  /* Trocar de cliente (ou recarregar do banco) mostra o texto que vale
     pra ele: o próprio, se tiver; senão o geral. */
  useEffect(() => { setApproval(stored.approval); setError(''); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [target, stored.approval]);
  useEffect(() => { setReminder(stored.reminder); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [target, stored.reminder]);

  const dirty = approval !== stored.approval || reminder !== stored.reminder;
  const targetName = isGeneral ? 'West Garden'
    : clients.find((c) => c.value === target)?.label ?? 'Cliente';
  const example = { cliente: targetName, link: 'https://…/aprovar/exemplo', quantidade: 3 };

  const submit = async () => {
    if (!approval.trim() || !reminder.trim()) {
      setError('Os dois textos precisam ter conteúdo — ou restaure o padrão.'); return;
    }
    setError('');
    if (isGeneral) {
      await onSave({ ...templates, approval: approval.trim(), reminder: reminder.trim() });
    } else {
      await onSave({
        ...templates,
        byClient: {
          ...(templates.byClient ?? {}),
          [target]: { approval: approval.trim(), reminder: reminder.trim() },
        },
      });
    }
  };
  const removeOwn = async () => {
    const byClient = { ...(templates.byClient ?? {}) };
    delete byClient[target];
    setError('');
    await onSave({ ...templates, byClient });
  };

  return (
    <article className="card" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span className="auto-icon"><Icon name="message" size={20} /></span>
        <div className="grow">
          <h2>Textos padrão — aprovação e cobrança</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
            Digite do seu jeito e salve: fica guardado e vale em todos os
            aparelhos até você digitar outra coisa. Dá pra associar um texto
            a um cliente específico no seletor — ao gerar o link ou cobrar
            aquele cliente, o sistema usa o texto dele automaticamente;
            cliente sem texto próprio usa o <strong>Geral / padrão</strong>.
            Variáveis automáticas: <strong>{'{{cliente}}'}</strong>,{' '}
            <strong>{'{{link}}'}</strong>, <strong>{'{{quantidade}}'}</strong> e,
            no texto de aprovação detalhado, <strong>{'{{conteudos}}'}</strong>{' '}
            (lista dos posts). Nada é enviado daqui — o texto só monta a
            mensagem que você copia para o WhatsApp.
          </p>
        </div>
      </div>
      <div className="form" style={{ gap: 12 }}>
        <label>Texto de quem?
          <SelectControl ariaLabel="Cliente do texto padrão" panelMinWidth={340}
            value={target} onChange={setTarget}
            options={[
              { value: 'geral', label: 'Geral / padrão (vale pra quem não tem texto próprio)' },
              ...clients.map((c) => ({
                ...c,
                hint: templates.byClient?.[c.value] ? 'tem texto próprio' : c.hint,
              })),
            ]} />
        </label>
        {!isGeneral && !hasOwn ? (
          <p className="muted small" style={{ margin: 0 }}>
            {targetName} ainda não tem texto próprio — abaixo está o texto
            geral. Edite e salve para criar o texto dele.
          </p>
        ) : null}
        {!isGeneral && hasOwn ? (
          <p className="muted small" style={{ margin: 0 }}>
            Este é o texto próprio de {targetName} — é ele que entra ao
            gerar link e cobrar esse cliente.
          </p>
        ) : null}
        <label>{isGeneral ? 'Texto padrão de aprovação' : `Texto de aprovação — ${targetName}`}
          <textarea className="copybox" value={approval} rows={7}
            onChange={(e) => setApproval(e.target.value)} />
        </label>
        <label>{isGeneral ? 'Texto padrão de cobrança / lembrete' : `Texto de cobrança / lembrete — ${targetName}`}
          <textarea className="copybox" value={reminder} rows={7}
            onChange={(e) => setReminder(e.target.value)} />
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
              onClick={() => void removeOwn()}>
              Remover texto próprio (voltar ao geral)
            </button>
          ) : null}
          <button type="button" className="button ghost small" disabled={busy}
            onClick={() => {
              setApproval(DEFAULT_APPROVAL_TEMPLATE);
              setReminder(DEFAULT_REMINDER_TEMPLATE); setError('');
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
            <label>Aprovação
              <textarea className="copybox" readOnly
                value={renderTemplate(approval, example)} /></label>
            <label>Cobrança / lembrete
              <textarea className="copybox" readOnly
                value={renderTemplate(reminder, example)} /></label>
          </div>
        </details>
      </div>
    </article>
  );
}
