'use client';

import { useState } from 'react';
import Icon from './icons';
import {
  verseOfTheDay, type Verse, type VerseSettings as VerseSettingsData,
} from '@/lib/verses';

/* Configurações → Versículo do dia (Gabriel, 23/12): ativar/desativar,
   modo automático (NAA, troca todo dia) ou manual (banco próprio dele
   aqui mesmo: inserir, editar, excluir e fixar "usar este"). Salva na
   hora de cada ação, na linha reservada — vale em todos os aparelhos. */
export default function VerseSettings({ settings, busy, onSave }: {
  settings: VerseSettingsData;
  busy: boolean;
  onSave: (s: VerseSettingsData) => Promise<boolean>;
}) {
  const [draftText, setDraftText] = useState('');
  const [draftRef, setDraftRef] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editRef, setEditRef] = useState('');
  const [error, setError] = useState('');
  const today = verseOfTheDay(settings);

  const save = async (next: VerseSettingsData) => { setError(''); await onSave(next); };

  const addVerse = async () => {
    if (!draftText.trim()) { setError('Escreva o versículo antes de adicionar.'); return; }
    const verse: Verse = {
      id: `v-${Date.now().toString(36)}`,
      text: draftText.trim().slice(0, 600),
      reference: draftRef.trim().slice(0, 80),
    };
    if (await onSave({ ...settings, manual: [...settings.manual, verse] })) {
      setDraftText(''); setDraftRef(''); setError('');
    }
  };

  const saveEdit = async (id: string) => {
    if (!editText.trim()) { setError('O versículo não pode ficar vazio.'); return; }
    const manual = settings.manual.map((v) => (v.id === id
      ? { ...v, text: editText.trim().slice(0, 600), reference: editRef.trim().slice(0, 80) }
      : v));
    if (await onSave({ ...settings, manual })) { setEditingId(null); setError(''); }
  };

  const removeVerse = async (verse: Verse) => {
    if (!window.confirm(`Excluir este versículo do banco manual?\n\n“${verse.text}”${verse.reference ? ` — ${verse.reference}` : ''}`)) return;
    await save({
      ...settings,
      manual: settings.manual.filter((v) => v.id !== verse.id),
      pinnedId: settings.pinnedId === verse.id ? undefined : settings.pinnedId,
    });
  };

  return (
    <article className="card" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span className="auto-icon"><Icon name="bookmark" size={20} /></span>
        <div className="grow">
          <h2>Versículo do dia</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
            No lugar dos botões do hero da Início. No automático, um versículo da
            Nova Almeida Atualizada (NAA) por dia, trocando à meia-noite. No manual,
            gira o seu banco de versículos daqui — ou fixe um em “Usar este”.
          </p>
        </div>
      </div>

      <label className="checkline" style={{ cursor: 'pointer' }}>
        <input type="checkbox" checked={settings.enabled} disabled={busy}
          onChange={(e) => void save({ ...settings, enabled: e.target.checked })} />
        <span><strong>Mostrar versículo no hero da Início</strong>
          <small>Desligado, o hero fica só com os botões, como antes.</small></span>
      </label>

      <div className="segmented" role="tablist" aria-label="Modo do versículo">
        <button type="button" role="tab" aria-selected={settings.mode === 'auto'}
          className={settings.mode === 'auto' ? 'active' : ''} disabled={busy}
          onClick={() => void save({ ...settings, mode: 'auto' })}>
          <Icon name="sparkles" size={16} /> Automático (NAA)
        </button>
        <button type="button" role="tab" aria-selected={settings.mode === 'manual'}
          className={settings.mode === 'manual' ? 'active' : ''} disabled={busy}
          onClick={() => void save({ ...settings, mode: 'manual' })}>
          <Icon name="pencil" size={16} /> Manual (meu banco)
        </button>
      </div>

      {today ? (
        <blockquote className="verse-preview">
          <p>“{today.text}”</p>
          {today.reference ? <footer>{today.reference}{settings.mode === 'auto' ? ' · NAA' : ''}</footer> : null}
          <small>É este que está no hero hoje.</small>
        </blockquote>
      ) : settings.enabled && settings.mode === 'manual' ? (
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          Banco manual vazio: adicione o primeiro versículo abaixo e ele aparece no hero.
        </p>
      ) : null}

      {settings.mode === 'manual' ? (<>
        <div className="grid" style={{ gap: 8 }}>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
            Novo versículo
            <textarea rows={2} value={draftText} maxLength={600}
              placeholder="Escreva o versículo aqui…"
              onChange={(e) => setDraftText(e.target.value)} />
          </label>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label className="grow" style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
              Referência
              <input value={draftRef} maxLength={80} placeholder="Ex.: Salmos 118.24"
                onChange={(e) => setDraftRef(e.target.value)} />
            </label>
            <button type="button" className="button" disabled={busy} onClick={() => void addVerse()}>
              <Icon name="plus" size={16} /> Adicionar
            </button>
          </div>
        </div>

        {settings.manual.length ? (
          <div className="grid" style={{ gap: 8 }}>
            {settings.manual.map((verse) => (
              <div key={verse.id} className="verse-bank-row">
                {editingId === verse.id ? (
                  <div className="grid" style={{ gap: 8, width: '100%' }}>
                    <textarea rows={2} value={editText} maxLength={600}
                      aria-label="Editar versículo"
                      onChange={(e) => setEditText(e.target.value)} />
                    <div className="row">
                      <input className="grow" value={editRef} maxLength={80}
                        aria-label="Editar referência" placeholder="Referência"
                        onChange={(e) => setEditRef(e.target.value)} />
                      <button type="button" className="button small" disabled={busy}
                        onClick={() => void saveEdit(verse.id)}>Salvar</button>
                      <button type="button" className="button ghost small" disabled={busy}
                        onClick={() => setEditingId(null)}>Cancelar</button>
                    </div>
                  </div>
                ) : (<>
                  <div className="grow">
                    <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>“{verse.text}”</p>
                    {verse.reference ? <small>{verse.reference}</small> : null}
                    {settings.pinnedId === verse.id
                      ? <span className="badge green"><i />em uso no hero</span> : null}
                  </div>
                  <div className="row" style={{ flexWrap: 'nowrap' }}>
                    {settings.pinnedId === verse.id ? (
                      <button type="button" className="button ghost small" disabled={busy}
                        onClick={() => void save({ ...settings, pinnedId: undefined })}>
                        Voltar a girar
                      </button>
                    ) : (
                      <button type="button" className="button ghost small" disabled={busy}
                        onClick={() => void save({ ...settings, pinnedId: verse.id })}>
                        Usar este
                      </button>
                    )}
                    <button type="button" className="button ghost small" disabled={busy}
                      aria-label="Editar versículo"
                      onClick={() => {
                        setEditingId(verse.id); setEditText(verse.text); setEditRef(verse.reference);
                      }}>
                      <Icon name="pencil" size={14} />
                    </button>
                    <button type="button" className="button danger small" disabled={busy}
                      aria-label="Excluir versículo"
                      onClick={() => void removeVerse(verse)}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </>)}
              </div>
            ))}
          </div>
        ) : null}
      </>) : null}

      {error ? <p className="error" role="alert" style={{ margin: 0 }}>{error}</p> : null}
    </article>
  );
}
