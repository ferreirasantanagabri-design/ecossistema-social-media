'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './icons';
import ClientLogo from './ClientLogo';

export type ControlOption = { value: string; label: string; color?: string; hint?: string; icon?: string; shortLabel?: string; logoUrl?: string; logoBg?: string; avatarText?: string };

function useFloating(open: boolean, panelHeight: number, minWidth = 0, desktopMinWidth = 0) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties>({ visibility: 'hidden' });
  const [theme, setTheme] = useState<string | undefined>(undefined);

  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      setTheme(anchor.closest('[data-theme]')?.getAttribute('data-theme') ?? undefined);
      const effectiveMin = window.innerWidth >= 768 ? Math.max(minWidth, desktopMinWidth) : minWidth;
      const width = Math.min(Math.max(rect.width, effectiveMin), window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const openUp = below < Math.min(panelHeight, 320) && above > below;
      const maxHeight = Math.max(180, Math.min(panelHeight, openUp ? above : below));
      /* Origem da animação no botão que abriu o painel: o dropdown
         nasce do campo (fade + deslize curto na direção certa). */
      const originX = Math.max(24, Math.min(width - 24, rect.left + rect.width / 2 - left));
      setStyle({
        position: 'fixed', left, width, maxHeight, zIndex: 120,
        transformOrigin: `${originX}px ${openUp ? '100%' : '0%'}`,
        ['--panel-from' as string]: openUp ? '7px' : '-7px',
        ...(openUp ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 }),
      } as React.CSSProperties);
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, panelHeight, minWidth, desktopMinWidth]);

  return { anchorRef, panelRef, style, theme };
}

function useDismiss(open: boolean, close: () => void, refs: Array<React.RefObject<HTMLElement | null>>) {
  useEffect(() => {
    if (!open) return;
    function onDown(event: MouseEvent) {
      const target = event.target as Node;
      if (refs.some((ref) => ref.current?.contains(target))) return;
      close();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.stopPropagation(); close(); }
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
    // refs are stable objects from useRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, close]);
}

/** Saída limpa do painel: mantém montado por 130ms com a classe
 *  .closing (fade curto, sem clique) em vez de sumir de repente.
 *  Com movimento reduzido, fecha na hora. */
function usePanelExit(open: boolean) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (open) { setMounted(true); setClosing(false); return undefined; }
    if (!mounted) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setMounted(false); return undefined;
    }
    setClosing(true);
    const timer = window.setTimeout(() => { setMounted(false); setClosing(false); }, 140);
    return () => window.clearTimeout(timer);
    // mounted só decide se há o que fechar; reagir a ele rearmaria o timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return { mounted, closing };
}

/** Logo do cliente sem moldura (transparência preservada) ou iniciais coloridas. */
function OptionAvatar({ option, small = false }: { option: ControlOption; small?: boolean }) {
  if (!option.logoUrl && !option.avatarText) {
    /* Ícone da rede ao lado do nome (Gabriel, 23/12), igual ao seletor
       de criar post — vale fechado e na lista, em todo seletor de rede. */
    if (option.icon) return <Icon name={option.icon} size={small ? 16 : 17} />;
    return option.color ? <i className="control-dot" style={{ background: option.color }} /> : null;
  }
  return (
    <span className={`control-avatar${small ? ' small' : ''}${option.logoUrl ? ' has-logo' : ''}`}
      style={option.logoUrl ? undefined : { background: option.color ?? '#11114e' }} aria-hidden="true">
      {option.logoUrl
        ? <ClientLogo src={option.logoUrl} bg={option.logoBg} />
        : option.avatarText}
    </span>
  );
}

export function SelectControl({
  name, value, defaultValue = '', onChange, options, placeholder = 'Selecione', required, ariaLabel, panelMinWidth = 280,
}: {
  name?: string; value?: string; defaultValue?: string; onChange?: (value: string) => void;
  options: ControlOption[]; placeholder?: string; required?: boolean; ariaLabel?: string;
  /** Largura mínima do painel no desktop (mobile mantém a largura do campo). */
  panelMinWidth?: number;
}) {
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const [open, setOpen] = useState(false);
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === current));
  const [active, setActive] = useState(selectedIndex);
  const panel = usePanelExit(open);
  const { anchorRef, panelRef, style, theme } = useFloating(panel.mounted, 340, 0, panelMinWidth);
  useDismiss(open, () => setOpen(false), [anchorRef, panelRef]);
  const selected = options.find((o) => o.value === current);

  function choose(next: string) {
    if (value === undefined) setInner(next);
    onChange?.(next);
    setOpen(false);
    anchorRef.current?.focus();
  }
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) { setActive(selectedIndex); setOpen(true); return; }
      setActive((a) => (a + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    } else if ((event.key === 'Enter' || event.key === ' ') && open) {
      event.preventDefault();
      const option = options[active];
      if (option) choose(option.value);
    } else if (event.key === 'Home' && open) { event.preventDefault(); setActive(0); }
    else if (event.key === 'End' && open) { event.preventDefault(); setActive(options.length - 1); }
  }

  return (
    <span className="control-wrap">
      {name ? <input className="control-hidden" name={name} value={current} readOnly required={required} tabIndex={-1} aria-hidden="true" /> : null}
      <button
        ref={anchorRef} type="button" className={`control-button${open ? ' open' : ''}`}
        aria-haspopup="listbox" aria-expanded={open} aria-required={required || undefined}
        aria-label={ariaLabel} onClick={() => { setActive(selectedIndex); setOpen((o) => !o); }}
        onKeyDown={onKeyDown}
      >
        {selected ? <OptionAvatar option={selected} small /> : null}
        <span className={`control-value${selected && selected.value !== '' ? '' : ' placeholder'}`}>
          {selected?.label ?? placeholder}
        </span>
        <span className="control-chevron"><Icon name="chevron" size={16} /></span>
      </button>
      {panel.mounted ? createPortal(
        <div ref={panelRef} className={`control-panel${panel.closing ? ' closing' : ''}`} style={style} data-theme={theme}
          role="listbox" aria-label={ariaLabel ?? placeholder}>
          {options.map((option, index) => (
            <button
              key={`${option.value}-${index}`} type="button" role="option"
              aria-selected={option.value === current}
              className={`control-option${option.value === current ? ' selected' : ''}${index === active ? ' active' : ''}`}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(option.value)}
            >
              <OptionAvatar option={option} />
              <span className="grow control-option-text">
                <span className="control-option-label">{option.label}</span>
                {option.hint ? <small>{option.hint}</small> : null}
              </span>
              {option.value === current ? <Icon name="check" size={16} /> : null}
            </button>
          ))}
        </div>, document.body) : null}
    </span>
  );
}

/**
 * Seletor múltiplo no mesmo formato do SelectControl (campo fechado com
 * chevron + painel flutuante), mas marcando várias opções sem fechar o
 * painel a cada marcação. Mínimo de 1 opção sempre selecionada.
 */
export function MultiSelectControl({
  values, onChange, options, ariaLabel, footerHint,
}: {
  values: string[]; onChange: (values: string[]) => void;
  options: ControlOption[]; ariaLabel?: string; footerHint?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const panel = usePanelExit(open);
  const { anchorRef, panelRef, style, theme } = useFloating(panel.mounted, 380, 260, 320);
  useDismiss(open, () => setOpen(false), [anchorRef, panelRef]);
  const selected = options.filter((o) => values.includes(o.value));
  // Campo é meia largura: logos mostram quais são; texto resume sem truncar feio.
  const summary = selected.length <= 1
    ? (selected[0]?.shortLabel ?? selected[0]?.label ?? '')
    : `${selected[0].shortLabel ?? selected[0].label} +${selected.length - 1}`;

  function toggle(value: string) {
    if (values.includes(value)) {
      if (values.length <= 1) return; // mínimo 1
      onChange(values.filter((v) => v !== value));
    } else {
      // Mantém a ordem das opções, não a ordem de marcação.
      onChange(options.map((o) => o.value).filter((v) => v === value || values.includes(v)));
    }
  }
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      setActive((a) => (a + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    } else if ((event.key === 'Enter' || event.key === ' ') && open) {
      event.preventDefault();
      const option = options[active];
      if (option) toggle(option.value);
    }
  }

  return (
    <span className="control-wrap">
      <button
        ref={anchorRef} type="button" className={`control-button${open ? ' open' : ''}`}
        aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel}
        title={selected.map((o) => o.label).join(' + ')}
        onClick={() => setOpen((o) => !o)} onKeyDown={onKeyDown}
      >
        <span className="control-icons" aria-hidden="true">
          {selected.map((o) => (o.icon ? <Icon key={o.value} name={o.icon} size={15} /> : null))}
        </span>
        <span className="control-value">{summary}</span>
        <span className="control-chevron"><Icon name="chevron" size={16} /></span>
      </button>
      {panel.mounted ? createPortal(
        <div ref={panelRef} className={`control-panel${panel.closing ? ' closing' : ''}`} style={style} data-theme={theme}
          role="listbox" aria-multiselectable="true" aria-label={ariaLabel}>
          {options.map((option, index) => {
            const isSelected = values.includes(option.value);
            return (
              <button
                key={option.value} type="button" role="option" aria-selected={isSelected}
                className={`control-option${isSelected ? ' selected' : ''}${index === active ? ' active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => toggle(option.value)}
              >
                {option.icon ? <Icon name={option.icon} size={17} /> : null}
                <span className="grow control-option-text">
                  <span className="control-option-label">{option.label}</span>
                  {option.hint ? <small>{option.hint}</small> : null}
                </span>
                <span className={`control-check${isSelected ? ' on' : ''}`} aria-hidden="true">
                  {isSelected ? <Icon name="check" size={12} /> : null}
                </span>
              </button>
            );
          })}
          <div className="control-panel-foot">
            <span>{footerHint ?? 'Pode marcar várias.'}</span>
            <button type="button" className="control-done"
              onClick={() => { setOpen(false); anchorRef.current?.focus(); }}>
              Concluir
            </button>
          </div>
        </div>, document.body) : null}
    </span>
  );
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const pad = (n: number) => String(n).padStart(2, '0');
export const toDateValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function parseDateValue(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function DateControl({
  name, value, defaultValue = '', onChange, ariaLabel = 'Data',
}: {
  name?: string; value?: string; defaultValue?: string; onChange?: (value: string) => void; ariaLabel?: string;
}) {
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const selected = parseDateValue(current);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => {
    const base = selected ?? new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const panel = usePanelExit(open);
  const { anchorRef, panelRef, style, theme } = useFloating(panel.mounted, 390, 300, 330);
  useDismiss(open, () => setOpen(false), [anchorRef, panelRef]);

  function choose(next: string) {
    if (value === undefined) setInner(next);
    onChange?.(next);
    setOpen(false);
    anchorRef.current?.focus();
  }
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = new Date(cursor.getFullYear(), cursor.getMonth(), 1 - first.getDay());
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const today = toDateValue(new Date());
  const label = selected
    ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(selected).replace('.', '')
    : 'Escolher data';

  return (
    <span className="control-wrap">
      {name ? <input className="control-hidden" name={name} value={current} readOnly tabIndex={-1} aria-hidden="true" /> : null}
      <button ref={anchorRef} type="button" className={`control-button${open ? ' open' : ''}`}
        aria-haspopup="dialog" aria-expanded={open} aria-label={ariaLabel}
        onClick={() => {
          const base = selected ?? new Date();
          setCursor(new Date(base.getFullYear(), base.getMonth(), 1));
          setOpen((o) => !o);
        }}>
        <Icon name="calendar" size={16} />
        <span className={`control-value${selected ? '' : ' placeholder'}`}>{label}</span>
        <span className="control-chevron"><Icon name="chevron" size={16} /></span>
      </button>
      {panel.mounted ? createPortal(
        <div ref={panelRef} className={`control-panel date-panel${panel.closing ? ' closing' : ''}`} style={style} data-theme={theme}
          role="dialog" aria-label="Escolher data">
          <div className="date-head">
            <button type="button" className="date-nav" aria-label="Mês anterior"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}>‹</button>
            <strong>{MONTHS[cursor.getMonth()]} de {cursor.getFullYear()}</strong>
            <button type="button" className="date-nav" aria-label="Próximo mês"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}>›</button>
          </div>
          <div className="date-week" aria-hidden="true">
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => <span key={d}>{d}</span>)}
          </div>
          <div className="date-grid">
            {days.map((day) => {
              const dayValue = toDateValue(day);
              const classes = [
                'date-day',
                day.getMonth() !== cursor.getMonth() ? 'out' : '',
                dayValue === today ? 'today' : '',
                dayValue === current ? 'selected' : '',
              ].join(' ');
              return (
                <button key={dayValue} type="button" className={classes}
                  aria-label={new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(day)}
                  aria-pressed={dayValue === current}
                  onClick={() => choose(dayValue)}>{day.getDate()}</button>
              );
            })}
          </div>
          <div className="date-foot">
            <button type="button" onClick={() => choose('')}>Limpar data</button>
            <button type="button" onClick={() => choose(today)}>Hoje</button>
          </div>
        </div>, document.body) : null}
    </span>
  );
}

export function TimeControl({
  name, value, defaultValue = '', onChange, ariaLabel = 'Hora',
}: {
  name?: string; value?: string; defaultValue?: string; onChange?: (value: string) => void; ariaLabel?: string;
}) {
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const [open, setOpen] = useState(false);
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState('');
  const panel = usePanelExit(open);
  const { anchorRef, panelRef, style, theme } = useFloating(panel.mounted, 390, 220, 250);
  useDismiss(open, () => setOpen(false), [anchorRef, panelRef]);
  const options = useMemo(() => Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`), []);
  const now = new Date();
  const nowLabel = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      panelRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'center' });
    }, 30);
    return () => window.clearTimeout(t);
  }, [open, panelRef]);

  function choose(next: string) {
    if (value === undefined) setInner(next);
    onChange?.(next);
    setManual(''); setManualError('');
    setOpen(false);
    anchorRef.current?.focus();
  }
  function applyManual() {
    const raw = manual.trim().replace('h', ':');
    const match = /^(\d{1,2})(?::?(\d{2}))?$/.exec(raw);
    const hour = match ? Number(match[1]) : NaN;
    const minute = match?.[2] ? Number(match[2]) : 0;
    if (!match || hour > 23 || minute > 59) {
      setManualError('Use HH:MM, ex.: 14:35');
      return;
    }
    choose(`${pad(hour)}:${pad(minute)}`);
  }

  return (
    <span className="control-wrap">
      {name ? <input className="control-hidden" name={name} value={current} readOnly tabIndex={-1} aria-hidden="true" /> : null}
      <button ref={anchorRef} type="button" className={`control-button${open ? ' open' : ''}`}
        aria-haspopup="dialog" aria-expanded={open} aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}>
        <span className="control-clock" aria-hidden="true" />
        <span className={`control-value${current ? '' : ' placeholder'}`}>{current || 'Escolher hora'}</span>
        <span className="control-chevron"><Icon name="chevron" size={16} /></span>
      </button>
      {panel.mounted ? createPortal(
        <div ref={panelRef} className={`control-panel time-panel${panel.closing ? ' closing' : ''}`} style={style} data-theme={theme}
          role="dialog" aria-label="Escolher hora">
          <div className="time-now">Agora: <strong>{nowLabel}</strong>
            <button type="button" onClick={() => choose(nowLabel)}>usar agora</button>
          </div>
          <div className="time-list" role="listbox" aria-label="Horários">
            {options.map((option) => (
              <button key={option} type="button" role="option" aria-selected={option === current}
                data-selected={option === current}
                className={`control-option time-option${option === current ? ' selected' : ''}`}
                onClick={() => choose(option)}>
                <span className="grow">{option}</span>
                {option === current ? <Icon name="check" size={16} /> : null}
              </button>
            ))}
          </div>
          <div className="time-manual">
            <input value={manual} inputMode="numeric" placeholder="ou digite 14:35" aria-label="Digitar hora manualmente"
              onChange={(e) => { setManual(e.target.value); setManualError(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyManual(); } }} />
            <button type="button" onClick={applyManual}>OK</button>
          </div>
          {manualError ? <p className="control-error" role="alert">{manualError}</p> : null}
          <div className="date-foot"><button type="button" onClick={() => choose('')}>Limpar hora</button></div>
        </div>, document.body) : null}
    </span>
  );
}

export function MonthControl({
  name, value, defaultValue = '', onChange, required, ariaLabel = 'Mês',
}: {
  name?: string; value?: string; defaultValue?: string; onChange?: (value: string) => void;
  required?: boolean; ariaLabel?: string;
}) {
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const parsed = /^(\d{4})-(\d{2})$/.exec(current);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => parsed ? Number(parsed[1]) : new Date().getFullYear());
  const panel = usePanelExit(open);
  const { anchorRef, panelRef, style, theme } = useFloating(panel.mounted, 330, 280, 310);
  useDismiss(open, () => setOpen(false), [anchorRef, panelRef]);
  function choose(month: number) {
    const next = `${year}-${pad(month + 1)}`;
    if (value === undefined) setInner(next);
    onChange?.(next);
    setOpen(false);
    anchorRef.current?.focus();
  }
  const label = parsed ? `${MONTHS[Number(parsed[2]) - 1]} de ${parsed[1]}` : 'Escolher mês';
  return (
    <span className="control-wrap">
      {name ? <input className="control-hidden" name={name} value={current} readOnly required={required} tabIndex={-1} aria-hidden="true" /> : null}
      <button ref={anchorRef} type="button" className={`control-button${open ? ' open' : ''}`}
        aria-haspopup="dialog" aria-expanded={open} aria-label={ariaLabel}
        onClick={() => { if (parsed) setYear(Number(parsed[1])); setOpen((o) => !o); }}>
        <Icon name="calendar" size={16} />
        <span className={`control-value${parsed ? '' : ' placeholder'}`}>{label}</span>
        <span className="control-chevron"><Icon name="chevron" size={16} /></span>
      </button>
      {panel.mounted ? createPortal(
        <div ref={panelRef} className={`control-panel date-panel${panel.closing ? ' closing' : ''}`} style={style} data-theme={theme}
          role="dialog" aria-label="Escolher mês">
          <div className="date-head">
            <button type="button" className="date-nav" aria-label="Ano anterior" onClick={() => setYear(year - 1)}>‹</button>
            <strong>{year}</strong>
            <button type="button" className="date-nav" aria-label="Próximo ano" onClick={() => setYear(year + 1)}>›</button>
          </div>
          <div className="month-grid">
            {MONTHS.map((month, index) => {
              const monthValue = `${year}-${pad(index + 1)}`;
              return (
                <button key={month} type="button"
                  className={`month-option${monthValue === current ? ' selected' : ''}`}
                  aria-pressed={monthValue === current}
                  onClick={() => choose(index)}>{month.slice(0, 3)}</button>
              );
            })}
          </div>
        </div>, document.body) : null}
    </span>
  );
}

const COLOR_SWATCHES = [
  '#11114e', '#6c5cff', '#db2777', '#dc2626', '#f59e0b', '#16a34a', '#0d9488',
  '#0ea5e9', '#2563eb', '#8b5cf6', '#111827', '#78716c', '#be185d', '#ea580c',
  '#65a30d', '#0891b2',
];

export function ColorControl({
  name, value, defaultValue = '#11114e', onChange, ariaLabel = 'Cor', eyedropper = false,
}: {
  name?: string; value?: string; defaultValue?: string; onChange?: (value: string) => void; ariaLabel?: string;
  /** Caneta seletora: EyeDropper API + cor amostrada clicando na logo do formulário. */
  eyedropper?: boolean;
}) {
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState(current);
  const [hexError, setHexError] = useState('');
  const [pickHint, setPickHint] = useState('');
  const panel = usePanelExit(open);
  const { anchorRef, panelRef, style, theme } = useFloating(panel.mounted, 340, 250, 290);
  useDismiss(open, () => setOpen(false), [anchorRef, panelRef]);
  function choose(next: string) {
    if (value === undefined) setInner(next);
    setHex(next); setHexError('');
    onChange?.(next);
  }
  useEffect(() => {
    if (!eyedropper) return;
    function onLogoColor(event: Event) {
      const hexValue = (event as CustomEvent<string>).detail;
      if (/^#[0-9a-fA-F]{6}$/.test(hexValue)) { choose(hexValue.toLowerCase()); setPickHint(''); }
    }
    window.addEventListener('ecossistema:logo-color', onLogoColor);
    return () => window.removeEventListener('ecossistema:logo-color', onLogoColor);
    // choose é estável o bastante para este listener
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eyedropper, value]);
  async function pickWithEyedropper() {
    const EyeDropperCtor = (window as unknown as {
      EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
    }).EyeDropper;
    if (!EyeDropperCtor) {
      setPickHint('Neste navegador, toque num ponto da logo (em Brandbook vivo) pra pegar a cor dela.');
      return;
    }
    try {
      const result = await new EyeDropperCtor().open();
      if (/^#[0-9a-fA-F]{6}$/.test(result.sRGBHex)) {
        choose(result.sRGBHex.toLowerCase());
        setPickHint('');
        setOpen(false);
        anchorRef.current?.focus();
      }
    } catch {
      // usuário cancelou o conta-gotas (Esc) — sem erro
    }
  }
  function applyHex() {
    const raw = hex.trim();
    const normalized = raw.startsWith('#') ? raw : `#${raw}`;
    if (!/^#[0-9a-fA-F]{6}$/.test(normalized)) {
      setHexError('Use um HEX de 6 dígitos, ex.: #11114e');
      return;
    }
    choose(normalized.toLowerCase());
    setOpen(false);
    anchorRef.current?.focus();
  }
  return (
    <span className="control-wrap">
      {name ? <input className="control-hidden" name={name} value={current} readOnly tabIndex={-1} aria-hidden="true" /> : null}
      <button ref={anchorRef} type="button" className={`control-button color-button${open ? ' open' : ''}`}
        aria-haspopup="dialog" aria-expanded={open} aria-label={ariaLabel}
        onClick={() => { setHex(current); setOpen((o) => !o); }}>
        <i className="color-swatch" style={{ background: current }} />
        <span className="control-value mono">{current}</span>
        <span className="control-chevron"><Icon name="chevron" size={16} /></span>
      </button>
      {panel.mounted ? createPortal(
        <div ref={panelRef} className={`control-panel date-panel${panel.closing ? ' closing' : ''}`} style={style} data-theme={theme}
          role="dialog" aria-label="Escolher cor">
          <div className="color-grid">
            {COLOR_SWATCHES.map((color) => (
              <button key={color} type="button" className={`color-option${color === current.toLowerCase() ? ' selected' : ''}`}
                style={{ background: color }} aria-label={`Cor ${color}`} aria-pressed={color === current.toLowerCase()}
                onClick={() => { choose(color); setOpen(false); anchorRef.current?.focus(); }}>
                {color === current.toLowerCase() ? <Icon name="check" size={15} /> : null}
              </button>
            ))}
          </div>
          {eyedropper ? (
            <button type="button" className="control-pick" onClick={pickWithEyedropper}>
              <Icon name="pipette" size={16} /> Pegar cor da logo
            </button>
          ) : null}
          {pickHint ? <p className="control-hint" role="status">{pickHint}</p> : null}
          <div className="time-manual">
            <input value={hex} placeholder="#11114e" aria-label="Digitar cor em hexadecimal"
              onChange={(e) => { setHex(e.target.value); setHexError(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyHex(); } }} />
            <button type="button" onClick={applyHex}>OK</button>
          </div>
          {hexError ? <p className="control-error" role="alert">{hexError}</p> : null}
        </div>, document.body) : null}
    </span>
  );
}
