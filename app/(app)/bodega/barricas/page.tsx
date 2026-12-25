import Link from 'next/link';
import { limpiarBusqueda } from '@/lib/busqueda';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { traerTodo } from '@/lib/traer-todo';
import { randomUUID } from 'crypto';
import { Droplets, Timer, Wine, Container } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { ESTADOS_VASIJA, et, fecha, hoy, litros, numero } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { FormOffline } from '@/components/sin-conexion';
import { Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { CAMPO, Campo } from '@/components/svi/hoja';
import { FilaTarjeta, ListaAdaptable, Paginador } from '@/components/svi/lista';
import { actualizarGrupoBarricas, rellenarBarricas } from '../acciones';

// Barricas y rellenos (estilo Administración): indicadores, grupos en tarjetas (?g=), el relleno del grupo
// elegido con una fila por barrica (sirve igual en el celular), cambio de todo el grupo y últimos rellenos.
type Sp = { ok?: string; error?: string; g?: string; pagina?: string };
const SIN = '__sin';
const dias = (d: string | null) => (d ? Math.floor((Date.parse(hoy()) - Date.parse(d)) / 864e5) : null);

export default async function Barricas({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, enologo, operaBodega } = await sesionBodega();
  const [{ data: bs }, { data: origenes }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_barricas').select('*').eq('activo', true).order('grupo').order('orden').order('codigo').order('id')).then((data) => ({ data })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_vasijas').select('id,codigo,tipo,litros,lote_id,lote_codigo,lotes').gt('litros', 0).eq('activo', true).order('codigo').order('id')).then((data) => ({ data })),
  ]);
  const todas = bs ?? [];
  const clave = (g: string | null) => g ?? SIN;
  const grupos = [...new Set(todas.map((b) => clave(b.grupo)))].map((g) => {
    const b = todas.filter((x) => clave(x.grupo) === g);
    const llenas = b.filter((x) => Number(x.litros) > 0);
    const ult = b.map((x) => x.ultimo_relleno).filter(Boolean).sort().at(-1) ?? null;
    return {
      g, nombre: g === SIN ? 'Sin grupo' : g, n: b.length, llenas: llenas.length,
      litros: b.reduce((s, x) => s + Number(x.litros), 0),
      lotes: [...new Set(llenas.map((x) => x.lote_codigo).filter(Boolean))].join(', '),
      ultimo: ult as string | null,
      evap: llenas.length ? llenas.reduce((s, x) => s + Number(x.evaporacion_pct ?? 0), 0) / llenas.length : 0,
    };
  });
  const sel = sp.g && grupos.some((x) => x.g === sp.g) ? sp.g : null;
  // Rellenos de a 50 (los del grupo elegido se filtran en la base; abajo se confirma el nombre exacto)
  const pagina = numeroPagina(sp.pagina);
  const grupoLimpio = sel && sel !== SIN ? limpiarBusqueda(sel) : '';
  let qRel = supabase.from('v_rellenos').select('*', { count: 'exact' });
  if (sel === SIN) qRel = qRel.is('grupos', null);
  else if (grupoLimpio) qRel = qRel.ilike('grupos', `%${grupoLimpio}%`);
  const { data: rels, count: totalRellenos } = await qRel.order('numero', { ascending: false }).order('id').range(...rangoPagina(pagina));
  const delGrupo = sel ? todas.filter((b) => clave(b.grupo) === sel) : [];
  const loteGrupo = (() => {
    const m = new Map<string, number>();
    for (const b of delGrupo) if (b.lote_id && Number(b.lotes) === 1) m.set(b.lote_id, (m.get(b.lote_id) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  })();
  const ids = new Set(delGrupo.map((b) => b.id));
  const opcionesOrigen = (origenes ?? [])
    .filter((o) => Number(o.lotes) === 1 && !ids.has(o.id))
    .sort((a, b) => Number(b.lote_id === loteGrupo) - Number(a.lote_id === loteGrupo) || Number(b.litros) - Number(a.litros));
  const conVino = todas.filter((b) => Number(b.litros) > 0);
  const sinRelleno = conVino.filter((b) => (dias(b.ultimo_relleno) ?? 999) > 30).length;
  const evapMedia = conVino.length ? conVino.reduce((s, b) => s + Number(b.evaporacion_pct ?? 0), 0) / conVino.length : 0;
  const ruta = sel ? `/bodega/barricas?g=${encodeURIComponent(sel)}` : '/bodega/barricas';
  const rellenos = (rels ?? []).filter((r) => !sel || (sel === SIN ? !r.grupos : (r.grupos ?? '').split(', ').includes(sel)));
  const nombreSel = sel === SIN ? 'Barricas sin grupo' : sel;

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega · Vino" titulo="Barricas y rellenos" bajada="Las barricas por grupo, su vino y la evaporación. El relleno se registra de una vez para todo el grupo." />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi orden={0} etiqueta="Barricas" icono={Container} valor={numero(todas.length)} detalle={`${numero(conVino.length)} con vino`} />
        <Kpi orden={1} etiqueta="Vino en barrica" icono={Wine} valor={numero(Math.round(conVino.reduce((s, b) => s + Number(b.litros), 0)))} unidad="L" />
        <Kpi orden={2} etiqueta="Evaporación 12 meses" icono={Droplets} valor={`${evapMedia.toFixed(1).replace('.', ',')} %`} detalle="lo rellenado sobre la capacidad" />
        <Kpi orden={3} etiqueta="Sin relleno +30 días" icono={Timer} valor={numero(sinRelleno)} tono={sinRelleno ? 'alerta' : 'neutro'} />
      </div>

      <h2 className="mb-3 font-display text-2xl font-semibold text-foreground">Grupos</h2>
      {!grupos.length ? (
        <section className="card-soft mb-6 p-5"><Vacio titulo="No hay barricas cargadas" texto={<>Se dan de alta en <Link href="/bodega/vasijas" className="text-primary hover:underline">Vasijas</Link> (tipo barrica, con su grupo).</>} /></section>
      ) : (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {grupos.map((x) => {
            const d = dias(x.ultimo);
            const atrasado = x.llenas > 0 && (d == null || d > 30);
            return (
              <Link key={x.g} href={x.g === sel ? '/bodega/barricas' : `/bodega/barricas?g=${encodeURIComponent(x.g)}`} scroll={false} aria-current={x.g === sel ? 'true' : undefined}
                className={`card-soft block p-4 transition hover:shadow-lift ${x.g === sel ? 'ring-2 ring-primary' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-foreground">{x.nombre}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">{numero(x.llenas)} / {numero(x.n)} con vino</span>
                </div>
                <div className="mt-1 truncate text-xs text-muted-foreground">{x.lotes || 'Sin vino'}</div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium tabular-nums text-foreground">{litros(x.litros)}</span>
                  {x.llenas > 0 && <span className="text-xs text-muted-foreground">· evap. {x.evap.toFixed(1).replace('.', ',')} %</span>}
                  {atrasado ? <Insignia tono="alerta">{d == null ? 'Nunca rellenado' : `Relleno hace ${d} días`}</Insignia> : x.ultimo && <span className="text-xs text-muted-foreground">· relleno {fecha(x.ultimo)}</span>}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {sel && (
        <Panel titulo={`${nombreSel}: ${operaBodega ? 'registrar relleno' : 'barricas'}`} bajada={operaBodega ? 'Se registra como una merma por evaporación en la vasija de origen (las barricas vuelven a quedar llenas). Solo con el mismo lote.' : undefined} className="mb-6">
          <FormOffline action={rellenarBarricas} tipo="relleno" etiqueta={`Relleno de ${sel === SIN ? 'barricas' : sel}`} ahora={{ fecha: 'date' }} className="space-y-4">
            <input type="hidden" name="volver" value={ruta} />
            <input type="hidden" name="id_cliente" value={randomUUID()} />
            {operaBodega && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Campo etiqueta="Vino de origen (mismo lote)">
                  <select name="origen" required className={CAMPO}>
                    <option value="">— Vasija —</option>
                    {opcionesOrigen.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.lote_codigo} · {litros(o.litros)}{o.lote_id === loteGrupo ? ' ✓' : ''}</option>)}
                  </select>
                </Campo>
                <Campo etiqueta="Litros por barrica" ayuda="Para las tildadas sin un valor propio"><input name="litros_todas" type="number" step="0.1" min="0" inputMode="decimal" className={CAMPO} /></Campo>
                <Campo etiqueta="Fecha"><input name="fecha" type="date" defaultValue={hoy()} className={CAMPO} /></Campo>
                <Campo etiqueta="Notas"><input name="notas" className={CAMPO} /></Campo>
              </div>
            )}
            <ul className="divide-y divide-border rounded-xl border border-border">
              {delGrupo.map((b) => {
                const d = dias(b.ultimo_relleno);
                const puede = Number(b.litros) > 0 && Number(b.lotes) === 1;
                const datos = [b.anio, b.usos != null ? `${b.usos} usos` : null, b.tonelero, b.tostado].filter(Boolean).join(' · ');
                return (
                  <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    {operaBodega && <input type="checkbox" name="b" value={b.id} defaultChecked={puede && b.lote_id === loteGrupo} disabled={!puede} aria-label={`Rellenar ${b.codigo}`} className="h-5 w-5 accent-[oklch(var(--primary))]" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/bodega/vasijas/${b.id}`} className="font-medium text-primary hover:underline">{b.codigo}</Link>
                        <span className="text-sm text-foreground">{b.lote_codigo ?? <span className="text-muted-foreground">vacía{b.limpia ? '' : ' · sin lavar'}</span>}</span>
                        {b.estado !== 'operativa' && <Insignia tono="alerta">{et(b.estado)}</Insignia>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {litros(b.litros)} de {litros(b.capacidad_l)}{datos && ` · ${datos}`}
                        {b.ultimo_relleno ? ` · relleno ${fecha(b.ultimo_relleno)} (${d} d)` : ''}
                        {Number(b.litros_12m) ? ` · ${litros(b.litros_12m)} en 12 m (${Number(b.evaporacion_pct).toFixed(1).replace('.', ',')} %)` : ''}
                      </div>
                    </div>
                    {operaBodega && puede && <input name={`litros_${b.id}`} type="number" step="0.1" min="0" inputMode="decimal" placeholder="L" className="h-11 w-24 rounded-lg border border-border bg-card px-3 text-right text-[15px] text-foreground" aria-label={`Litros para ${b.codigo}`} />}
                  </li>
                );
              })}
            </ul>
            {operaBodega && <Enviar>Registrar relleno</Enviar>}
          </FormOffline>
        </Panel>
      )}

      {sel && sel !== SIN && enologo && (
        <Panel titulo="Cambiar todo el grupo" className="mb-6">
          <form action={actualizarGrupoBarricas} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
            <input type="hidden" name="grupo" value={sel} />
            <input type="hidden" name="volver" value={ruta} />
            <Campo etiqueta="Estado"><select name="estado" className={CAMPO}><option value="">— Sin cambio —</option>{ESTADOS_VASIJA.map((e) => <option key={e} value={e}>{et(e)}</option>)}</select></Campo>
            <Campo etiqueta="Limpieza"><select name="limpia" className={CAMPO}><option value="">— Sin cambio —</option><option value="si">Lavadas</option><option value="no">Sin lavar</option></select></Campo>
            <Campo etiqueta="Renombrar grupo"><input name="nuevo_grupo" className={CAMPO} placeholder={sel} /></Campo>
            <div><Enviar variante="secundario" confirmar={`¿Aplicar el cambio a todas las barricas de ${sel}?`}>Aplicar</Enviar></div>
          </form>
        </Panel>
      )}

      <h2 className="mb-3 font-display text-2xl font-semibold text-foreground">{sel ? 'Rellenos del grupo' : 'Últimos rellenos'}</h2>
      <ListaAdaptable
        vacio={!rellenos.length ? <Vacio titulo="Sin rellenos" /> : undefined}
        tabla={
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border"><th className="px-4 py-3">Nº</th><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Origen</th><th className="px-4 py-3">Lote</th><th className="px-4 py-3">Grupos</th><th className="px-4 py-3 text-right">Barricas</th><th className="px-4 py-3 text-right">Litros</th><th className="px-4 py-3">Movimiento</th><th className="px-4 py-3">Por</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rellenos.map((r) => (
                <tr key={r.id} className={r.estado === 'anulado' ? 'text-muted-foreground line-through' : 'hover:bg-accent/40'}>
                  <td className="px-4 py-3 tabular-nums">{r.numero}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{fecha(r.fecha)}</td>
                  <td className="px-4 py-3">{r.origen}</td>
                  <td className="px-4 py-3"><Link href={`/bodega/lotes/${r.lote_id}`} className="text-primary hover:underline">{r.lote_codigo}</Link></td>
                  <td className="px-4 py-3">{r.grupos ?? '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{numero(r.barricas)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{litros(r.litros)}</td>
                  <td className="px-4 py-3">{r.movimiento_numero ? <Link href={`/bodega/movimientos?n=${r.movimiento_numero}`} className="text-primary hover:underline">Nº {r.movimiento_numero}</Link> : '—'} <Insignia tono={r.estado === 'confirmado' ? 'ok' : r.estado === 'pendiente' ? 'alerta' : 'neutro'}>{et(r.estado)}</Insignia></td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{r.creado_por_nombre}</td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={rellenos.map((r) => (
          <li key={r.id}>
            <FilaTarjeta href={r.movimiento_numero ? `/bodega/movimientos?n=${r.movimiento_numero}` : `/bodega/lotes/${r.lote_id}`}
              titulo={<><span className="font-normal text-muted-foreground">Nº {r.numero} · </span>{r.lote_codigo}</>}
              detalle={`${r.grupos ?? 'Sin grupo'} · ${numero(r.barricas)} barricas · desde ${r.origen}`}
              estado={<Insignia tono={r.estado === 'confirmado' ? 'ok' : r.estado === 'pendiente' ? 'alerta' : 'neutro'} punto>{et(r.estado)}</Insignia>}
              cifra={litros(r.litros)} subcifra={fecha(r.fecha)} />
          </li>
        ))} />
      <Paginador total={totalRellenos ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => `/bodega/barricas?${new URLSearchParams({ ...(sp.g ? { g: sp.g } : {}), ...(n > 1 ? { pagina: String(n) } : {}) })}`} />
    </div>
  );
}
