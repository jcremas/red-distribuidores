import type { SupabaseClient } from '@supabase/supabase-js';

export type CategoriaInsumo = { id: string; nombre: string; clave: string | null; orden: number; activa: boolean };

// Categorías de insumos (0022), ordenadas como se muestran
export async function categoriasInsumo(supabase: SupabaseClient): Promise<CategoriaInsumo[]> {
  const { data } = await supabase.from('categorias_insumo').select('id,nombre,clave,orden,activa').order('orden').order('nombre');
  return (data ?? []) as CategoriaInsumo[];
}

export function nombreCategoria(cats: CategoriaInsumo[], id: string | null | undefined) {
  return cats.find((c) => c.id === id)?.nombre ?? '—';
}
