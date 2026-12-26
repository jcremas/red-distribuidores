import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { RepeticionTrasvase } from '@/components/svi/trasvase';
import { notFound } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { COLORES_VINO, ESTADOS_LOTE, et, fecha, hoy, kg, litros, pesos, nf } from '@/lib/format';
import { Aviso, BotonLink, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { ComposicionEditor } from '@/components/bodega-client';
import { LineaTiempo, colorVino } from '@/components/bodega';
import { agregarCargoLote, borrarAnalisis, borrarCargoLote, borrarControl, guardarComposicion, guardarLote, guardarOrigenLote } from '../../acciones';
import type { CostoLote } from '@/lib/costos-bodega';
import type { Parametro } from '../../analisis/form-analisis';
import { flecha, gramosMetabisulfito, valorAnalisis } from '../../analisis/valor';
import { TablaCatas, type Cata } from '../../catas/tabla-catas';
import { FormControl } from '../../fermentaciones/form-control';
import { ListaRecomendaciones, type Recomendacion } from '../../recomendaciones/lista';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Lote({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, enologo, operaBodega, interno } = await sesionBodega();
  const [{ data: l }, { data: comp }, { data: ex }, { data: padres }, { data: hijos }, { data: items }] = await Promise.all([
    supabase.from('v_lotes').select('*').eq('id', id).maybeSingle(),
    supabase.from('lote_composicion').select('varietal,anada,origen,pct').eq('lote_id', id).order('pct', { ascending: false }),
    supabase.from('v_existencias').select('vasija_id,saldo,reservado,disponible').eq('lote_id', id),
    supabase.from('lote_padres').select('padre_id,litros').eq('lote_id', id),
    supabase.from('lote_padres').select('lote_id,litros').eq('padre_id', id),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('movimiento_vino_items').select('id,movimiento_id,vasija_id,litros').eq('lote_id', id).order('id')).then((data) => ({ data })),
  ]);
  const [{ data: controles }, { data: encubados }, { data: analisis }, { data: pars }, { data: catas }, { data: so2 }, { data: recs }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('controles_fermentacion').select('id,fecha,vasija_id,densidad,temperatura,brix,labor,producto,dosis,notas').eq('lote_id', id).order('fecha', { ascending: false }).order('id')).then((data) => ({ data })),
    supabase.from('v_encubados').select('id,numero,fecha,kg,litros,rendimiento,vigente,movimiento_estado,recepciones_numeros').eq('lote_id', id).order('numero'),
    supabase.from('v_analisis_vino').select('id,numero,vasija_codigo,fecha_muestra,laboratorio,protocolo,motivo,notas,valores,alertas_detalle,so2_molecular,creado_por_nombre').eq('lote_id', id).order('fecha_muestra', { ascending: false }).order('numero', { ascending: false }).limit(200),
    supabase.from('parametros_analisis').select('*').order('orden'),
    supabase.from('v_catas').select('*').eq('lote_id', id).order('fecha', { ascending: false }).order('numero', { ascending: false }).limit(200),
    supabase.from('v_so2_lotes').select('*').eq('lote_id', id).maybeSingle(),
    supabase.from('v_recomendaciones').select('*').eq('lote_id', id),
  ]);
  const { data: embs } = await supabase.from('v_embotellados').select('id,codigo,estado,fecha,fecha_plan,producto_nombre,botellas,botellas_plan,litros_usados,deposito_nombre')
    .eq('lote_id', id).neq('estado', 'anulado').order('created_at', { ascending: false });
  if (!l) notFound();
  const { data: usos } = await supabase.from('usos_insumo_bodega').select('id,numero,fecha,insumo_nombre,unidad,cantidad,movimiento_id,anulado,notas')
    .eq('lote_id', id).order('fecha', { ascending: false }).order('numero', { ascending: false });
  const costear = interno && l.regimen !== 'terceros';
  const [{ data: costoRows }, { data: origenLote }, { data: cargos }] = costear
    ? await Promise.all([
        supabase.rpc('costos_lotes', { p_hasta: hoy(), p_lote: id }),
        supabase.from('costos_origen_lote').select('precio_litro,notas').eq('lote_id', id).maybeSingle(),
        supabase.from('costos_lote_cargos').select('id,fecha,concepto,importe,descripcion').eq('lote_id', id).order('fecha', { ascending: false }),
      ])
    : [{ data: null }, { data: null }, { data: null }];
  const costo = ((costoRows ?? []) as CostoLote[])[0];
  // Recall (0044): embotellados del lote y de sus descendientes, y adónde llegaron
  const { data: recallRows } = costear ? await supabase.rpc('recall_lote_vino', { p_lote: id }) : { data: null };
  const recall = ((recallRows ?? []) as { nivel: number; lote_id: string; lote_codigo: string; embotellado_id: string | null; lote_botella: string | null;
    fecha_embotellado: string | null; producto: string | null; botellas: number | null; en_depositos: number; distribuidores: number; botellas_entregadas: number }[])
    .filter((r) => r.embotellado_id);
  const otros = [...new Set([...(padres ?? []).map((p) => p.padre_id), ...(hijos ?? []).map((h) => h.lote_id), ...(l.lote_padre_id ? [l.lote_padre_id] : [])])];
  const vasIds = [...new Set([...(ex ?? []).map((e) => e.vasija_id), ...(items ?? []).map((i) => i.vasija_id), ...(controles ?? []).flatMap((c) => (c.vasija_id ? [c.vasija_id] : []))])];
  const movIds = [...new Set((items ?? []).map((i) => i.movimiento_id))];
  const [{ data: relacionados }, { data: vas }, { data: movs }] = await Promise.all([
    otros.length ? supabase.from('v_lotes').select('id,codigo,nombre,composicion,litros,color').in('id', otros) : Promise.resolve({ data: [] as never[] }),
    vasIds.length ? supabase.from('vasijas').select('id,codigo,capacidad_l').in('id', vasIds) : Promise.resolve({ data: [] as never[] }),
    movIds.length
      ? supabase.from('v_movimientos_vino').select('id,numero,tipo,estado,fecha_efecto,anulado_por_mov,motivo,creado_por_nombre').in('id', movIds).order('numero', { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const rel = new Map((relacionados ?? []).map((x) => [x.id, x]));
  const vasija = new Map((vas ?? []).map((v) => [v.id, v]));
  const enElaboracion = l.estado === 'mosto' || l.estado === 'en_fermentacion';
  const enMov = (m: string) => (items ?? []).filter((i) => i.movimiento_id === m);
  const parametros = (pars ?? []) as Parametro[];
  const valorDe = (a: { valores: unknown; so2_molecular: number | null }, p: Parametro) =>
    p.codigo === 'so2_molecular' ? a.so2_molecular : (a.valores as Record<string, number>)[p.codigo];
  const colsAnalisis = parametros.filter((p) => (analisis ?? []).some((a) => valorDe(a, p) != null));

  return (
    <>
      <Encabezado sobre="Bodega · Vino"
        titulo={`Lote ${l.codigo}${l.nombre ? ` · ${l.nombre}` : ''}`}
        bajada={<><Link href="/bodega/lotes" className="link">← Lotes</Link> · {et(l.tipo)} · {l.regimen === 'terceros' ? `de ${l.propietario}` : et(l.regimen)} · alta {fecha(l.created_at)}</>}
        acciones={
          operaBodega && Number(l.litros) > 0 && (
            <>
              <BotonLink href={`/bodega/movimientos/nuevo?tipo=trasiego${ex?.[0] ? `&vasija=${ex[0].vasija_id}` : ''}`}>Trasegar</BotonLink>
              <BotonLink href={`/bodega/movimientos/nuevo?tipo=tratamiento${ex?.[0] ? `&vasija=${ex[0].vasija_id}` : ''}`} variante="secundario">Tratamiento</BotonLink>
              <BotonLink href={`/bodega/movimientos/nuevo?tipo=merma${ex?.[0] ? `&vasija=${ex[0].vasija_id}` : ''}`} variante="secundario">Merma</BotonLink>
              {enologo && <BotonLink href={`/bodega/lotes/${l.id}/dueno`} variante="secundario">Cambiar de dueño</BotonLink>}
              {enologo && l.regimen !== 'terceros' && <BotonLink href={`/bodega/cortes/nuevo?lote=${l.id}`} variante="secundario">Planificar corte</BotonLink>}
              <BotonLink href={`/bodega/rio?lote=${l.id}&desde=${String(l.created_at).slice(0, 7)}-01&periodo=${Date.now() - Date.parse(l.created_at) > 4 * 365 * 864e5 ? 'trimestre' : Date.now() - Date.parse(l.created_at) < 100 * 864e5 ? 'semana' : 'mes'}`} variante="secundario">Su río</BotonLink>
              {interno && l.regimen !== 'terceros' && <BotonLink href={`/bodega/embotellados/nuevo?lote=${l.id}`} variante="secundario">Embotellar</BotonLink>}
            </>
          )
        }
      />
      <Aviso sp={sp} />
      {sp.ok && <RepeticionTrasvase />}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="Litros" valor={litros(l.litros)} detalle={Number(l.reservado) ? `${litros(l.reservado)} reservados por pendientes` : undefined} />
        <Kpi etiqueta="Vasijas" valor={l.vasijas} detalle={l.vasijas_codigos ?? undefined} />
        <Kpi etiqueta="Estado" valor={<span className="text-lg">{et(l.estado)}</span>} />
        <Kpi etiqueta="Color" valor={<span className="flex items-center gap-2 text-lg"><span className="inline-block h-4 w-4 rounded-full" style={{ background: colorVino(l.color) }} />{et(l.color)}</span>} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Panel titulo="Dónde está">
          {!ex?.filter((e) => Number(e.saldo) > 0).length ? (
            <Vacio>El lote no tiene vino.</Vacio>
          ) : (
            <TablaApilada>
              <thead><tr><th>Vasija</th><th className="text-right">Litros</th><th className="text-right">Disponible</th></tr></thead>
              <tbody>
                {ex.filter((e) => Number(e.saldo) > 0).map((e) => (
                  <tr key={e.vasija_id}>
                    <td><Link href={`/bodega/vasijas/${e.vasija_id}`} className="link font-medium">{vasija.get(e.vasija_id)?.codigo}</Link></td>
                    <td className="text-right tabular-nums">{litros(e.saldo)}</td>
                    <td className="text-right tabular-nums">{litros(e.disponible)}</td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          )}
        </Panel>

        <Panel titulo="Composición">
          {!comp?.length ? <p className="mb-3 text-sm text-muted-foreground">Sin composición cargada.</p> : (
            <div className="mb-3">
              <div className="svi-barra-h mb-3 flex h-4 overflow-hidden rounded-full">
                {comp.map((c, i) => (
                  <span key={i} title={`${c.varietal} ${c.pct}%`} style={{ width: `${c.pct}%`, background: ['oklch(var(--primary))', 'oklch(var(--primary) / 0.7)', 'oklch(var(--primary) / 0.45)', 'oklch(var(--muted-foreground))', 'oklch(var(--muted-foreground) / 0.6)', 'oklch(var(--gold))'][i % 6] }} className="border-r-2 border-card last:border-r-0" />
                ))}
              </div>
              <ul className="space-y-1 text-sm">
                {comp.map((c, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>{c.varietal}{c.anada && ` ${c.anada}`}{c.origen && <span className="text-muted-foreground"> · {c.origen}</span>}</span>
                    <span className="tabular-nums">{nf(Number(c.pct), { maximumFractionDigits: 1 })}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {enologo && (
            <details>
              <summary className="cursor-pointer text-xs link">Corregir composición</summary>
              <form action={guardarComposicion} className="mt-3 space-y-3">
                <input type="hidden" name="lote_id" value={l.id} />
                <ComposicionEditor inicial={(comp ?? []).map((c) => ({ varietal: c.varietal, anada: c.anada ? String(c.anada) : '', origen: c.origen ?? '', pct: String(c.pct) }))} />
                <Enviar variante="secundario">Guardar composición</Enviar>
              </form>
            </details>
          )}
        </Panel>
      </div>

      {(enElaboracion || !!controles?.length || !!encubados?.length) && (
        <Panel titulo="Elaboración" className="mb-6">
          {!!encubados?.length && (
            <div className="mb-5">
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Uva de origen</div>
              <TablaApilada>
                <thead><tr><th>Encubado</th><th>Fecha</th><th>Pesadas</th><th className="text-right">Uva</th><th className="text-right">Mosto</th><th className="text-right">Rendimiento</th><th>Estado</th></tr></thead>
                <tbody>
                  {encubados.map((e) => (
                    <tr key={e.id} className={e.vigente ? '' : 'text-muted-foreground line-through'}>
                      <td>Nº {e.numero}</td>
                      <td>{fecha(e.fecha)}</td>
                      <td className="text-xs">{e.recepciones_numeros}</td>
                      <td className="text-right tabular-nums">{kg(e.kg)}</td>
                      <td className="text-right tabular-nums">{litros(e.litros)}</td>
                      <td className="text-right tabular-nums">{nf(Number(e.rendimiento))} L/100 kg</td>
                      <td><Insignia tono={tonoEstado(e.vigente ? e.movimiento_estado : 'anulado')}>{e.vigente ? et(e.movimiento_estado) : 'Anulado'}</Insignia></td>
                    </tr>
                  ))}
                </tbody>
              </TablaApilada>
            </div>
          )}
          <div className="mb-5 grid gap-6 md:grid-cols-2">
            <LineaTiempo
              titulo="Densidad"
              decimales={3}
              puntos={(controles ?? []).filter((c) => c.densidad != null).map((c) => ({ t: new Date(c.fecha).getTime(), y: Number(c.densidad), detalle: c.vasija_id ? vasija.get(c.vasija_id)?.codigo : undefined }))}
            />
            <LineaTiempo
              titulo="Temperatura"
              unidad=" °C"
              color="oklch(var(--warning))"
              puntos={(controles ?? []).filter((c) => c.temperatura != null).map((c) => ({ t: new Date(c.fecha).getTime(), y: Number(c.temperatura), detalle: c.vasija_id ? vasija.get(c.vasija_id)?.codigo : undefined }))}
            />
          </div>
          {operaBodega && (
            <details className="mb-4" open={enElaboracion && !controles?.length}>
              <summary className="cursor-pointer text-sm link">Cargar control o labor</summary>
              <div className="mt-3">
                <FormControl loteId={l.id} vasijas={(ex ?? []).filter((e) => Number(e.saldo) > 0).map((e) => ({ id: e.vasija_id, codigo: vasija.get(e.vasija_id)?.codigo ?? '?' }))} volver={`/bodega/lotes/${l.id}`} />
              </div>
            </details>
          )}
          {!!controles?.length && (
            <TablaApilada>
              <thead><tr><th>Cuándo</th><th>Vasija</th><th className="text-right">Densidad</th><th className="text-right">°C</th><th className="text-right">°Brix</th><th>Labor</th><th>Notas</th><th></th></tr></thead>
              <tbody>
                {controles.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap">{fecha(c.fecha)} {new Date(new Date(c.fecha).getTime() - 3 * 3600 * 1000).toISOString().slice(11, 16)}</td>
                    <td>{c.vasija_id ? vasija.get(c.vasija_id)?.codigo : '—'}</td>
                    <td className="text-right tabular-nums">{c.densidad != null ? nf(Number(c.densidad), { minimumFractionDigits: 3 }) : ''}</td>
                    <td className="text-right tabular-nums">{c.temperatura ?? ''}</td>
                    <td className="text-right tabular-nums">{c.brix ?? ''}</td>
                    <td>{c.labor ? et(c.labor) : ''}{c.producto && <span className="text-xs text-muted-foreground"> · {c.producto} {c.dosis}</span>}</td>
                    <td className="text-xs text-muted-foreground">{c.notas}</td>
                    <td>
                      {enologo && (
                        <form action={borrarControl}>
                          <input type="hidden" name="id" value={c.id} />
                          <input type="hidden" name="volver" value={`/bodega/lotes/${l.id}`} />
                          <Enviar variante="peligro" confirmar="¿Borrar este control?">Borrar</Enviar>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          )}
        </Panel>
      )}

      {!!recs?.length && (
        <Panel titulo="Recomendaciones" className="mb-6 scroll-mt-4" id="recomendaciones"
          accion={<div className="flex gap-2"><BotonLink href={`/bodega/lotes/${l.id}/asistente`}>Asistente IA</BotonLink><BotonLink href="/bodega/recomendaciones/reglas" variante="secundario">Reglas</BotonLink></div>}>
          <p className="mb-1 text-xs text-muted-foreground">Según los últimos análisis, la última cata y el estado del lote. Orientativas: decide el enólogo.</p>
          <ListaRecomendaciones recs={recs as Recomendacion[]} nombres={Object.fromEntries(parametros.map((p) => [p.codigo, p.nombre]))} enologo={enologo} volver={`/bodega/lotes/${l.id}`} />
        </Panel>
      )}

      <Panel titulo="Análisis de laboratorio" className="mb-6 scroll-mt-4" id="analisis"
        accion={<div className="flex gap-2"><BotonLink href={`/bodega/lotes/${l.id}/asistente`} variante="secundario">Asistente IA</BotonLink>{operaBodega && <BotonLink href={`/bodega/analisis/nuevo?lote=${l.id}`} variante="secundario">Cargar análisis</BotonLink>}</div>}>
        {so2?.so2_molecular != null && (
          <div className={`mb-4 rounded-md border p-3 text-sm ${so2.sentido ? 'border-warning/40 bg-warning/15' : 'border-border bg-muted/50'}`}>
            <div className="font-medium">
              SO₂ molecular {valorAnalisis(so2.so2_molecular, 2)} mg/L
              {so2.molecular_objetivo != null && <span className="font-normal text-muted-foreground"> · objetivo {valorAnalisis(so2.molecular_objetivo, 1)} mg/L para {so2.color ?? 'el vino'}</span>}
              {so2.sentido === 'bajo' && <span className="ml-2"><Insignia tono="alerta">bajo</Insignia></span>}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Con SO₂ libre {valorAnalisis(so2.so2_libre, 0)} mg/L ({fecha(so2.fecha_so2_libre)}) y pH {valorAnalisis(so2.ph, 2)} ({fecha(so2.fecha_ph)}).
              {so2.libre_necesario != null && <> Para llegar al objetivo hace falta un SO₂ libre de {valorAnalisis(so2.libre_necesario, 0)} mg/L.</>}
            </div>
            {!!Number(so2.libre_faltante) && (
              <div className="mt-1 text-xs text-foreground">
                Faltan {valorAnalisis(so2.libre_faltante, 1)} mg/L de libre
                {Number(l.litros) > 0 && <>: unos <b>{valorAnalisis(gramosMetabisulfito(Number(so2.libre_faltante), Number(l.litros)), 0)} g de metabisulfito de potasio</b> para los {litros(l.litros)} del lote</>}.
                <span className="text-muted-foreground"> Orientativo: parte se combina; agregar en etapas, medir de nuevo a las 24-48 h y respetar el máximo de SO₂ total.</span>
              </div>
            )}
          </div>
        )}
        {!!analisis?.length && <p className="mb-2 text-xs text-muted-foreground">Fuera de los límites de alerta (según el color del vino): ▲ alto, ▼ bajo.</p>}
        {!analisis?.length ? <Vacio>Sin análisis cargados.</Vacio> : (
          <TablaApilada>
            <thead>
              <tr>
                <th>Muestra</th><th>Laboratorio</th>
                {colsAnalisis.map((p) => <th key={p.id} className="whitespace-nowrap text-right" title={p.unidad ?? undefined}>{p.nombre}</th>)}
                <th></th>
              </tr>
            </thead>
            <tbody>
              {analisis.map((a) => {
                const det = (a.alertas_detalle ?? {}) as Record<string, string>;
                return (
                  <tr key={a.id} className="align-top">
                    <td className="whitespace-nowrap">{fecha(a.fecha_muestra)}<div className="text-xs text-muted-foreground">{et(a.motivo)}{a.vasija_codigo && ` · ${a.vasija_codigo}`}</div></td>
                    <td className="text-xs">{a.laboratorio ?? '—'}{a.protocolo && <div className="text-muted-foreground">Prot. {a.protocolo}</div>}{a.notas && <div className="italic text-muted-foreground">{a.notas}</div>}</td>
                    {colsAnalisis.map((p) => {
                      const x = valorDe(a, p);
                      const sa = det[p.codigo];
                      return (
                        <td key={p.id} className={`text-right tabular-nums ${sa ? 'font-semibold text-destructive' : ''}`}>
                          {x != null ? valorAnalisis(x, p.decimales) : <span className="text-muted-foreground">—</span>}
                          {sa && <span className="ml-1 text-xs" aria-label={sa}>{flecha(sa)}</span>}
                        </td>
                      );
                    })}
                    <td>
                      {enologo && (
                        <form action={borrarAnalisis}>
                          <input type="hidden" name="id" value={a.id} />
                          <input type="hidden" name="volver" value={`/bodega/lotes/${l.id}`} />
                          <Enviar variante="peligro" confirmar="¿Borrar este análisis con todos sus valores?">Borrar</Enviar>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TablaApilada>
        )}
      </Panel>

      <Panel titulo="Catas" className="mb-6 scroll-mt-4" id="catas"
        accion={operaBodega && <BotonLink href={`/bodega/catas/nueva?lote=${l.id}`} variante="secundario">Cargar cata</BotonLink>}>
        {!catas?.length ? <Vacio>Sin catas cargadas.</Vacio> : <TablaCatas catas={catas as Cata[]} conLote={false} enologo={enologo} volver={`/bodega/lotes/${l.id}`} />}
      </Panel>

      {(!!padres?.length || !!hijos?.length || l.lote_padre_id) && (
        <Panel titulo="Genealogía" className="mb-6">
          <div className="grid items-center gap-4 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
            <div className="space-y-2">
              {(padres ?? []).map((p) => {
                const x = rel.get(p.padre_id);
                return <LoteChip key={p.padre_id} id={p.padre_id} codigo={x?.codigo} detalle={`${litros(p.litros)} · ${x?.composicion ?? ''}`} color={x?.color} />;
              })}
              {!padres?.length && l.lote_padre_id && <LoteChip id={l.lote_padre_id} codigo={rel.get(l.lote_padre_id)?.codigo} detalle="lote de origen" color={rel.get(l.lote_padre_id)?.color} />}
              {!padres?.length && !l.lote_padre_id && <span className="text-xs text-muted-foreground">Lote de origen</span>}
            </div>
            <span className="text-2xl text-muted-foreground">→</span>
            <div className="rounded-lg border-2 border-primary/40 bg-accent px-3 py-2 text-sm">
              <div className="font-semibold">{l.codigo}</div>
              <div className="text-xs text-muted-foreground">{l.composicion}</div>
            </div>
            <span className="text-2xl text-muted-foreground">→</span>
            <div className="space-y-2">
              {(hijos ?? []).map((h) => {
                const x = rel.get(h.lote_id);
                return <LoteChip key={h.lote_id} id={h.lote_id} codigo={x?.codigo} detalle={`${litros(h.litros)} de este lote`} color={x?.color} />;
              })}
              {!hijos?.length && <span className="text-xs text-muted-foreground">Todavía no se usó en otro lote</span>}
            </div>
          </div>
        </Panel>
      )}

      {!!embs?.length && (
        <Panel titulo="Embotellados" className="mb-6">
          <TablaApilada>
            <thead><tr><th>Lote de botella</th><th>Fecha</th><th>Producto</th><th className="text-right">Botellas</th><th className="text-right">Litros</th><th>Depósito</th><th>Estado</th></tr></thead>
            <tbody>
              {embs.map((b) => (
                <tr key={b.id}>
                  <td><Link href={`/bodega/embotellados/${b.id}`} className="link font-medium">{b.codigo}</Link></td>
                  <td>{fecha(b.fecha ?? b.fecha_plan)}</td>
                  <td>{b.producto_nombre}</td>
                  <td className="text-right tabular-nums">{nf((b.botellas ?? b.botellas_plan))}</td>
                  <td className="text-right tabular-nums">{litros(b.litros_usados)}</td>
                  <td>{b.deposito_nombre}</td>
                  <td><Insignia tono={tonoEstado(b.estado)}>{et(b.estado)}</Insignia></td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        </Panel>
      )}

      {costear && (
        <Panel titulo="Costo del lote" className="mb-6 scroll-mt-4" id="costo"
          accion={<Link href="/bodega/costos" className="text-xs text-muted-foreground hover:underline">Todos los costos</Link>}>
          {costo && (
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
              {(['origen', 'insumos', 'elaboracion', 'guarda', 'financiero', 'otros'] as const).map((c) => (
                <Kpi key={c} etiqueta={et(`costo_${c}`)} valor={Number(costo[c]) ? pesos(costo[c]) : '—'} />
              ))}
              <Kpi etiqueta="Total" valor={pesos(costo.total)} detalle={litros(costo.litros)} />
              <Kpi etiqueta="Por litro" valor={costo.costo_litro == null ? '—' : pesos(costo.costo_litro)} tono={costo.incompleto ? 'peligro' : 'neutro'}
                detalle={costo.incompleto ? 'incompleto: falta algún precio' : 'a hoy'} />
            </div>
          )}
          <div className="grid gap-6 lg:grid-cols-2">
            <form action={guardarOrigenLote} className="space-y-2">
              <input type="hidden" name="lote_id" value={l.id} />
              <div className="text-xs font-medium text-muted-foreground">Precio de origen del vino que entró sin uva</div>
              <p className="text-xs text-muted-foreground">Saldo inicial, vino comprado a granel o recibido de un productor sin liquidación. La uva encubada se costea sola.</p>
              <div className="flex flex-wrap items-end gap-2">
                <Campo etiqueta="$ por litro"><input name="precio_litro" type="number" step="any" min={0} defaultValue={origenLote?.precio_litro ?? ''} className="input w-36" /></Campo>
                <Campo etiqueta="Notas" className="flex-1"><input name="notas" defaultValue={origenLote?.notas ?? ''} className="input w-full" /></Campo>
                <Enviar variante="secundario">Guardar</Enviar>
              </div>
            </form>
            <form action={agregarCargoLote} className="space-y-2">
              <input type="hidden" name="lote_id" value={l.id} />
              <div className="text-xs font-medium text-muted-foreground">Agregar un cargo a mano</div>
              <div className="grid gap-2 md:grid-cols-4">
                <Campo etiqueta="Fecha"><input name="fecha" type="date" defaultValue={hoy()} max={hoy()} className="input w-full" /></Campo>
                <Campo etiqueta="Concepto">
                  <select name="concepto" className="input w-full">
                    {['otros', 'origen', 'insumos', 'elaboracion', 'guarda'].map((c) => <option key={c} value={c}>{et(`costo_${c}`)}</option>)}
                  </select>
                </Campo>
                <Campo etiqueta="Importe $"><input name="importe" type="number" step="any" required className="input w-full" /></Campo>
                <Campo etiqueta="Detalle"><input name="descripcion" required className="input w-full" placeholder="Flete, análisis…" /></Campo>
              </div>
              <Enviar variante="secundario">Agregar cargo</Enviar>
            </form>
          </div>
          {!!cargos?.length && (
            <div className="mt-4">
              <TablaApilada>
                <thead><tr><th>Fecha</th><th>Concepto</th><th>Detalle</th><th className="text-right">Importe</th><th></th></tr></thead>
                <tbody>
                  {cargos.map((c) => (
                    <tr key={c.id}>
                      <td>{fecha(c.fecha)}</td><td>{et(`costo_${c.concepto}`)}</td><td>{c.descripcion}</td>
                      <td className="text-right tabular-nums">{pesos(c.importe)}</td>
                      <td>
                        <form action={borrarCargoLote}>
                          <input type="hidden" name="id" value={c.id} /><input type="hidden" name="volver" value={`/bodega/lotes/${l.id}`} />
                          <Enviar variante="secundario">Borrar</Enviar>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TablaApilada>
            </div>
          )}
        </Panel>
      )}

      {!!recall.length && (
        <Panel titulo="Dónde está este vino embotellado (recall)" className="mb-6">
          <p className="mb-3 text-xs text-muted-foreground">Incluye los lotes que salieron de este (cortes, divisiones, cambios de dueño). La asignación de botellas a pedidos es automática (primero el stock más viejo).</p>
          <TablaApilada>
            <thead><tr><th>Lote de vino</th><th>Lote de botella</th><th>Fecha</th><th>Producto</th><th className="text-right">Botellas</th><th className="text-right">En depósitos</th><th className="text-right">Entregadas</th><th className="text-right">Distribuidores</th></tr></thead>
            <tbody>
              {recall.map((r) => (
                <tr key={r.embotellado_id!}>
                  <td>{r.nivel === 0 ? r.lote_codigo : <Link href={`/bodega/lotes/${r.lote_id}`} className="link">{r.lote_codigo}</Link>}</td>
                  <td><Link href={`/bodega/embotellados/${r.embotellado_id}`} className="link font-medium">{r.lote_botella}</Link></td>
                  <td>{fecha(r.fecha_embotellado)}</td>
                  <td>{r.producto}</td>
                  <td className="text-right tabular-nums">{nf(Number(r.botellas ?? 0))}</td>
                  <td className="text-right tabular-nums">{nf(Number(r.en_depositos))}</td>
                  <td className="text-right tabular-nums">{nf(Number(r.botellas_entregadas))}</td>
                  <td className="text-right tabular-nums">{r.distribuidores}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        </Panel>
      )}

      {(!!usos?.length || operaBodega) && (
        <Panel titulo="Insumos usados" className="mb-6"
          accion={operaBodega && <BotonLink href={`/bodega/insumos?lote=${l.id}`} variante="secundario">Registrar uso</BotonLink>}>
          {!usos?.length ? <Vacio>Sin insumos enológicos registrados.</Vacio> : (
            <TablaApilada>
              <thead><tr><th>Nº</th><th>Fecha</th><th>Insumo</th><th className="text-right">Cantidad</th><th>Notas</th></tr></thead>
              <tbody>
                {usos.map((u) => (
                  <tr key={u.id} className={u.anulado ? 'text-muted-foreground line-through' : ''}>
                    <td>{u.numero}</td><td>{fecha(u.fecha)}</td>
                    <td>{u.insumo_nombre}{u.movimiento_id && <span className="ml-1 text-xs text-muted-foreground">(tratamiento)</span>}</td>
                    <td className="text-right tabular-nums">{nf(Number(u.cantidad), { maximumFractionDigits: 3 })} {u.unidad}</td>
                    <td className="text-xs">{u.notas}</td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          )}
        </Panel>
      )}

      <Panel titulo="Historial" className="mb-6">
        {!movs?.length ? <Vacio>Sin movimientos.</Vacio> : (
          <TablaApilada>
            <thead><tr><th>Nº</th><th>Fecha</th><th>Tipo</th><th>Vasijas</th><th>Motivo</th><th>Por</th><th>Estado</th></tr></thead>
            <tbody>
              {movs.map((m) => {
                const anulado = m.estado === 'anulado' || !!m.anulado_por_mov;
                return (
                  <tr key={m.id} className={anulado ? 'text-muted-foreground line-through' : ''}>
                    <td><Link href={`/bodega/movimientos?n=${m.numero}`} className="link">{m.numero}</Link></td>
                    <td>{fecha(m.fecha_efecto)}</td>
                    <td>{et(m.tipo)}</td>
                    <td className="text-xs tabular-nums">
                      {enMov(m.id).map((i) => `${vasija.get(i.vasija_id)?.codigo ?? '?'} ${Number(i.litros) > 0 ? '+' : ''}${nf(Number(i.litros))}`).join(', ')}
                    </td>
                    <td className="text-xs text-muted-foreground">{m.motivo}</td>
                    <td className="text-xs text-muted-foreground">{m.creado_por_nombre}</td>
                    <td><Insignia tono={tonoEstado(anulado ? 'anulado' : m.estado)}>{anulado ? 'Anulado' : et(m.estado)}</Insignia></td>
                  </tr>
                );
              })}
            </tbody>
          </TablaApilada>
        )}
      </Panel>

      <Panel titulo={enologo ? 'Datos del lote' : 'Datos del lote (los edita el enólogo)'}>
        <form action={guardarLote} className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
          <input type="hidden" name="id" value={l.id} />
          <Campo etiqueta="Nombre" className="lg:col-span-2"><input name="nombre" defaultValue={l.nombre ?? ''} disabled={!enologo} className="input w-full" /></Campo>
          <Campo etiqueta="Estado">
            <select name="estado" defaultValue={l.estado} disabled={!enologo} className="input w-full">{ESTADOS_LOTE.map((e) => <option key={e} value={e}>{et(e)}</option>)}</select>
          </Campo>
          <Campo etiqueta="Color">
            <select name="color" defaultValue={l.color ?? ''} disabled={!enologo} className="input w-full"><option value="">—</option>{COLORES_VINO.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
          </Campo>
          <Campo etiqueta="Tipificación" className="lg:col-span-2"><input name="tipificacion" defaultValue={l.tipificacion ?? ''} disabled={!enologo} className="input w-full" placeholder="Reserva, joven, base espumante…" /></Campo>
          <Campo etiqueta="Notas" className="md:col-span-3 lg:col-span-5"><input name="notas" defaultValue={l.notas ?? ''} disabled={!enologo} className="input w-full" /></Campo>
          {enologo && <div className="flex items-end"><Enviar>Guardar</Enviar></div>}
        </form>
      </Panel>
    </>
  );
}

function LoteChip({ id, codigo, detalle, color }: { id: string; codigo?: string; detalle: string; color?: string | null }) {
  return (
    <Link href={`/bodega/lotes/${id}`} className="block rounded-lg border border-border px-3 py-2 text-sm hover:border-primary/40">
      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: colorVino(color) }} />
      <span className="font-medium">{codigo ?? '…'}</span>
      <div className="truncate text-xs text-muted-foreground">{detalle}</div>
    </Link>
  );
}
