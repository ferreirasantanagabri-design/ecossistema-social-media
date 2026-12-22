'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/icons';
import ClientLogo from '@/components/ClientLogo';
import { ColorControl } from '@/components/controls';
import { validLogoBg } from '@/types/domain';
import { StorageSetupError, formatBytes, uploadLogo } from '@/services/storage';

/** Logo do cliente: URL ou upload do aparelho, com fundo transparente
 *  preservado (PNG/WebP/SVG). Preview sobre xadrez para ver a
 *  transparência; no sistema a logo aparece sem moldura/tile. */
export default function LogoField({ initialValue, initialBg, variant = 'principal' }:
  { initialValue: string; initialBg?: string; variant?: 'principal' | 'portal' }) {
  const portal = variant === 'portal';
  const [value, setValue] = useState(initialValue);
  /* Cor de fundo da logo: null = 100% transparente (padrão). */
  const [bg, setBg] = useState<string | null>(validLogoBg(initialBg));
  const [lastBg, setLastBg] = useState(validLogoBg(initialBg) ?? '#11114e');
  const [stage, setStage] = useState<'' | 'comprimindo' | 'enviando'>('');
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [broken, setBroken] = useState(false);
  /* Logo (quase) toda branca/clara com fundo transparente some em
     fundo claro: aviso discreto sugerindo cor de fundo — sem mudar
     o padrão transparente nem forçar nada. */
  const [lightLogo, setLightLogo] = useState(false);
  useEffect(() => {
    let alive = true;
    setLightLogo(false);
    if (!value) return;
    (async () => {
      try {
        let src = value;
        if (!/^(data:|blob:)/.test(value)) {
          try {
            const probe = await fetch(value, { method: 'HEAD' });
            if (!probe.ok) throw new Error('head');
          } catch { src = `/api/logo-proxy?url=${encodeURIComponent(value)}`; }
        }
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          if (!/^(data:|blob:)/.test(src)) el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = src;
        });
        const w = 96;
        const h = Math.max(1, Math.round(w * ((img.naturalHeight || w) / (img.naturalWidth || w))));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        let opaque = 0; let light = 0; let transparent = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 40) { transparent += 1; continue; }
          if (data[i + 3] > 200) {
            opaque += 1;
            const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
            if (lum > 205) light += 1;
          }
        }
        if (alive && opaque > 0 && light / opaque > 0.85 && transparent > 0) setLightLogo(true);
      } catch { /* aviso é acessório */ }
    })();
    return () => { alive = false; };
  }, [value]);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewImgRef = useRef<HTMLImageElement>(null);
  const busy = stage !== '';

  /** Caneta seletora universal: clica num ponto da logo e a cor daquele
   *  pixel vai pro campo Cor do cliente (evento ouvido pelo ColorControl).
   *  Funciona sem EyeDropper API (Safari/iPhone); logo enviada do aparelho
   *  e SVG amostram sempre, URL externa depende do CORS da origem. */
  async function sampleColor(event: React.MouseEvent<HTMLImageElement>) {
    if (!value || broken) return;
    const img = previewImgRef.current;
    if (!img) return;
    const rect = img.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const relX = (event.clientX - rect.left) / rect.width;
    const relY = (event.clientY - rect.top) / rect.height;
    try {
      const probe = new Image();
      if (!/^(data:|blob:)/.test(value)) probe.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        probe.onload = () => resolve();
        probe.onerror = () => reject(new Error('load'));
        probe.src = value;
      });
      const width = Math.min(probe.naturalWidth || 512, 1024);
      const height = Math.max(1, Math.round(width * ((probe.naturalHeight || 512) / (probe.naturalWidth || 512))));
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas');
      ctx.drawImage(probe, 0, 0, width, height);
      const x = Math.min(width - 1, Math.max(0, Math.floor(relX * width)));
      const y = Math.min(height - 1, Math.max(0, Math.floor(relY * height)));
      const [r, g, b, a] = ctx.getImageData(x, y, 1, 1).data;
      if (a < 16) {
        setError('Esse ponto da logo é transparente — clique numa parte colorida dela.');
        return;
      }
      const hex = `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
      window.dispatchEvent(new CustomEvent('ecossistema:logo-color', { detail: hex }));
      setError('');
      setInfo(`Cor ${hex} pega da logo e aplicada no campo Cor do cliente.`);
    } catch {
      setError('Não consegui amostrar a cor dessa logo por URL externa (o site de origem bloqueia a leitura). Envie a logo do aparelho ou use o botão “Pegar cor da logo” no campo Cor, no Chrome/Edge.');
    }
  }

  async function pickBgWithEyedropper() {
    const EyeDropperCtor = (window as unknown as {
      EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
    }).EyeDropper;
    if (!EyeDropperCtor) {
      setError('Conta-gotas não disponível neste navegador — escolha a cor nas amostras ou digite o HEX.');
      return;
    }
    try {
      const result = await new EyeDropperCtor().open();
      if (/^#[0-9a-fA-F]{6}$/.test(result.sRGBHex)) {
        setBg(result.sRGBHex.toLowerCase()); setLastBg(result.sRGBHex.toLowerCase()); setError('');
      }
    } catch { /* cancelou */ }
  }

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
      <span className="logo-field-label">{portal ? 'Logo da área do cliente' : 'Logo (fundo transparente)'}</span>
      <div className="logo-field-row">
        <span className="logo-preview">
          {value && !broken
            ? <ClientLogo src={value} bg={portal ? null : bg} imgRef={previewImgRef}
                title="Toque num ponto da logo pra pegar a cor dela"
                onClick={sampleColor}
                onError={() => setBroken(true)} onLoad={() => setBroken(false)} />
            : <span className="muted small">sem logo</span>}
        </span>
        <div className="logo-field-controls">
          <input name={portal ? 'portalLogoUrl' : 'logoUrl'} type="url" value={value} placeholder="Cole a URL da logo (PNG/WebP/SVG)…"
            aria-label={portal ? 'URL da logo da área do cliente' : 'URL da logo do cliente'}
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
          {!portal ? (
          <div className="logo-bg-row">
            <input type="hidden" name="logoBg" value={bg ?? 'transparent'} />
            <span className="muted small"><strong>Cor de fundo da logo:</strong></span>
            <button type="button" className={`button small${bg ? ' ghost' : ''}`}
              aria-pressed={!bg} onClick={() => setBg(null)}>Transparente</button>
            <button type="button" className={`button small${bg ? '' : ' ghost'}`}
              aria-pressed={!!bg} onClick={() => setBg(lastBg)}>Com cor</button>
            {bg ? (
              <>
                <ColorControl ariaLabel="Cor de fundo da logo" value={bg}
                  onChange={(next) => { setBg(next); setLastBg(next); }} />
                <button type="button" className="button ghost small" onClick={pickBgWithEyedropper}>
                  <Icon name="pipette" size={15} /> Conta-gotas
                </button>
              </>
            ) : null}
          </div>
          ) : null}
          {!portal && lightLogo && !bg ? (
            <span className="muted small" role="status">
              ⚠️ Essa logo é (quase) toda branca/clara: com fundo transparente ela some em fundo claro.
              Se quiser, ligue <strong>“Com cor”</strong> acima e escolha a cor do cliente atrás dela.
            </span>
          ) : null}
          <span className="muted small">
{portal
              ? 'É a logo que consta na área do cliente (portal de aprovação e aba do navegador), sem placa de fundo. Se deixar vazio, o portal usa a logo principal do cliente, também sem o fundo. SVG vetorial é exibido como vetor original, nítido em qualquer tamanho.'
              : 'PNG, WebP ou SVG transparente aparece sem moldura no sistema. SVG vetorial é exibido como vetor original, nítido em qualquer tamanho. Sem logo, ficam as iniciais coloridas.'}
            {!portal && value && !broken ? ' Dica: toque num ponto da logo pra pegar a cor dela pro cliente.' : ''}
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
