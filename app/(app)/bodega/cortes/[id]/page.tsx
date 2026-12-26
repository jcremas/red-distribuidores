import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { EscenaTrasvase, GuardarEscenaAlEnviar, RepeticionTrasvase } from '@/components/svi/trasvase';
import { armarEscenaCorte } from '@/lib/escena-trasvase';
import { notFound } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, litros, numero, nf } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { aplicarMezclaCorte, aprobarCorte, descartarCorte, ejecutarCorte, guardarCorte, guardarPruebaCorte } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

type Control = { nivel: 'bloqueo' | 'alerta'; control: string; detalle: string };
type Estimado = {
  parametro_id: string; codigo: string; nombre: string; unidad: string | null; decimales: number; metodo: string;
  valor: number | null; minimo: number | null; maximo: number | null; cubre_pct: number; fuera: string | null; prueba: number | null;
};
type Comp = { varietal: string; anada: number | null; origen: string | null; pct: number };
type Etiqueta = { nombre: string | null; tipo: string; avisos: string[]; regla?: { pct_varietal: number; pct_anada: number; max_variedades: number; pct_indicar: number; fuente: string | null } };
type Sugerencia = {
  rango: number; puntaje: number;
  mezcla: { lote_id: string; codigo: string; pct: number; litros: number }[];
  estimado: { codigo: string; objetivo: number; estimado: number | null }[];
  composicion: { varietal: string; pct: number }[];
};
type SP = {
  ok?: string; error?: string; opt?: string; total?: string; var?: string; var_min?: string; anada?: string; anada_min?: string;
  [k: string]: string | undefined;
};

const COLOR_NIVEL = { bloqueo: 'border-destructive/30 bg-destructive/10 text-destructive', alerta: 'border-warning/40 bg-warning/15 text-warning-foreground' };
const METODO: Record<string, string> = {
  ponderado: 'Promedio por litros',
  aproximado: 'Promedio por litros (aproximado: la mezcla puede precipitar o reaccionar)',
  rango: 'Solo rango orientativo (no se mezcla en forma lineal)',
};
const OBJETIVOS = ['alcohol', 'acidez_total', 'azucar', 'acidez_volatil', 'extracto_seco'];
const num = (s: string | undefined) => {
  if (!s) return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : null;
};
const fmt = (n: number | null | undefined, d = 2) => (n == null ? '—' : nf(Number(n), { maximumFractionDigits: d }));

export default async function Corte({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, enologo, jefeEnologia } = await sesionBodega();
  const { data: c } = await supabase.from('v_cortes').select('*').eq('id', id).maybeSingle();
  if (!c) notFound();
  const borrador = c.estado === 'borrador';
  const editable = borrador && enologo;

  const [{ data: cl }, { data: cd }, { data: comp }, { data: est }, { data: etq }, { data: ctrl }] = await Promise.all([
    supabase.from('corte_vino_lotes').select('lote_id,litros,min_pct,max_pct').eq('corte_id', id),
    supabase.from('corte_vino_destinos').select('vasija_id,litros').eq('corte_id', id),
    supabase.rpc('composicion_corte', { p_corte: id }),
    supabase.rpc('estimar_corte', { p_corte: id }),
    supabase.rpc('etiqueta_corte', { p_corte: id }),
    c.estado === 'borrador' ? supabase.rpc('controles_corte', { p_corte: id }) : Promise.resolve({ data: [] as Control[] }),
  ]);
  const comps = (cl ?? []).sort((a, b) => Number(b.litros) - Number(a.litros));
  const loteIds = comps.map((x) => x.lote_id);
  const [{ data: lotesInfo }, { data: candidatos }, { data: vasijas }, { data: ultimos }] = await Promise.all([
    loteIds.length ? supabase.from('v_lotes').select('id,codigo,nombre,estado,color,composicion,litros,reservado').in('id', loteIds) : Promise.resolve({ data: [] as never[] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    editable ? traerTodo<any>(() => supabase.from('v_lotes').select('id,codigo,nombre,composicion,litros,reservado').is('propietario_id', null).gt('litros', 0).order('codigo').order('id')).then((data) => ({ data })) : Promise.resolve({ data: [] as never[] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    editable || (cd ?? []).length ? traerTodo<any>(() => supabase.from('v_vasijas').select('id,codigo,tipo,capacidad_l,litros,lote_id,lote_codigo,estado,activo').order('codigo').order('id')).then((data) => ({ data })) : Promise.resolve({ data: [] as never[] }),
    loteIds.length ? supabase.from('v_analisis_ultimos').select('lote_id,codigo,valor').in('lote_id', loteIds) : Promise.resolve({ data: [] as never[] }),
  ]);
  const info = new Map((lotesInfo ?? []).map((l) => [l.id, l]));
  const vas = new Map((vasijas ?? []).map((v) => [v.id, v]));
  const ult = new Map((ultimos ?? []).map((u) => [`${u.lote_id}:${u.codigo}`, u.valor]));
  const total = comps.reduce((a, x) => a + Number(x.litros), 0);
  const estimados = (est ?? []) as Estimado[];
  const etiqueta = (etq ?? { nombre: null, tipo: 'sin_datos', avisos: [] }) as Etiqueta;
  const controles = (ctrl ?? []) as Control[];
  const bloqueos = controles.filter((x) => x.nivel === 'bloqueo');
  const composicion = (comp ?? []) as Comp[];
  const vasijasLibres = (vasijas ?? []).filter((v) => v.activo && v.estado === 'operativa' && (Number(v.litros) === 0 || loteIds.includes(v.lote_id ?? '')) && !(cd ?? []).some((d) => d.vasija_id === v.id));
  // Vista previa (solo dibujo): lotes → vasijas de destino, con lo guardado en el corte
  const escena = c.estado === 'borrador' || c.estado === 'aprobado'
    ? armarEscenaCorte(
        comps.map((x) => ({ codigo: info.get(x.lote_id)?.codigo ?? '?', litrosLote: info.get(x.lote_id)?.litros == null ? null : Number(info.get(x.lote_id)!.litros), litros: Number(x.litros) })),
        (cd ?? []).map((d) => ({ vasija_id: d.vasija_id, litros: Number(d.litros) })),
        new Map((vasijas ?? []).map((v) => [v.id, { codigo: v.codigo, tipo: v.tipo ?? null, capacidad: v.capacidad_l == null ? null : Number(v.capacidad_l), litros: v.litros == null ? null : Number(v.litros), lote: v.lote_codigo ?? null }])),
      )
    : null;
  const loteCols = ['alcohol', 'acidez_total', 'ph', 'so2_libre', 'so2_total'];

  // Optimizador (GET: no guarda nada hasta que se aplica una sugerencia)
  let sugerencias: Sugerencia[] = [];
  let errorOpt: string | null = null;
  const objetivos = OBJETIVOS.map((k) => ({ codigo: k, valor: num(sp[`o_${k}`]) })).filter((o) => o.valor != null);
  if (editable && sp.opt) {
    const { data, error } = await supabase.rpc('sugerir_corte', {
      p_corte: id,
      p: {
        total_litros: num(sp.total) ?? total,
        parametros: objetivos,
        varietales: sp.var ? [{ varietal: sp.var, min_pct: num(sp.var_min) ?? 0 }] : [],
        anada: sp.anada ? { anada: num(sp.anada), min_pct: num(sp.anada_min) ?? 0 } : null,
      },
    });
    if (error) errorOpt = error.message;
    else sugerencias = (data ?? []) as Sugerencia[];
  }
  const varietales = [...new Set(composicion.map((x) => x.varietal))];
  const anadas = [...new Set(composicion.map((x) => x.anada).filter((x): x is number => x != null))];
  const nombreParam = new Map(estimados.map((e) => [e.codigo, e]));

  return (
    <>
      <Encabezado sobre="Bodega · Vino"
        titulo={`Corte ${c.codigo}${c.nombre ? ` · ${c.nombre}` : ''}`}
        bajada={<>
          <Link href="/bodega/cortes" className="link">← Cortes</Link> · <Insignia tono={tonoEstado(c.estado)}>{et(c.estado)}</Insignia>
          {c.lote_id && c.estado === 'ejecutado' && <> · nació el lote <Link href={`/bodega/lotes/${c.lote_id}`} className="link">{c.lote_codigo}</Link></>}
          {c.movimiento_numero && <> · movimiento <Link href="/bodega/movimientos" className="link">#{c.movimiento_numero}</Link> ({et(c.movimiento_estado)})</>}
        </>}
      />
      <Aviso sp={sp} />
      {sp.ok && c.estado === 'ejecutado' && <RepeticionTrasvase clave={`corte:${c.id}`} confirmado={`Corte ejecutado · ${c.codigo}`} />}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="Litros del corte" valor={litros(total)} detalle={`${comps.filter((x) => Number(x.litros) > 0).length} lotes con litros`} />
        <Kpi etiqueta="Etiqueta posible" valor={<span className="text-lg">{etiqueta.nombre ?? 'Sin variedad'}</span>} detalle={et(etiqueta.tipo)} />
        <Kpi etiqueta="Corte de prueba" valor={<span className="text-lg">{c.prueba_fecha ? fecha(c.prueba_fecha) : '—'}</span>} detalle={c.prueba_puntaje != null ? `${c.prueba_puntaje} pts` : 'sin cargar'} />
        <Kpi etiqueta="Planificó" valor={<span className="text-lg">{c.creado_por_nombre ?? '—'}</span>}
          detalle={c.aprobado_en ? `aprobó ${c.aprobado_por_nombre ?? '—'} · ${fecha(c.aprobado_en)}` : 'sin aprobar'} />
      </div>

      {editable ? (
        <Panel titulo="Borrador" className="mb-6" id="borrador">
          <form action={guardarCorte} className="space-y-4">
            <input type="hidden" name="id" value={c.id} />
            <div className="grid gap-3 md:grid-cols-5">
              <Campo etiqueta="Nombre del corte"><input name="nombre" defaultValue={c.nombre ?? ''} className="input w-full" /></Campo>
              <Campo etiqueta="Nombre del lote que nace"><input name="nombre_lote" defaultValue={c.nombre_lote ?? ''} className="input w-full" placeholder={etiqueta.nombre ?? ''} /></Campo>
              <Campo etiqueta="Color">
                <select name="color" defaultValue={c.color ?? ''} className="input w-full">
                  <option value="">—</option>
                  {['tinto', 'blanco', 'rosado', 'naranjo'].map((x) => <option key={x} value={x}>{et(x)}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Estado del lote nuevo" ayuda="Vacío: el menos avanzado de los componentes">
                <select name="estado_lote" defaultValue={c.estado_lote ?? ''} className="input w-full">
                  <option value="">Automático</option>
                  {['vino_nuevo', 'en_crianza', 'estabilizado', 'listo'].map((x) => <option key={x} value={x}>{et(x)}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Fecha prevista"><input type="date" name="fecha_plan" defaultValue={c.fecha_plan ?? ''} className="input w-full" /></Campo>
            </div>

            <fieldset className="rounded-lg border border-border p-3">
              <legend className="px-1 text-xs font-medium text-muted-foreground">Lotes candidatos: litros de cada uno, o un total y el % de cada uno</legend>
              <div className="mb-2 flex items-end gap-2 text-sm">
                <Campo etiqueta="Total (si cargás %)"><input name="total" inputMode="decimal" className="input w-32 text-right" placeholder={String(total || '')} /></Campo>
              </div>
              {!comps.length ? <p className="text-sm text-muted-foreground">Sumá al menos dos lotes.</p> : (
                <TablaApilada>
                  <thead>
                    <tr>
                      <th>Lote</th><th>Composición</th><th className="text-right">Disponible</th>
                      {loteCols.map((k) => <th key={k} className="text-right">{nombreParam.get(k)?.nombre ?? et(k)}</th>)}
                      <th className="text-right">Litros</th><th className="text-right">%</th><th className="text-right">Mín %</th><th className="text-right">Máx %</th><th>Quitar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comps.map((x) => {
                      const l = info.get(x.lote_id);
                      return (
                        <tr key={x.lote_id}>
                          <td className="whitespace-nowrap"><input type="hidden" name="lote_id" value={x.lote_id} />
                            <Link href={`/bodega/lotes/${x.lote_id}`} className="link font-medium">{l?.codigo}</Link>
                            {l?.nombre && <div className="text-xs text-muted-foreground">{l.nombre} · {et(l.estado)}</div>}
                          </td>
                          <td className="text-xs">{l?.composicion ?? '—'}</td>
                          <td className="whitespace-nowrap text-right tabular-nums">{litros(Number(l?.litros ?? 0) - Number(l?.reservado ?? 0))}</td>
                          {loteCols.map((k) => <td key={k} className="text-right tabular-nums">{fmt(ult.get(`${x.lote_id}:${k}`) as number | undefined)}</td>)}
                          <td className="text-right"><input name="litros_lote" inputMode="decimal" defaultValue={Number(x.litros) ? String(x.litros).replace('.', ',') : ''} className="input w-28 text-right tabular-nums" /></td>
                          <td className="text-right"><input name="pct_lote" inputMode="decimal" placeholder={total ? fmt((100 * Number(x.litros)) / total, 1) : ''} className="input w-20 text-right tabular-nums" /></td>
                          <td className="text-right"><input name="min_pct" inputMode="decimal" defaultValue={x.min_pct ?? ''} className="input w-16 text-right" /></td>
                          <td className="text-right"><input name="max_pct" inputMode="decimal" defaultValue={x.max_pct ?? ''} className="input w-16 text-right" /></td>
                          <td className="text-center"><input type="checkbox" name="quitar" value={x.lote_id} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TablaApilada>
              )}
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <Campo etiqueta="Sumar un lote">
                  <select name="nuevo_lote" defaultValue="" className="input w-96 max-w-full">
                    <option value="">—</option>
                    {(candidatos ?? []).filter((l) => !loteIds.includes(l.id)).map((l) => (
                      <option key={l.id} value={l.id}>{l.codigo}{l.nombre ? ` · ${l.nombre}` : ''} · {l.composicion ?? 's/composición'} · disp. {numero(Number(l.litros) - Number(l.reservado ?? 0))} L</option>
                    ))}
                  </select>
                </Campo>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Mín / Máx %: límites para el optimizador (y alerta si el corte queda afuera). Si cargás el % de un lote junto con el total, manda el %.</p>
            </fieldset>

            <fieldset className="rounded-lg border border-border p-3">
              <legend className="px-1 text-xs font-medium text-muted-foreground">Vasijas de destino (con una sola, recibe todo)</legend>
              {(cd ?? []).length > 0 && (
                <TablaApilada>
                  <thead><tr><th>Vasija</th><th className="text-right">Capacidad</th><th>Hoy tiene</th><th className="text-right">Recibe</th><th>Quitar</th></tr></thead>
                  <tbody>
                    {(cd ?? []).map((d) => {
                      const v = vas.get(d.vasija_id);
                      return (
                        <tr key={d.vasija_id}>
                          <td className="font-medium">{v?.codigo}<input type="hidden" name="dest_vasija" value={d.vasija_id} /></td>
                          <td className="text-right tabular-nums">{litros(v?.capacidad_l)}</td>
                          <td className="text-xs">{Number(v?.litros ?? 0) > 0 ? `${litros(v?.litros)} de ${v?.lote_codigo ?? 'varios lotes'}` : 'vacía'}</td>
                          <td className="text-right"><input name="dest_litros" inputMode="decimal" defaultValue={String(d.litros).replace('.', ',')} className="input w-28 text-right tabular-nums" /></td>
                          <td className="text-center"><input type="checkbox" name="quitar" value={d.vasija_id} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TablaApilada>
              )}
              <div className="mt-2">
                <Campo etiqueta="Sumar una vasija (vacías u ocupadas por un lote del corte)">
                  <select name="nueva_vasija" defaultValue="" className="input w-96 max-w-full">
                    <option value="">—</option>
                    {vasijasLibres.map((v) => <option key={v.id} value={v.id}>{v.codigo} · {numero(v.capacidad_l)} L{Number(v.litros) > 0 ? ` · tiene ${numero(v.litros)} L de ${v.lote_codigo}` : ' · vacía'}</option>)}
                  </select>
                </Campo>
              </div>
            </fieldset>
            <Campo etiqueta="Notas"><textarea name="notas" defaultValue={c.notas ?? ''} rows={2} className="input w-full" /></Campo>
            <Enviar>Guardar y recalcular</Enviar>
          </form>
        </Panel>
      ) : (
        <Panel titulo="Lotes del corte" className="mb-6">
          <TablaApilada>
            <thead><tr><th>Lote</th><th>Composición</th><th className="text-right">Litros</th><th className="text-right">%</th></tr></thead>
            <tbody>
              {comps.filter((x) => Number(x.litros) > 0).map((x) => (
                <tr key={x.lote_id}>
                  <td><Link href={`/bodega/lotes/${x.lote_id}`} className="link">{info.get(x.lote_id)?.codigo}</Link></td>
                  <td className="text-xs">{info.get(x.lote_id)?.composicion ?? '—'}</td>
                  <td className="text-right tabular-nums">{litros(x.litros)}</td>
                  <td className="text-right tabular-nums">{fmt((100 * Number(x.litros)) / (total || 1), 1)} %</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
          <p className="mt-2 text-sm text-muted-foreground">Destino: {(cd ?? []).map((d) => `${vas.get(d.vasija_id)?.codigo ?? '—'} (${litros(d.litros)})`).join(' · ') || '—'}</p>
          {c.notas && <p className="mt-1 text-sm text-muted-foreground">{c.notas}</p>}
        </Panel>
      )}

      {escena && escena.estado !== 'vacia' && (
        <div className="mb-6">
          <EscenaTrasvase escena={escena} rotulo={c.estado === 'aprobado' ? 'Vista previa · aprobado, falta registrar que se hizo' : `Vista previa · no registrada${editable ? ' · según lo guardado' : ''}`} />
        </div>
      )}

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Panel titulo="Composición resultante">
          {!composicion.length ? <Vacio>Cargá litros a los lotes.</Vacio> : (
            <TablaApilada>
              <thead><tr><th>Varietal</th><th>Añada</th><th>Origen</th><th className="text-right">%</th></tr></thead>
              <tbody>
                {composicion.map((x, i) => (
                  <tr key={i}><td>{x.varietal}</td><td>{x.anada ?? '—'}</td><td>{x.origen ?? '—'}</td><td className="text-right tabular-nums">{fmt(x.pct, 2)} %</td></tr>
                ))}
              </tbody>
            </TablaApilada>
          )}
        </Panel>
        <Panel titulo="Etiqueta">
          <p className="text-lg font-semibold">{etiqueta.nombre ?? 'No se puede nombrar la variedad'}</p>
          <p className="mb-2 text-sm text-muted-foreground">{et(etiqueta.tipo)}</p>
          {etiqueta.avisos?.length > 0 && <ul className="mb-2 list-disc pl-5 text-sm text-warning-foreground">{etiqueta.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>}
          {etiqueta.regla && (
            <p className="text-xs text-muted-foreground">
              Regla: {numero(etiqueta.regla.pct_varietal)} % para nombrar una variedad (o hasta {etiqueta.regla.max_variedades} en orden decreciente que sumen ese %),
              {' '}{numero(etiqueta.regla.pct_anada)} % para la añada; se indica el % de una variedad nombrada con menos de {numero(etiqueta.regla.pct_indicar)} %.
              {etiqueta.regla.fuente ? ` Fuente: ${etiqueta.regla.fuente}.` : ''} Es orientativo: confirmá con la norma vigente antes de imprimir.
            </p>
          )}
        </Panel>
      </div>

      <Panel titulo="Análisis estimado" className="mb-6">
        {!estimados.length ? <Vacio>Los lotes no tienen análisis cargados: no hay con qué estimar.</Vacio> : (
          <>
            <TablaApilada>
              <thead><tr><th>Parámetro</th><th>Cómo se estima</th><th className="text-right">Estimado</th><th className="text-right">Rango de los lotes</th><th className="text-right">Datos</th><th className="text-right">Corte de prueba</th><th></th></tr></thead>
              <tbody>
                {estimados.map((e) => (
                  <tr key={e.codigo}>
                    <td>{e.nombre}{e.unidad ? <span className="text-xs text-muted-foreground"> ({e.unidad})</span> : null}</td>
                    <td className="text-xs text-muted-foreground">{METODO[e.metodo] ?? e.metodo}</td>
                    <td className="text-right tabular-nums">{e.valor != null ? <>{fmt(e.valor, e.decimales)} <span className="text-xs text-muted-foreground">estimado</span></> : '—'}</td>
                    <td className="text-right tabular-nums">{fmt(e.minimo, e.decimales)} – {fmt(e.maximo, e.decimales)}</td>
                    <td className="text-right tabular-nums">{Number(e.cubre_pct) < 100 ? <span className="text-warning-foreground">{fmt(e.cubre_pct, 0)} % del vino</span> : 'completo'}</td>
                    <td className="text-right tabular-nums">
                      {e.prueba != null ? <>{fmt(e.prueba, e.decimales)}{e.valor != null && <span className="text-xs text-muted-foreground"> ({Number(e.prueba) - Number(e.valor) >= 0 ? '+' : ''}{fmt(Number(e.prueba) - Number(e.valor), e.decimales)})</span>}</> : '—'}
                    </td>
                    <td>{e.fuera && <Insignia tono="peligro">{e.fuera}</Insignia>}</td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
            <p className="mt-2 text-xs text-muted-foreground">
              Se usa el último análisis de cada lote. Lo estimado es orientativo y nunca habilita una operación: para pH, color y SO₂ libre solo se muestra el rango, porque no se mezclan en forma lineal (el SO₂ libre se combina, el pH depende de la capacidad buffer). Medilo en el corte de prueba.
            </p>
          </>
        )}
      </Panel>

      {borrador && (
        <Panel titulo="Controles" className="mb-6">
          {!controles.length ? <p className="text-sm text-success">Sin observaciones.</p> : (
            <ul className="space-y-2">
              {controles.map((x, i) => <li key={i} className={`rounded-lg border px-3 py-2 text-sm ${COLOR_NIVEL[x.nivel]}`}><span className="font-semibold">{x.control}:</span> {x.detalle}</li>)}
            </ul>
          )}
        </Panel>
      )}

      {editable && (
        <Panel titulo="Optimizador: sugerir proporciones" className="mb-6" id="optimizador">
          <form className="space-y-3" action={`/bodega/cortes/${c.id}#optimizador`}>
            <input type="hidden" name="opt" value="1" />
            <div className="grid gap-3 md:grid-cols-6">
              <Campo etiqueta="Litros del corte"><input name="total" inputMode="decimal" defaultValue={sp.total ?? (total || '')} className="input w-full" required /></Campo>
              {OBJETIVOS.map((k) => (
                <Campo key={k} etiqueta={`${nombreParam.get(k)?.nombre ?? et(k)} objetivo`}><input name={`o_${k}`} inputMode="decimal" defaultValue={sp[`o_${k}`] ?? ''} className="input w-full" /></Campo>
              ))}
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <Campo etiqueta="Varietal mínimo">
                <select name="var" defaultValue={sp.var ?? ''} className="input w-full">
                  <option value="">—</option>
                  {varietales.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="… con al menos (%)"><input name="var_min" inputMode="decimal" defaultValue={sp.var_min ?? '85'} className="input w-full" /></Campo>
              <Campo etiqueta="Añada">
                <select name="anada" defaultValue={sp.anada ?? ''} className="input w-full">
                  <option value="">—</option>
                  {anadas.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="… con al menos (%)"><input name="anada_min" inputMode="decimal" defaultValue={sp.anada_min ?? '85'} className="input w-full" /></Campo>
            </div>
            <p className="text-xs text-muted-foreground">
              Prueba todas las proporciones (de a 1 % con hasta 3 lotes, de a 2 % con 4, de a 5 % con 5, de a 10 % con 6) dentro de los Mín / Máx % y del disponible de cada lote,
              y ordena por cercanía a los objetivos (la diferencia relativa de cada parámetro al cuadrado). Es cálculo, no IA. Para que lo vea en la composición, los lotes del borrador tienen que estar sumados (aunque sea con 0 L).
            </p>
            <button className="btn-sec">Buscar proporciones</button>
          </form>
          {errorOpt && <p className="mt-3 text-sm text-destructive">{errorOpt}</p>}
          {sp.opt && !errorOpt && !sugerencias.length && <p className="mt-3 text-sm text-muted-foreground">Ninguna combinación cumple las condiciones: aflojá los mínimos o los límites por lote.</p>}
          {sugerencias.length > 0 && (
            <div className="mt-4">
              <TablaApilada>
                <thead><tr><th>#</th><th>Proporciones</th><th>Estimado vs objetivo</th><th>Varietales</th><th className="text-right">Desvío</th><th></th></tr></thead>
                <tbody>
                  {sugerencias.map((s) => (
                    <tr key={s.rango}>
                      <td>{s.rango}</td>
                      <td className="text-xs">{s.mezcla.map((m) => `${m.codigo} ${fmt(m.pct, 0)} % (${numero(m.litros)} L)`).join(' · ')}</td>
                      <td className="text-xs">{s.estimado.map((e) => `${nombreParam.get(e.codigo)?.nombre ?? e.codigo}: ${fmt(e.estimado, 2)} / ${fmt(e.objetivo, 2)}`).join(' · ') || '—'}</td>
                      <td className="text-xs">{s.composicion.map((v) => `${v.varietal} ${fmt(v.pct, 1)} %`).join(' · ')}</td>
                      <td className="text-right tabular-nums">{fmt(s.puntaje, 4)}</td>
                      <td>
                        <form action={aplicarMezclaCorte}>
                          <input type="hidden" name="id" value={c.id} />
                          <input type="hidden" name="mezcla" value={JSON.stringify(s.mezcla.map((m) => ({ lote_id: m.lote_id, litros: m.litros })))} />
                          <Enviar variante="secundario">Aplicar</Enviar>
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

      {(borrador || c.estado === 'aprobado') && enologo && (
        <Panel titulo="Corte de prueba" className="mb-6" id="prueba">
          <form action={guardarPruebaCorte} className="space-y-3">
            <input type="hidden" name="id" value={c.id} />
            <p className="text-xs text-muted-foreground">La muestra armada en el laboratorio con estas proporciones: cargá lo medido para compararlo con lo estimado.</p>
            <div className="grid gap-3 md:grid-cols-6">
              <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={c.prueba_fecha ?? hoy()} className="input w-full" /></Campo>
              <Campo etiqueta="Puntaje (0–100)"><input name="puntaje" inputMode="decimal" defaultValue={c.prueba_puntaje ?? ''} className="input w-full" /></Campo>
              {estimados.map((e) => (
                <Campo key={e.codigo} etiqueta={`${e.nombre}${e.unidad ? ` (${e.unidad})` : ''}`}>
                  <input name={`v_${e.codigo}`} inputMode="decimal" defaultValue={e.prueba != null ? String(e.prueba).replace('.', ',') : ''} className="input w-full" />
                </Campo>
              ))}
            </div>
            <Campo etiqueta="Notas de cata"><textarea name="notas" rows={2} defaultValue={c.prueba_notas ?? ''} className="input w-full" /></Campo>
            <Enviar variante="secundario">Guardar corte de prueba</Enviar>
          </form>
        </Panel>
      )}
      {!enologo && c.prueba_notas && <Panel titulo="Corte de prueba" className="mb-6"><p className="text-sm">{c.prueba_notas}</p></Panel>}

      {borrador && (
        <Panel titulo="Aprobación" className="mb-6">
          {jefeEnologia ? (
            bloqueos.length ? <p className="text-sm text-destructive">No se puede aprobar todavía: resolvé los bloqueos de arriba.</p> : (
              <form action={aprobarCorte} className="space-y-2">
                <input type="hidden" name="id" value={c.id} />
                <p className="text-sm text-muted-foreground">
                  Al aprobar se registra el movimiento de corte como pendiente: los litros quedan reservados y nace el lote {c.nombre_lote || etiqueta.nombre ? `«${c.nombre_lote ?? etiqueta.nombre}»` : 'nuevo'} (sin vino hasta que se ejecute).
                  {controles.length > 0 && ` Hay ${controles.length} alerta(s) arriba.`}
                </p>
                <Enviar confirmar="¿Aprobar el corte y reservar los litros?">Aprobar corte</Enviar>
              </form>
            )
          ) : <p className="text-sm text-muted-foreground">Lo aprueba el jefe de enología. Hasta entonces el borrador no reserva vino.</p>}
        </Panel>
      )}

      {c.estado === 'aprobado' && (
        <Panel titulo="Ejecución" className="mb-6">
          {enologo ? (
            <form action={ejecutarCorte} className="space-y-2">
              <input type="hidden" name="id" value={c.id} />
              {escena?.estado === 'ok' && <GuardarEscenaAlEnviar clave={`corte:${c.id}`} escena={escena} />}
              <p className="text-sm text-muted-foreground">Cuando el vino ya está en la vasija de destino, confirmá: el movimiento pasa a confirmado y el lote {c.lote_codigo} queda con el vino. Si un componente se queda sin vino, pasa a agotado.</p>
              <Enviar confirmar="¿Confirmar que el corte se hizo?">Registrar corte hecho</Enviar>
            </form>
          ) : <p className="text-sm text-muted-foreground">Aprobado: falta que el enólogo registre que se hizo.</p>}
        </Panel>
      )}

      {((borrador && enologo) || (c.estado === 'aprobado' && jefeEnologia)) && (
        <Panel titulo="Descartar" className="mb-6">
          <form action={descartarCorte} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={c.id} />
            <Campo etiqueta="Motivo"><input name="motivo" required className="input w-80" /></Campo>
            <Enviar variante="secundario" confirmar="¿Descartar el corte?">{c.estado === 'aprobado' ? 'Descartar y liberar la reserva' : 'Descartar borrador'}</Enviar>
          </form>
        </Panel>
      )}
      {c.estado === 'descartado' && <Panel className="mb-6"><p className="text-sm text-destructive">Descartado el {fecha(c.descartado_en)}: {c.motivo_descarte}</p></Panel>}
    </>
  );
}
