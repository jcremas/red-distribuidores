import type { SupabaseClient } from '@supabase/supabase-js';

export type Recurso = {
  id: string;
  titulo: string;
  descripcion: string | null;
  tipo: string;
  producto_id: string | null;
  archivo: string | null;
  nombre_archivo: string | null;
  tamano: number | null;
  url: string | null;
  visible_para: 'todos' | 'distribuidores';
  activo: boolean;
  created_at: string;
};
export type RecursoConEnlace = Recurso & { enlace: string | null };

/** Agrega a cada recurso un enlace de descarga: URL firmada por 1 hora (archivo en Storage) o el link externo. */
export async function conEnlaces(supabase: SupabaseClient, recursos: Recurso[]): Promise<RecursoConEnlace[]> {
  const paths = recursos.map((r) => r.archivo).filter((p): p is string => !!p);
  const firmadas = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from('recursos').createSignedUrls(paths, 3600, { download: true });
    for (const d of data ?? []) if (d.path && d.signedUrl) firmadas.set(d.path, d.signedUrl);
  }
  return recursos.map((r) => ({ ...r, enlace: r.archivo ? firmadas.get(r.archivo) ?? null : r.url }));
}

export const tamanoLegible = (b: number | null) => (b == null ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
