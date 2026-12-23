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
    const hex = (v: number) => Math.round(v / best.count).toString(16).padStart(2, '0');
    return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`;
  } catch {
    return null;
  }
}
