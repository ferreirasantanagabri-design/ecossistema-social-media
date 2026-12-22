'use client';

import { useState } from 'react';
import Icon from './icons';
import { BUILTIN_PRESETS, presetLabel, type SizePreset } from '@/lib/presets';

/* Configurações → Presets de dimensionamento (Gabriel, 22/12):
   internos do gestor, nunca aparecem pro cliente. Os dois de fábrica
   são fixos; os próprios ele adiciona/edita/exclui aqui e eles
   aparecem no seletor do editor de post. */
export default function PresetSettings({ custom, busy, onSave }: {
  custom: SizePreset[]; busy: boolean;
  onSave: (presets: SizePreset[]) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState<SizePreset | null>(null);
  const [name, setName] = useState('');
  const [width, setWidth] = useState('1080');
  const [height, setHeight] = useState('1080');
  const [error, setError] = useState('');

  const startNew = () => { setEditing(null); setName(''); setWidth('1080'); setHeight('1080'); setError(''); };
  const startEdit = (p: SizePreset) => {
    setEditing(p); setName(p.name); setWidth(String(p.width)); setHeight(String(p.height)); setError('');
  };
  const submit = async () => {
    const w = Number(width); const h = Number(height);
    if (!name.trim()) { setError('Dê um nome ao preset.'); return; }
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 50 || h < 50 || w > 10000 || h > 10000) {
      setError('Largura e altura precisam ser números entre 50 e 10000.'); return;
    }
    const ratio = w / h;
    if (ratio < 0.2 || ratio > 5) { setError('Proporção muito extrema para um post.'); return; }
    const preset: SizePreset = {
      id: editing?.id ?? `custom-${Date.now()}`, name: name.trim(), width: w, height: h,
    };
    const next = editing
      ? custom.map((p) => (p.id === editing.id ? preset : p))
      : [...custom, preset];
    if (await onSave(next)) startNew();
  };
  const remove = async (p: SizePreset) => {
    if (await onSave(custom.filter((item) => item.id !== p.id)) && editing?.id === p.id) startNew();
  };

  return (
    <article className="card" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span className="auto-icon"><Icon name="image" size={20} /></span>
        <div className="grow">
          <h2>Presets de dimensionamento</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
            Tamanhos de arte para escolher ao criar/editar um post. É uma
            informação interna sua — não aparece para o cliente no portal.
          </p>
        </div>
      </div>
      <div className="link-select-list" style={{ maxHeight: 'none', overflow: 'visible' }}>
        {BUILTIN_PRESETS.map((p) => (
          <div key={p.id} className="link-select-row" style={{ cursor: 'default' }}>
            <Icon name="image" size={20} />
            <span className="grow"><strong>{presetLabel(p)}</strong>
              <small>{p.id === BUILTIN_PRESETS[0].id ? 'Padrão pré-selecionado no editor' : 'De fábrica'}</small></span>
            <span className="badge"><i />fixo</span>
          </div>
        ))}
        {custom.map((p) => (
          <div key={p.id} className="link-select-row" style={{ cursor: 'default' }}>
            <Icon name="image" size={20} />
            <span className="grow"><strong>{presetLabel(p)}</strong><small>Preset seu</small></span>
            <button type="button" className="button ghost small" disabled={busy}
              onClick={() => startEdit(p)}>Editar</button>
            <button type="button" className="button ghost small" disabled={busy}
              onClick={() => void remove(p)}>Excluir</button>
          </div>
        ))}
      </div>
      <div className="form" style={{ gap: 10 }}>
        <span className="field-label">{editing ? `Editar preset — ${editing.name}` : 'Adicionar preset'}</span>
        <div className="row">
          <label>Nome<input value={name} onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Quadrado" /></label>
          <label>Largura (px)<input inputMode="numeric" value={width}
            onChange={(e) => setWidth(e.target.value.replace(/\D/g, '').slice(0, 5))} /></label>
          <label>Altura (px)<input inputMode="numeric" value={height}
            onChange={(e) => setHeight(e.target.value.replace(/\D/g, '').slice(0, 5))} /></label>
        </div>
        {error ? <p className="error" role="alert" style={{ margin: 0 }}>{error}</p> : null}
        <div className="row" style={{ justifyContent: 'flex-start' }}>
          <button type="button" className="button" disabled={busy} onClick={() => void submit()}>
            <Icon name="plus" size={16} /> {editing ? 'Salvar preset' : 'Adicionar preset'}
          </button>
          {editing ? (
            <button type="button" className="button ghost" disabled={busy} onClick={startNew}>
              Cancelar edição
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
