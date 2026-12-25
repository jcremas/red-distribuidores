import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { CalendarClock, Columns3, List, Plus } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, PRIORIDADES, TIPOS_ORDEN } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { EnviarSvi } from '@/components/svi/enviar';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import type { Tono } from '@/components/svi/tonos';
import { CAMPO, Campo, Dato, Hoja, PieRegistrar } from '@/components/svi/hoja';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { limpiarBusqueda, orIlike } from '@/lib/busqueda';
import { avanzarOrden, guardarOrden } from '../acciones';

// Órdenes de trabajo (estilo Administración): tablero por estado (Pendientes / En curso) o lista,
// chips con conteo (Abiertas, Mías, Vencidas, Hechas, Todas), ficha lateral ?ver= con todas las acciones
// y alta/edición en panel (?nueva=1 / ?editar=id). Las acciones son las mismas de siempre.
type Sp = { ok?: string; error?: string; ver?: string; editar?: string; nueva?: string; f?: string; q?: string; vista?: string; pagina?: string };
type O = {
  id: string; numero: number; titulo: string; tipo: string; prioridad: string; estado: string; descripcion: string | null;
  fecha_programada: string | null; vencida: boolean; asignado_a: string | null; asignado_nombre: string | null;
  lote_id: string | null; lote_codigo: string | null; vasijas: string | null; vasijas_ids: string[] | null;
  nota_cierre: string | null; hecha_por_nombre: string | null; hecha_en: string | null; movimiento_numero: number | null;
};
const ABIERTA = (o: O) => o.estado === 'pendiente' || o.estado === 'en_curso';
const VISTAS: { id: string; texto: string; f: (o: O, uid: string) => boolean }[] = [
  { id: 'abiertas', texto: 'Abiertas', f: ABIERTA },
  { id: 'mias', texto: 'Mías', f: (o, uid) => ABIERTA(o) && o.asignado_a === uid },
  { id: 'vencidas', texto: 'Vencidas', f: (o) => ABIERTA(o) && o.vencida },
  { id: 'hechas', texto: 'Hechas o canceladas', f: (o) => !ABIERTA(o) },
  { id: 'todas', texto: 'Todas', f: () => true },
];
const TONO_ESTADO: Record<string, Tono> = { pendiente: 'alerta', en_curso: 'info', hecha: 'ok', cancelada: 'neutro' };
const prio = (p: string) => (p === 'alta' ? 0 : p === 'normal' ? 1 : 2);
const AREA = 'w-full rounded-lg border border-border bg-card px-3 py-2 text-[15px] text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15';

const Estado = ({ o }: { o: O }) => <Insignia tono={TONO_ESTADO[o.estado] ?? 'neutro'} punto>{et(o.estado)}</Insignia>;
const Marcas = ({ o }: { o: O }) => (
  <>
    {o.prioridad === 'alta' && <Insignia tono="peligro">Alta</Insignia>}
    {o.vencida && ABIERTA(o) && <Insignia tono="peligro">Vencida</Insignia>}
  </>
);

export default async function Ordenes({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, perfil, enologo, operaBodega } = await sesionBodega();
  // Las abiertas se leen todas (tablero y conteos); las hechas o canceladas, de a 50 en la base.
  const vista = VISTAS.find((v) => v.id === sp.f) ?? VISTAS[0];
  const historial = vista.id === 'hechas' || vista.id === 'todas';
  const pagina = numeroPagina(sp.pagina);
  const busca = limpiarBusqueda(sp.q);
  const nro = /^\d+$/.test(busca) ? Number(busca) : null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const buscar = (q: any) => (nro != null ? q.eq('numero', nro) : busca ? q.or(orIlike(['titulo', 'vasijas', 'lote_codigo', 'asignado_nombre'], busca)) : q);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cerradas = (q: any, todas: boolean) => (todas ? q : q.not('estado', 'in', '(pendiente,en_curso)'));
  const [abiertas, pag, nHechas, nTodas, { data: personal }, { data: vasijas }, { data: lotes }] = await Promise.all([
    traerTodo<O>(() => supabase.from('v_ordenes_trabajo').select('*').in('estado', ['pendiente', 'en_curso']).order('fecha_programada', { ascending: true, nullsFirst: false }).order('numero', { ascending: false }).order('id')),
    historial
      ? buscar(cerradas(supabase.from('v_ordenes_trabajo').select('*', { count: 'exact' }), vista.id === 'todas')).order('numero', { ascending: false }).order('id').range(...rangoPagina(pagina))
      : Promise.resolve({ data: [], count: 0 }),
    buscar(cerradas(supabase.from('v_ordenes_trabajo').select('id', { count: 'exact', head: true }), false)),
    buscar(supabase.from('v_ordenes_trabajo').select('id', { count: 'exact', head: true })),
    enologo ? supabase.rpc('personal_bodega') : Promise.resolve({ data: [] as { id: string; nombre: string; rol: string }[] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    enologo ? traerTodo<any>(() => supabase.from('v_vasijas').select('id,codigo,lote_codigo').eq('activo', true).order('codigo').order('id')).then((data) => ({ data })) : Promise.resolve({ data: [] as { id: string; codigo: string; lote_codigo: string | null }[] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    enologo ? traerTodo<any>(() => supabase.from('v_lotes').select('id,codigo,nombre').gt('litros', 0).order('codigo').order('id')).then((data) => ({ data })) : Promise.resolve({ data: [] as { id: string; codigo: string; nombre: string | null }[] }),
  ]);
  const deLaPagina = ((pag.data ?? []) as O[]);
  const totalHistorial = (pag.count ?? 0) as number;
  const texto = (sp.q ?? '').trim().toLowerCase();
  const buscadas = abiertas.filter((o) => !texto || String(o.numero) === texto || [o.titulo, o.vasijas, o.lote_codigo, o.asignado_nombre, et(o.tipo)].some((x) => x?.toLowerCase().includes(texto)));
  const filas = historial ? deLaPagina : buscadas.filter((o) => vista.f(o, perfil.id)).sort((a, b) =>
    Number(b.vencida) - Number(a.vencida) || prio(a.prioridad) - prio(b.prioridad));
  const conteo = (id: string) => (id === 'hechas' ? nHechas.count ?? 0 : id === 'todas' ? nTodas.count ?? 0 : buscadas.filter((o) => VISTAS.find((v) => v.id === id)!.f(o, perfil.id)).length) as number;
  // La ficha o la edición pueden ser de una orden que no está en esta página
  const buscarUna = async (id?: string) => {
    if (!id) return undefined;
    const ya = [...abiertas, ...deLaPagina].find((o) => o.id === id);
    if (ya) return ya;
    const { data } = await supabase.from('v_ordenes_trabajo').select('*').eq('id', id).maybeSingle();
    return (data ?? undefined) as O | undefined;
  };
  const conTablero = !['hechas', 'todas'].includes(vista.id);
  const tablero = conTablero && sp.vista !== 'lista';
  const base = { f: sp.f, q: sp.q, vista: sp.vista, ver: sp.ver, pagina: sp.pagina };
  const url = armarUrl('/bodega/ordenes', base);
  const lista = url({ ver: undefined, nueva: undefined, editar: undefined });
  const sel = await buscarUna(sp.ver);
  const editar = enologo && sp.editar ? (await buscarUna(sp.editar)) ?? null : null;
  const vencidas = abiertas.filter((o) => o.vencida).length;
  const boton = (activo: boolean) => `inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-3 text-sm ${activo ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-accent'}`;

  const tarjeta = (o: O) => (
    <li key={o.id}>
      <FilaTarjeta href={url({ ver: o.id })} activa={sel?.id === o.id}
        titulo={<><span className="font-normal text-muted-foreground">Nº {o.numero} · </span>{o.titulo}</>}
        detalle={[et(o.tipo), o.vasijas, o.lote_codigo, o.asignado_nombre ?? 'Sin asignar'].filter(Boolean).join(' · ')}
        estado={<><Estado o={o} /><Marcas o={o} /></>}
        cifra={o.fecha_programada ? fecha(o.fecha_programada) : '—'} subcifra={o.fecha_programada ? 'para el día' : undefined} />
    </li>
  );

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega" titulo="Órdenes de trabajo"
        bajada="Las tareas de la bodega: quién hace qué y para cuándo. A quien se le asigna le llega un aviso por email."
        acciones={enologo ? <Link href={url({ nueva: '1', ver: undefined })} scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Nueva orden</Link> : undefined} />
      <Aviso sp={sp} />
      <BarraLista ruta="/bodega/ordenes" params={base} q={sp.q} placeholder="Buscá por número, tarea, vasija, lote o persona…"
        total={<>{historial ? totalHistorial : filas.length} {(historial ? totalHistorial : filas.length) === 1 ? 'orden' : 'órdenes'}{vencidas > 0 && <> · <span className="text-destructive">{vencidas} vencidas</span></>}</>}
        acciones={conTablero ? (
          <div className="flex rounded-lg border border-border bg-card p-0.5" role="group" aria-label="Cómo mostrar">
            <Link href={url({ vista: undefined, ver: undefined })} scroll={false} aria-current={tablero ? 'true' : undefined} className={boton(tablero)}><Columns3 className="h-4 w-4" aria-hidden />Tablero</Link>
            <Link href={url({ vista: 'lista', ver: undefined })} scroll={false} aria-current={!tablero ? 'true' : undefined} className={boton(!tablero)}><List className="h-4 w-4" aria-hidden />Lista</Link>
          </div>
        ) : undefined}
        chips={VISTAS.map((v) => (
          <Chip key={v.id} href={url({ f: v.id === 'abiertas' || vista.id === v.id ? undefined : v.id, ver: undefined, pagina: undefined })} activo={vista.id === v.id && v.id !== 'abiertas'}>
            {v.texto} <span className="tabular-nums opacity-70">{conteo(v.id)}</span>
          </Chip>
        ))} />

      {!filas.length ? (
        <section className="card-soft p-5"><Vacio titulo={vista.id === 'mias' ? 'No tenés tareas pendientes' : 'No hay órdenes'} texto={texto ? 'Probá con otra búsqueda.' : undefined} /></section>
      ) : tablero ? (
        <div className="grid gap-4 md:grid-cols-2">
          {(['pendiente', 'en_curso'] as const).map((e) => {
            const col = filas.filter((o) => o.estado === e);
            return (
              <section key={e} className="card-soft overflow-hidden" aria-label={et(e)}>
                <header className="flex items-center justify-between border-b border-border px-4 py-3">
                  <h2 className="text-sm font-semibold text-foreground">{e === 'pendiente' ? 'Pendientes' : 'En curso'}</h2>
                  <span className="text-xs tabular-nums text-muted-foreground">{col.length}</span>
                </header>
                {col.length ? <ul className="divide-y divide-border">{col.map(tarjeta)}</ul> : <p className="px-4 py-6 text-sm text-muted-foreground">Nada {e === 'pendiente' ? 'pendiente' : 'en curso'}.</p>}
              </section>
            );
          })}
        </div>
      ) : (
        <ListaAdaptable
          tabla={
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                <tr className="border-b border-border"><th className="px-4 py-3">Nº</th><th className="px-4 py-3">Tarea</th><th className="px-4 py-3">Para el día</th><th className="px-4 py-3">Asignada</th><th className="px-4 py-3">Estado</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filas.map((o) => (
                  <tr key={o.id} className={`hover:bg-accent/40 ${sel?.id === o.id ? 'bg-primary/5' : ''} ${o.estado === 'cancelada' ? 'text-muted-foreground' : ''}`}>
                    <td className="px-4 py-3 tabular-nums">{o.numero}</td>
                    <td className="px-4 py-3">
                      <Link href={url({ ver: o.id })} scroll={false} className="font-medium text-primary hover:underline">{o.titulo}</Link>
                      <div className="text-xs text-muted-foreground">{[et(o.tipo), o.vasijas, o.lote_codigo].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">{o.fecha_programada ? fecha(o.fecha_programada) : '—'}</td>
                    <td className="px-4 py-3">{o.asignado_nombre ?? <span className="text-muted-foreground">Sin asignar</span>}</td>
                    <td className="px-4 py-3"><div className="flex flex-wrap gap-1"><Estado o={o} /><Marcas o={o} /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={filas.map(tarjeta)} />
      )}
      {historial && <Paginador total={totalHistorial} pagina={pagina} porPagina={POR_PAGINA} href={(n) => url({ pagina: n > 1 ? String(n) : undefined, ver: undefined })} />}

      {sel && <FichaOrden o={sel} volver={url({})} cerrar={lista} uid={perfil.id} enologo={enologo} operaBodega={operaBodega} />}

      {enologo && (sp.nueva === '1' || editar) && (
        <Hoja cerrar={lista} sobre="Órdenes de trabajo" titulo={editar ? `Editar la orden Nº ${editar.numero}` : 'Nueva orden de trabajo'} ancho="lg"
          bajada={editar ? undefined : 'A quien se la asignes le llega un aviso por email.'}
          pie={<PieRegistrar cerrar={lista} form="form-orden" guardar={editar ? 'Guardar cambios' : 'Crear orden'} />}>
          <form id="form-orden" action={guardarOrden} className="space-y-4">
            {editar && <input type="hidden" name="id" value={editar.id} />}
            <Campo etiqueta="Qué hay que hacer"><input name="titulo" required defaultValue={editar?.titulo ?? ''} className={CAMPO} placeholder="Trasegar T-12 a T-15, rellenar grupo…" /></Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Tipo"><select name="tipo" defaultValue={editar?.tipo ?? 'otro'} className={CAMPO}>{TIPOS_ORDEN.map((t) => <option key={t} value={t}>{et(t)}</option>)}</select></Campo>
              <Campo etiqueta="Prioridad"><select name="prioridad" defaultValue={editar?.prioridad ?? 'normal'} className={CAMPO}>{PRIORIDADES.map((p) => <option key={p} value={p}>{et(p)}</option>)}</select></Campo>
            </div>
            <Campo etiqueta="Para el día"><input type="date" name="fecha_programada" defaultValue={editar?.fecha_programada ?? hoy()} className={CAMPO} /></Campo>
            <Campo etiqueta="Asignada a">
              <select name="asignado_a" defaultValue={editar?.asignado_a ?? ''} className={CAMPO}>
                <option value="">— Sin asignar (la toma quien la empiece) —</option>
                {((personal ?? []) as { id: string; nombre: string; rol: string }[]).map((p) => <option key={p.id} value={p.id}>{p.nombre} · {et(p.rol)}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Lote">
              <select name="lote_id" defaultValue={editar?.lote_id ?? ''} className={CAMPO}>
                <option value="">—</option>
                {(lotes ?? []).map((l) => <option key={l.id} value={l.id}>{l.codigo}{l.nombre ? ` · ${l.nombre}` : ''}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Vasijas" ayuda="En PC: Ctrl/⌘ + clic para elegir varias.">
              <select name="vasijas" multiple defaultValue={editar?.vasijas_ids ?? []} className={`${AREA} h-32`}>
                {(vasijas ?? []).map((v) => <option key={v.id} value={v.id}>{v.codigo}{v.lote_codigo ? ` · ${v.lote_codigo}` : ''}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Detalle"><textarea name="descripcion" rows={3} defaultValue={editar?.descripcion ?? ''} className={AREA} /></Campo>
          </form>
        </Hoja>
      )}
    </div>
  );
}

function FichaOrden({ o, volver, cerrar, uid, enologo, operaBodega }: { o: O; volver: string; cerrar: string; uid: string; enologo: boolean; operaBodega: boolean }) {
  const abierta = ABIERTA(o);
  const mia = !o.asignado_a || o.asignado_a === uid;
  const opera = abierta && operaBodega && (enologo || mia);
  const oculto = (estado: string) => (<><input type="hidden" name="id" value={o.id} /><input type="hidden" name="estado" value={estado} /><input type="hidden" name="volver" value={volver} /></>);
  return (
    <Hoja cerrar={cerrar} sobre={`Orden Nº ${o.numero} · ${et(o.tipo)}`} titulo={o.titulo} ancho="lg" insignias={<><Estado o={o} /><Marcas o={o} /></>}>
      <dl className="grid grid-cols-2 gap-4">
        <Dato etiqueta="Para el día"><span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />{o.fecha_programada ? fecha(o.fecha_programada) : '—'}</span></Dato>
        <Dato etiqueta="Asignada a">{o.asignado_nombre ?? 'Sin asignar'}</Dato>
        <Dato etiqueta="Prioridad">{et(o.prioridad)}</Dato>
        <Dato etiqueta="Lote">{o.lote_id ? <Link href={`/bodega/lotes/${o.lote_id}`} className="text-primary hover:underline">{o.lote_codigo}</Link> : '—'}</Dato>
        <div className="col-span-2"><Dato etiqueta="Vasijas">{o.vasijas ?? '—'}</Dato></div>
      </dl>
      {o.descripcion && <p className="whitespace-pre-line rounded-lg bg-muted/50 p-3 text-sm text-foreground">{o.descripcion}</p>}
      {o.nota_cierre && <p className="text-sm text-muted-foreground">↳ {o.nota_cierre}{o.hecha_por_nombre ? ` (${o.hecha_por_nombre}, ${fecha(o.hecha_en)})` : ''}</p>}
      {o.movimiento_numero && <Link href={`/bodega/movimientos?n=${o.movimiento_numero}`} className="text-sm text-primary hover:underline">Movimiento Nº {o.movimiento_numero}</Link>}

      {opera && (
        <section className="space-y-3 rounded-xl border border-border p-4">
          {o.estado === 'pendiente' && <form action={avanzarOrden}>{oculto('en_curso')}<EnviarSvi variante="borde">Empezar</EnviarSvi></form>}
          <form action={avanzarOrden} className="space-y-3">
            {oculto('hecha')}
            <p className="text-sm font-semibold text-foreground">Marcar como hecha</p>
            <Campo etiqueta="Cómo quedó"><input name="nota" className={CAMPO} placeholder="Opcional" /></Campo>
            <Campo etiqueta="Número de movimiento" ayuda="Si lo registraste en Movimientos, queda vinculado."><input name="movimiento" type="number" min="1" inputMode="numeric" className={CAMPO} /></Campo>
            <EnviarSvi>Hecha</EnviarSvi>
          </form>
          <div className="flex flex-col gap-1.5 text-sm">
            {o.tipo === 'relleno' && <Link href="/bodega/barricas" className="text-primary hover:underline">Registrar el relleno →</Link>}
            {['trasiego', 'tratamiento'].includes(o.tipo) && <Link href={`/bodega/movimientos/nuevo?tipo=${o.tipo}`} className="text-primary hover:underline">Registrar el movimiento →</Link>}
            <Link href={`/compras/solicitudes?nuevo=1&ot=${o.id}`} className="text-primary hover:underline">Pedir insumos a compras →</Link>
          </div>
        </section>
      )}

      {enologo && abierta && (
        <section className="space-y-3 rounded-xl border border-border p-4">
          <Link href={`/bodega/ordenes?editar=${o.id}`} scroll={false} className={BOTON.borde}>Editar la orden</Link>
          <form action={avanzarOrden} className="space-y-2">
            {oculto('cancelada')}
            <Campo etiqueta="Motivo de la cancelación"><input name="nota" required className={CAMPO} /></Campo>
            <button className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-destructive/40 px-3 text-sm font-medium text-destructive hover:bg-destructive/10">Cancelar la orden</button>
          </form>
        </section>
      )}
      {enologo && !abierta && <form action={avanzarOrden}>{oculto('pendiente')}<EnviarSvi variante="borde">Reabrir</EnviarSvi></form>}
    </Hoja>
  );
}
