'use client';

import { useRef, useState } from 'react';
import Icon from '@/components/icons';
import { StorageSetupError, formatBytes, uploadLogo } from '@/services/storage';

/** Logo do cliente: URL ou upload do aparelho, com fundo transparente
 *  preservado (PNG/WebP/SVG). Preview sobre xadrez para ver a
 *  transparência; no sistema a logo aparece sem moldura/tile. */
export default function LogoField({ initialValue }: { initialValue: string }) {
  const [value, setValue] = useState(initialValue);
  const [stage, setStage] = useState<'' | 'comprimindo' | 'enviando'>('');
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [broken, setBroken] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = stage !== '';

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(''); setInfo(''); setNeedsSetup(false);
    try {
      const uploaded = await uploadLogo(file, setStage);
      setValue(uploaded.url);
      setBroken(false);
      setInfo(`Logo enviada com transparência preservada (${formatBytes(uploaded.bytes)}). Salve o cliente para aplicar.`);
    } catch (err) {
      if (err instanceof StorageSetupError) setNeedsSetup(true);
      setError(err instanceof Error ? err.message : 'Não consegui enviar a logo.');
    } finally {
      setStage('');
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="logo-field">
      <span className="logo-field-label">Logo (fundo transparente)</span>
      <div className="logo-field-row">
        <span className="logo-preview" aria-hidden="true">
          {value && !broken
            ? /* eslint-disable-next-line @next/next/no-img-element */
              <img src={value} alt="" onError={() => setBroken(true)} onLoad={() => setBroken(false)} />
            : <span className="muted small">sem logo</span>}
        </span>
        <div className="logo-field-controls">
          <input name="logoUrl" type="url" value={value} placeholder="Cole a URL da logo (PNG/WebP/SVG)…"
            aria-label="URL da logo do cliente"
            onChange={(e) => { setValue(e.target.value); setBroken(false); }} />
          <div className="row" style={{ gap: 8 }}>
            <input ref={inputRef} type="file" accept="image/png,image/webp,image/svg+xml,image/gif" hidden
              aria-label="Enviar logo do aparelho"
              onChange={(e) => handleFile(e.target.files?.[0])} />
            <button type="button" className="button ghost small" disabled={busy}
              onClick={() => inputRef.current?.click()}>
              <Icon name="upload" size={15} />
              {stage === 'comprimindo' ? 'Preparando logo…'
                : stage === 'enviando' ? 'Enviando logo…'
                  : 'Enviar logo do aparelho'}
            </button>
            {value ? (
              <button type="button" className="button ghost small"
                onClick={() => { setValue(''); setInfo(''); setError(''); }}>
                Remover logo
              </button>
            ) : null}
          </div>
          <span className="muted small">
            PNG, WebP ou SVG transparente aparece sem moldura no sistema.
            Sem logo, ficam as iniciais coloridas.
          </span>
        </div>
      </div>
      {broken && value ? <p className="error" role="alert">Não consegui carregar essa logo. Confira o link.</p> : null}
      {info ? <p className="success" role="status">{info}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
          {needsSetup ? ' Enquanto isso, a logo por URL continua valendo. O passo a passo fica em Configurações → Gestão de Espaço.' : ''}
        </p>
      ) : null}
    </div>
  );
}
