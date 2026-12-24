import Link from 'next/link';
import { sesionInterna } from '@/lib/auth';
import { TIPOS_CUENTA, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, PageHeader, Stat, Tabla, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { guardarOportunidad } from '../acciones';
import { TareaFila, responsablesInternos } from './componentes';

export default async function Crm({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; r?: string; tipo?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, user, admin } = await sesionInterna();
  const responsable = sp.r === 'todos' ? null : sp.r ?? user.id;
  const hace30 = (() => {
    const d = new Date(hoy() + 'T12:00:00');
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  })();

  let qOpo = supabase.from('v_crm_oportunidades').select('*').or(`estado.eq.abierta,cerrada_en.gte.${hace30}`).order('updated_at', { ascending: false }).limit(500);
  let qTar = supabase.from('v_crm_tareas').select('*').order('fecha').limit(100);
  if (responsable) {
    qOpo = qOpo.eq('responsable_id', responsable);
    qTar = qTar.eq('responsable_id', responsable);
  }
  if (sp.tipo) qOpo = qOpo.eq('tipo_cuenta', sp.tipo);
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
      <PageHeader
        titulo="CRM"
        sub="Oportunidades, contactos y seguimiento comercial"
        acciones={<>
          <Link href="/crm/cuentas" className="btn-sec">Cuentas y contactos</Link>
          <Link href="/crm/graficos" className="btn-sec">Gráficos</Link>
          {admin && <Link href="/crm/etapas" className="btn-sec">Etapas</Link>}
          <ExportarCSV nombre="oportunidades" filas={(opos ?? []).map((o) => ({ Numero: o.numero, Cuenta: o.cuenta, Tipo: et(o.tipo_cuenta), Oportunidad: o.titulo, Etapa: o.etapa, Monto: o.monto_estimado ?? '', Probabilidad: o.probabilidad_efectiva, 'Cierre estimado': o.fecha_cierre_estimada ?? '', Responsable: o.responsable ?? '', 'Ultima actividad': o.ultima_actividad ?? '' }))} />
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
        <Stat label="Oportunidades abiertas" valor={abiertas.length} detalle={pesos(suma(abiertas, 'monto_estimado'))} />
        <Stat label="Pronóstico ponderado" valor={pesos(suma(abiertas, 'monto_ponderado'))} detalle="Monto × probabilidad de la etapa" />
        <Stat label="Ganadas (30 días)" valor={ganadas.length} detalle={`${pesos(suma(ganadas, 'monto_estimado'))} · ${perdidas.length} perdidas`} tono="ok" />
        <Stat label="Tareas vencidas" valor={vencidas.length} detalle={`${deHoy.length} para hoy`} tono={vencidas.length ? 'alerta' : 'neutro'} />
      </div>

      <div className="mb-6 flex gap-3 overflow-x-auto pb-2">
        {columnas.map((e) => {
          const items = abiertas.filter((o) => o.etapa_id === e.id);
          return (
            <div key={e.id} className="w-64 shrink-0 rounded-xl border border-border bg-muted p-2">
              <div className="mb-2 flex items-baseline justify-between px-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-foreground">{e.nombre}</span>
                <span className="text-xs text-muted-foreground">{items.length} · {pesos(suma(items, 'monto_estimado'))}</span>
              </div>
              <div className="space-y-2">
                {items.map((o) => {
                  const sinMovimiento = !o.proxima_tarea;
                  return (
                    <Link key={o.id} href={`/crm/oportunidades/${o.id}`} className="block rounded-lg border border-border bg-card p-2 text-sm shadow-sm transition hover:border-primary/40">
                      <div className="font-medium text-foreground">{o.titulo}</div>
                      <div className="text-xs text-muted-foreground">{o.cuenta}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
                        {o.monto_estimado != null && <span className="font-medium">{pesos(o.monto_estimado)}</span>}
                        {o.fecha_cierre_estimada && <span className={o.fecha_cierre_estimada < hoyStr ? 'text-destructive' : 'text-muted-foreground'}>· cierre {fecha(o.fecha_cierre_estimada)}</span>}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {o.responsable} · {o.dias_en_etapa} días en la etapa
                        {o.proxima_tarea && <> · tarea {fecha(o.proxima_tarea)}</>}
                      </div>
                      {sinMovimiento && <div className="mt-1"><Badge tono="ambar">Sin próximo paso</Badge></div>}
                    </Link>
                  );
                })}
                {!items.length && <p className="px-1 py-4 text-center text-xs text-muted-foreground">—</p>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card titulo={`Tareas${responsable ? '' : ' del equipo'}`}>
          {vencidas.length + deHoy.length + proximas.length ? (
            <>
              {!!vencidas.length && <><h3 className="mt-1 text-xs font-semibold uppercase text-destructive">Vencidas</h3><ul className="divide-y divide-border">{vencidas.map((t) => <TareaFila key={t.id} t={t} volver={`/crm${filtro({})}`} />)}</ul></>}
              {!!deHoy.length && <><h3 className="mt-3 text-xs font-semibold uppercase text-muted-foreground">Hoy</h3><ul className="divide-y divide-border">{deHoy.map((t) => <TareaFila key={t.id} t={t} volver={`/crm${filtro({})}`} />)}</ul></>}
              {!!proximas.length && <><h3 className="mt-3 text-xs font-semibold uppercase text-muted-foreground">Próximas</h3><ul className="divide-y divide-border">{proximas.map((t) => <TareaFila key={t.id} t={t} volver={`/crm${filtro({})}`} />)}</ul></>}
            </>
          ) : <Vacio>No hay tareas pendientes.</Vacio>}
        </Card>
        <Card titulo="Nueva oportunidad">
          <form action={guardarOportunidad} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="volver" value="/crm" />
            <Campo label="Cuenta *" ayuda="¿No está? Creala en Cuentas y contactos" className="sm:col-span-2">
              <select name="cuenta_id" required className="input w-full">
                <option value="">Elegí…</option>
                {cuentas?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </Campo>
            <Campo label="Título *" className="sm:col-span-2"><input name="titulo" required className="input w-full" placeholder="Carta de vinos 2027, alta como distribuidor zona Cuyo…" /></Campo>
            <Campo label="Etapa">
              <select name="etapa_id" className="input w-full">{columnas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
            </Campo>
            <Campo label="Monto estimado"><input name="monto_estimado" type="number" min={0} step="0.01" className="input w-full" /></Campo>
            <Campo label="Cierre estimado"><input name="fecha_cierre_estimada" type="date" className="input w-full" /></Campo>
            <Campo label="Responsable">
              <select name="responsable_id" defaultValue={user.id} className="input w-full">{responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select>
            </Campo>
            <div><Enviar>Crear oportunidad</Enviar></div>
          </form>
        </Card>
      </div>

      {!!cerradas.length && (
        <Card titulo="Cerradas en los últimos 30 días" className="mt-6">
          <Tabla>
            <thead><tr><th>Cerrada</th><th>Cuenta</th><th>Oportunidad</th><th>Resultado</th><th className="num">Monto</th><th>Motivo de pérdida</th><th>Responsable</th></tr></thead>
            <tbody>
              {cerradas.map((o) => (
                <tr key={o.id}>
                  <td>{fecha(o.cerrada_en)}</td>
                  <td>{o.cuenta}</td>
                  <td><Link href={`/crm/oportunidades/${o.id}`} className="link">{o.titulo}</Link></td>
                  <td><Badge estado={o.estado}>{o.etapa}</Badge></td>
                  <td className="num">{pesos(o.monto_estimado)}</td>
                  <td className="max-w-xs truncate text-xs">{o.motivo_perdida}</td>
                  <td>{o.responsable}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        </Card>
      )}
    </>
  );
}
