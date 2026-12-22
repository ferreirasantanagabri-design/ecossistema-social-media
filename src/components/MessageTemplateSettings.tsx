'use client';

import { useEffect, useState } from 'react';
import Icon from './icons';
import {
  DEFAULT_APPROVAL_TEMPLATE, DEFAULT_REMINDER_TEMPLATE, renderTemplate,
  type MessageTemplates,
} from '@/lib/messageTemplates';

/* Configurações → Textos padrão (Gabriel, 22/12): ele digita o texto
   de aprovação e o de cobrança/lembrete, salva e permanece até
   digitar outra coisa. Nada é enviado a cliente daqui — os textos só
   montam as mensagens que ele copia/compartilha na hora de enviar. */
export default function MessageTemplateSettings({ templates, busy, onSave }: {
  templates: MessageTemplates; busy: boolean;
  onSave: (t: MessageTemplates) => Promise<boolean>;
}) {
  const [approval, setApproval] = useState(templates.approval);
  const [reminder, setReminder] = useState(templates.reminder);
  const [error, setError] = useState('');

  /* Recarregou do banco (outro aparelho editou): acompanha o salvo,
     sem apagar o que ele está digitando agora. */
  useEffect(() => { setApproval(templates.approval); }, [templates.approval]);
  useEffect(() => { setReminder(templates.reminder); }, [templates.reminder]);

  const dirty = approval !== templates.approval || reminder !== templates.reminder;
  const submit = async () => {
    if (!approval.trim() || !reminder.trim()) {
      setError('Os dois textos precisam ter conteúdo — ou restaure o padrão.'); return;
    }
    setError('');
    await onSave({ approval: approval.trim(), reminder: reminder.trim() });
  };
  const example = { cliente: 'West Garden', link: 'https://…/aprovar/exemplo', quantidade: 3 };

  return (
    <article className="card" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span className="auto-icon"><Icon name="message" size={20} /></span>
        <div className="grow">
          <h2>Textos padrão — aprovação e cobrança</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
            Digite do seu jeito e salve: fica guardado e vale em todos os
            aparelhos até você digitar outra coisa. Variáveis automáticas:{' '}
            <strong>{'{{cliente}}'}</strong>, <strong>{'{{link}}'}</strong>,{' '}
            <strong>{'{{quantidade}}'}</strong> e, no texto de aprovação
            detalhado, <strong>{'{{conteudos}}'}</strong> (lista dos posts).
            Nada é enviado daqui — o texto só monta a mensagem que você
            copia para o WhatsApp.
          </p>
        </div>
      </div>
      <div className="form" style={{ gap: 12 }}>
        <label>Texto padrão de aprovação
          <textarea className="copybox" value={approval} rows={7}
            onChange={(e) => setApproval(e.target.value)} />
        </label>
        <label>Texto padrão de cobrança / lembrete
          <textarea className="copybox" value={reminder} rows={7}
            onChange={(e) => setReminder(e.target.value)} />
        </label>
        {error ? <p className="error" role="alert" style={{ margin: 0 }}>{error}</p> : null}
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="button green" disabled={busy || !dirty}
            onClick={() => void submit()}>
            <Icon name="check" size={15} /> {busy ? 'Salvando…' : 'Salvar textos'}
          </button>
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
