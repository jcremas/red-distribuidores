import type { SupabaseClient } from '@supabase/supabase-js';

// Consulta de Ventas compartida por la pantalla (con tope) y la exportación (completa, en tandas).
export type FiltroVentas = { d?: string; desde?: string; hasta?: string; ids?: string[] | null };

export function consultaVentas(supabase: SupabaseClient, f: FiltroVentas, opciones?: { count?: 'exact' }) {
  let q = supabase
    .from('ventas')
    .select('*, clientes(razon_social), distribuidores(razon_social), venta_items(cantidad, modalidad, precio_venta, productos(nombre))', opciones)
    .order('fecha', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id');
  if (f.d) q = q.eq('distribuidor_id', f.d);
  if (f.ids) q = q.in('distribuidor_id', f.ids);
  if (f.desde) q = q.gte('fecha', f.desde);
  if (f.hasta) q = q.lte('fecha', f.hasta);
  return q;
}

type Item = { cantidad: number; modalidad: string; precio_venta: number | null; productos: { nombre: string } };
type Venta = { fecha: string; anulada: boolean; comprobante: string | null; distribuidores: { razon_social: string } | null; clientes: { razon_social: string } | null; venta_items: Item[] };

/** Un renglón por producto vendido, sin las ventas anuladas. */
export function filasCsvVentas(ventas: Venta[]) {
  return ventas.filter((v) => !v.anulada).flatMap((v) =>
    v.venta_items.map((i) => ({ Fecha: v.fecha, Distribuidor: v.distribuidores?.razon_social ?? '', Cliente: v.clientes?.razon_social ?? '', Comprobante: v.comprobante ?? '', Producto: i.productos.nombre, Modalidad: i.modalidad, Cantidad: i.cantidad, Precio: i.precio_venta ?? '' })),
  );
}
