import sharp from 'sharp';

/* Fundo do tile OG quando o logoBg cadastrado ainda não viaja no
   bundle público (SQL cumulativo pendente): deriva a cor dominante
   saturada da própria logo raster (ex.: anel vermelho da Big) —
   é o fundozinho do card, sem depender de SQL. Logo vetorial ou
   sem cor dominante clara = null (fallback segue a cor do cliente).
   Branco/preto/cinza não contam: são fundo/texto, não a cor da marca. */
export async function dominantLogoColor(buffer: Buffer): Promise<string | null> {
  try {
    const { data, info } = await sharp(buffer)
      .resize({ width: 160, height: 160, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
    let opaque = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
      if (a <= 200) continue;
      opaque += 1;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max - min < 60 || max < 70) continue; // cinza/preto/branco fora
      const key = `${r >> 5},${g >> 5},${b >> 5}`;
      const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
      bucket.count += 1; bucket.r += r; bucket.g += g; bucket.b += b;
      buckets.set(key, bucket);
    }
    if (!opaque || !buckets.size) return null;
    const best = [...buckets.values()].sort((a, b) => b.count - a.count)[0];
    if (best.count / opaque < 0.03) return null;
    const avg = [best.r / best.count, best.g / best.count, best.b / best.count];
    /* A média do anel sai escura (Big: #760607 no log de 23/12
       11:15 — na thumbnail do WhatsApp lia como canto PRETO, não
       o vermelho vivo do card). Mantém o matiz e levanta
       saturação/valor pro tom vivo do fundozinho cadastrado. */
    const max = Math.max(...avg); const min = Math.min(...avg);
    const delta = max - min;
    let hue = 0;
    if (delta > 0) {
      if (max === avg[0]) hue = ((avg[1] - avg[2]) / delta) % 6;
      else if (max === avg[1]) hue = (avg[2] - avg[0]) / delta + 2;
      else hue = (avg[0] - avg[1]) / delta + 4;
      hue *= 60; if (hue < 0) hue += 360;
    }
    const sat = Math.max(max ? delta / max : 0, 0.88);
    const val = Math.max(max / 255, 0.78);
    const c = val * sat;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = val - c;
    const rgb = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0]
      : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c]
        : hue < 300 ? [x, 0, c] : [c, 0, x];
    const hex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return `#${hex(rgb[0])}${hex(rgb[1])}${hex(rgb[2])}`;
  } catch {
    return null;
  }
}
