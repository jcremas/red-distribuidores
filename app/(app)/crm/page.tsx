import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { consultaOportunidades } from '@/lib/consultas/crm';
import { sesionInterna } from '@/lib/auth';
import { TIPOS_CUENTA, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { guardarOportunidad } from '../acciones';
import { TareaFila, responsablesInternos } from './componentes';
import { TableroCrm } from './tablero';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Crm({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; r?: string; tipo?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, user, admin } = await sesionInterna();
  const responsable = sp.r === 'todos' ? null : sp.r ?? user.id;

  // Embudo y tareas completos: los montos y los conteos de vencidas se calculan sobre esto
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const qOpo = traerTodo<any>(() => consultaOportunidades(supabase, { responsable, tipo: sp.tipo })).then((data) => ({ data }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const qTar = traerTodo<any>(() => {
    const q = supabase.from('v_crm_tareas').select('*').order('fecha').order('id');
    return responsable ? q.eq('responsable_id', responsable) : q;
  }).then((data) => ({ data }));
  const [{ data: etapas }, { data: opos }, { data: tareas }, { data: cuentas }, responsables] = await Promise.all([
    supabase.from('crm_etapas').select('*').order('orden'),
    qOpo,
    qTar,
    supabase.from('crm_cuentas').select('id,nombre').eq('activo', true).order('nombre'),
    responsablesInternos(supabase),
  ]);
  const abiertas = (opos ?? []).filter((o) => o.estado === 'abierta');
  const cerradas = (opos ?? []).filter((o) => o.estado !== 'abierta');
  const columnas = (etapas ?? []).filter((e) => e.tipo === 'abierta' && e.activa);
  const hoyStr = hoy();
  const vencidas = (tareas ?? []).filter((t) => t.fecha < hoyStr);
  const deHoy = (tareas ?? []).filter((t) => t.fecha === hoyStr);
  const proximas = (tareas ?? []).filter((t) => t.fecha > hoyStr).slice(0, 15);
  const suma = (xs: { monto_estimado?: number | null; monto_ponderado?: number | null }[], k: 'monto_estimado' | 'monto_ponderado') => xs.reduce((s, o) => s + Number(o[k] ?? 0), 0);
  const ganadas = cerradas.filter((o) => o.estado === 'ganada');
  const perdidas = cerradas.filter((o) => o.estado === 'perdida');
  const filtro = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ r: sp.r, tipo: sp.tipo, ...extra })) if (v) u.set(k, v);
    return `?${u}`;
  };

  return (
    <>
      <Encabezado sobre="Red · Ventas"
        titulo="CRM"
        bajada="Oportunidades, contactos y seguimiento comercial"
        acciones={<>
          <Link href="/crm/cuentas" className="btn-sec">Cuentas y contactos</Link>
          <Link href="/crm/graficos" className="btn-sec">Gráficos</Link>
          {admin && <Link href="/crm/etapas" className="btn-sec">Etapas</Link>}
          <ExportarCSV nombre="oportunidades" exportar={{ clave: 'oportunidades', filtros: { r: sp.r, tipo: sp.tipo } }} />
        </>}
      />
      <Aviso sp={sp} />

      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs text-muted-foreground">Responsable:</span>
        <Link href={filtro({ r: undefined })} className={!sp.r ? 'btn !py-1' : 'btn-sec !py-1'}>Mías</Link>
        <Link href={filtro({ r: 'todos' })} className={sp.r === 'todos' ? 'btn !py-1' : 'btn-sec !py-1'}>Todo el equipo</Link>
        {responsables.filter((r) => r.id !== user.id).map((r) => (
          <Link key={r.id} href={filtro({ r: r.id })} className={sp.r === r.id ? 'btn !py-1' : 'btn-sec !py-1'}>{r.nombre}</Link>
        ))}
        <span className="ml-4 text-xs text-muted-foreground">Tipo:</span>
        <Link href={filtro({ tipo: undefined })} className={!sp.tipo ? 'font-semibold' : 'link text-xs'}>Todos</Link>
        {TIPOS_CUENTA.map((t) => <Link key={t} href={filtro({ tipo: t })} className={sp.tipo === t ? 'text-xs font-semibold' : 'link text-xs'}>{et(t)}</Link>)}
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi etiqueta="Oportunidades abiertas" valor={abiertas.length} detalle={pesos(suma(abiertas, 'monto_estimado'))} />
        <Kpi etiqueta="Pronóstico ponderado" valor={pesos(suma(abiertas, 'monto_ponderado'))} detalle="Monto × probabilidad de la etapa" />
        <Kpi etiqueta="Ganadas (30 días)" valor={ganadas.length} detalle={`${pesos(suma(ganadas, 'monto_estimado'))} · ${perdidas.length} perdidas`} tono="ok" />
        <Kpi etiqueta="Tareas vencidas" valor={vencidas.length} detalle={`${deHoy.length} para hoy`} tono={vencidas.length ? 'peligro' : 'neutro'} />
      </div>

      <TableroCrm
        columnas={columnas.map((e) => ({ id: e.id, nombre: e.nombre, tipo: e.tipo, probabilidad: e.probabilidad }))}
        cerradas={(etapas ?? []).filter((e) => e.tipo !== 'abierta' && e.activa).map((e) => ({ id: e.id, nombre: e.nombre, tipo: e.tipo, probabilidad: e.probabilidad }))}
        items={abiertas.map((o) => ({ id: o.id, titulo: o.titulo, cuenta: o.cuenta, etapa_id: o.etapa_id, monto: o.monto_estimado, ponderado: o.monto_ponderado, cierre: o.fecha_cierre_estimada, responsable: o.responsable, dias: o.dias_en_etapa, tarea: o.proxima_tarea }))}
        volver={`/crm${filtro({})}`}
        hoy={hoyStr}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel titulo={`Tareas${responsable ? '' : ' del equipo'}`}>
          {vencidas.length + deHoy.length + proximas.length ? (
            <>
              {!!vencidas.length && <><h3 className="mt-1 text-xs font-semibold uppercase text-destructive">Vencidas</h3><ul className="divide-y divide-border">{vencidas.map((t) => <TareaFila key={t.id} t={t} volver={`/crm${filtro({})}`} />)}</ul></>}
              {!!deHoy.length && <><h3 className="mt-3 text-xs font-semibold uppercase text-muted-foreground">Hoy</h3><ul className="divide-y divide-border">{deHoy.map((t) => <TareaFila key={t.id} t={t} volver={`/crm${filtro({})}`} />)}</ul></>}
              {!!proximas.length && <><h3 className="mt-3 text-xs font-semibold uppercase text-muted-foreground">Próximas</h3><ul className="divide-y divide-border">{proximas.map((t) => <TareaFila key={t.id} t={t} volver={`/crm${filtro({})}`} />)}</ul></>}
            </>
          ) : <Vacio>No hay tareas pendientes.</Vacio>}
        </Panel>
        <Panel titulo="Nueva oportunidad">
          <form action={guardarOportunidad} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="volver" value="/crm" />
            <Campo etiqueta="Cuenta *" ayuda="¿No está? Creala en Cuentas y contactos" className="sm:col-span-2">
              <select name="cuenta_id" required className="input w-full">
                <option value="">Elegí…</option>
                {cuentas?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Título *" className="sm:col-span-2"><input name="titulo" required className="input w-full" placeholder="Carta de vinos 2027, alta como distribuidor zona Cuyo…" /></Campo>
            <Campo etiqueta="Etapa">
              <select name="etapa_id" className="input w-full">{columnas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
            </Campo>
            <Campo etiqueta="Monto estimado"><input name="monto_estimado" type="number" min={0} step="0.01" className="input w-full" /></Campo>
            <Campo etiqueta="Cierre estimado"><input name="fecha_cierre_estimada" type="date" className="input w-full" /></Campo>
            <Campo etiqueta="Responsable">
              <select name="responsable_id" defaultValue={user.id} className="input w-full">{responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select>
            </Campo>
            <div><Enviar>Crear oportunidad</Enviar></div>
          </form>
        </Panel>
      </div>

      {!!cerradas.length && (
        <Panel titulo="Cerradas en los últimos 30 días" className="mt-6">
          <TablaApilada>
            <thead><tr><th>Cerrada</th><th>Cuenta</th><th>Oportunidad</th><th>Resultado</th><th className="num">Monto</th><th>Motivo de pérdida</th><th>Responsable</th></tr></thead>
            <tbody>
              {cerradas.map((o) => (
                <tr key={o.id}>
                  <td>{fecha(o.cerrada_en)}</td>
                  <td>{o.cuenta}</td>
                  <td><Link href={`/crm/oportunidades/${o.id}`} className="link">{o.titulo}</Link></td>
                  <td><Insignia tono={tonoEstado(o.estado)}>{o.etapa}</Insignia></td>
                  <td className="num">{pesos(o.monto_estimado)}</td>
                  <td className="max-w-xs truncate text-xs">{o.motivo_perdida}</td>
                  <td>{o.responsable}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        </Panel>
      )}
    </>
  );
}
