import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { FlaskConical, Plus, SlidersHorizontal, TriangleAlert, Wine, CalendarX, GlassWater } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros, numero } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia, PuntoVino } from '@/components/svi/insignias';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, armarUrl } from '@/components/svi/lista';
import type { Parametro } from './form-analisis';
import { flecha, valorAnalisis } from './valor';

// Análisis de laboratorio (estilo Administración): indicadores, búsqueda y chips (Todos, Con alerta,
// Sin análisis en 90 días). En PC, la matriz lote × parámetro; en el celular, una tarjeta por lote con
// sus valores fuera de límite. Abajo, los últimos análisis cargados.
type Sp = { ok?: string; error?: string; alertas?: string; f?: string; q?: string };
type Lote = { id: string; codigo: string; nombre: string | null; estado: string; color: string | null; litros: number };

export default async function Analisis({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, enologo } = await sesionBodega();
  const [{ data: lotes }, { data: pars }, { data: ult }, { data: recientes }, { data: so2 }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_lotes').select('id,codigo,nombre,estado,color,litros').gt('litros', 0).order('codigo').order('id')).then((data) => ({ data })),
    supabase.from('parametros_analisis').select('*').eq('activo', true).order('orden'),
    // en tandas: un pedido mayor a 1000 lo corta la API (antes .limit(10000) traía 1000)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_analisis_ultimos').select('lote_id,parametro_id,valor,fecha_muestra,alerta,sentido').order('lote_id').order('parametro_id')).then((data) => ({ data })),
    supabase.from('v_analisis_vino').select('id,numero,lote_id,lote_codigo,vasija_codigo,fecha_muestra,laboratorio,motivo,alertas,creado_por_nombre').order('fecha_muestra', { ascending: false }).order('numero', { ascending: false }).limit(30),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_so2_lotes').select('lote_id,so2_molecular,molecular_objetivo,libre_faltante,sentido').order('lote_id')).then((data) => ({ data })),
  ]);
  const P = ((pars ?? []) as Parametro[]).filter((p) => !p.calculado);
  const mol = new Map((so2 ?? []).map((s) => [s.lote_id, s]));
  const valor = new Map((ult ?? []).map((u) => [`${u.lote_id}:${u.parametro_id}`, u]));
  const ultimaMuestra = new Map<string, string>();
  for (const u of ult ?? []) if (!ultimaMuestra.has(u.lote_id) || u.fecha_muestra > ultimaMuestra.get(u.lote_id)!) ultimaMuestra.set(u.lote_id, u.fecha_muestra);
  const conAlerta = new Set([...(ult ?? []).filter((u) => u.alerta).map((u) => u.lote_id), ...(so2 ?? []).filter((s) => s.sentido).map((s) => s.lote_id)]);
  const todos = (lotes ?? []) as Lote[];
  const idsLotes = new Set(todos.map((l) => l.id));
  const usados = new Set((ult ?? []).filter((u) => idsLotes.has(u.lote_id)).map((u) => u.parametro_id));
  const cols = usados.size ? P.filter((p) => usados.has(p.id)) : P.slice(0, 8);
  const hace = (d?: string) => (d ? Math.floor((Date.now() - new Date(`${d}T12:00:00-03:00`).getTime()) / 86400000) : null);
  const viejo = (l: Lote) => { const d = hace(ultimaMuestra.get(l.id)); return d == null || d > 90; };
  const FILTROS = [
    { id: 'todos', texto: 'Todos', f: () => true },
    { id: 'alertas', texto: 'Con alerta', f: (l: Lote) => conAlerta.has(l.id) },
    { id: 'viejos', texto: 'Sin análisis en 90 días', f: viejo },
  ];
  const fid = sp.f ?? (sp.alertas === '1' ? 'alertas' : 'todos');
  const filtro = FILTROS.find((x) => x.id === fid) ?? FILTROS[0];
  const texto = (sp.q ?? '').trim().toLowerCase();
  const buscados = todos.filter((l) => !texto || [l.codigo, l.nombre].some((x) => x?.toLowerCase().includes(texto)));
  const L = buscados.filter(filtro.f);
  const base = { f: sp.f, q: sp.q };
  const url = armarUrl('/bodega/analisis', base);
  const nAlerta = todos.filter((l) => conAlerta.has(l.id)).length;
  const nViejos = todos.filter(viejo).length;
  const alertasDe = (l: Lote) => {
    const xs = cols.flatMap((p) => { const u = valor.get(`${l.id}:${p.id}`); return u?.sentido ? [`${p.nombre} ${valorAnalisis(u.valor, p.decimales)} ${flecha(u.sentido)}`] : []; });
    const m = mol.get(l.id);
    if (m?.sentido) xs.push(`SO₂ molecular ${valorAnalisis(m.so2_molecular, 2)} ${flecha(m.sentido)}`);
    return xs;
  };

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega · Calidad" titulo="Análisis"
        bajada="El último valor de cada parámetro en los lotes con vino. Fuera de los límites (según el color del vino): ▲ alto, ▼ bajo. El SO₂ molecular sale del SO₂ libre y el pH."
        acciones={<>
          <Link href="/bodega/catas" className={BOTON.borde}><GlassWater className="h-4 w-4" aria-hidden /> Catas</Link>
          {enologo && <Link href="/bodega/analisis/parametros" className={BOTON.borde}><SlidersHorizontal className="h-4 w-4" aria-hidden /> Parámetros y alertas</Link>}
          {operaBodega && <Link href="/bodega/analisis/nuevo" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Cargar análisis</Link>}
        </>} />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi orden={0} etiqueta="Lotes con vino" icono={Wine} valor={numero(todos.length)} href={url({ f: undefined })} />
        <Kpi orden={1} etiqueta="Con alerta" icono={TriangleAlert} valor={numero(nAlerta)} tono={nAlerta ? 'peligro' : 'neutro'} href={url({ f: 'alertas' })} />
        <Kpi orden={2} etiqueta="Sin análisis 90 días" icono={CalendarX} valor={numero(nViejos)} tono={nViejos ? 'alerta' : 'neutro'} href={url({ f: 'viejos' })} />
        <Kpi orden={3} etiqueta="Cargados (últimos)" icono={FlaskConical} valor={numero(recientes?.length ?? 0)} detalle={recientes?.[0] ? `el último del ${fecha(recientes[0].fecha_muestra)}` : undefined} />
      </div>

      <BarraLista ruta="/bodega/analisis" params={base} q={sp.q} placeholder="Buscá un lote por código o nombre…"
        total={<>{L.length} {L.length === 1 ? 'lote' : 'lotes'}</>}
        chips={FILTROS.map((x) => (
          <Chip key={x.id} href={url({ f: x.id === 'todos' || filtro.id === x.id ? undefined : x.id })} activo={filtro.id === x.id && x.id !== 'todos'}>
            {x.texto} <span className="tabular-nums opacity-70">{buscados.filter(x.f).length}</span>
          </Chip>
        ))} />

      <ListaAdaptable
        vacio={!L.length ? <Vacio titulo={filtro.id === 'alertas' ? 'Ningún lote fuera de límite' : 'No hay lotes'} texto={filtro.id === 'todos' && !texto ? 'No hay lotes con vino.' : undefined} /> : undefined}
        tabla={
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-4 py-3">Lote</th><th className="px-4 py-3 text-right">Litros</th><th className="px-4 py-3">Último análisis</th>
                {cols.map((p) => <th key={p.id} className="whitespace-nowrap px-3 py-3 text-right" title={p.unidad ?? undefined}>{p.nombre}</th>)}
                {!!so2?.length && <th className="whitespace-nowrap px-3 py-3 text-right" title="Calculado con el último SO₂ libre y pH. Debajo, el SO₂ libre que falta para el objetivo.">SO₂ molecular</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {L.map((l) => {
                const d = hace(ultimaMuestra.get(l.id));
                const m = mol.get(l.id);
                return (
                  <tr key={l.id} className="hover:bg-accent/40">
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="inline-flex items-center gap-2"><PuntoVino color={l.color} /><Link href={`/bodega/lotes/${l.id}`} className="font-medium text-primary hover:underline">{l.codigo}</Link></span>
                      <div className="text-xs text-muted-foreground">{l.nombre ?? et(l.estado)}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{litros(l.litros)}</td>
                    <td className={`whitespace-nowrap px-4 py-3 text-xs ${d == null || d > 90 ? 'font-medium text-warning-foreground' : 'text-muted-foreground'}`}>{d == null ? 'Nunca' : `${fecha(ultimaMuestra.get(l.id)!)} (${d} d)`}</td>
                    {cols.map((p) => {
                      const u = valor.get(`${l.id}:${p.id}`);
                      const s = u?.sentido as string | null | undefined;
                      return (
                        <td key={p.id} className={`px-3 py-3 text-right tabular-nums ${s ? 'font-semibold text-destructive' : ''}`} title={u ? `Muestra del ${fecha(u.fecha_muestra)}` : undefined}>
                          {u ? valorAnalisis(u.valor, p.decimales) : <span className="text-muted-foreground/50">—</span>}
                          {s && <span className="ml-1 text-xs" aria-label={s}>{flecha(s)}</span>}
                        </td>
                      );
                    })}
                    {!!so2?.length && (
                      <td className={`whitespace-nowrap px-3 py-3 text-right tabular-nums ${m?.sentido ? 'font-semibold text-destructive' : ''}`}>
                        {m?.so2_molecular != null ? valorAnalisis(m.so2_molecular, 2) : <span className="text-muted-foreground/50">—</span>}
                        {m?.sentido && <span className="ml-1 text-xs" aria-label={m.sentido}>{flecha(m.sentido)}</span>}
                        {!!Number(m?.libre_faltante) && <div className="text-xs font-normal text-muted-foreground">faltan {valorAnalisis(m!.libre_faltante, 0)} mg/L libre</div>}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        }
        tarjetas={L.map((l) => {
          const d = hace(ultimaMuestra.get(l.id));
          const al = alertasDe(l);
          return (
            <li key={l.id}>
              <FilaTarjeta href={`/bodega/lotes/${l.id}#analisis`} marca={<PuntoVino color={l.color} />}
                titulo={l.codigo} detalle={l.nombre ?? et(l.estado)}
                estado={al.length || d == null || d > 90 ? <>
                  {al.slice(0, 3).map((x) => <Insignia key={x} tono="peligro">{x}</Insignia>)}
                  {al.length > 3 && <Insignia tono="peligro">+{al.length - 3}</Insignia>}
                  {(d == null || d > 90) && <Insignia tono="alerta">{d == null ? 'Sin análisis' : `Hace ${d} días`}</Insignia>}
                </> : undefined}
                cifra={litros(l.litros)} subcifra={d == null ? undefined : fecha(ultimaMuestra.get(l.id)!)} />
            </li>
          );
        })} />

      <Panel titulo="Últimos análisis cargados" className="mt-6">
        {!recientes?.length ? (
          <Vacio titulo="Todavía no hay análisis" />
        ) : (
          <ul className="-mx-5 -my-1 divide-y divide-border">
            {recientes.map((a) => (
              <li key={a.id}>
                <FilaTarjeta href={`/bodega/lotes/${a.lote_id}#analisis`}
                  titulo={<><span className="font-normal text-muted-foreground">Nº {a.numero} · </span>{a.lote_codigo}{a.vasija_codigo ? ` · ${a.vasija_codigo}` : ''}</>}
                  detalle={[et(a.motivo), a.laboratorio, a.creado_por_nombre].filter(Boolean).join(' · ')}
                  estado={Number(a.alertas) ? <Insignia tono="peligro">{a.alertas} fuera de rango</Insignia> : undefined}
                  cifra={fecha(a.fecha_muestra)} subcifra="muestra" />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
