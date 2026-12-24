import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alarma } from '@/components/svi/alarma';

// Alarmas de compras (0048): solicitudes que esperan mi aprobación, órdenes con la entrega atrasada e insumos para pedir ya.
export async function alarmasCompras(supabase: SupabaseClient, s: { interno: boolean; admin: boolean; enologo: boolean; uid: string }): Promise<Alarma[]> {
  if (!s.interno && !s.enologo) return [];
  const [{ data: sols }, oc, nec] = await Promise.all([
    supabase.from('v_solicitudes_compra').select('id,numero,ambito,detalle,fecha_necesidad,urgente,atrasada,solicitado_por,solicitado_por_nombre').eq('estado', 'pendiente'),
    s.interno ? supabase.from('v_ordenes_compra').select('id,codigo,proveedor,fecha_entrega').eq('atrasada', true) : Promise.resolve({ data: [] }),
    s.interno ? supabase.from('v_necesidades_compra').select('insumo_id,nombre,unidad,faltante,fecha_pedir').eq('estado', 'pedir_ya') : Promise.resolve({ data: [] }),
  ]);
  const puedo = (x: { ambito: string; solicitado_por: string | null }) => s.admin || (s.enologo && x.ambito === 'bodega' && x.solicitado_por !== s.uid);
  const out: Alarma[] = [];
  for (const x of sols ?? []) {
    if (!puedo(x)) continue;
    out.push({
      id: `sc:${x.id}`, prioridad: x.urgente || x.atrasada ? 'Alta' : 'Media', area: 'Compras',
      titulo: `Aprobar la solicitud SC-${String(x.numero).padStart(4, '0')}`,
      porque: `${x.solicitado_por_nombre ?? 'Alguien'} pide ${x.detalle ?? 'insumos'} para el ${x.fecha_necesidad.split('-').reverse().join('/')}.`,
      enlaces: [{ href: `/compras/solicitudes?ver=${x.id}`, texto: 'Revisar', icono: 'ver', principal: true }],
    });
  }
  for (const o of (oc.data ?? []) as { id: string; codigo: string; proveedor: string; fecha_entrega: string }[]) {
    out.push({
      id: `oc:${o.id}`, prioridad: 'Media', area: 'Compras', titulo: `${o.codigo} atrasada`,
      porque: `${o.proveedor} tenía que entregar el ${o.fecha_entrega.split('-').reverse().join('/')} y no llegó todo.`,
      enlaces: [{ href: `/compras/ordenes?ver=${o.id}`, texto: 'Ver orden', icono: 'ver', principal: true }],
    });
  }
  const n = (nec.data ?? []) as { insumo_id: string; nombre: string }[];
  if (n.length) {
    out.push({
      id: 'nec', prioridad: 'Alta', area: 'Compras', titulo: `${n.length} ${n.length === 1 ? 'insumo para pedir' : 'insumos para pedir'} ya`,
      porque: `${n.slice(0, 4).map((x) => x.nombre).join(', ')}${n.length > 4 ? '…' : ''}: bajo el mínimo o no llegan a tiempo para lo planificado si no se piden hoy.`,
      enlaces: [{ href: '/compras/necesidades', texto: 'Generar solicitud', icono: 'nueva', principal: true }],
    });
  }
  return out;
}
