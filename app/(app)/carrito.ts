'use server';
import { createClient } from '@/lib/supabase/server';

// Carrito guardado en la cuenta (0062): el cliente del portal o el distribuidor lo leen y lo guardan con su sesión.
// Solo producto y botellas: el precio se calcula al mostrar y al confirmar. Los controles (lista, borrador,
// cajas cerradas) los hace guardar_carrito() en la base.
export type RenglonCuenta = { producto_id: string; unidades: number };

export async function leerCarritoCuenta(): Promise<{ ok: true; renglones: RenglonCuenta[] } | { ok: false }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('mi_carrito');
  if (error) return { ok: false };
  return { ok: true, renglones: ((data ?? []) as RenglonCuenta[]).map((r) => ({ producto_id: r.producto_id, unidades: Number(r.unidades) })) };
}

export async function guardarCarritoCuenta(renglones: RenglonCuenta[]): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const limpio = renglones
    .filter((r) => typeof r.producto_id === 'string' && Number.isFinite(r.unidades) && r.unidades > 0)
    .slice(0, 300)
    .map((r) => ({ producto_id: r.producto_id, unidades: Math.round(r.unidades) }));
  const { error } = await supabase.rpc('guardar_carrito', { p_renglones: limpio });
  return error ? { ok: false, error: error.message } : { ok: true };
}
