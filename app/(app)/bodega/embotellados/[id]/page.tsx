import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, kg, litros, numero, nf } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { anularEmbotellado, registrarEmbotellado } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

type Control = { nivel: 'bloqueo' | 'alerta' | 'ok'; control: string; detalle: string };
type Insumo = { insumo: string; unidad: string; por_botella: number; total: number; stock: number };
type Nodo = { lote_id: string; nivel: number; hijo_id: string | null; litros_aportados: number | null };

const COLOR_NIVEL = { bloqueo: 'border-destructive/30 bg-destructive/10 text-destructive', alerta: 'border-warning/40 bg-warning/15 text-warning-foreground', ok: 'border-success/30 bg-success/10 text-success' };

export default async function Embotellado({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, interno, admin, enologo } = await sesionBodega();
  const { data: e } = await supabase.from('v_embotellados').select('*').eq('id', id).maybeSingle();
  if (!e) notFound();
  const planificado = e.estado === 'planificado';
  const [{ data: ev }, { data: ctrl }, { data: ins }, { data: arbol }, { data: analisis }, { data: catas }] = await Promise.all([
    supabase.from('embotellado_vasijas').select('vasija_id,litros').eq('embotellado_id', id),
    planificado ? supabase.rpc('controles_embotellado', { p_id: id }) : Promise.resolve({ data: [] as Control[] }),
    supabase.rpc('insumos_embotellado', { p_id: id }),
    supabase.rpc('trazabilidad_lote', { p_lote: e.lote_id }),
    supabase.from('v_analisis_vino').select('id,numero,fecha_muestra,motivo,laboratorio,valores,alertas_detalle').eq('lote_id', e.lote_id)
      .order('fecha_muestra', { ascending: false }).limit(3),
    supabase.from('v_catas').select('id,numero,fecha,puntaje,dictamen,defectos').eq('lote_id', e.lote_id).order('fecha', { ascending: false }).limit(3),
  ]);
  // Adónde fueron las botellas (lote de botella → depósitos y pedidos de la Red, 0044): solo internos
  const [{ data: destinos }, { data: stockLote }] = interno && e.estado === 'embotellado'
    ? await Promise.all([
        supabase.rpc('destinos_lote_botella', { p_embotellados: [id] }),
        supabase.from('v_stock_lotes_botella').select('deposito,cantidad').eq('embotellado_id', id),
      ])
    : [{ data: null }, { data: null }];
  const nodos = ((arbol ?? []) as Nodo[]).sort((a, b) => a.nivel - b.nivel);
  const loteIds = nodos.map((n) => n.lote_id);
  const vasIds = (ev ?? []).map((v) => v.vasija_id);
  const [{ data: lotes }, { data: encubados }, { data: vas }, { data: ex }] = await Promise.all([
    loteIds.length ? supabase.from('v_lotes').select('id,codigo,nombre,tipo,composicion,regimen').in('id', loteIds) : Promise.resolve({ data: [] as never[] }),
    loteIds.length ? supabase.from('v_encubados').select('id,numero,lote_id,fecha,kg,litros,recepciones_numeros,vigente').in('lote_id', loteIds).eq('vigente', true).order('fecha') : Promise.resolve({ data: [] as never[] }),
    vasIds.length ? supabase.from('vasijas').select('id,codigo').in('id', vasIds) : Promise.resolve({ data: [] as never[] }),
    planificado ? supabase.from('v_existencias').select('vasija_id,disponible').eq('lote_id', e.lote_id) : Promise.resolve({ data: [] as never[] }),
  ]);
  const lote = new Map((lotes ?? []).map((l) => [l.id, l]));
  const cod = new Map((vas ?? []).map((v) => [v.id, v.codigo]));
  const disp = new Map((ex ?? []).map((x) => [x.vasija_id, x.disponible]));
  const controles = (ctrl ?? []) as Control[];
  const bloqueos = controles.filter((c) => c.nivel === 'bloqueo');
  const alertas = controles.filter((c) => c.nivel === 'alerta');
  const insumos = (ins ?? []) as Insumo[];
  const aceptadas = (e.alertas_aceptadas ?? []) as { control: string; detalle: string }[];
  const puedeAnular = planificado ? interno || enologo : e.estado === 'embotellado' && admin;

  return (
    <>
      <Encabezado sobre="Bodega · Vino"
        titulo={`Embotellado ${e.codigo}`}
        bajada={<>
          <Link href="/bodega/embotellados" className="link">← Embotellado</Link> · <Insignia tono={tonoEstado(e.estado)}>{et(e.estado)}</Insignia> · lote de vino{' '}
          <Link href={`/bodega/lotes/${e.lote_id}`} className="link">{e.lote_codigo}</Link>{e.lote_nombre ? ` (${e.lote_nombre})` : ''}
          {e.lote_etiqueta ? ` · en la etiqueta: ${e.lote_etiqueta}` : ''}
        </>}
      />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta={e.botellas ? 'Botellas' : 'Botellas previstas'} valor={numero(e.botellas ?? e.botellas_plan)} detalle={`${e.producto_nombre} · ${e.formato_ml} ml`} />
        <Kpi etiqueta={e.litros_usados ? 'Litros usados' : 'Litros previstos'} valor={litros(e.litros_usados ?? e.litros_vasijas)} detalle={`${litros(e.litros_envasados)} en botellas`} />
        <Kpi etiqueta="Merma" valor={e.merma_l != null ? litros(e.merma_l) : '—'} detalle={e.merma_l != null && Number(e.litros_usados) > 0 ? `${numero(Math.round((Number(e.merma_l) / Number(e.litros_usados)) * 1000) / 10)} %` : 'se calcula al registrar'} />
        <Kpi etiqueta="Fecha" valor={<span className="text-lg">{fecha(e.fecha ?? e.fecha_plan)}</span>} detalle={e.fecha ? `registró ${e.registrado_por_nombre ?? '—'}` : 'prevista'} />
      </div>

      {planificado && (
        <Panel titulo="Controles antes de embotellar" className="mb-6">
          <ul className="space-y-2">
            {controles.map((c, i) => (
              <li key={i} className={`rounded-lg border px-3 py-2 text-sm ${COLOR_NIVEL[c.nivel]}`}>
                <span className="font-semibold">{c.control}:</span> {c.detalle}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            Los controles usan los límites de análisis, la última cata y las recomendaciones del lote. Las alertas de calidad no impiden embotellar, pero hay que aceptarlas al registrar.
          </p>
        </Panel>
      )}

      {planificado && enologo && (
        <Panel titulo="Registrar lo embotellado" className="mb-6">
          {bloqueos.length ? <p className="text-sm text-destructive">No se puede registrar: {bloqueos.map((b) => b.detalle).join(' ')}</p> : (
            <form action={registrarEmbotellado} className="space-y-4">
              <input type="hidden" name="id" value={e.id} />
              <div className="grid gap-3 md:grid-cols-4">
                <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} max={hoy()} required className="input w-full" /></Campo>
                <Campo etiqueta="Botellas llenas"><input name="botellas" inputMode="numeric" defaultValue={e.botellas_plan} required className="input w-full tabular-nums" /></Campo>
                <Campo etiqueta="Notas" className="md:col-span-2"><input name="notas" defaultValue={e.notas ?? ''} className="input w-full" placeholder="Filtración, gas inerte, incidentes…" /></Campo>
              </div>
              <fieldset className="rounded-lg border border-border p-3">
                <legend className="px-1 text-xs font-medium text-muted-foreground">Litros que salieron de cada vasija (incluida la merma de la línea)</legend>
                <TablaApilada>
                  <thead><tr><th>Vasija</th><th className="text-right">Disponible</th><th className="text-right">Previsto</th><th className="text-right">Usado</th></tr></thead>
                  <tbody>
                    {(ev ?? []).map((v) => (
                      <tr key={v.vasija_id}>
                        <td className="font-medium">{cod.get(v.vasija_id)}<input type="hidden" name="vasija_id" value={v.vasija_id} /></td>
                        <td className="text-right tabular-nums">{litros(disp.get(v.vasija_id) ?? 0)}</td>
                        <td className="text-right tabular-nums">{litros(v.litros)}</td>
                        <td className="text-right"><input name="litros" inputMode="decimal" defaultValue={String(v.litros).replace('.', ',')} className="input w-32 text-right tabular-nums" /></td>
                      </tr>
                    ))}
                  </tbody>
                </TablaApilada>
              </fieldset>
              {insumos.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Se descuentan de {e.deposito_nombre}, por botella: {insumos.map((i) => `${i.insumo} (${numero(i.por_botella)} ${i.unidad}, hay ${numero(i.stock)})`).join(' · ')}.
                  El vino de la receta no se descuenta: sale del lote.
                </p>
              )}
              {alertas.length > 0 && (
                <label className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/15 p-3 text-sm text-warning-foreground">
                  <input type="checkbox" name="aceptar_alertas" className="mt-0.5" />
                  <span>Revisé las {alertas.length} alertas de arriba y decido embotellar igual (queda registrado).</span>
                </label>
              )}
              <Enviar>Registrar embotellado</Enviar>
            </form>
          )}
        </Panel>
      )}
      {planificado && !enologo && (
        <Panel className="mb-6"><p className="text-sm text-muted-foreground">Cuando se haga, el enólogo lo registra con las botellas y los litros reales.</p></Panel>
      )}

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Panel titulo="Detalle">
          <dl className="grid grid-cols-[10rem_1fr] gap-y-1 text-sm">
            <dt className="text-muted-foreground">Producto</dt><dd>{e.producto_nombre} ({e.formato_ml} ml)</dd>
            <dt className="text-muted-foreground">Depósito</dt><dd>{e.deposito_nombre}</dd>
            <dt className="text-muted-foreground">Vasijas</dt><dd>{(ev ?? []).map((v) => `${cod.get(v.vasija_id)}: ${litros(v.litros)}`).join(' · ') || '—'}</dd>
            {e.movimiento_numero && <><dt className="text-muted-foreground">Salida de vino</dt><dd><Link href="/bodega/movimientos" className="link">Movimiento #{e.movimiento_numero}</Link></dd></>}
            {e.produccion_id && interno && <><dt className="text-muted-foreground">Producción</dt><dd><Link href="/produccion" className="link">Ver en Producción</Link></dd></>}
            <dt className="text-muted-foreground">Planificó</dt><dd>{e.creado_por_nombre ?? '—'} · {fecha(e.created_at)}</dd>
            {e.notas && <><dt className="text-muted-foreground">Notas</dt><dd>{e.notas}</dd></>}
            {e.estado === 'anulado' && <><dt className="text-muted-foreground">Anulado</dt><dd className="text-destructive">{fecha(e.anulado_en)} · {e.motivo_anulacion}</dd></>}
          </dl>
          {aceptadas.length > 0 && (
            <div className="mt-3 rounded-lg border border-warning/40 bg-warning/15 p-3 text-xs text-warning-foreground">
              <div className="mb-1 font-semibold">Alertas aceptadas al embotellar</div>
              <ul className="list-disc pl-4">{aceptadas.map((a, i) => <li key={i}>{a.control}: {a.detalle}</li>)}</ul>
            </div>
          )}
        </Panel>

        <Panel titulo="Calidad del lote al embotellar">
          {!analisis?.length && !catas?.length ? <Vacio>Sin análisis ni catas.</Vacio> : (
            <div className="space-y-3 text-sm">
              {(analisis ?? []).map((a) => (
                <div key={a.id} className="flex justify-between gap-3 border-b border-border pb-2">
                  <span>Análisis #{a.numero} · {fecha(a.fecha_muestra)} · {et(a.motivo)}{a.laboratorio ? ` · ${a.laboratorio}` : ''}</span>
                  {(a.alertas_detalle as unknown[] | null)?.length ? <Insignia tono="peligro">{(a.alertas_detalle as unknown[]).length} alerta(s)</Insignia> : <Insignia tono="ok">Sin alertas</Insignia>}
                </div>
              ))}
              {(catas ?? []).map((c) => (
                <div key={c.id} className="flex justify-between gap-3 border-b border-border pb-2">
                  <span>Cata #{c.numero} · {fecha(c.fecha)}{c.puntaje != null ? ` · ${numero(c.puntaje)} pts` : ''}{c.defectos?.length ? ` · ${c.defectos.map(et).join(', ')}` : ''}</span>
                  {c.dictamen && <Insignia tono={tonoEstado(c.dictamen)}>{et(c.dictamen)}</Insignia>}
                </div>
              ))}
              <Link href={`/bodega/lotes/${e.lote_id}#analisis`} className="link text-xs">Ver todo en el lote →</Link>
            </div>
          )}
        </Panel>
      </div>

      {interno && e.estado === 'embotellado' && (
        <Panel titulo="Adónde fueron las botellas" className="mb-6">
          <p className="mb-3 text-xs text-muted-foreground">
            Asignación automática: cada salida de un depósito toma primero el stock sin lote y después los lotes de botella más viejos.
          </p>
          <div className="grid gap-6 lg:grid-cols-3">
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">En depósitos</div>
              {!stockLote?.length ? <p className="text-sm text-muted-foreground">No queda stock de este lote.</p> : (
                <ul className="text-sm">{stockLote.map((x) => <li key={x.deposito} className="flex justify-between"><span>{x.deposito}</span><span className="tabular-nums">{nf(Number(x.cantidad))}</span></li>)}</ul>
              )}
            </div>
            <div className="lg:col-span-2">
              <div className="mb-1 text-xs font-medium text-muted-foreground">Entregado a distribuidores</div>
              {!(destinos as unknown[] | null)?.length ? <p className="text-sm text-muted-foreground">Todavía no salió en ningún pedido.</p> : (
                <TablaApilada>
                  <thead><tr><th>Pedido</th><th>Fecha</th><th>Distribuidor</th><th className="text-right">Botellas</th></tr></thead>
                  <tbody>
                    {(destinos as { pedido_id: string; pedido_numero: number; fecha: string; distribuidor_id: string; distribuidor: string; botellas: number }[]).map((d) => (
                      <tr key={d.pedido_id}>
                        <td><Link href={`/pedidos/${d.pedido_id}`} className="link">#{d.pedido_numero}</Link></td>
                        <td>{fecha(d.fecha)}</td>
                        <td><Link href={`/distribuidores/${d.distribuidor_id}`} className="link">{d.distribuidor}</Link></td>
                        <td className="text-right tabular-nums">{nf(Number(d.botellas))}</td>
                      </tr>
                    ))}
                  </tbody>
                </TablaApilada>
              )}
            </div>
          </div>
        </Panel>
      )}

      <Panel titulo="Trazabilidad: de la botella a la uva" className="mb-6">
        <TablaApilada>
          <thead><tr><th>Paso</th><th>Lote</th><th>Qué es</th><th>Composición</th><th className="text-right">Aportó</th></tr></thead>
          <tbody>
            {nodos.map((n) => {
              const l = lote.get(n.lote_id);
              return (
                <tr key={n.lote_id}>
                  <td className="whitespace-nowrap text-muted-foreground">{n.nivel === 0 ? 'Lo embotellado' : `${n.nivel}° antecesor`}</td>
                  <td className="whitespace-nowrap" style={{ paddingLeft: `${0.75 + n.nivel * 1}rem` }}>
                    <Link href={`/bodega/lotes/${n.lote_id}`} className="link font-medium">{l?.codigo ?? '—'}</Link>{l?.nombre ? <span className="text-xs text-muted-foreground"> · {l.nombre}</span> : null}
                  </td>
                  <td>{l ? `${et(l.tipo)} · ${et(l.regimen)}` : ''}</td>
                  <td className="text-xs">{l?.composicion ?? '—'}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{n.litros_aportados != null ? `${litros(n.litros_aportados)} a ${lote.get(n.hijo_id ?? '')?.codigo ?? ''}` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </TablaApilada>
        <h3 className="mb-2 mt-5 text-sm font-semibold text-foreground/80">Uva de origen (encubados)</h3>
        {!encubados?.length ? <p className="text-sm text-muted-foreground">Ningún lote de la cadena viene de uva encubada en el sistema (saldos iniciales, compras de vino o granel).</p> : (
          <TablaApilada>
            <thead><tr><th>Encubado</th><th>Fecha</th><th>Lote</th><th className="text-right">Kg</th><th className="text-right">Litros</th><th>Pesadas</th></tr></thead>
            <tbody>
              {encubados.map((x) => (
                <tr key={x.id}>
                  <td>#{x.numero}</td>
                  <td>{fecha(x.fecha)}</td>
                  <td><Link href={`/bodega/lotes/${x.lote_id}`} className="link">{lote.get(x.lote_id)?.codigo}</Link></td>
                  <td className="text-right tabular-nums">{kg(x.kg)}</td>
                  <td className="text-right tabular-nums">{litros(x.litros)}</td>
                  <td className="text-xs"><Link href="/bodega/vendimia/recepciones" className="link">{x.recepciones_numeros ?? '—'}</Link></td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        )}
      </Panel>

      {puedeAnular && (
        <Panel titulo="Anular">
          <form action={anularEmbotellado} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="id" value={e.id} />
            <Campo etiqueta="Motivo" className="min-w-80 flex-1"><input name="motivo" required className="input w-full" /></Campo>
            <Enviar variante="peligro" confirmar={planificado ? '¿Anular este plan de embotellado?' : '¿Anular el embotellado? Vuelve el vino a las vasijas y salen las botellas del depósito.'}>{planificado ? 'Anular el plan' : 'Anular el embotellado'}</Enviar>
          </form>
          {!planificado && <p className="mt-2 text-xs text-muted-foreground">Devuelve el vino a las vasijas, saca las botellas del depósito y devuelve los insumos. Si hubo movimientos posteriores de ese lote o ya se entregaron botellas, primero hay que anular esos.</p>}
        </Panel>
      )}
    </>
  );
}
