import type { SupabaseClient } from '@supabase/supabase-js';

// Filtro "Mi cartera": cada distribuidor tiene un vendedor asignado (distribuidores.vendedor_id) y sus
// clientes quedan en esa cartera. Es solo un filtro de pantalla para los internos: no cambia permisos.
// Se usa con el parámetro `v` (id del vendedor; vacío = todas las carteras).

const NINGUNO = '00000000-0000-0000-0000-000000000000';

export type Cartera = {
  v: string;
  yo: string;
  vendedores: { id: string; nombre: string }[];
  ds: { id: string; razon_social: string; tipo: string }[];
  /** ids de los distribuidores de la cartera elegida; null = sin filtro */
  ids: string[] | null;
};

export async function cartera(supabase: SupabaseClient, v: string | undefined, yo: string): Promise<Cartera> {
  const { data } = await supabase.from('distribuidores').select('id,razon_social,tipo,vendedor_id').order('razon_social');
  const todos = (data ?? []) as { id: string; razon_social: string; tipo: string; vendedor_id: string | null }[];
  const idsVendedores = [...new Set(todos.map((d) => d.vendedor_id).filter((x): x is string => !!x))];
  const { data: ps } = idsVendedores.length
    ? await supabase.from('perfiles').select('id,nombre').in('id', idsVendedores).order('nombre')
    : { data: [] };
  const elegido = v && idsVendedores.includes(v) ? v : '';
  const ds = elegido ? todos.filter((d) => d.vendedor_id === elegido) : todos;
  return {
    v: elegido,
    yo,
    vendedores: (ps ?? []) as { id: string; nombre: string }[],
    ds,
    ids: elegido ? (ds.length ? ds.map((d) => d.id) : [NINGUNO]) : null,
  };
}
