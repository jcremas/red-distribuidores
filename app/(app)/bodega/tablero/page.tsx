import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, litros, numero } from '@/lib/format';
import { Vacio } from '@/components/ui';
import { Barras, Columnas, Sankey, type SankeyNodo } from '@/components/bodega';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

type Flujo = { origen: string; destino: string; litros: number };
type Mes = { mes: string; entradas: number; salidas: number; mermas: number; ajustes: number };
type Resumen = {
  flujo: Flujo[]; meses: Mes[]; movimientos: number; pendientes: number; pendientes_viejos: number;
  fermentaciones_sin_control: { id: string; codigo: string; nombre: string | null; ultimo: string | null }[];
  lotes_quietos: number; ordenes_vencidas?: number; ordenes_abiertas?: number; barricas_sin_relleno?: number; analisis_alertas?: number; lotes_sin_analisis?: number; recomendaciones?: number; recomendaciones_altas?: number; muestras_sin_evaluar?: number; muestras_por_vencer?: number; muestras_fuera_tolerancia?: number; vasijas_no_operativas: number; vasijas_vacias_sucias: number; inventarios_abiertos: number;
  ultimo_inventario: { id: string; numero: number; cerrado_en: string; litros_sistema: number; diferencia: number; vasijas: number; con_diferencia: number } | null;
};

// Colores por papel en el flujo (cada nodo además lleva su nombre escrito)
const NODOS: Record<string, { etiqueta: string; col: number; color: string }> = {
  inicial: { etiqueta: 'Existencia al inicio', col: 0, color: 'oklch(var(--gold))' },
  saldo_inicial: { etiqueta: 'Saldos iniciales', col: 0, color: 'oklch(var(--gold) / 0.7)' },
  uva: { etiqueta: 'Uva encubada', col: 0, color: 'oklch(var(--primary))' },
  uva_terceros: { etiqueta: 'Uva de terceros', col: 0, color: 'oklch(var(--info))' },
  ingreso: { etiqueta: 'Ingresos de vino', col: 0, color: 'oklch(var(--warning))' },
  ajuste_mas: { etiqueta: 'Ajustes (+)', col: 0, color: 'oklch(var(--muted-foreground) / 0.7)' },
  inventario_mas: { etiqueta: 'Inventario (sobrante)', col: 0, color: 'oklch(var(--muted-foreground))' },
  bodega: { etiqueta: 'Bodega', col: 1, color: 'oklch(var(--foreground))' },
  salida: { etiqueta: 'Salidas', col: 2, color: 'oklch(var(--success) / 0.75)' },
  embotellado: { etiqueta: 'Embotellado', col: 2, color: 'oklch(var(--info) / 0.65)' },
  ajuste_menos: { etiqueta: 'Ajustes (−)', col: 2, color: 'oklch(var(--muted-foreground) / 0.7)' },
  inventario_menos: { etiqueta: 'Inventario (faltante)', col: 2, color: 'oklch(var(--muted-foreground))' },
  final: { etiqueta: 'Existencia al final', col: 2, color: 'oklch(var(--gold))' },
};
const nodo = (id: string): SankeyNodo =>
  NODOS[id] ? { id, ...NODOS[id] } : { id, etiqueta: `Merma · ${et(id.slice(6))}`, col: 2, color: 'oklch(var(--destructive))' };

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const nombreMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;

export default async function TableroBodega({ searchParams }: { searchParams: Promise<{ desde?: string; hasta?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionBodega();
  const h = hoy();
  const valida = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  const desde = valida(sp.desde) ?? `${h.slice(0, 4)}-01-01`;
  const hasta = valida(sp.hasta) ?? h;
  const { data, error } = await supabase.rpc('resumen_bodega', { p_desde: desde, p_hasta: hasta });
  const r = (data ?? null) as Resumen | null;
  const flujo = r?.flujo ?? [];
  const val = (pred: (f: Flujo) => boolean) => flujo.filter(pred).reduce((s, f) => s + Number(f.litros), 0);
  const inicial = val((f) => f.origen === 'inicial');
  const entradas = val((f) => f.destino === 'bodega' && f.origen !== 'inicial' && !f.origen.startsWith('inventario') && !f.origen.startsWith('ajuste'));
  const salidas = val((f) => f.destino === 'salida');
  const mermas = val((f) => f.destino.startsWith('merma:'));
  const difs = val((f) => f.origen === 'inventario_mas' || f.origen === 'ajuste_mas') - val((f) => f.destino === 'inventario_menos' || f.destino === 'ajuste_menos');
  const final = val((f) => f.destino === 'final');
  const base = inicial + entradas;
  const nodos = [...new Set(flujo.flatMap((f) => [f.origen, f.destino]))].map(nodo);

  const anio = h.slice(0, 4);
  const rapidos = [
    { t: 'Este año', d: `${anio}-01-01`, h },
    { t: 'Desde la vendimia', d: `${Number(h.slice(5, 7)) >= 3 ? anio : Number(anio) - 1}-03-01`, h },
    { t: 'Últimos 12 meses', d: new Date(Date.parse(h) - 365 * 864e5).toISOString().slice(0, 10), h },
    { t: 'Año pasado', d: `${Number(anio) - 1}-01-01`, h: `${Number(anio) - 1}-12-31` },
  ];
  const alertas = r
    ? [
        r.pendientes_viejos > 0 && { t: `${numero(r.pendientes_viejos)} movimientos pendientes hace más de 48 h`, href: '/bodega/movimientos?estado=pendiente', tono: 'rojo' as const },
        r.fermentaciones_sin_control.length > 0 && { t: `${numero(r.fermentaciones_sin_control.length)} lotes en fermentación sin control en las últimas 24 h`, href: '/bodega/fermentaciones', tono: 'rojo' as const },
        (r.ordenes_vencidas ?? 0) > 0 && { t: `${numero(r.ordenes_vencidas ?? 0)} órdenes de trabajo vencidas`, href: '/bodega/ordenes', tono: 'rojo' as const },
        (r.barricas_sin_relleno ?? 0) > 0 && { t: `${numero(r.barricas_sin_relleno ?? 0)} barricas con vino sin relleno hace más de 30 días`, href: '/bodega/barricas', tono: 'ambar' as const },
        (r.analisis_alertas ?? 0) > 0 && { t: `${numero(r.analisis_alertas ?? 0)} lotes con análisis fuera de los límites de alerta`, href: '/bodega/analisis?alertas=1', tono: 'rojo' as const },
        (r.recomendaciones ?? 0) > 0 && { t: `${numero(r.recomendaciones ?? 0)} recomendaciones sin orden de trabajo${(r.recomendaciones_altas ?? 0) > 0 ? ` (${numero(r.recomendaciones_altas ?? 0)} de prioridad alta)` : ''}`, href: '/bodega/recomendaciones', tono: (r.recomendaciones_altas ?? 0) > 0 ? ('rojo' as const) : ('ambar' as const) },
        (r.muestras_fuera_tolerancia ?? 0) > 0 && { t: `${numero(r.muestras_fuera_tolerancia ?? 0)} compras de granel con el vino recibido distinto a la muestra`, href: '/bodega/muestras?etapa=comprada', tono: 'rojo' as const },
        (r.muestras_por_vencer ?? 0) > 0 && { t: `${numero(r.muestras_por_vencer ?? 0)} ofertas de granel vencen en 7 días`, href: '/bodega/muestras', tono: 'ambar' as const },
        (r.muestras_sin_evaluar ?? 0) > 0 && { t: `${numero(r.muestras_sin_evaluar ?? 0)} muestras de granel sin evaluar`, href: '/bodega/muestras?etapa=pendientes', tono: 'ambar' as const },
        (r.lotes_sin_analisis ?? 0) > 0 && { t: `${numero(r.lotes_sin_analisis ?? 0)} lotes con vino sin análisis en 90 días`, href: '/bodega/analisis', tono: 'ambar' as const },
        (r.ordenes_abiertas ?? 0) > 0 && !(r.ordenes_vencidas ?? 0) && { t: `${numero(r.ordenes_abiertas ?? 0)} órdenes de trabajo abiertas`, href: '/bodega/ordenes', tono: 'gris' as const },
        r.inventarios_abiertos > 0 && { t: `${numero(r.inventarios_abiertos)} inventario físico abierto`, href: '/bodega/inventario', tono: 'ambar' as const },
        r.vasijas_no_operativas > 0 && { t: `${numero(r.vasijas_no_operativas)} vasijas fuera de operación (limpieza, reparación…)`, href: '/bodega/vasijas', tono: 'ambar' as const },
        r.vasijas_vacias_sucias > 0 && { t: `${numero(r.vasijas_vacias_sucias)} vasijas vacías sin lavar`, href: '/bodega/vasijas', tono: 'ambar' as const },
        r.lotes_quietos > 0 && { t: `${numero(r.lotes_quietos)} lotes sin movimientos hace más de 6 meses`, href: '/bodega/lotes', tono: 'gris' as const },
      ].filter(Boolean) as { t: string; href: string; tono: 'rojo' | 'ambar' | 'gris' }[]
    : [];

  return (
    <>
      <Encabezado sobre="Bodega · Mapa" titulo="Tablero de la bodega" bajada={<>Balance de litros del período: de dónde vino el vino, a dónde fue y lo que se perdió en el camino. Lote por lote, en el <Link href="/bodega/rio" className="link">río del vino</Link>.</>} />

      <Panel className="mb-6">
        <form className="flex flex-wrap items-end gap-3 text-sm">
          <Campo etiqueta="Desde"><input type="date" name="desde" defaultValue={desde} className="input" /></Campo>
          <Campo etiqueta="Hasta"><input type="date" name="hasta" defaultValue={hasta} className="input" /></Campo>
          <button className="btn-sec">Ver</button>
          <span className="flex flex-wrap gap-2">
            {rapidos.map((q) => (
              <Link key={q.t} href={`/bodega/tablero?desde=${q.d}&hasta=${q.h}`} className={`rounded-full border px-3 py-1 ${q.d === desde && q.h === hasta ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`}>{q.t}</Link>
            ))}
          </span>
        </form>
      </Panel>

      {error ? (
        <Vacio>No se pudo armar el tablero: {error.message}</Vacio>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi etiqueta="Existencia al inicio" valor={litros(inicial)} detalle={fecha(desde)} />
            <Kpi etiqueta="Entradas" valor={litros(entradas)} detalle="uva encubada, ingresos, saldos" />
            <Kpi etiqueta="Salidas" valor={litros(salidas)} detalle={`${numero(r?.movimientos ?? 0)} movimientos`} />
            <Kpi etiqueta="Mermas" valor={litros(mermas)} detalle={base ? `${((mermas * 100) / base).toFixed(2)}% de lo que pasó por la bodega` : undefined} tono={mermas ? 'peligro' : 'neutro'} />
            <Kpi etiqueta="Ajustes e inventario" valor={`${difs > 0 ? '+' : ''}${litros(difs)}`} detalle="neto" tono={difs ? 'peligro' : 'neutro'} href="/bodega/inventario" />
            <Kpi etiqueta="Existencia al final" valor={litros(final)} detalle={fecha(hasta)} href="/bodega/lotes" />
          </div>

          <Panel titulo="Flujo del vino" className="mb-6">
            <Sankey nodos={nodos} links={flujo.map((f) => ({ de: f.origen, a: f.destino, valor: Number(f.litros) }))} titulo={`Flujo del vino entre ${fecha(desde)} y ${fecha(hasta)}`} />
            <p className="mt-2 text-xs text-muted-foreground">
              Existencia al inicio + entradas = salidas + mermas + ajustes + existencia al final. Trasiegos, cortes, divisiones y cambios de dueño no cambian el total;
              los movimientos anulados no cuentan. Pasá el mouse por una banda para ver los litros.
            </p>
          </Panel>

          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            <Panel titulo="Por mes">
              {!r?.meses.length ? (
                <Vacio>Sin movimientos en el período.</Vacio>
              ) : (
                <>
                  <Columnas datos={r.meses.map((m) => ({ etiqueta: nombreMes(m.mes), valor: Number(m.salidas), detalle: `entradas ${litros(m.entradas)}` }))} formato={litros} titulo="Salidas por mes" alto={160} />
                  <TablaApilada>
                    <thead><tr><th>Mes</th><th className="text-right">Entradas</th><th className="text-right">Salidas</th><th className="text-right">Mermas</th><th className="text-right">Ajustes</th></tr></thead>
                    <tbody>
                      {r.meses.map((m) => (
                        <tr key={m.mes}>
                          <td>{nombreMes(m.mes)}</td>
                          <td className="text-right tabular-nums">{litros(m.entradas)}</td>
                          <td className="text-right tabular-nums">{litros(m.salidas)}</td>
                          <td className="text-right tabular-nums">{Number(m.mermas) ? litros(m.mermas) : '—'}</td>
                          <td className="text-right tabular-nums">{Number(m.ajustes) ? `${Number(m.ajustes) > 0 ? '+' : ''}${litros(m.ajustes)}` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </TablaApilada>
                </>
              )}
            </Panel>
            <div className="space-y-6">
              <Panel titulo="Mermas por tipo">
                <Barras filas={flujo.filter((f) => f.destino.startsWith('merma:')).map((f) => ({ etiqueta: et(f.destino.slice(6)), valor: Number(f.litros), color: 'oklch(var(--destructive))' }))} />
              </Panel>
              <Panel titulo="Para atender">
                {!alertas.length ? (
                  <p className="text-sm text-success">Todo en orden.</p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {alertas.map((a) => (
                      <li key={a.t} className="flex items-center gap-2">
                        <Insignia tono={tonoDeColor(a.tono)}>{a.tono === 'rojo' ? 'Urgente' : a.tono === 'ambar' ? 'Revisar' : 'Info'}</Insignia>
                        <Link href={a.href} className="link">{a.t}</Link>
                      </li>
                    ))}
                  </ul>
                )}
                {r && r.fermentaciones_sin_control.length > 0 && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {r.fermentaciones_sin_control.slice(0, 8).map((l, i) => (
                      <span key={l.id}>{i > 0 && ', '}<Link href={`/bodega/lotes/${l.id}`} className="link">{l.codigo}</Link></span>
                    ))}
                  </p>
                )}
                {r?.ultimo_inventario && (
                  <p className="mt-3 border-t border-border pt-3 text-sm text-muted-foreground">
                    Último inventario: <Link href={`/bodega/inventario/${r.ultimo_inventario.id}`} className="link">#{r.ultimo_inventario.numero}</Link> del {fecha(r.ultimo_inventario.cerrado_en)},{' '}
                    {numero(r.ultimo_inventario.con_diferencia)} de {numero(r.ultimo_inventario.vasijas)} vasijas con diferencia, neta {litros(r.ultimo_inventario.diferencia)}
                    {Number(r.ultimo_inventario.litros_sistema) > 0 && ` (${((Number(r.ultimo_inventario.diferencia) * 100) / Number(r.ultimo_inventario.litros_sistema)).toFixed(2)}%)`}.
                  </p>
                )}
              </Panel>
            </div>
          </div>
        </>
      )}
    </>
  );
}
