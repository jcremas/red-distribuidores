import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { Beaker, FlaskConical, GitMerge, Wine, ArrowRightLeft, ExternalLink } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { ESTADOS_LOTE, et, fecha, hoy, pesos, nf } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { Encabezado, Panel, Vacio, BOTON } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Insignia, PuntoVino } from '@/components/svi/insignias';
import { FichaLateral, Pestanas } from '@/components/svi/ficha-lateral';
import { BarraApilada, LineaLimite } from '@/components/svi/graficos';
import type { Tono } from '@/components/svi/tonos';

// Explorador de lotes 3.0 (skill ux-ui-svi): tabla densa con filtros en chips y ficha lateral por URL (?lote=…&tab=…).

type Sp = { ok?: string; error?: string; estado?: string; color?: string; dueno?: string; anada?: string; varietal?: string; q?: string; ver?: string; lote?: string; tab?: string };
type Lote = { id: string; codigo: string; nombre: string | null; composicion: string | null; estado: string; color: string | null; regimen: string; propietario: string; litros: number; vasijas: number | null; vasijas_codigos: string | null; tipo: string; created_at: string };
type Comp = { lote_id: string; varietal: string; anada: number | null; origen: string | null; pct: number };

const num = (n: number, d = 0) => nf(Number(n), { minimumFractionDigits: d, maximumFractionDigits: d });
const TONO_ETAPA: Record<string, Tono> = { mosto: 'oro', en_fermentacion: 'vino', vino_nuevo: 'info', en_crianza: 'neutro', estabilizado: 'info', listo: 'ok', agotado: 'neutro' };
function InsigniaEtapa({ estado }: { estado: string }) {
  return <Insignia tono={TONO_ETAPA[estado] ?? 'neutro'} punto={estado === 'en_fermentacion'} className={estado === 'agotado' ? 'line-through opacity-70' : estado === 'en_crianza' ? '!border-foreground/20 !bg-foreground/85 !text-background' : ''}>{et(estado)}</Insignia>;
}

const VISTAS: { texto: string; params: Partial<Sp> }[] = [
  { texto: 'En crianza', params: { estado: 'en_crianza' } },
  { texto: 'Listos', params: { estado: 'listo' } },
  { texto: 'En fermentación', params: { estado: 'en_fermentacion' } },
  { texto: 'De terceros', params: { dueno: 'terceros' } },
];

export default async function Lotes({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, enologo, interno } = await sesionBodega();
  // Se lee todo en tandas: los filtros, el total de litros y el CSV se arman sobre los lotes leídos,
  // y con más de 1000 lotes (o composiciones, u órdenes) quedarían cortados sin avisar.
  const consulta = () => {
    const c = supabase.from('v_lotes').select('id,codigo,nombre,composicion,estado,color,regimen,propietario,litros,vasijas,vasijas_codigos,tipo,created_at').order('codigo', { ascending: false }).order('id');
    return sp.ver !== 'todos' ? c.gt('litros', 0) : c;
  };
  const [todos, ords, compsTodas] = await Promise.all([
    traerTodo<Lote>(consulta),
    traerTodo<{ lote_id: string }>(() => supabase.from('v_ordenes_trabajo').select('lote_id').in('estado', ['pendiente', 'en_curso']).not('lote_id', 'is', null).order('id')),
    traerTodo<Comp>(() => supabase.from('lote_composicion').select('lote_id,varietal,anada,origen,pct').order('id')),
  ]);
  const ids = new Set(todos.map((l) => l.id));
  const C = compsTodas.filter((x) => ids.has(x.lote_id));
  const ordenes = new Map<string, number>();
  for (const o of ords) ordenes.set(o.lote_id, (ordenes.get(o.lote_id) ?? 0) + 1);
  const principal = (id: string) => C.filter((x) => x.lote_id === id).sort((a, b) => Number(b.pct) - Number(a.pct))[0];

  const q = (sp.q ?? '').trim().toLowerCase();
  const filas = todos.filter((l) =>
    (!sp.estado || l.estado === sp.estado) &&
    (!sp.color || l.color === sp.color) &&
    (!sp.dueno || (sp.dueno === 'terceros' ? l.regimen === 'terceros' : l.regimen !== 'terceros')) &&
    (!sp.anada || C.some((x) => x.lote_id === l.id && String(x.anada) === sp.anada)) &&
    (!sp.varietal || C.some((x) => x.lote_id === l.id && x.varietal === sp.varietal)) &&
    (!q || [l.codigo, l.nombre, l.composicion, l.propietario, l.vasijas_codigos].some((x) => (x ?? '').toLowerCase().includes(q))));
  const total = filas.reduce((s, l) => s + Number(l.litros), 0);

  // Opciones de los chips (de lo que hay)
  const anadas = [...new Set(C.map((x) => x.anada).filter(Boolean))].sort().reverse().map(String).slice(0, 6);
  const varietales = [...new Map(C.map((x) => [x.varietal, 0])).keys()].sort().slice(0, 10);
  const estados = ESTADOS_LOTE.filter((e) => todos.some((l) => l.estado === e));
  const colores = ['tinto', 'blanco', 'rosado', 'naranjo'].filter((e) => todos.some((l) => l.color === e));

  const params = (cambios: Partial<Sp>) => {
    const u = new URLSearchParams();
    const base: Partial<Sp> = { estado: sp.estado, color: sp.color, dueno: sp.dueno, anada: sp.anada, varietal: sp.varietal, q: sp.q, ver: sp.ver, lote: sp.lote, tab: sp.tab, ...cambios };
    for (const [k, v] of Object.entries(base)) if (v) u.set(k, v);
    const s = u.toString();
    return `/bodega/lotes${s ? `?${s}` : ''}`;
  };
  const chip = (activo: boolean) => `rounded-full border px-2.5 py-1 text-xs transition ${activo ? 'border-primary/30 bg-primary/10 font-medium text-primary' : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground'}`;
  const filtrosActivos = [sp.estado, sp.color, sp.dueno, sp.anada, sp.varietal, sp.q].filter(Boolean).length;

  const sel = sp.lote ? todos.find((l) => l.id === sp.lote) ?? null : null;
  const lotePorId = sel ?? (sp.lote ? ((await supabase.from('v_lotes').select('id,codigo,nombre,composicion,estado,color,regimen,propietario,litros,vasijas,vasijas_codigos,tipo,created_at').eq('id', sp.lote).maybeSingle()).data as Lote | null) : null);

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega" titulo="Lotes de vino"
        bajada={<>{num(filas.length)} {filas.length === 1 ? 'lote' : 'lotes'} · <b className="font-semibold text-foreground">{num(total)} L</b>{filtrosActivos ? ' con los filtros elegidos' : ' con vino'}</>}
        acciones={<>
          {operaBodega && <Link href="/bodega/movimientos/nuevo?tipo=ingreso" className={BOTON.primario}>Ingresar vino</Link>}
          <ExportarCSV nombre="lotes-vino" filas={filas.map((l) => ({ Codigo: l.codigo, Nombre: l.nombre ?? '', Composicion: l.composicion ?? '', Estado: et(l.estado), Regimen: et(l.regimen), Dueno: l.propietario, Litros: l.litros, Vasijas: l.vasijas_codigos ?? '', OrdenesAbiertas: ordenes.get(l.id) ?? 0 }))} />
        </>} />
      <Aviso sp={sp} />

      <div className="card-soft mb-4 space-y-3 p-4">
        <form className="flex flex-wrap items-center gap-2" action="/bodega/lotes">
          {(['estado', 'color', 'dueno', 'anada', 'varietal', 'ver'] as const).map((k) => sp[k] && <input key={k} type="hidden" name={k} value={sp[k]} />)}
          <input name="q" defaultValue={sp.q} placeholder="Buscar por código, varietal, dueño o vasija" aria-label="Buscar" className="input min-w-[16rem] flex-1" />
          <button className={BOTON.borde}>Buscar</button>
          <Link href={params({ ver: sp.ver === 'todos' ? undefined : 'todos' })} className={chip(sp.ver === 'todos')}>{sp.ver === 'todos' ? 'Mostrando también vacíos' : 'Incluir vacíos'}</Link>
          {filtrosActivos > 0 && <Link href="/bodega/lotes" className="text-xs font-medium text-primary hover:underline">Limpiar filtros</Link>}
        </form>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Vistas</span>
          {VISTAS.map((v) => {
            const activo = Object.entries(v.params).every(([k, val]) => sp[k as keyof Sp] === val);
            return <Link key={v.texto} href={activo ? '/bodega/lotes' : params({ estado: undefined, dueno: undefined, ...v.params })} className={chip(activo)}>{v.texto}</Link>;
          })}
        </div>
        {[
          { k: 'estado' as const, titulo: 'Etapa', opciones: estados.map((e) => [e, et(e)]) },
          { k: 'color' as const, titulo: 'Color', opciones: colores.map((e) => [e, et(e)]) },
          { k: 'anada' as const, titulo: 'Añada', opciones: anadas.map((a) => [a, a]) },
          { k: 'varietal' as const, titulo: 'Variedad', opciones: varietales.map((v) => [v, v]) },
          { k: 'dueno' as const, titulo: 'Dueño', opciones: [['propio', 'Propio'], ['terceros', 'De terceros']] },
        ].filter((g) => g.opciones.length > 1 || sp[g.k]).map((g) => (
          <div key={g.k} className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 w-16 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{g.titulo}</span>
            {g.opciones.map(([v, t]) => (
              <Link key={v} href={params({ [g.k]: sp[g.k] === v ? undefined : v })} className={chip(sp[g.k] === v)}>
                {g.k === 'color' && <PuntoVino color={v} className="mr-1 align-[-1px]" />}{t}
              </Link>
            ))}
          </div>
        ))}
      </div>

      <section className="card-soft overflow-hidden">
        {!filas.length ? (
          <div className="p-5"><Vacio titulo="Sin lotes" texto="No hay lotes con esos filtros." /></div>
        ) : (
          <div className="overflow-x-auto">
            <TablaApilada alRas>
              <thead><tr><th>Lote</th><th>Composición</th><th className="num">Contenido</th><th className="num">Vasijas</th><th className="num">Órdenes</th><th>Añada</th><th>Etapa</th><th>Dueño</th></tr></thead>
              <tbody>
                {filas.map((l) => {
                  const p = principal(l.id);
                  const o = ordenes.get(l.id) ?? 0;
                  return (
                    <tr key={l.id} className={sp.lote === l.id ? '[&>td]:bg-primary/5' : ''}>
                      <td>
                        <Link href={params({ lote: l.id, tab: undefined })} scroll={false} className="inline-flex items-center gap-2 font-semibold text-foreground hover:text-primary">
                          <PuntoVino color={l.color} />{l.codigo}
                        </Link>
                        {l.nombre && <span className="ml-1.5 text-muted-foreground">{l.nombre}</span>}
                      </td>
                      <td className="max-w-[16rem] truncate text-muted-foreground" title={l.composicion ?? ''}>{l.composicion ?? '—'}</td>
                      <td className="num font-medium">{Number(l.litros) ? `${num(l.litros)} L` : <span className="text-muted-foreground">Vacío</span>}</td>
                      <td className="num text-muted-foreground" title={l.vasijas_codigos ?? ''}>{l.vasijas ?? 0}</td>
                      <td className="num">{o ? <Insignia tono="alerta">{o}</Insignia> : <span className="text-muted-foreground">—</span>}</td>
                      <td className="text-muted-foreground">{p?.anada ?? '—'}</td>
                      <td><InsigniaEtapa estado={l.estado} /></td>
                      <td>{l.regimen === 'terceros' ? <Insignia tono="oro">Terceros · {l.propietario}</Insignia> : <span className="text-muted-foreground">Propio</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </TablaApilada>
          </div>
        )}
      </section>

      {lotePorId && (
        <FichaLateral cerrar={params({ lote: undefined, tab: undefined })} titulo={`Lote ${lotePorId.codigo}`}>
          <FichaLote l={lotePorId} tab={sp.tab ?? 'resumen'} href={(t) => params({ tab: t })} verCostos={interno && lotePorId.regimen !== 'terceros'} operaBodega={operaBodega} enologo={enologo} ordenes={ordenes.get(lotePorId.id) ?? 0} />
        </FichaLateral>
      )}
    </div>
  );
}

async function FichaLote({ l, tab, href, verCostos, operaBodega, enologo, ordenes }: { l: Lote; tab: string; href: (t: string) => string; verCostos: boolean; operaBodega: boolean; enologo: boolean; ordenes: number }) {
  const { supabase } = await sesionBodega();
  const [{ data: comp }, { data: ex }, { data: an }, { data: lims }] = await Promise.all([
    supabase.from('lote_composicion').select('varietal,anada,origen,pct').eq('lote_id', l.id).order('pct', { ascending: false }),
    supabase.from('v_existencias').select('vasija_id,saldo,disponible').eq('lote_id', l.id).gt('saldo', 0),
    supabase.from('v_analisis_vino').select('fecha_muestra,valores,so2_molecular').eq('lote_id', l.id).order('fecha_muestra').limit(60),
    supabase.from('v_limites_analisis').select('codigo,alerta_min,alerta_max').eq('color', l.color ?? 'tinto').in('codigo', ['acidez_volatil', 'so2_libre', 'ph', 'so2_molecular']),
  ]);
  const vasIds = (ex ?? []).map((e) => e.vasija_id);
  const { data: vas } = vasIds.length ? await supabase.from('vasijas').select('id,codigo,capacidad_l,tipo').in('id', vasIds) : { data: [] as { id: string; codigo: string; capacidad_l: number; tipo: string }[] };
  const A = (an ?? []) as { fecha_muestra: string; valores: Record<string, number> | null; so2_molecular: number | null }[];
  const ultimo = A.at(-1)?.fecha_muestra;
  const dias = ultimo ? Math.round((Date.parse(`${hoy()}T12:00:00Z`) - Date.parse(`${ultimo.slice(0, 10)}T12:00:00Z`)) / 86400000) : null;

  const [{ data: costo }] = verCostos ? await Promise.all([supabase.rpc('costos_lotes', { p_hasta: hoy(), p_lote: l.id })]) : [{ data: null }];
  const k = ((costo ?? []) as { origen: number; insumos: number; elaboracion: number; guarda: number; financiero: number; otros: number; total: number; costo_litro: number | null; incompleto: boolean }[])[0];

  const tabs = [{ id: 'resumen', texto: 'Resumen' }, { id: 'analisis', texto: 'Análisis' }, { id: 'movimientos', texto: 'Movimientos' }, ...(verCostos ? [{ id: 'costos', texto: 'Costos' }] : []), { id: 'trazabilidad', texto: 'Trazabilidad' }];
  const activa = tabs.some((t) => t.id === tab) ? tab : 'resumen';
  const lim = (c: string) => (lims ?? []).find((x) => x.codigo === c);
  const serie = (c: string) => A.filter((a) => a.valores?.[c] != null).map((a) => ({ fecha: fecha(a.fecha_muestra), valor: Number(a.valores![c]) }));
  const molecular = A.filter((a) => a.so2_molecular != null).map((a) => ({ fecha: fecha(a.fecha_muestra), valor: Number(a.so2_molecular) }));

  return (
    <>
      <div className="pr-10">
        <div className="flex flex-wrap items-center gap-2">
          <PuntoVino color={l.color} className="h-3 w-3" />
          <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{et(l.tipo)} · {l.color ? et(l.color) : 'sin color'}</span>
          <InsigniaEtapa estado={l.estado} />
          {l.regimen === 'terceros' && <Insignia tono="oro">Terceros · {l.propietario}</Insignia>}
        </div>
        <h2 className="mt-1 font-display text-[2.2rem] font-semibold leading-tight">{l.codigo}{l.nombre && <span className="text-muted-foreground"> · {l.nombre}</span>}</h2>
        {l.composicion && <p className="text-sm text-muted-foreground">{l.composicion}</p>}
      </div>

      <div className="my-5 grid grid-cols-3 gap-3">
        <div className="card-soft p-4"><div className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Contenido</div><div className="mt-1 font-display text-[1.9rem] font-semibold leading-none">{num(l.litros)}<span className="ml-1 font-svi text-sm text-muted-foreground">L</span></div></div>
        {verCostos ? (
          <div className="card-soft p-4"><div className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Costo por litro</div><div className={`mt-1 font-display text-[1.9rem] font-semibold leading-none ${k?.incompleto ? 'text-warning-foreground' : ''}`}>{k?.costo_litro != null ? pesos(k.costo_litro) : '—'}</div>{k?.incompleto && <div className="mt-1 text-[11px] text-warning-foreground">Falta algún precio</div>}</div>
        ) : (
          <div className="card-soft p-4"><div className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Órdenes abiertas</div><div className="mt-1 font-display text-[1.9rem] font-semibold leading-none">{ordenes}</div></div>
        )}
        <div className="card-soft p-4"><div className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Último análisis</div><div className={`mt-1 font-display text-[1.9rem] font-semibold leading-none ${dias != null && dias > 90 ? 'text-warning-foreground' : ''}`}>{dias == null ? '—' : dias}<span className="ml-1 font-svi text-sm text-muted-foreground">{dias == null ? 'sin análisis' : dias === 1 ? 'día' : 'días'}</span></div></div>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {operaBodega && <Link href={`/bodega/movimientos/nuevo?tipo=trasiego`} className={BOTON.borde}><ArrowRightLeft className="h-4 w-4" aria-hidden /> Trasiego</Link>}
        {operaBodega && <Link href={`/bodega/analisis/nuevo?lote=${l.id}`} className={BOTON.borde}><FlaskConical className="h-4 w-4" aria-hidden /> Análisis</Link>}
        {enologo && l.regimen !== 'terceros' && <Link href={`/bodega/cortes/nuevo?lote=${l.id}`} className={BOTON.borde}><GitMerge className="h-4 w-4" aria-hidden /> Planificar corte</Link>}
        {verCostos && Number(l.litros) > 0 && <Link href={`/bodega/embotellados/nuevo?lote=${l.id}`} className={BOTON.borde}><Wine className="h-4 w-4" aria-hidden /> Embotellar</Link>}
        <Link href={`/bodega/lotes/${l.id}`} className={BOTON.fantasma}><ExternalLink className="h-4 w-4" aria-hidden /> Ficha completa</Link>
      </div>

      <Pestanas items={tabs} activa={activa} href={href} />

      {activa === 'resumen' && (
        <div className="space-y-4">
          <Panel titulo="Dónde está">
            {!(ex ?? []).length ? <p className="text-sm text-muted-foreground">El lote no tiene vino en ninguna vasija.</p> : (
              <ul className="divide-y divide-border">
                {(ex ?? []).map((e) => {
                  const v = (vas ?? []).find((x) => x.id === e.vasija_id);
                  const pct = v ? Math.min(100, (Number(e.saldo) * 100) / Number(v.capacidad_l)) : 0;
                  return (
                    <li key={e.vasija_id} className="flex items-center gap-3 py-2 text-sm">
                      <Link href={`/bodega/vasijas/${e.vasija_id}`} className="w-20 font-medium hover:text-primary">{v?.codigo ?? '?'}</Link>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className="svi-barra-h block h-full rounded-full bg-primary/70" style={{ width: `${pct}%` }} /></span>
                      <span className="w-24 text-right tabular-nums">{num(e.saldo)} L</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel titulo="Composición">
            {!(comp ?? []).length ? <p className="text-sm text-muted-foreground">Sin composición cargada.</p> : (
              <BarraApilada partes={(comp ?? []).map((c) => ({ etiqueta: `${c.varietal}${c.anada ? ` ${c.anada}` : ''}${c.origen ? ` · ${c.origen}` : ''}`, valor: Number(c.pct) }))} />
            )}
          </Panel>
        </div>
      )}

      {activa === 'analisis' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <LineaLimite titulo="Acidez volátil" unidad="g/L" puntos={serie('acidez_volatil')} max={lim('acidez_volatil')?.alerta_max} />
          <LineaLimite titulo="SO₂ libre" unidad="mg/L" puntos={serie('so2_libre')} min={lim('so2_libre')?.alerta_min} max={lim('so2_libre')?.alerta_max} decimales={0} />
          <LineaLimite titulo="SO₂ molecular" unidad="mg/L" puntos={molecular} min={lim('so2_molecular')?.alerta_min} max={lim('so2_molecular')?.alerta_max} />
          <LineaLimite titulo="pH" puntos={serie('ph')} min={lim('ph')?.alerta_min} max={lim('ph')?.alerta_max} />
          <p className="text-xs text-muted-foreground sm:col-span-2">Límites del color del lote (INV y bibliografía). <Link href={`/bodega/lotes/${l.id}#analisis`} className="font-medium text-primary hover:underline">Todos los análisis y catas</Link></p>
        </div>
      )}

      {activa === 'movimientos' && <Movimientos loteId={l.id} />}
      {activa === 'costos' && verCostos && (
        k ? (
          <Panel titulo="Costo acumulado por concepto" bajada={`Total ${pesos(k.total)} · ${k.costo_litro != null ? `${pesos(k.costo_litro)} por litro` : 'sin costo por litro'}`}>
            <BarraApilada formato={(n) => pesos(n)} partes={[
              { etiqueta: 'Origen (uva o vino)', valor: Number(k.origen) }, { etiqueta: 'Insumos', valor: Number(k.insumos) }, { etiqueta: 'Elaboración', valor: Number(k.elaboracion) },
              { etiqueta: 'Guarda', valor: Number(k.guarda) }, { etiqueta: 'Financiero', valor: Number(k.financiero) }, { etiqueta: 'Otros', valor: Number(k.otros) },
            ]} />
            {k.incompleto && <p className="mt-3 text-xs text-warning-foreground">Incompleto: falta algún precio. Revisalo en <Link href="/bodega/costos" className="font-medium underline">Costos</Link>.</p>}
          </Panel>
        ) : <Vacio titulo="Sin costo" texto="Todavía no hay datos para calcular el costo de este lote." />
      )}
      {activa === 'trazabilidad' && <Trazabilidad loteId={l.id} />}
    </>
  );
}

async function Movimientos({ loteId }: { loteId: string }) {
  const { supabase } = await sesionBodega();
  const items = await traerTodo<{ movimiento_id: string; litros: number }>(() => supabase.from('movimiento_vino_items').select('id,movimiento_id,litros').eq('lote_id', loteId).order('id'));
  const neto = new Map<string, number>();
  for (const i of items ?? []) neto.set(i.movimiento_id, (neto.get(i.movimiento_id) ?? 0) + Number(i.litros));
  const ids = [...neto.keys()];
  const { data: movs } = ids.length
    ? await supabase.from('v_movimientos_vino').select('id,numero,tipo,estado,fecha_efecto,motivo,anulado_por_mov').in('id', ids).order('fecha_efecto', { ascending: false }).order('numero', { ascending: false }).limit(40)
    : { data: [] as { id: string; numero: number; tipo: string; estado: string; fecha_efecto: string; motivo: string | null; anulado_por_mov: string | null }[] };
  if (!(movs ?? []).length) return <Vacio titulo="Sin movimientos" />;
  return (
    <ol className="relative ml-2 border-l border-border pl-5">
      {(movs ?? []).map((m) => {
        const n = neto.get(m.id) ?? 0;
        return (
          <li key={m.id} className="relative pb-4">
            <span className={`absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-background ${m.anulado_por_mov ? 'bg-muted-foreground' : m.estado === 'pendiente' ? 'bg-warning' : 'bg-primary'}`} />
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-medium">{et(m.tipo)} <span className="text-muted-foreground">· Nº {m.numero}</span></span>
              <span className={`text-sm font-semibold tabular-nums ${n > 0 ? 'text-success' : n < 0 ? 'text-foreground' : 'text-muted-foreground'}`}>{n > 0 ? '+' : ''}{num(n)} L</span>
            </div>
            <div className="text-xs text-muted-foreground">{fecha(m.fecha_efecto)}{m.estado !== 'confirmado' && ` · ${et(m.estado)}`}{m.anulado_por_mov && ' · anulado'}{m.motivo && ` · ${m.motivo}`}</div>
          </li>
        );
      })}
    </ol>
  );
}

async function Trazabilidad({ loteId }: { loteId: string }) {
  const { supabase } = await sesionBodega();
  const [{ data: arbol }, { data: embs }, { data: enc }] = await Promise.all([
    supabase.rpc('trazabilidad_lote', { p_lote: loteId }),
    supabase.from('v_embotellados').select('id,codigo,estado,fecha,producto_nombre,botellas,botellas_plan').eq('lote_id', loteId).neq('estado', 'anulado').order('fecha', { ascending: false }),
    supabase.from('v_encubados').select('id,numero,fecha,kg,recepciones_numeros').eq('lote_id', loteId).eq('vigente', true),
  ]);
  const A = (arbol ?? []) as { lote_id: string; nivel: number; hijo_id: string | null; litros_aportados: number | null }[];
  const ids = [...new Set(A.map((a) => a.lote_id))];
  const { data: ls } = ids.length ? await supabase.from('v_lotes').select('id,codigo,nombre,color').in('id', ids) : { data: [] as { id: string; codigo: string; nombre: string | null; color: string | null }[] };
  const L = new Map((ls ?? []).map((x) => [x.id, x]));
  const niveles = [...new Set(A.map((a) => a.nivel))].sort((a, b) => b - a);
  const Nodo = ({ children, tono = 'neutro' }: { children: React.ReactNode; tono?: 'neutro' | 'vino' | 'oro' }) => (
    <div className={`rounded-lg border px-3 py-2 text-sm ${tono === 'vino' ? 'border-primary/30 bg-primary/10' : tono === 'oro' ? 'border-gold/50 bg-gold/15' : 'border-border bg-card'}`}>{children}</div>
  );
  return (
    <div className="space-y-3">
      {(enc ?? []).length > 0 && (
        <div><div className="mb-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Uva</div>
          <div className="flex flex-wrap gap-2">{(enc ?? []).map((e) => <Nodo key={e.id} tono="oro">Encubado Nº {e.numero} · {num(e.kg)} kg · {fecha(e.fecha)}{e.recepciones_numeros && <span className="text-muted-foreground"> · pesadas {e.recepciones_numeros}</span>}</Nodo>)}</div>
        </div>
      )}
      {niveles.map((n) => (
        <div key={n}>
          <div className="mb-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{n === 0 ? 'Este lote' : `Origen · nivel ${n}`}</div>
          <div className="flex flex-wrap gap-2">
            {A.filter((a) => a.nivel === n).map((a, i) => {
              const x = L.get(a.lote_id);
              return (
                <Nodo key={a.lote_id + i} tono={n === 0 ? 'vino' : 'neutro'}>
                  <Link href={`/bodega/lotes?lote=${a.lote_id}`} scroll={false} className="inline-flex items-center gap-1.5 font-medium hover:text-primary"><PuntoVino color={x?.color} />{x?.codigo ?? '?'}</Link>
                  {a.litros_aportados != null && <span className="text-muted-foreground"> · aportó {num(a.litros_aportados)} L</span>}
                </Nodo>
              );
            })}
          </div>
        </div>
      ))}
      <div>
        <div className="mb-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Embotellado</div>
        {!(embs ?? []).length ? <p className="text-sm text-muted-foreground">Todavía no se embotelló.</p> : (
          <div className="flex flex-wrap gap-2">{(embs ?? []).map((e) => (
            <Nodo key={e.id} tono="oro"><Link href={`/bodega/embotellados/${e.id}`} className="font-medium hover:text-primary">{e.codigo}</Link> · {e.producto_nombre} · {num(e.botellas ?? e.botellas_plan ?? 0)} botellas · {et(e.estado)}</Nodo>
          ))}</div>
        )}
        <p className="mt-2 text-xs text-muted-foreground"><Beaker className="mr-1 inline h-3 w-3" aria-hidden />Adónde llegaron las botellas y el recall completo, en la <Link href={`/bodega/lotes/${loteId}`} className="font-medium text-primary hover:underline">ficha completa</Link>.</p>
      </div>
    </div>
  );
}
