'use server';
import { sesion } from '@/lib/auth';
import { et } from '@/lib/format';
import type { Resultado } from '@/components/svi/paleta';

/** Buscador universal (Ctrl+K). Lee con la sesión del usuario: cada uno encuentra solo lo que la RLS le deja ver. */
export async function buscarGlobal(q: string): Promise<Resultado[]> {
  const { supabase, interno, esDistribuidor, veBodega } = await sesion();
  const t = String(q ?? '').replace(/[%_\\]/g, ' ').trim().slice(0, 40);
  if (t.length < 2) return [];
  const like = `%${t}%`;
  const vacio = Promise.resolve({ data: null });
  const n = /^\d{1,9}$/.test(t) ? Number(t) : null;
  const [lc, ln, vs, ps, ds] = await Promise.all([
    veBodega ? supabase.from('v_lotes').select('id,codigo,nombre,estado,litros').ilike('codigo', like).limit(6) : vacio,
    veBodega ? supabase.from('v_lotes').select('id,codigo,nombre,estado,litros').ilike('nombre', like).limit(6) : vacio,
    veBodega ? supabase.from('v_vasijas').select('id,codigo,lote_codigo,sector').eq('activo', true).ilike('codigo', like).limit(6) : vacio,
    (interno || esDistribuidor) && n != null ? supabase.from('v_pedidos').select('id,numero,distribuidor,estado').eq('numero', n).limit(3) : vacio,
    interno ? supabase.from('distribuidores').select('id,razon_social').ilike('razon_social', like).limit(6) : vacio,
  ]);
  type L = { id: string; codigo: string; nombre: string | null; estado: string; litros: number };
  const lotes = [...new Map([...((lc.data ?? []) as L[]), ...((ln.data ?? []) as L[])].map((l) => [l.id, l])).values()].slice(0, 6);
  return [
    ...lotes.map((l) => ({ grupo: 'Lote', href: `/bodega/lotes/${l.id}`, titulo: `${l.codigo}${l.nombre ? ` · ${l.nombre}` : ''}`, detalle: `${et(l.estado)} · ${Math.round(Number(l.litros)).toLocaleString('es-AR')} L` })),
    ...((vs.data ?? []) as { id: string; codigo: string; lote_codigo: string | null; sector: string }[]).map((v) => ({ grupo: 'Vasija', href: `/bodega/vasijas/${v.id}`, titulo: v.codigo, detalle: `${v.sector}${v.lote_codigo ? ` · ${v.lote_codigo}` : ' · vacía'}` })),
    ...((ps.data ?? []) as { id: string; numero: number; distribuidor: string; estado: string }[]).map((p) => ({ grupo: 'Pedido', href: `/pedidos/${p.id}`, titulo: `Pedido Nº ${p.numero}`, detalle: `${p.distribuidor} · ${et(p.estado)}` })),
    ...((ds.data ?? []) as { id: string; razon_social: string }[]).map((d) => ({ grupo: 'Distribuidor', href: `/distribuidores/${d.id}`, titulo: d.razon_social })),
  ];
}
