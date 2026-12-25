import type { SupabaseClient } from '@supabase/supabase-js';

// Totales que calcula la base (0058). La API devuelve como máximo 1000 filas: sumar renglones en
// pantalla daría un total incompleto sin avisar. Estas funciones devuelven el resultado ya sumado y
// respetan los mismos permisos (cada uno suma lo que puede ver). Si la consulta falla, se lanza el
// error: es preferible que la pantalla avise a que muestre un total equivocado.

export type ResumenAFacturar = { pedidos_importe: number; pedidos_unidades: number; consignacion_importe: number; consignacion_unidades: number };
export type ResumenPendientes = { total: number; vencido: number; proximos_30: number; cantidad: number };
export type ResumenCheque = { tipo: string; estado: string; importe: number; importe_30: number; cantidad: number };

const num = <T extends Record<string, unknown>>(r: T | undefined, claves: (keyof T)[]) =>
  Object.fromEntries(claves.map((k) => [k, Number(r?.[k] ?? 0)])) as Record<keyof T, number>;

/** «A facturar»: pedidos entregados sin facturar y consignación vendida sin facturar. `distribuidores` null = todos los que ve. */
export async function resumenAFacturar(supabase: SupabaseClient, distribuidores: string[] | null = null): Promise<ResumenAFacturar> {
  const { data, error } = await supabase.rpc('resumen_a_facturar', { p_distribuidores: distribuidores });
  if (error) throw new Error(`No se pudo calcular lo pendiente de facturar: ${error.message}`);
  return num((data ?? [])[0], ['pedidos_importe', 'pedidos_unidades', 'consignacion_importe', 'consignacion_unidades']) as ResumenAFacturar;
}

/** Pendientes de pago con saldo: total, vencido y lo que vence en los próximos 30 días desde `hoy`. */
export async function resumenPendientesPago(supabase: SupabaseClient, hoy: string): Promise<ResumenPendientes> {
  const { data, error } = await supabase.rpc('resumen_pendientes_pago', { p_hoy: hoy });
  if (error) throw new Error(`No se pudo calcular el total de pendientes: ${error.message}`);
  return num((data ?? [])[0], ['total', 'vencido', 'proximos_30', 'cantidad']) as ResumenPendientes;
}

/** Cheques abiertos (en cartera, depositados, propios emitidos) por tipo y estado. */
export async function resumenCheques(supabase: SupabaseClient, hoy: string): Promise<ResumenCheque[]> {
  const { data, error } = await supabase.rpc('resumen_cheques', { p_hoy: hoy });
  if (error) throw new Error(`No se pudo calcular el total de cheques: ${error.message}`);
  return ((data ?? []) as ResumenCheque[]).map((r) => ({ ...r, importe: Number(r.importe), importe_30: Number(r.importe_30), cantidad: Number(r.cantidad) }));
}
