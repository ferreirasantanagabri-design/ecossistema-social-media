'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/icons';
import {
  fileToCustomIcon, readCustomIcon, saveCustomIcon, urlToCustomIcon,
  type CustomIconKind,
} from '@/lib/customIcons';

/** Configurações → Identidade / Ícones: dois ícones personalizados
 *  independentes, salvos neste navegador/aparelho (sem SQL novo). */
export default function IconSettings({ onMessage }: { onMessage: (text: string) => void }) {
  return (
    <article className="card" style={{ display: 'grid', gap: 16, marginBottom: 16 }}>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span className="auto-icon"><Icon name="sparkles" size={20} /></span>
        <div className="grow">
          <h2>Identidade / Ícones</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
            Troque o ícone do sistema e o ícone do web app (tela inicial do Safari).
            A escolha fica salva <strong>neste navegador/aparelho</strong> e vale na hora;
            em outro aparelho, é só escolher de novo por aqui.
          </p>
        </div>
      </div>
      <div className="icon-settings-grid">
        <IconOption kind="system" onMessage={onMessage}
          title="Ícone do sistema (desktop)"
          description="A logo discreta no topo da barra lateral do desktop e centralizada no topo do mobile (também vale no login e na página inicial). O padrão é a logo Kaules Marketing (no mobile, branca no tema escuro e navy no claro, trocando sozinha); PNG/WebP/SVG com fundo transparente aparece sem moldura."
          appliedText="Ícone do sistema aplicado — olhe o topo da barra lateral e do mobile." />
        <IconOption kind="webapp" onMessage={onMessage}
          title="Ícone do web app (Safari)"
          description="A imagem ao adicionar o Ecossistema à tela inicial pelo Safari (e o favicon da aba). A imagem vira quadrada 512×512 e o iOS arredonda os cantos."
          appliedText="Ícone do web app aplicado — readicione o atalho pelo Safari pra valer."
          hint="Depois de trocar, remova o atalho antigo da tela inicial e adicione de novo pelo Safari — o iOS só pega o ícone novo nesse momento." />
      </div>
    </article>
  );
}

function IconOption({ kind, title, description, appliedText, hint, onMessage }: {
  kind: CustomIconKind;
  title: string;
  description: string;
  appliedText: string;
  hint?: string;
  onMessage: (text: string) => void;
}) {
  const [current, setCurrent] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [broken, setBroken] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setCurrent(readCustomIcon(kind)); }, [kind]);

  async function apply(src: string | null, extraNote = '') {
    saveCustomIcon(kind, src); // pode lançar (quota) — tratado por quem chama
    setCurrent(src);
    setBroken(false);
    setNote(extraNote);
    onMessage(src ? appliedText : 'Ícone padrão restaurado.');
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError('');
    try {
      await apply(await fileToCustomIcon(file, kind));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui usar essa imagem.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function handleUrl() {
    if (!url.trim()) return;
    setBusy(true); setError('');
    try {
      const { src, note: urlNote } = await urlToCustomIcon(url, kind);
      await apply(src, urlNote ?? '');
      setUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui usar essa URL.');
    } finally {
      setBusy(false);
    }
  }

  function restore() {
    setError('');
    try { void apply(null); } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui restaurar.');
    }
  }

  return (
    <div className="icon-option">
      <div className="row icon-option-head" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 14 }}>
        {kind === 'system' ? (
          <span className="icon-preview-system" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={current && !broken ? current : '/brand/kaules-logo-v3.png'} alt=""
              onError={() => setBroken(true)} />
          </span>
        ) : (
          <span className="icon-preview-ios" aria-hidden="true">
            <span className="icon-preview-ios-art">
              {current && !broken
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={current} alt="" onError={() => setBroken(true)} />
                : <Icon name="sparkles" size={30} />}
            </span>
            <small>Ecossistema</small>
          </span>
        )}
        <div className="grow">
          <h3 style={{ margin: 0, fontSize: 15 }}>{title}</h3>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5, lineHeight: 1.55 }}>{description}</p>
          <p className="muted small" style={{ margin: '6px 0 0' }}>
            {current ? 'Ícone personalizado em uso neste navegador.' : kind === 'system' ? 'Usando a logo padrão Kaules Marketing.' : 'Usando o ícone padrão.'}
          </p>
        </div>
      </div>

      <div className="row" style={{ gap: 8 }}>
        <input ref={inputRef} type="file" hidden
          accept="image/png,image/webp,image/svg+xml,image/jpeg,image/gif"
          aria-label={`Enviar imagem para ${title}`}
          onChange={(e) => handleFile(e.target.files?.[0])} />
        <button type="button" className="button small" disabled={busy}
          onClick={() => inputRef.current?.click()}>
          <Icon name="upload" size={15} /> {busy ? 'Preparando…' : 'Enviar imagem do aparelho'}
        </button>
        <button type="button" className="button ghost small" disabled={busy || !current}
          onClick={restore}>
          Restaurar padrão
        </button>
      </div>

      <div className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
        <input type="url" value={url} placeholder="…ou cole a URL da imagem"
          aria-label={`URL da imagem para ${title}`}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleUrl(); } }} />
        <button type="button" className="button ghost small" disabled={busy || !url.trim()}
          onClick={handleUrl}>
          Aplicar URL
        </button>
      </div>

      {hint ? <p className="muted small" style={{ margin: 0 }}>{hint}</p> : null}
      {note ? <p className="muted small" style={{ margin: 0 }} role="status">{note}</p> : null}
      {broken && current ? (
        <p className="error" role="alert">O ícone salvo não carregou (link quebrado?). Envie outra imagem ou restaure o padrão.</p>
      ) : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
    </div>
  );
}
