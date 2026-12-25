import type { createClient } from '@/lib/supabase/server';
import { traerTodo } from '@/lib/traer-todo';
import { et, hoy } from '@/lib/format';
import type { Alarma } from '@/components/svi/alarma';
import type { Prioridad } from '@/components/svi/insignias';
import type { Recomendacion } from '@/app/(app)/bodega/recomendaciones/lista';

type SB = Awaited<ReturnType<typeof createClient>>;
type Ctrl = { lote_id: string; fecha: string; densidad: number | null };
export type Fermentacion = { lote_id: string; codigo: string; nombre: string | null; color: string | null; ultimo_control: string | null; densidad: number | null; temperatura: number | null; vasijas_codigos: string | null };
export type OrdenHoy = { id: string; numero: number; titulo: string; prioridad: string; fecha_programada: string; vencida: boolean; asignado_nombre: string | null; lote_codigo: string | null };

const num = (n: number, d = 0) => n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const PRIO: Record<string, Prioridad> = { alta: 'Alta', normal: 'Media', baja: 'Baja' };
export const ORDEN_PRIO: Record<Prioridad, number> = { Alta: 0, Media: 1, Baja: 2 };

/**
 * Alarmas de la bodega, calculadas con lo que ya da la base (sin reglas nuevas en el front):
 * fermentación frenada (la densidad no bajó ~24 h), recomendaciones vigentes sin orden (capa 1),
 * fermentaciones sin control en 24 h, órdenes vencidas y movimientos pendientes de más de 48 h.
 */
export async function alarmasBodega(supabase: SB) {
  const h = hoy();
  const hace48 = new Date(Date.now() - 48 * 3600000).toISOString();
  const [{ data: recs }, { data: ferm }, { data: ords }, { data: pend }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_recomendaciones').select('*').eq('vigente', true).is('orden_id', null).order('lote_id').order('regla_id')).then((data) => ({ data })),
    supabase.from('v_fermentaciones').select('lote_id,codigo,nombre,color,ultimo_control,densidad,temperatura,vasijas_codigos'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_ordenes_trabajo').select('id,numero,titulo,prioridad,fecha_programada,vencida,asignado_nombre,lote_codigo').in('estado', ['pendiente', 'en_curso'])
      .lte('fecha_programada', h).order('fecha_programada').order('id')).then((data) => ({ data })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('movimientos_vino').select('id,numero,tipo,created_at').eq('estado', 'pendiente').lt('created_at', hace48).order('created_at').order('id')).then((data) => ({ data })),
  ]);
  const F = (ferm ?? []) as Fermentacion[];
  const ids = F.map((f) => f.lote_id);
  const { data: ctrl } = ids.length
    ? await traerTodo<Ctrl>(() => supabase.from('controles_fermentacion').select('lote_id,fecha,densidad').in('lote_id', ids).not('densidad', 'is', null)
        .gte('fecha', new Date(Date.now() - 72 * 3600000).toISOString()).order('fecha').order('id')).then((data) => ({ data }))
    : { data: [] as Ctrl[] };

  const C = (ctrl ?? []) as Ctrl[];
  const frenadas = new Map<string, { antes: number; ahora: number }>();
  for (const f of F) {
    const cs = C.filter((c) => c.lote_id === f.lote_id);
    const ult = cs.at(-1);
    if (!ult || ult.densidad == null || Number(ult.densidad) < 1.0) continue;
    const t = Date.parse(ult.fecha);
    const previo = [...cs].reverse().find((c) => t - Date.parse(c.fecha) >= 18 * 3600000);
    if (previo && Number(previo.densidad) - Number(ult.densidad) < 0.002) frenadas.set(f.lote_id, { antes: Number(previo.densidad), ahora: Number(ult.densidad) });
  }
  const sinControl = F.filter((f) => !frenadas.has(f.lote_id) && (!f.ultimo_control || Date.now() - Date.parse(f.ultimo_control) > 24 * 3600000));
  const R = (recs ?? []) as Recomendacion[];
  const O = (ords ?? []) as OrdenHoy[];
  const vencidas = O.filter((o) => o.vencida);
  const P = (pend ?? []) as { id: string; numero: number; tipo: string; created_at: string }[];
  const dens = (n: number) => num(n, 3);

  const alarmas: Alarma[] = [
    ...F.filter((f) => frenadas.has(f.lote_id)).map((f): Alarma => {
      const d = frenadas.get(f.lote_id)!;
      return {
        id: `frenada:${f.lote_id}`, prioridad: 'Alta', area: 'Fermentación',
        titulo: `${f.codigo}${f.nombre ? ` ${f.nombre}` : ''}: fermentación frenada`,
        porque: `La densidad no bajó en las últimas 24 h (${dens(d.antes)} → ${dens(d.ahora)})${f.temperatura != null ? ` y la temperatura está en ${num(Number(f.temperatura), 1)} °C` : ''}. Si no se reactiva, puede quedar azúcar residual y subir la volátil.`,
        enlaces: [
          { href: '/bodega/ordenes?nueva=1', texto: 'Crear orden de trabajo', icono: 'nueva', principal: true },
          { href: `/bodega/lotes?lote=${f.lote_id}`, texto: 'Ver lote', icono: 'curva' },
          { href: '/bodega/fermentaciones', texto: 'Cargar control', icono: 'control' },
        ],
      };
    }),
    ...R.map((r): Alarma => ({
      id: `rec:${r.lote_id}:${r.regla_id}`, prioridad: PRIO[r.prioridad] ?? 'Media', area: 'Calidad',
      titulo: `${r.lote_codigo}${r.lote_nombre ? ` ${r.lote_nombre}` : ''}: ${r.nombre}`,
      porque: r.recomendacion,
      recomendacion: { lote_id: r.lote_id, regla_id: r.regla_id },
      enlaces: [{ href: `/bodega/lotes?lote=${r.lote_id}`, texto: 'Ver lote', icono: 'curva' }],
    })),
    ...sinControl.map((f): Alarma => ({
      id: `sinctrl:${f.lote_id}`, prioridad: 'Media', area: 'Fermentación',
      titulo: `${f.codigo}: sin control de fermentación en 24 h`,
      porque: f.ultimo_control ? `El último control es de hace ${Math.round((Date.now() - Date.parse(f.ultimo_control)) / 3600000)} h. Sin medir no se ve si se frena o se recalienta.` : 'Todavía no tiene ninguna medición de densidad ni temperatura.',
      enlaces: [{ href: '/bodega/fermentaciones', texto: 'Cargar control', icono: 'control', principal: true }],
    })),
    ...vencidas.map((o): Alarma => ({
      id: `orden:${o.id}`, prioridad: o.prioridad === 'alta' ? 'Alta' : 'Media', area: 'Órdenes', responsable: o.asignado_nombre,
      titulo: `Orden Nº ${o.numero} vencida: ${o.titulo}`,
      porque: `Estaba para el ${o.fecha_programada.split('-').reverse().join('/')}${o.lote_codigo ? ` (lote ${o.lote_codigo})` : ''} y sigue abierta.`,
      enlaces: [{ href: `/bodega/ordenes`, texto: 'Ver orden', icono: 'orden' }],
    })),
    ...P.map((m): Alarma => ({
      id: `pend:${m.id}`, prioridad: 'Media', area: 'Movimientos',
      titulo: `Movimiento Nº ${m.numero} (${et(m.tipo)}) pendiente hace más de 48 h`,
      porque: 'Mientras no se confirme, reserva vino y el saldo de las vasijas no lo refleja.',
      enlaces: [{ href: '/bodega/movimientos?estado=pendiente', texto: 'Revisar', icono: 'ver' }],
    })),
  ].sort((a, b) => ORDEN_PRIO[a.prioridad] - ORDEN_PRIO[b.prioridad]);

  return { alarmas, F, frenadas, R, O, vencidas };
}
