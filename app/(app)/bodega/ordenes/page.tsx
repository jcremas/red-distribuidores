import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, PRIORIDADES, TIPOS_ORDEN } from '@/lib/format';
import { Aviso, Badge, Campo, Card, PageHeader, Tabla, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { avanzarOrden, guardarOrden } from '../acciones';

type Sp = { ok?: string; error?: string; ver?: string; editar?: string; nueva?: string };
const VISTAS = [
  ['abiertas', 'Abiertas'],
  ['mias', 'Mías'],
  ['hechas', 'Hechas'],
  ['todas', 'Todas'],
] as const;

export default async function Ordenes({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, perfil, enologo, operaBodega } = await sesionBodega();
  const ver = VISTAS.some(([v]) => v === sp.ver) ? sp.ver! : 'abiertas';
  let q = supabase.from('v_ordenes_trabajo').select('*');
  if (ver === 'abiertas') q = q.in('estado', ['pendiente', 'en_curso']);
  if (ver === 'mias') q = q.eq('asignado_a', perfil.id).in('estado', ['pendiente', 'en_curso']);
  if (ver === 'hechas') q = q.in('estado', ['hecha', 'cancelada']);
  const [{ data: ords }, { data: personal }, { data: vasijas }, { data: lotes }, { data: editar }] = await Promise.all([
    q.order('estado', { ascending: false }).order('fecha_programada', { ascending: true, nullsFirst: false }).order('numero', { ascending: false }).limit(200),
    enologo ? supabase.rpc('personal_bodega') : Promise.resolve({ data: [] as { id: string; nombre: string; rol: string }[] }),
    enologo ? supabase.from('v_vasijas').select('id,codigo,lote_codigo').eq('activo', true).order('codigo') : Promise.resolve({ data: [] as { id: string; codigo: string; lote_codigo: string | null }[] }),
    enologo ? supabase.from('v_lotes').select('id,codigo,nombre').gt('litros', 0).order('codigo') : Promise.resolve({ data: [] as { id: string; codigo: string; nombre: string | null }[] }),
    enologo && sp.editar ? supabase.from('v_ordenes_trabajo').select('*').eq('id', sp.editar).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const prio = (p: string) => (p === 'alta' ? 0 : p === 'normal' ? 1 : 2);
  const filas = [...(ords ?? [])].sort((a, b) =>
    ver === 'hechas' ? 0 : Number(b.vencida) - Number(a.vencida) || prio(a.prioridad) - prio(b.prioridad),
  );
  const ruta = `/bodega/ordenes${ver !== 'abiertas' ? `?ver=${ver}` : ''}`;
  const e = editar as (typeof filas)[number] | null;
  const vasSel = new Set<string>((e?.vasijas_ids as string[] | undefined) ?? []);

  return (
    <>
      <PageHeader titulo="Órdenes de trabajo" sub="Las tareas de la bodega: quién hace qué y para cuándo. A quien se le asigna le llega un aviso por email." />
      <Aviso sp={sp} />

      {enologo && (
        <details className="mb-6 rounded-xl border border-neutral-200 bg-white p-4" open={!!e || sp.nueva === '1'}>
          <summary className="cursor-pointer font-medium">{e ? `Editar la orden Nº ${e.numero}` : 'Nueva orden de trabajo'}</summary>
          <form action={guardarOrden} className="mt-4 grid gap-3 md:grid-cols-4">
            {e && <input type="hidden" name="id" value={e.id} />}
            <Campo label="Qué hay que hacer" className="md:col-span-2"><input name="titulo" required defaultValue={e?.titulo ?? ''} className="input w-full" placeholder="Trasegar T-12 a T-15, rellenar grupo…" /></Campo>
            <Campo label="Tipo">
              <select name="tipo" defaultValue={e?.tipo ?? 'otro'} className="input w-full">{TIPOS_ORDEN.map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
            </Campo>
            <Campo label="Prioridad">
              <select name="prioridad" defaultValue={e?.prioridad ?? 'normal'} className="input w-full">{PRIORIDADES.map((p) => <option key={p} value={p}>{et(p)}</option>)}</select>
            </Campo>
            <Campo label="Para el día"><input type="date" name="fecha_programada" defaultValue={e?.fecha_programada ?? hoy()} className="input w-full" /></Campo>
            <Campo label="Asignada a">
              <select name="asignado_a" defaultValue={e?.asignado_a ?? ''} className="input w-full">
                <option value="">— Sin asignar (la toma quien la empiece) —</option>
                {((personal ?? []) as { id: string; nombre: string; rol: string }[]).map((p) => <option key={p.id} value={p.id}>{p.nombre} · {et(p.rol)}</option>)}
              </select>
            </Campo>
            <Campo label="Lote">
              <select name="lote_id" defaultValue={e?.lote_id ?? ''} className="input w-full">
                <option value="">—</option>
                {(lotes ?? []).map((l) => <option key={l.id} value={l.id}>{l.codigo}{l.nombre ? ` · ${l.nombre}` : ''}</option>)}
              </select>
            </Campo>
            <Campo label="Vasijas" ayuda="Ctrl/⌘ + clic para elegir varias">
              <select name="vasijas" multiple defaultValue={[...vasSel]} className="input h-24 w-full">
                {(vasijas ?? []).map((v) => <option key={v.id} value={v.id}>{v.codigo}{v.lote_codigo ? ` · ${v.lote_codigo}` : ''}</option>)}
              </select>
            </Campo>
            <Campo label="Detalle" className="md:col-span-3"><textarea name="descripcion" rows={2} defaultValue={e?.descripcion ?? ''} className="input w-full" /></Campo>
            <div className="flex items-end gap-2">
              <Enviar>{e ? 'Guardar cambios' : 'Crear orden'}</Enviar>
              {e && <Link href="/bodega/ordenes" className="btn-sec">Cancelar</Link>}
            </div>
          </form>
        </details>
      )}

      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        {VISTAS.map(([v, t]) => (
          <Link key={v} href={`/bodega/ordenes${v === 'abiertas' ? '' : `?ver=${v}`}`} className={`rounded-full border px-3 py-1 ${ver === v ? 'border-vino bg-vino text-white' : 'border-neutral-300 bg-white'}`}>{t}</Link>
        ))}
      </div>

      <Card>
        {!filas.length ? (
          <Vacio>{ver === 'mias' ? 'No tenés tareas pendientes.' : 'No hay órdenes.'}</Vacio>
        ) : (
          <Tabla>
            <thead><tr><th>Nº</th><th>Tarea</th><th>Para</th><th>Asignada</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {filas.map((o) => {
                const abierta = o.estado === 'pendiente' || o.estado === 'en_curso';
                const mia = !o.asignado_a || o.asignado_a === perfil.id;
                return (
                  <tr key={o.id} className={o.estado === 'cancelada' ? 'text-neutral-400' : ''}>
                    <td className="align-top">{o.numero}</td>
                    <td className="align-top">
                      <div className="font-medium">{o.titulo} {o.prioridad === 'alta' && <Badge tono="rojo">Alta</Badge>}</div>
                      <div className="text-xs text-neutral-500">
                        {et(o.tipo)}{o.vasijas ? ` · ${o.vasijas}` : ''}{o.lote_codigo ? ' · ' : ''}
                        {o.lote_id && <Link href={`/bodega/lotes/${o.lote_id}`} className="link">{o.lote_codigo}</Link>}
                      </div>
                      {o.descripcion && <div className="mt-1 whitespace-pre-line text-sm text-neutral-600">{o.descripcion}</div>}
                      {o.nota_cierre && <div className="mt-1 text-sm text-neutral-600">↳ {o.nota_cierre}{o.hecha_por_nombre ? ` (${o.hecha_por_nombre}, ${fecha(o.hecha_en)})` : ''}</div>}
                      {o.movimiento_numero && <div className="text-xs"><Link href={`/bodega/movimientos?n=${o.movimiento_numero}`} className="link">Movimiento Nº {o.movimiento_numero}</Link></div>}
                    </td>
                    <td className="align-top whitespace-nowrap">{o.fecha_programada ? fecha(o.fecha_programada) : '—'} {o.vencida && <Badge tono="rojo">Vencida</Badge>}</td>
                    <td className="align-top">{o.asignado_nombre ?? <span className="text-neutral-400">Sin asignar</span>}</td>
                    <td className="align-top"><Badge estado={o.estado}>{et(o.estado)}</Badge></td>
                    <td className="align-top">
                      <div className="flex flex-col gap-2">
                        {abierta && operaBodega && (enologo || mia) && (
                          <>
                            {o.estado === 'pendiente' && (
                              <form action={avanzarOrden}>
                                <input type="hidden" name="id" value={o.id} /><input type="hidden" name="estado" value="en_curso" /><input type="hidden" name="volver" value={ruta} />
                                <Enviar variante="secundario">Empezar</Enviar>
                              </form>
                            )}
                            <form action={avanzarOrden} className="flex flex-wrap items-end gap-2">
                              <input type="hidden" name="id" value={o.id} /><input type="hidden" name="estado" value="hecha" /><input type="hidden" name="volver" value={ruta} />
                              <input name="nota" placeholder="Cómo quedó" className="input w-40" aria-label="Nota de cierre" />
                              <input name="movimiento" type="number" min="1" placeholder="Mov. Nº" className="input w-24" aria-label="Número de movimiento" />
                              <Enviar>Hecha</Enviar>
                            </form>
                            {o.tipo === 'relleno' && <Link href="/bodega/barricas" className="link text-sm">Registrar el relleno →</Link>}
                            {['trasiego', 'tratamiento'].includes(o.tipo) && <Link href={`/bodega/movimientos/nuevo?tipo=${o.tipo}`} className="link text-sm">Registrar el movimiento →</Link>}
                            <Link href={`/compras/solicitudes?nuevo=1&ot=${o.id}`} className="link text-sm">Pedir insumos a compras →</Link>
                          </>
                        )}
                        {enologo && abierta && (
                          <div className="flex flex-wrap gap-2">
                            <Link href={`/bodega/ordenes?editar=${o.id}`} className="link text-sm">Editar</Link>
                            <form action={avanzarOrden} className="flex gap-2">
                              <input type="hidden" name="id" value={o.id} /><input type="hidden" name="estado" value="cancelada" /><input type="hidden" name="volver" value={ruta} />
                              <input name="nota" required placeholder="Motivo" className="input w-28" aria-label="Motivo de la cancelación" />
                              <Enviar variante="peligro">Cancelar</Enviar>
                            </form>
                          </div>
                        )}
                        {enologo && !abierta && (
                          <form action={avanzarOrden}>
                            <input type="hidden" name="id" value={o.id} /><input type="hidden" name="estado" value="pendiente" /><input type="hidden" name="volver" value={ruta} />
                            <Enviar variante="secundario">Reabrir</Enviar>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
