/* Apontamentos (pins) de ajuste do cliente — vários por post, cada um
   preso à PÁGINA onde foi marcado.
   O banco guarda um comentário com pin_x/pin_y (1 ponto, sem página).
   Para valer já, sem depender de SQL novo, os vários pontos viajam
   codificados no fim do corpo do comentário (marcador invisível na
   UI: gestor e portal decodificam e escondem o marcador), e o
   primeiro ponto também vai em pin_x/pin_y para compatibilidade.
   Comentário antigo (só pin_x/pin_y): ponto na página 1. */

export interface AdjustmentPin {
  x: number;
  y: number;
  /** Página do carrossel/design onde o ponto foi marcado (1-based). */
  page: number;
  /** Recado próprio deste ponto (opcional; o comentário geral vale pra todos). */
  note?: string;
}

const MARKER = /⟦ECOSSISTEMA_PINS_V1:([A-Za-z0-9_-]+)⟧/;

function encodePins(pins: AdjustmentPin[]): string {
  const json = JSON.stringify(pins.map((p) => ({
    x: Math.round(p.x), y: Math.round(p.y), page: Math.max(1, Math.round(p.page || 1)),
    ...(p.note?.trim() ? { note: p.note.trim() } : {}),
  })));
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function decodePins(encoded: string): AdjustmentPin[] {
  try {
    const base64 = encoded.replaceAll('-', '+').replaceAll('_', '/');
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item) => {
      const p = item as Partial<AdjustmentPin>;
      if (typeof p.x !== 'number' || typeof p.y !== 'number') return [];
      return [{
        x: Math.min(100, Math.max(0, p.x)),
        y: Math.min(100, Math.max(0, p.y)),
        page: Math.max(1, Math.round(p.page || 1)),
        ...(typeof p.note === 'string' && p.note.trim() ? { note: p.note.trim() } : {}),
      }];
    });
  } catch {
    return [];
  }
}

/** Corpo do comentário com os pontos codificados no fim. */
export function commentBodyWithPins(text: string, pins: AdjustmentPin[]): string {
  const clean = text.trim();
  if (!pins.length) return clean;
  return `${clean}\n\n⟦ECOSSISTEMA_PINS_V1:${encodePins(pins)}⟧`;
}

/** Texto visível do comentário, sem o marcador de pontos. */
export function stripPinMarker(text: string | null | undefined): string {
  return (text ?? '').replace(MARKER, '').trim();
}

/** Pontos de um comentário salvo (novo: marcador; antigo: pin_x/pin_y na página 1). */
export function commentPins(
  body: string | null | undefined,
  pinX: number | null | undefined,
  pinY: number | null | undefined,
): AdjustmentPin[] {
  const match = (body ?? '').match(MARKER);
  if (match) {
    const pins = decodePins(match[1]);
    if (pins.length) return pins;
  }
  if (pinX !== null && pinX !== undefined && pinY !== null && pinY !== undefined) {
    return [{ x: Number(pinX), y: Number(pinY), page: 1 }];
  }
  return [];
}
