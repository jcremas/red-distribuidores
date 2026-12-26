import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionInterna } from '@/lib/auth';
import { fecha, hoy, numero, pesos } from '@/lib/format';
import { Vacio } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { Barras, BarrasH } from '@/components/Barras';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { TablaApilada } from '@/components/svi/tabla-apilada';

type Fila = { clave: string; etiqueta: string; unidades: number; importe: number };
type Deuda = { id: string; nombre: string; saldo: number; a_vencer: number; vencido: number; d0_30: number; d31_60: number; d61_90: number; mas_90: number; factura_mas_vieja: string | null };

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const variacion = (actual: number, anterior: number) =>
  anterior ? `${actual >= anterior ? '+' : ''}${(((actual - anterior) / Math.abs(anterior)) * 100).toFixed(0)}% vs. año anterior` : 'sin datos del año anterior';

function TablaDeuda({ filas, enlace }: { filas: Deuda[]; enlace: (id: string) => string }) {
  if (!filas.length) return <Vacio>Sin deuda.</Vacio>;
  const t = (k: keyof Deuda) => filas.reduce((s, f) => s + Number(f[k] ?? 0), 0);
  return (
    <TablaApilada>
      <thead>
        <tr><th></th><th className="num">Saldo</th><th className="num">A vencer</th><th className="num">Vencido 1-30 d</th><th className="num">31-60 d</th><th className="num">61-90 d</th><th className="num">+90 d</th><th>Vencida desde</th></tr>
      </thead>
      <tbody>
        {filas.map((f) => (
          <tr key={f.id}>
            <td><Link href={enlace(f.id)} className="link">{f.nombre}</Link></td>
            <td className="num font-medium">{pesos(f.saldo)}</td>
            <td className="num">{f.a_vencer ? pesos(f.a_vencer) : ''}</td>
            <td className={`num ${f.d0_30 ? 'text-destructive' : ''}`}>{f.d0_30 ? pesos(f.d0_30) : ''}</td>
            <td className={`num ${f.d31_60 ? 'text-destructive' : ''}`}>{f.d31_60 ? pesos(f.d31_60) : ''}</td>
            <td className={`num ${f.d61_90 ? 'text-destructive' : ''}`}>{f.d61_90 ? pesos(f.d61_90) : ''}</td>
            <td className={`num ${f.mas_90 ? 'font-medium text-destructive' : ''}`}>{f.mas_90 ? pesos(f.mas_90) : ''}</td>
            <td>{fecha(f.factura_mas_vieja)}</td>
          </tr>
        ))}
        <tr className="font-semibold">
          <td>Total</td><td className="num">{pesos(t('saldo'))}</td><td className="num">{pesos(t('a_vencer'))}</td>
          <td className="num">{pesos(t('d0_30'))}</td><td className="num">{pesos(t('d31_60'))}</td><td className="num">{pesos(t('d61_90'))}</td><td className="num">{pesos(t('mas_90'))}</td><td></td>
        </tr>
      </tbody>
    </TablaApilada>
  );
}

export default async function Tablero({ searchParams }: { searchParams: Promise<{ anio?: string; medida?: string; tipo?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const h = hoy();
  const anioActual = Number(h.slice(0, 4));
  const anio = Number(sp.anio) >= anioActual - 5 && Number(sp.anio) <= anioActual ? Number(sp.anio) : anioActual;
  const enUnidades = sp.medida === 'unidades';
  // Canal: distribuidores, revendedores directos o todos (vacío)
  const tipo = sp.tipo === 'distribuidor' || sp.tipo === 'revendedor_directo' ? sp.tipo : null;
  const valor = (f: { unidades: number; importe: number }) => Number(enUnidades ? f.unidades : f.importe);
  const fmt = enUnidades ? (n: number) => `${numero(n)} u.` : (n: number) => pesos(n);
  const desdeAnio = `${anio}-01-01`;
  const hastaAnio = anio === anioActual ? h : `${anio}-12-31`;

  const [{ data: mensual }, { data: porDist }, { data: porCliente }, { data: deudaCli }, { data: deudaProv }] = await Promise.all([
    supabase.rpc('est_facturacion', { p_desde: `${anioActual - 4}-01-01`, p_hasta: h, p_dim: 'mes', p_tipo: tipo }),
    supabase.rpc('est_facturacion', { p_desde: desdeAnio, p_hasta: hastaAnio, p_dim: 'distribuidor', p_tipo: tipo }),
    // Por cliente puede pasar de 1000 renglones: en tandas, para que el ranking y su total no queden cortados.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.rpc('est_sellout', { p_desde: desdeAnio, p_hasta: hastaAnio, p_dim: 'cliente' }).order('clave')).then((data) => ({ data })),
    supabase.rpc('est_antiguedad_deuda', { p_tipo: 'clientes' }),
    supabase.rpc('est_antiguedad_deuda', { p_tipo: 'proveedores' }),
  ]);
  const M = (mensual ?? []) as Fila[];
  const mes = (y: number, m: number) => M.find((x) => x.clave === `${y}-${String(m).padStart(2, '0')}`) ?? { unidades: 0, importe: 0 };
  const sumaAnio = (y: number, hastaMes = 12) => {
    let u = 0, i = 0;
    for (let m = 1; m <= hastaMes; m++) { u += Number(mes(y, m).unidades); i += Number(mes(y, m).importe); }
    return { unidades: u, importe: i };
  };

  // KPIs: mes en curso y acumulado del año contra el mismo período del año anterior
  const mesHoy = Number(h.slice(5, 7));
  const mesKpi = anio === anioActual ? mesHoy : 12;
  const ytd = sumaAnio(anio, mesKpi);
  const ytdAnt = sumaAnio(anio - 1, mesKpi);
  const mesSel = mes(anio, mesKpi);
  const mesAnt = mes(anio - 1, mesKpi);
  const DC = (deudaCli ?? []) as Deuda[];
  const DP = (deudaProv ?? []) as Deuda[];
  const tot = (xs: Deuda[], k: keyof Deuda) => xs.reduce((s, f) => s + Number(f[k] ?? 0), 0);

  const meses = Array.from({ length: anio === anioActual ? mesHoy : 12 }, (_, i) => i + 1);
  const anios = Array.from({ length: 5 }, (_, i) => anioActual - 4 + i);
  const dist = ((porDist ?? []) as Fila[]).sort((a, b) => valor(b) - valor(a));
  const totDist = dist.reduce((s, f) => s + valor(f), 0);
  const clientes = ((porCliente ?? []) as Fila[]).sort((a, b) => valor(b) - valor(a));
  const topClientes = clientes.slice(0, 15);
  const totCli = clientes.reduce((s, f) => s + valor(f), 0);
  const q = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ anio: sp.anio, medida: sp.medida, tipo: tipo ?? undefined, ...extra })) if (v) u.set(k, v);
    return `?${u}`;
  };

  return (
    <>
      <Encabezado sobre="Red"
        titulo="Tablero de control"
        bajada={`Ventas facturadas ${anio}${anio === anioActual ? ' (a la fecha)' : ''} y estado de deudas hoy. Lo entregado o vendido en consignación sin facturar no cuenta como venta ni como deuda.`}
        acciones={<ExportarCSV nombre={`ventas-mensuales-${anio}`} filas={meses.map((m) => ({ Mes: `${MESES[m - 1]} ${anio}`, Unidades: mes(anio, m).unidades, Valor: mes(anio, m).importe, 'Unidades año anterior': mes(anio - 1, m).unidades, 'Valor año anterior': mes(anio - 1, m).importe }))} />}
      />
      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm print:hidden">
        <span className="text-xs text-muted-foreground">Año:</span>
        {anios.map((y) => <Link key={y} href={q({ anio: y === anioActual ? undefined : String(y) })} className={y === anio ? 'btn !py-1' : 'btn-sec !py-1'}>{y}</Link>)}
        <span className="ml-4 text-xs text-muted-foreground">Ver en:</span>
        <Link href={q({ medida: undefined })} className={!enUnidades ? 'btn !py-1' : 'btn-sec !py-1'}>Valor ($)</Link>
        <Link href={q({ medida: 'unidades' })} className={enUnidades ? 'btn !py-1' : 'btn-sec !py-1'}>Unidades</Link>
        <span className="ml-4 text-xs text-muted-foreground">Canal:</span>
        <Link href={q({ tipo: undefined })} className={!tipo ? 'btn !py-1' : 'btn-sec !py-1'}>Todos</Link>
        <Link href={q({ tipo: 'distribuidor' })} className={tipo === 'distribuidor' ? 'btn !py-1' : 'btn-sec !py-1'}>Distribuidores</Link>
        <Link href={q({ tipo: 'revendedor_directo' })} className={tipo === 'revendedor_directo' ? 'btn !py-1' : 'btn-sec !py-1'}>Revendedores directos</Link>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi etiqueta={`Venta ${MESES[mesKpi - 1].toLowerCase()} ${anio}`} valor={fmt(valor(mesSel))} detalle={`${enUnidades ? pesos(mesSel.importe) : `${numero(mesSel.unidades)} u.`} · ${variacion(valor(mesSel), valor(mesAnt))}`} />
        <Kpi etiqueta={`Venta ${anio}${anio === anioActual ? ' a la fecha' : ''}`} valor={fmt(valor(ytd))} detalle={`${enUnidades ? pesos(ytd.importe) : `${numero(ytd.unidades)} u.`} · ${variacion(valor(ytd), valor(ytdAnt))}`} />
        <Kpi etiqueta="Nos deben (distribuidores y directos)" valor={pesos(tot(DC, 'saldo'))} detalle={`Vencido: ${pesos(tot(DC, 'vencido'))}`} tono={tot(DC, 'vencido') > 0 ? 'peligro' : 'neutro'} href="/cuenta-corriente" />
        <Kpi etiqueta="Debemos (proveedores)" valor={pesos(tot(DP, 'saldo'))} detalle={`Vencido: ${pesos(tot(DP, 'vencido'))}`} tono={tot(DP, 'vencido') > 0 ? 'peligro' : 'neutro'} href="/proveedores" />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel titulo={`Venta mensual ${anio}`} className="xl:col-span-2">
          <Barras datos={meses.map((m) => ({ etiqueta: MESES[m - 1], valor: valor(mes(anio, m)), detalle: `${anio - 1}: ${fmt(valor(mes(anio - 1, m)))}` }))} formato={fmt} alto={200} />
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-xs text-muted-foreground">Ver tabla con el año anterior</summary>
            <TablaApilada>
              <thead><tr><th>Mes</th><th className="num">{anio}</th><th className="num">{anio - 1}</th><th className="num">Variación</th></tr></thead>
              <tbody>
                {meses.map((m) => {
                  const a = valor(mes(anio, m)), b = valor(mes(anio - 1, m));
                  return <tr key={m}><td>{MESES[m - 1]}</td><td className="num">{fmt(a)}</td><td className="num">{fmt(b)}</td><td className="num">{b ? `${(((a - b) / Math.abs(b)) * 100).toFixed(0)}%` : '—'}</td></tr>;
                })}
              </tbody>
            </TablaApilada>
          </details>
        </Panel>
        <Panel titulo="Venta anual">
          <Barras datos={anios.map((y) => ({ etiqueta: y === anioActual ? `${y}*` : String(y), valor: valor(sumaAnio(y)), detalle: y === anioActual ? 'a la fecha' : undefined }))} formato={fmt} alto={200} />
          <p className="mt-1 text-xs text-muted-foreground">* {anioActual} a la fecha.</p>
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel titulo={`Venta por ${tipo === 'revendedor_directo' ? 'revendedor directo' : 'distribuidor'} ${anio}`} accion={<Link href={`/estadisticas?tab=ventas&desde=${desdeAnio}&hasta=${hastaAnio}${tipo ? `&tipo=${tipo}` : ''}`} className="link text-xs">Rentabilidad →</Link>}>
          <BarrasH
            formato={fmt}
            datos={dist.map((f) => ({
              etiqueta: f.etiqueta,
              valor: valor(f),
              detalle: [`${numero(f.unidades)} u. · ${pesos(f.importe)}`, totDist ? `${((100 * valor(f)) / totDist).toFixed(0)}% del total` : ''].filter(Boolean),
            }))}
          />
          <p className="mt-2 text-xs text-muted-foreground">Lo que les facturamos: pedidos en firme y consignación vendida, en la fecha de la factura, menos devoluciones.</p>
        </Panel>
        <Panel titulo={`Venta por cliente ${anio} (top 15)`} accion={<Link href={`/estadisticas?tab=sellout&desde=${desdeAnio}&hasta=${hastaAnio}`} className="link text-xs">Sell-out completo →</Link>}>
          <BarrasH
            formato={fmt}
            datos={topClientes.map((f) => ({
              etiqueta: f.etiqueta,
              valor: valor(f),
              detalle: [`${numero(f.unidades)} u. · ${pesos(f.importe)}`, totCli ? `${((100 * valor(f)) / totCli).toFixed(0)}% del sell-out` : ''].filter(Boolean),
            }))}
          />
          <p className="mt-2 text-xs text-muted-foreground">Lo que los distribuidores le vendieron a cada cliente (sell-out), a su precio de venta. {clientes.length > 15 && `${clientes.length} clientes en total.`}</p>
        </Panel>
      </div>

      <Panel titulo="Deuda de distribuidores por antigüedad" className="mt-6" accion={<Link href="/cuenta-corriente" className="link text-xs">Cuenta corriente →</Link>}>
        <TablaDeuda filas={DC} enlace={(id) => `/cuenta-corriente?d=${id}`} />
      </Panel>
      <Panel titulo="Deuda con proveedores por antigüedad" className="mt-6" accion={<Link href="/proveedores" className="link text-xs">Proveedores →</Link>}>
        <TablaDeuda filas={DP} enlace={(id) => `/proveedores/${id}`} />
      </Panel>
    </>
  );
}
