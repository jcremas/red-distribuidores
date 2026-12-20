import type { SupabaseClient } from '@supabase/supabase-js';

/** Lo que necesitan los formularios de análisis y catas: lotes con vino, vasijas del lote elegido y laboratorios usados. */
export async function datosFormulario(supabase: SupabaseClient, loteId?: string) {
  const [{ data: lotes }, { data: ex }, { data: labs }] = await Promise.all([
    supabase.from('v_lotes').select('id,codigo,nombre').neq('estado', 'agotado').order('codigo'),
    loteId ? supabase.from('v_existencias').select('vasija_id,saldo').eq('lote_id', loteId).gt('saldo', 0) : Promise.resolve({ data: [] as { vasija_id: string; saldo: number }[] }),
    supabase.from('analisis_vino').select('laboratorio').not('laboratorio', 'is', null).order('created_at', { ascending: false }).limit(300),
  ]);
  const ids = (ex ?? []).map((e) => e.vasija_id);
  const { data: vas } = ids.length ? await supabase.from('vasijas').select('id,codigo').in('id', ids).order('codigo') : { data: [] as { id: string; codigo: string }[] };
  return {
    lotes: (lotes ?? []) as { id: string; codigo: string; nombre: string | null }[],
    vasijas: (vas ?? []) as { id: string; codigo: string }[],
    laboratorios: [...new Set((labs ?? []).map((l) => l.laboratorio as string))].slice(0, 20),
  };
}
