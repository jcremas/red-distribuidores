import type { SupabaseClient } from '@supabase/supabase-js';
import { hoy } from '@/lib/format';

/**
 * Lo que se le manda al asistente sobre un lote. Solo datos técnicos del vino:
 * sin nombres de personas, dueños ni precios. Se guarda tal cual en la consulta.
 */
export async function contextoLote(supabase: SupabaseClient, loteId: string) {
  const [{ data: l }, { data: analisis }, { data: so2 }, { data: catas }, { data: recs }, { data: items }, { data: controles }, { data: ordenes }, { data: pars }] =
    await Promise.all([
      supabase.from('v_lotes').select('codigo,tipo,regimen,estado,color,tipificacion,notas,litros,vasijas,composicion,created_at').eq('id', loteId).maybeSingle(),
      supabase.from('v_analisis_vino').select('fecha_muestra,fecha_resultado,laboratorio,motivo,notas,valores,alertas_detalle,so2_molecular')
        .eq('lote_id', loteId).order('fecha_muestra', { ascending: false }).order('numero', { ascending: false }).limit(12),
      supabase.from('v_so2_lotes').select('so2_libre,fecha_so2_libre,ph,fecha_ph,so2_molecular,molecular_objetivo,libre_necesario,libre_faltante,sentido').eq('lote_id', loteId).maybeSingle(),
      supabase.from('v_catas').select('fecha,motivo,vista_color,vista_intensidad,limpidez,nariz_intensidad,nariz_descriptores,boca_acidez,boca_taninos,boca_cuerpo,boca_alcohol,persistencia,equilibrio,boca_descriptores,defectos,puntaje,dictamen,notas')
        .eq('lote_id', loteId).order('fecha', { ascending: false }).order('numero', { ascending: false }).limit(6),
      supabase.from('v_recomendaciones').select('nombre,recomendacion,prioridad,evidencia,fuente,vigente,orden_numero').eq('lote_id', loteId),
      supabase.from('movimiento_vino_items').select('movimiento_id,litros').eq('lote_id', loteId),
      supabase.from('controles_fermentacion').select('fecha,densidad,temperatura,brix,labor,producto,dosis,notas').eq('lote_id', loteId).order('fecha', { ascending: false }).limit(15),
      supabase.from('v_ordenes_trabajo').select('titulo,tipo,prioridad,fecha_programada,estado').eq('lote_id', loteId).in('estado', ['pendiente', 'en_curso']),
      supabase.from('parametros_analisis').select('id,codigo,nombre,unidad,calculado').eq('activo', true).order('orden'),
    ]);
  if (!l) return null;

  const litrosPorMov = new Map<string, number>();
  for (const i of items ?? []) litrosPorMov.set(i.movimiento_id, (litrosPorMov.get(i.movimiento_id) ?? 0) + Number(i.litros));
  const ids = [...litrosPorMov.keys()];
  const { data: movs } = ids.length
    ? await supabase.from('v_movimientos_vino').select('id,tipo,estado,fecha_efecto,merma_tipo,motivo').in('id', ids)
        .neq('estado', 'anulado').order('fecha_efecto', { ascending: false }).order('numero', { ascending: false }).limit(15)
    : { data: [] as { id: string; tipo: string; estado: string; fecha_efecto: string; merma_tipo: string | null; motivo: string | null }[] };
  const qLim = supabase.from('v_limites_analisis').select('parametro_id,codigo,alerta_min,alerta_max');
  const { data: limites } = await (l.color ? qLim.eq('color', l.color) : qLim.is('color', null));

  const par = new Map((pars ?? []).map((p) => [p.id, p]));
  return {
    fecha_consulta: hoy(),
    lote: {
      codigo: l.codigo, tipo: l.tipo, regimen: l.regimen, estado: l.estado, color: l.color, tipificacion: l.tipificacion,
      litros: Number(l.litros), vasijas: l.vasijas, composicion: l.composicion, notas: l.notas, creado: String(l.created_at).slice(0, 10),
    },
    limites_de_alerta: (limites ?? [])
      .filter((x) => par.has(x.parametro_id) && (x.alerta_min != null || x.alerta_max != null))
      .map((x) => ({ parametro: x.codigo, nombre: par.get(x.parametro_id)!.nombre, unidad: par.get(x.parametro_id)!.unidad, min: x.alerta_min, max: x.alerta_max })),
    analisis_recientes: analisis ?? [],
    so2_actual: so2,
    catas_recientes: catas ?? [],
    recomendaciones_de_reglas: recs ?? [],
    movimientos_recientes: (movs ?? []).map((m) => ({ fecha: m.fecha_efecto, tipo: m.tipo, merma: m.merma_tipo, estado: m.estado, motivo: m.motivo, litros_del_lote: litrosPorMov.get(m.id) })),
    controles_fermentacion: controles ?? [],
    ordenes_abiertas: ordenes ?? [],
  };
}
export type ContextoLote = NonNullable<Awaited<ReturnType<typeof contextoLote>>>;
