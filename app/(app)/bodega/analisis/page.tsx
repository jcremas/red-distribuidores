import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros } from '@/lib/format';
import { Aviso, Badge, BotonLink, Card, PageHeader, Tabla, Vacio } from '@/components/ui';
import { colorVino } from '@/components/bodega';
import type { Parametro } from './form-analisis';
import { flecha, valorAnalisis } from './valor';

export default async function Analisis({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; alertas?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, enologo } = await sesionBodega();
  const [{ data: lotes }, { data: pars }, { data: ult }, { data: recientes }, { data: so2 }] = await Promise.all([
    supabase.from('v_lotes').select('id,codigo,nombre,estado,color,litros').gt('litros', 0).order('codigo'),
    supabase.from('parametros_analisis').select('*').eq('activo', true).order('orden'),
    supabase.from('v_analisis_ultimos').select('lote_id,parametro_id,valor,fecha_muestra,alerta,sentido').limit(10000),
    supabase.from('v_analisis_vino').select('id,numero,lote_id,lote_codigo,vasija_codigo,fecha_muestra,laboratorio,motivo,alertas,creado_por_nombre').order('fecha_muestra', { ascending: false }).order('numero', { ascending: false }).limit(30),
    supabase.from('v_so2_lotes').select('lote_id,so2_molecular,molecular_objetivo,libre_faltante,sentido').limit(10000),
  ]);
  const P = ((pars ?? []) as Parametro[]).filter((p) => !p.calculado);
  const mol = new Map((so2 ?? []).map((s) => [s.lote_id, s]));
  const valor = new Map((ult ?? []).map((u) => [`${u.lote_id}:${u.parametro_id}`, u]));
  const ultimaMuestra = new Map<string, string>();
  for (const u of ult ?? []) if (!ultimaMuestra.has(u.lote_id) || u.fecha_muestra > ultimaMuestra.get(u.lote_id)!) ultimaMuestra.set(u.lote_id, u.fecha_muestra);
  const conAlerta = new Set([...(ult ?? []).filter((u) => u.alerta).map((u) => u.lote_id), ...(so2 ?? []).filter((s) => s.sentido).map((s) => s.lote_id)]);
  // Columnas: los parámetros que tienen algún valor en los lotes con vino (si no hay ninguno, los primeros 8).
  const idsLotes = new Set((lotes ?? []).map((l) => l.id));
  const usados = new Set((ult ?? []).filter((u) => idsLotes.has(u.lote_id)).map((u) => u.parametro_id));
  const cols = usados.size ? P.filter((p) => usados.has(p.id)) : P.slice(0, 8);
  const soloAlertas = sp.alertas === '1';
  const L = (lotes ?? []).filter((l) => !soloAlertas || conAlerta.has(l.id));
  const hace = (d?: string) => (d ? Math.floor((Date.now() - new Date(`${d}T12:00:00-03:00`).getTime()) / 86400000) : null);

  return (
    <>
      <PageHeader
        titulo="Análisis de laboratorio"
        sub="El último valor de cada parámetro en los lotes con vino. Lo que está fuera de los límites de alerta (según el color del vino) se marca con ▲ (alto) o ▼ (bajo). El SO₂ molecular lo calcula el sistema con el SO₂ libre y el pH."
        acciones={
          <>
            {operaBodega && <BotonLink href="/bodega/analisis/nuevo">Cargar análisis</BotonLink>}
            <BotonLink href="/bodega/catas" variante="secundario">Catas</BotonLink>
            {enologo && <BotonLink href="/bodega/analisis/parametros" variante="secundario">Parámetros y alertas</BotonLink>}
          </>
        }
      />
      <Aviso sp={sp} />

      <Card titulo="Estado de los lotes" className="mb-6">
        <div className="mb-3 flex gap-3 text-sm">
          <Link href="/bodega/analisis" className={soloAlertas ? 'link' : 'font-semibold'}>Todos ({(lotes ?? []).length})</Link>
          <Link href="/bodega/analisis?alertas=1" className={soloAlertas ? 'font-semibold' : 'link'}>Con alerta ({[...conAlerta].filter((x) => idsLotes.has(x)).length})</Link>
        </div>
        {!L.length ? (
          <Vacio>{soloAlertas ? 'Ningún lote tiene valores fuera de los límites.' : 'No hay lotes con vino.'}</Vacio>
        ) : (
          <Tabla>
            <thead>
              <tr>
                <th>Lote</th><th className="text-right">Litros</th><th>Último análisis</th>
                {cols.map((p) => <th key={p.id} className="text-right whitespace-nowrap" title={p.unidad ?? undefined}>{p.nombre}</th>)}
                {!!so2?.length && <th className="text-right whitespace-nowrap" title="Calculado con el último SO₂ libre y pH. Entre paréntesis, el SO₂ libre que falta para el objetivo.">SO₂ molecular</th>}
              </tr>
            </thead>
            <tbody>
              {L.map((l) => {
                const d = hace(ultimaMuestra.get(l.id));
                return (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: colorVino(l.color) }} />
                      <Link href={`/bodega/lotes/${l.id}`} className="link font-medium">{l.codigo}</Link>
                      <div className="text-xs text-neutral-500">{l.nombre ?? et(l.estado)}</div>
                    </td>
                    <td className="text-right tabular-nums">{litros(l.litros)}</td>
                    <td className={`whitespace-nowrap text-xs ${d == null || d > 90 ? 'text-amber-700' : 'text-neutral-500'}`}>
                      {d == null ? 'Nunca' : `${fecha(ultimaMuestra.get(l.id)!)} (${d} d)`}
                    </td>
                    {cols.map((p) => {
                      const u = valor.get(`${l.id}:${p.id}`);
                      const s = u?.sentido as string | null | undefined;
                      return (
                        <td key={p.id} className={`text-right tabular-nums ${s ? 'font-semibold text-red-700' : ''}`} title={u ? `Muestra del ${fecha(u.fecha_muestra)}` : undefined}>
                          {u ? valorAnalisis(u.valor, p.decimales) : <span className="text-neutral-300">—</span>}
                          {s && <span className="ml-1 text-xs" aria-label={s}>{flecha(s)}</span>}
                        </td>
                      );
                    })}
                    {!!so2?.length && (() => {
                      const m = mol.get(l.id);
                      return (
                        <td className={`text-right tabular-nums whitespace-nowrap ${m?.sentido ? 'font-semibold text-red-700' : ''}`}>
                          {m?.so2_molecular != null ? valorAnalisis(m.so2_molecular, 2) : <span className="text-neutral-300">—</span>}
                          {m?.sentido && <span className="ml-1 text-xs" aria-label={m.sentido}>{flecha(m.sentido)}</span>}
                          {!!Number(m?.libre_faltante) && <div className="text-xs font-normal text-neutral-500">faltan {valorAnalisis(m!.libre_faltante, 0)} mg/L libre</div>}
                        </td>
                      );
                    })()}
                  </tr>
                );
              })}
            </tbody>
          </Tabla>
        )}
      </Card>

      <Card titulo="Últimos análisis cargados">
        {!recientes?.length ? (
          <Vacio>Todavía no se cargó ningún análisis.</Vacio>
        ) : (
          <Tabla>
            <thead><tr><th>Nº</th><th>Muestra</th><th>Lote</th><th>Laboratorio</th><th>Motivo</th><th>Alertas</th><th>Cargó</th></tr></thead>
            <tbody>
              {recientes.map((a) => (
                <tr key={a.id}>
                  <td><Link href={`/bodega/lotes/${a.lote_id}#analisis`} className="link">{a.numero}</Link></td>
                  <td>{fecha(a.fecha_muestra)}</td>
                  <td>{a.lote_codigo}{a.vasija_codigo && <span className="text-xs text-neutral-500"> · {a.vasija_codigo}</span>}</td>
                  <td>{a.laboratorio ?? '—'}</td>
                  <td>{et(a.motivo)}</td>
                  <td>{Number(a.alertas) ? <Badge tono="rojo">{a.alertas} fuera de rango</Badge> : <span className="text-xs text-neutral-400">—</span>}</td>
                  <td className="text-xs text-neutral-500">{a.creado_por_nombre}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
