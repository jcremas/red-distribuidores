'use server';
import { sesion, sesionBodega, sesionInterna } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { traerTodo } from '@/lib/traer-todo';
import { et } from '@/lib/format';
import { consultaVentas, filasCsvVentas } from '@/lib/consultas/ventas';
import { consultaMovimientos, csvMovimiento, filtrarMovimientosPorTexto } from '@/lib/consultas/bodega';
import { consultaCuentasCrm, consultaOportunidades, csvCuentaCrm, csvOportunidad } from '@/lib/consultas/crm';
import { consultaCheques, consultaPagosEmitidos, consultaPendientes, csvCheque, csvPagoEmitido, csvPendiente } from '@/lib/consultas/administracion';

// Exportaciones completas: la pantalla muestra los últimos N registros, pero el archivo trae todos los
// que cumplen los filtros, leídos en tandas de 1000. Lee con la sesión del usuario: cada uno exporta
// solo lo que la RLS le deja ver. Los filtros llegan del navegador: se usan solo como valores de
// consulta (eq/gte/lte/in), nunca armando texto de SQL.

type Filtros = Record<string, string | undefined>;
export type ResultadoExportacion = { ok: true; filas: Record<string, unknown>[] } | { ok: false; error: string };

const texto = (v: unknown) => (typeof v === 'string' && v.length <= 100 ? v : undefined);
const fechaValida = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/* eslint-disable @typescript-eslint/no-explicit-any */
const EXPORTACIONES: Record<string, (f: Filtros) => Promise<Record<string, unknown>[]>> = {
  async ventas(f) {
    const { supabase, interno, user } = await sesion();
    const c = interno ? await cartera(supabase, texto(f.v), user.id) : null;
    const filtro = { d: texto(f.d), desde: fechaValida(f.desde), hasta: fechaValida(f.hasta), ids: c?.ids ?? null };
    return filasCsvVentas(await traerTodo<any>(() => consultaVentas(supabase, filtro)));
  },
  async cheques(f) {
    const { supabase } = await sesionInterna();
    return (await traerTodo<any>(() => consultaCheques(supabase, texto(f.v) ?? 'cartera'))).map(csvCheque);
  },
  async pendientes(f) {
    const { supabase } = await sesionInterna();
    return (await traerTodo<any>(() => consultaPendientes(supabase, f.todos === '1'))).map(csvPendiente);
  },
  async oportunidades(f) {
    const { supabase, user } = await sesionInterna();
    const r = texto(f.r);
    const responsable = r === 'todos' ? null : r ?? user.id;
    return (await traerTodo<any>(() => consultaOportunidades(supabase, { responsable, tipo: texto(f.tipo) }))).map(csvOportunidad);
  },
  async 'cuentas-crm'(f) {
    const { supabase } = await sesionInterna();
    const filtro = { tipo: texto(f.tipo), r: texto(f.r), inactivas: texto(f.inactivas), q: texto(f.q) };
    return (await traerTodo<any>(() => consultaCuentasCrm(supabase, filtro))).map(csvCuentaCrm);
  },
  async 'movimientos-vino'(f) {
    const { supabase } = await sesionBodega();
    const filtro = { estado: texto(f.estado), tipo: texto(f.tipo), n: texto(f.n), q: texto(f.q), desde: fechaValida(f.desde), hasta: fechaValida(f.hasta) };
    return filtrarMovimientosPorTexto(await traerTodo<any>(() => consultaMovimientos(supabase, filtro)), filtro).map(csvMovimiento);
  },
  async 'liquidaciones-uva'() {
    const { supabase, interno } = await sesionBodega();
    if (!interno) return []; // el enólogo y el operario no ven plata
    const liqs = await traerTodo<any>(() => supabase.from('v_liquidaciones_uva').select('*').order('numero', { ascending: false }).order('id'));
    return liqs.map((l) => ({ Numero: l.numero, Fecha: l.fecha, Tipo: et(l.tipo), Productor: l.productor, Cantidad: l.cantidad, Unidad: l.unidad, Precio: l.precio, Importe: l.importe, Vino_L: l.vino_litros ?? '', Vino_importe: l.vino_importe ?? '', Estado: l.anulada ? 'Anulada' : 'Vigente' }));
  },
  async 'pagos-emitidos'() {
    const { supabase } = await sesionInterna();
    return (await traerTodo<any>(() => consultaPagosEmitidos(supabase))).map(csvPagoEmitido);
  },
};

export async function exportarCompleto(clave: string, filtros: Filtros): Promise<ResultadoExportacion> {
  const armar = Object.hasOwn(EXPORTACIONES, clave) ? EXPORTACIONES[clave] : null;
  if (!armar) return { ok: false, error: 'Exportación desconocida.' };
  try {
    return { ok: true, filas: await armar(filtros ?? {}) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'No se pudo exportar.' };
  }
}
