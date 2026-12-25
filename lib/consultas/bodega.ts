import type { SupabaseClient } from '@supabase/supabase-js';
import { et, TIPOS_MOV_VINO } from '@/lib/format';

// Consultas de Bodega compartidas por la pantalla (con tope) y la exportación completa.
/* eslint-disable @typescript-eslint/no-explicit-any */

export const TIPOS_MOVIMIENTO = TIPOS_MOV_VINO.concat('cambio_dueno', 'anulacion');
export type FiltroMovimientos = { estado?: string; tipo?: string; n?: string; q?: string; desde?: string; hasta?: string };

/** Número de movimiento buscado: `n` o una búsqueda que es solo un número. */
export const numeroBuscado = (f: FiltroMovimientos) => f.n ?? (f.q && /^\d+$/.test(f.q.trim()) ? f.q.trim() : undefined);

export function consultaMovimientos(supabase: SupabaseClient, f: FiltroMovimientos) {
  const n = numeroBuscado(f);
  let q = supabase.from('v_movimientos_vino').select('*').order('numero', { ascending: false });
  if (f.estado === 'anulado') q = q.or('estado.eq.anulado,anulado_por_mov.not.is.null');
  else if (f.estado === 'pendiente' || f.estado === 'confirmado') q = q.eq('estado', f.estado);
  if (f.tipo && TIPOS_MOVIMIENTO.includes(f.tipo)) q = q.eq('tipo', f.tipo);
  if (n && /^\d+$/.test(n)) q = q.eq('numero', Number(n));
  if (f.desde) q = q.gte('fecha_efecto', f.desde);
  if (f.hasta) q = q.lte('fecha_efecto', f.hasta);
  return q;
}

/** La búsqueda por texto (lote, detalle, motivo, notas, quién, tipo) se aplica sobre lo leído. */
export function filtrarMovimientosPorTexto<T extends Record<string, any>>(movs: T[], f: FiltroMovimientos) {
  const texto = numeroBuscado(f) ? '' : (f.q ?? '').trim().toLowerCase();
  return movs.filter((m) => !texto || [m.lotes, m.resumen, m.motivo, m.notas, m.creado_por_nombre, et(m.tipo)].some((x) => x?.toLowerCase().includes(texto)));
}

export const csvMovimiento = (m: any) => ({ Numero: m.numero, Fecha: m.fecha_efecto, Tipo: et(m.tipo), Estado: m.anulado_por_mov ? 'Anulado' : et(m.estado), Lotes: m.lotes ?? '', Detalle: m.resumen ?? '', Motivo: m.motivo ?? '', Por: m.creado_por_nombre ?? '' });
