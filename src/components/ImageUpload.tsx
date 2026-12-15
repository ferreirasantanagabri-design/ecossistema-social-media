'use client';

import { useRef, useState } from 'react';
import Icon from '@/components/icons';
import {
  StorageSetupError, formatBytes, uploadImage,
} from '@/services/storage';

/** Enviar imagem do aparelho: comprime no navegador (máx. 1440px,
 *  WebP/JPEG qualidade alta, mirando <800 KB) e sobe para o Supabase Storage. */
export default function ImageUpload({ folder, disabled, onUploaded }: {
  folder: 'posts' | 'assets';
  disabled?: boolean;
  onUploaded: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<'' | 'comprimindo' | 'enviando'>('');
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);
  const busy = stage !== '';

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(''); setInfo(''); setNeedsSetup(false);
    try {
      const uploaded = await uploadImage(file, folder, setStage);
      onUploaded(uploaded.url);
      setInfo(
        `Arte enviada: ${formatBytes(uploaded.originalBytes)} → ${formatBytes(uploaded.bytes)} `
        + `(${uploaded.width}×${uploaded.height}px, comprimida antes do upload).`,
      );
    } catch (err) {
      if (err instanceof StorageSetupError) setNeedsSetup(true);
      setError(err instanceof Error ? err.message : 'Não consegui enviar a imagem.');
    } finally {
      setStage('');
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="upload-box">
      <input ref={inputRef} type="file" accept="image/*" hidden
        aria-label="Enviar imagem do aparelho"
        onChange={(e) => handleFile(e.target.files?.[0])} />
      <button type="button" className="button ghost small" disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}>
        <Icon name="upload" size={15} />
        {stage === 'comprimindo' ? 'Comprimindo imagem…'
          : stage === 'enviando' ? 'Enviando para o Storage…'
            : 'Enviar imagem do aparelho'}
      </button>
      <span className="muted small">
        Comprime sozinha antes de subir (máx. 1440px, qualidade alta, mirando menos de 800 KB).
        Vídeo continua por URL.
      </span>
      {info ? <p className="success" role="status">{info}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
          {needsSetup ? ' O passo a passo fica em Configurações → Gestão de Espaço.' : ''}
        </p>
      ) : null}
    </div>
  );
}
