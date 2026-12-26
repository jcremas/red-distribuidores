// Achica una foto en el navegador antes de subirla: lado mayor hasta MAX_LADO px y WebP de alta calidad
// (conserva la transparencia). Sin recortes, filtros ni retoques: misma imagen, menos peso.
// Si el resultado no pesa menos que el original, se sube el original.
export const MAX_LADO = 1600;
const CALIDAD = 0.9;

export const LADO_MINIATURA = 480; // tarjetas y renglones (0063)

export async function achicarFoto(f: File, lado = MAX_LADO): Promise<{ archivo: Blob; tipo: string; ext: string; achicada: boolean }> {
  const original = { archivo: f as Blob, tipo: f.type, ext: f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg', achicada: false };
  try {
    const bmp = await createImageBitmap(f);
    const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * escala);
    const h = Math.round(bmp.height * escala);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return original;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', CALIDAD));
    if (!blob || blob.type !== 'image/webp' || blob.size >= f.size) return original;
    return { archivo: blob, tipo: 'image/webp', ext: 'webp', achicada: true };
  } catch {
    return original;
  }
}

export const tamano = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
