import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesion } from '@/lib/auth';
import { et, fecha, hoy, numero, pesos, nf, diasDesdeHoy } from '@/lib/format';
import { Vacio } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { Barras, Participacion } from '@/components/Barras';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';

type SP = { tab?: string; desde?: string; hasta?: string; d?: string; clase?: string; tipo?: string };
const TIPOS: Record<string, string> = { distribuidor: 'Distribuidores', revendedor_directo: 'Revendedores directos' };
type Fact = { clave: string; etiqueta: string; unidades: number; bonificadas: number; importe: number; descuento: number; costo: number | null };
type Sell = { clave: string; etiqueta: string; unidades: number; importe: number; clientes: number; operaciones: number };

const pct = (n: number | null | undefined) => (n == null ? '—' : `${nf(Number(n), { maximumFractionDigits: 1 })}%`);
const mesCorto = (yyyymm: string) => `${yyyymm.slice(5, 7)}/${yyyymm.slice(2, 4)}`;
const CLASES: Record<string, { label: string; tono: 'rojo' | 'ambar' | 'verde' | 'azul' | 'gris' }> = {
  inmovilizado: { label: 'Inmovilizado', tono: 'rojo' },
  lento: { label: 'Rotación lenta', tono: 'ambar' },
  riesgo_quiebre: { label: 'Riesgo de quiebre', tono: 'azul' },
  normal: { label: 'Normal', tono: 'verde' },
  sin_stock: { label: 'Sin stock', tono: 'gris' },
};

export default async function Estadisticas({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const h = hoy();
  const haceUnAnio = diasDesdeHoy(-335).slice(0, 7) + '-01';
  const desde = sp.desde || haceUnAnio;
  const hasta = sp.hasta || h;
  const d = interno ? sp.d || null : null;
  // Canal (solo interno, en Ventas y rentabilidad): distribuidores o revendedores directos; vacío = todos
  const tipo = interno && sp.tipo && TIPOS[sp.tipo] ? sp.tipo : null;
  const tabs = interno
    ? [
        { id: 'ventas', label: 'Ventas y rentabilidad' },
        { id: 'sellout', label: 'Sell-out' },
        { id: 'stock', label: 'Stock y rotación' },
        { id: 'precios', label: 'Precios' },
      ]
    : [
        { id: 'sellout', label: 'Mis ventas' },
        { id: 'stock', label: 'Rotación de mi stock' },
        { id: 'precios', label: 'Precios' },
      ];
  const tab = tabs.find((t) => t.id === sp.tab)?.id ?? tabs[0].id;
  const { data: ds } = interno ? await supabase.from('distribuidores').select('id,razon_social,tipo').order('razon_social') : { data: [] };
  const qs = (extra: Record<string, string>) =>
    '?' + new URLSearchParams({ ...(sp.desde ? { desde } : {}), ...(sp.hasta ? { hasta } : {}), ...(d ? { d } : {}), ...(tipo ? { tipo } : {}), ...extra }).toString();

  return (
    <>
      <Encabezado sobre={interno ? 'Red' : undefined} titulo={interno ? 'Estadísticas' : 'Mis estadísticas'} bajada={`Del ${fecha(desde)} al ${fecha(hasta)}`} />
      <div className="mb-4 flex flex-wrap gap-1 border-b border-border print:hidden">
        {tabs.map((t) => (
          <Link key={t.id} href={qs({ tab: t.id })} className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === t.id ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
            {t.label}
          </Link>
        ))}
      </div>
      {tab !== 'precios' && (
        <form className="mb-6 flex flex-wrap items-end gap-3 print:hidden">
          <input type="hidden" name="tab" value={tab} />
          <label className="text-xs text-muted-foreground">Desde<input type="date" name="desde" defaultValue={desde} className="input mt-1 block" /></label>
          <label className="text-xs text-muted-foreground">Hasta<input type="date" name="hasta" defaultValue={hasta} className="input mt-1 block" /></label>
          {interno && (
            <label className="text-xs text-muted-foreground">
              Distribuidor
              <select name="d" defaultValue={d ?? ''} className="input mt-1 block">
                <option value="">{tab === 'ventas' ? 'Todos' : 'Toda la red'}</option>
                {ds?.filter((x) => tab === 'ventas' || x.tipo !== 'revendedor_directo').map((x) => (
                  <option key={x.id} value={x.id}>{x.razon_social}{x.tipo === 'revendedor_directo' ? ' (directo)' : ''}</option>
                ))}
              </select>
            </label>
          )}
          {interno && tab === 'ventas' && (
            <label className="text-xs text-muted-foreground">
              Canal
              <select name="tipo" defaultValue={tipo ?? ''} className="input mt-1 block">
                <option value="">Todos</option>
                {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          )}
          <button className="btn-sec">Aplicar</button>
          <div className="flex gap-2 pb-2 text-xs">
            {[
              ['Este año', `${h.slice(0, 4)}-01-01`],
              ['Últimos 90 días', diasDesdeHoy(-90)],
              ['Últimos 12 meses', haceUnAnio],
            ].map(([l, v]) => (
              <Link key={l} href={'?' + new URLSearchParams({ tab, desde: v, hasta: h, ...(d ? { d } : {}), ...(tipo ? { tipo } : {}) }).toString()} className="link">{l}</Link>
            ))}
          </div>
        </form>
      )}
      {tab === 'ventas' && interno && <Ventas desde={desde} hasta={hasta} d={d} tipo={tipo} />}
      {tab === 'sellout' && <Sellout desde={desde} hasta={hasta} d={d} interno={interno} />}
      {tab === 'stock' && <Stock desde={desde} hasta={hasta} d={d} interno={interno} clase={sp.clase} qs={qs} />}
      {tab === 'precios' && <Precios interno={interno} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Ventas y rentabilidad (solo interno: usa costos)
// ---------------------------------------------------------------------------
async function Ventas({ desde, hasta, d, tipo }: { desde: string; hasta: string; d: string | null; tipo: string | null }) {
  const { supabase } = await sesion();
  const args = { p_desde: desde, p_hasta: hasta, p_distribuidor: d, p_tipo: tipo };
  const { data: delTipo } = tipo ? await supabase.from('distribuidores').select('id').eq('tipo', tipo) : { data: null };
  const [{ data: porMes }, { data: porProd }, { data: porMarca }, { data: roi }, { data: gastos }] = await Promise.all([
    supabase.rpc('est_facturacion', { ...args, p_dim: 'mes' }),
    supabase.rpc('est_facturacion', { ...args, p_dim: 'producto' }),
    supabase.rpc('est_facturacion', { ...args, p_dim: 'marca' }),
    supabase.rpc('est_roi_distribuidores', { p_desde: desde, p_hasta: hasta, p_tipo: tipo }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => {
      let q = supabase.from('gastos_comerciales').select('categoria, importe, distribuidor_id').gte('fecha', desde).lte('fecha', hasta).order('id');
      if (d) q = q.eq('distribuidor_id', d);
      if (delTipo) q = q.in('distribuidor_id', delTipo.map((x) => x.id));
      return q;
    }).then((data) => ({ data })),
  ]);
  const M = (porMes ?? []) as Fact[];
  const P = ((porProd ?? []) as Fact[]).sort((a, b) => b.importe - a.importe);
  const B = ((porMarca ?? []) as Fact[]).sort((a, b) => b.importe - a.importe);
  type Roi = { distribuidor_id: string; distribuidor: string; unidades: number; importe: number; costo: number; margen: number; margen_pct: number | null; descuentos: number; gastos: number; resultado: number; roi_pct: number | null; consignacion_a_costo: number; saldo: number; vencido: number; tipo?: string };
  const R = ((roi ?? []) as Roi[]).filter((r) => !d || r.distribuidor_id === d);
  const tot = (k: keyof Fact) => P.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const importe = tot('importe');
  const costo = tot('costo');
  const sinCosto = P.filter((p) => p.costo === null || Number(p.costo) === 0);
  const totGastos = (gastos ?? []).reduce((s, g) => s + Number(g.importe), 0);
  const gastosCat = Object.entries(
    (gastos ?? []).reduce<Record<string, number>>((a, g) => ((a[g.categoria] = (a[g.categoria] ?? 0) + Number(g.importe)), a), {}),
  ).sort((a, b) => b[1] - a[1]);
  const resultado = importe - costo - totGastos;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi etiqueta="Facturación" valor={pesos(importe)} detalle={`${numero(tot('unidades'))} unidades`} />
        <Kpi etiqueta="Costo de mercadería" valor={pesos(costo)} detalle={`incluye ${numero(tot('bonificadas'))} u. bonificadas`} />
        <Kpi etiqueta="Margen bruto" valor={pesos(importe - costo)} detalle={importe ? `${pct(((importe - costo) / importe) * 100)} sobre ventas` : undefined} tono="ok" />
        <Kpi etiqueta="Descuentos otorgados" valor={pesos(tot('descuento'))} />
        <Kpi etiqueta="Gastos comerciales" valor={pesos(totGastos)} detalle={<Link href="/costos" className="link">Cargar gastos</Link>} />
        <Kpi etiqueta="ROI comercial" valor={costo + totGastos > 0 ? pct((resultado / (costo + totGastos)) * 100) : '—'} detalle={`Resultado ${pesos(resultado)}`} tono={resultado < 0 ? 'peligro' : 'neutro'} />
      </div>
      {sinCosto.length > 0 && (
        <div className="rounded-lg border border-warning/40 bg-warning/15 px-4 py-3 text-sm text-warning-foreground">
          Sin costo cargado: {sinCosto.map((p) => p.etiqueta).join(', ')}. El margen de esos productos aparece inflado. <Link href="/costos" className="font-medium underline">Cargar costos</Link>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel titulo="Facturación por mes">
          <Barras datos={M.map((m) => ({ etiqueta: mesCorto(m.clave), valor: Number(m.importe), detalle: `${m.unidades} u.` }))} formato={(n) => pesos(n)} />
        </Panel>
        <Panel titulo="Margen bruto por mes">
          <Barras datos={M.map((m) => ({ etiqueta: mesCorto(m.clave), valor: Number(m.importe) - Number(m.costo ?? 0), detalle: Number(m.importe) ? `${pct(((Number(m.importe) - Number(m.costo ?? 0)) / Number(m.importe)) * 100)}` : '' }))} formato={(n) => pesos(n)} />
        </Panel>
      </div>

      <Panel titulo="Rentabilidad por producto" accion={<ExportarCSV nombre="rentabilidad-productos" filas={P.map((p) => ({ Producto: p.etiqueta, Unidades: p.unidades, Bonificadas: p.bonificadas, Facturacion: p.importe, Descuentos: p.descuento, Costo: p.costo ?? '', Margen: p.importe - Number(p.costo ?? 0) }))} />}>
        <TablaApilada>
          <thead><tr><th>Producto</th><th className="num">Unid.</th><th className="num">Facturación</th><th>Participación</th><th className="num">Precio medio</th><th className="num">Costo unit.</th><th className="num">Margen</th><th className="num">Margen %</th><th className="num">ROI</th></tr></thead>
          <tbody>
            {P.map((p) => {
              const mg = p.importe - Number(p.costo ?? 0);
              const mp = p.importe ? (mg / p.importe) * 100 : null;
              return (
                <tr key={p.clave}>
                  <td>{p.etiqueta}</td>
                  <td className="num">{numero(p.unidades)}</td>
                  <td className="num">{pesos(p.importe)}</td>
                  <td><Participacion valor={p.importe} total={importe} /></td>
                  <td className="num">{p.unidades ? pesos(p.importe / p.unidades) : '—'}</td>
                  <td className="num">{p.unidades && p.costo ? pesos(Number(p.costo) / p.unidades) : '—'}</td>
                  <td className="num font-medium">{pesos(mg)}</td>
                  <td className={`num ${mp !== null && mp < 30 ? 'text-destructive' : ''}`}>{pct(mp)}</td>
                  <td className="num">{p.costo ? pct((mg / Number(p.costo)) * 100) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </TablaApilada>
        {!P.length && <Vacio>Sin ventas en el período.</Vacio>}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel titulo="Por marca" className="xl:col-span-2">
          <TablaApilada>
            <thead><tr><th>Marca</th><th className="num">Unid.</th><th className="num">Facturación</th><th>Participación</th><th className="num">Margen</th><th className="num">Margen %</th></tr></thead>
            <tbody>
              {B.map((b) => (
                <tr key={b.clave}>
                  <td>{b.etiqueta}</td><td className="num">{numero(b.unidades)}</td><td className="num">{pesos(b.importe)}</td>
                  <td><Participacion valor={b.importe} total={importe} /></td>
                  <td className="num">{pesos(b.importe - Number(b.costo ?? 0))}</td>
                  <td className="num">{b.importe ? pct(((b.importe - Number(b.costo ?? 0)) / b.importe) * 100) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        </Panel>
        <Panel titulo="Gastos comerciales por tipo">
          {gastosCat.length ? (
            <ul className="space-y-2 text-sm">
              {gastosCat.map(([c, v]) => (
                <li key={c} className="flex items-center justify-between gap-2">
                  <span className="capitalize">{c.replace('_', ' ')}</span>
                  <span className="flex items-center gap-3"><Participacion valor={v} total={totGastos} /><span className="w-24 text-right tabular-nums">{pesos(v)}</span></span>
                </li>
              ))}
            </ul>
          ) : <Vacio>Sin gastos cargados en el período.</Vacio>}
        </Panel>
      </div>

      <Panel titulo="ROI por distribuidor" accion={<ExportarCSV nombre="roi-distribuidores" filas={R.map((r) => ({ Distribuidor: r.distribuidor, Canal: TIPOS[r.tipo ?? 'distribuidor'] ?? '', Unidades: r.unidades, Facturacion: r.importe, Costo: r.costo, Margen: r.margen, Gastos: r.gastos, Resultado: r.resultado, 'ROI %': r.roi_pct ?? '', 'Consignacion a costo': r.consignacion_a_costo, Saldo: r.saldo, Vencido: r.vencido }))} />}>
        <TablaApilada>
          <thead><tr><th>Distribuidor</th><th className="num">Unid.</th><th className="num">Facturación</th><th className="num">Margen</th><th className="num">Margen %</th><th className="num">Gastos</th><th className="num">Resultado</th><th className="num">ROI</th><th className="num">Consig. a costo</th><th className="num">Deuda (vencida)</th></tr></thead>
          <tbody>
            {R.map((r) => (
              <tr key={r.distribuidor_id}>
                <td><Link className="link" href={`/distribuidores/${r.distribuidor_id}`}>{r.distribuidor}</Link>{r.tipo === 'revendedor_directo' && <> <Insignia tono="info">Directo</Insignia></>}</td>
                <td className="num">{numero(r.unidades)}</td>
                <td className="num">{pesos(r.importe)}</td>
                <td className="num">{pesos(r.margen)}</td>
                <td className="num">{pct(r.margen_pct)}</td>
                <td className="num">{pesos(r.gastos)}</td>
                <td className={`num font-medium ${r.resultado < 0 ? 'text-destructive' : ''}`}>{pesos(r.resultado)}</td>
                <td className={`num font-semibold ${r.roi_pct !== null && r.roi_pct < 0 ? 'text-destructive' : ''}`}>{pct(r.roi_pct)}</td>
                <td className="num">{pesos(r.consignacion_a_costo)}</td>
                <td className="num">{pesos(r.saldo)}{Number(r.vencido) > 0 && <div className="text-xs text-destructive">{pesos(r.vencido)} vencido</div>}</td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        <p className="mt-3 text-xs text-muted-foreground">
          Facturación = pedidos en firme facturados + consignación vendida facturada (en la fecha de la factura) − devoluciones. Resultado = facturación − costo de mercadería (incluye bonificadas) − gastos comerciales asignados al distribuidor.
          ROI = resultado ÷ (costo + gastos). “Consig. a costo” es tu capital inmovilizado en su depósito.
        </p>
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sell-out (lo que venden los distribuidores)
// ---------------------------------------------------------------------------
async function Sellout({ desde, hasta, d, interno }: { desde: string; hasta: string; d: string | null; interno: boolean }) {
  const { supabase } = await sesion();
  const args = { p_desde: desde, p_hasta: hasta, p_distribuidor: d };
  const [mes, prod, cli, canal, dist] = await Promise.all(
    // Un renglón por clave: por cliente puede pasar de 1000, así que se lee en tandas (ranking y CSV completos).
    ['mes', 'producto', 'cliente', 'canal', 'distribuidor'].map((dim) => traerTodo<Sell>(() => supabase.rpc('est_sellout', { ...args, p_dim: dim }).order('clave')).then((data) => ({ data }))),
  );
  const M = (mes.data ?? []) as Sell[];
  const P = ((prod.data ?? []) as Sell[]).sort((a, b) => b.unidades - a.unidades);
  const C = ((cli.data ?? []) as Sell[]).sort((a, b) => b.importe - a.importe);
  const K = ((canal.data ?? []) as Sell[]).sort((a, b) => b.unidades - a.unidades);
  const D = ((dist.data ?? []) as Sell[]).sort((a, b) => b.unidades - a.unidades);
  const u = P.reduce((s, r) => s + Number(r.unidades), 0);
  const imp = P.reduce((s, r) => s + Number(r.importe), 0);
  const clientes = C.filter((c) => c.clave !== 'cf').length;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi etiqueta="Unidades vendidas" valor={numero(u)} />
        <Kpi etiqueta="Importe vendido" valor={pesos(imp)} detalle="a precio de venta del distribuidor" />
        <Kpi etiqueta="Clientes que compraron" valor={numero(clientes)} />
        <Kpi etiqueta="Ticket promedio" valor={pesos(M.reduce((s, m) => s + Number(m.operaciones), 0) ? imp / M.reduce((s, m) => s + Number(m.operaciones), 0) : null)} />
      </div>
      <Panel titulo="Unidades vendidas por mes">
        <Barras datos={M.map((m) => ({ etiqueta: mesCorto(m.clave), valor: Number(m.unidades), detalle: pesos(m.importe) }))} formato={(n) => `${numero(n)} u.`} />
      </Panel>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel titulo="Por producto">
          <TablaApilada>
            <thead><tr><th>Producto</th><th className="num">Unid.</th><th>Participación</th><th className="num">Importe</th><th className="num">Precio medio</th><th className="num">Clientes</th></tr></thead>
            <tbody>
              {P.map((p) => (
                <tr key={p.clave}>
                  <td>{p.etiqueta}</td><td className="num">{numero(p.unidades)}</td><td><Participacion valor={p.unidades} total={u} /></td>
                  <td className="num">{pesos(p.importe)}</td><td className="num">{p.unidades ? pesos(p.importe / p.unidades) : '—'}</td><td className="num">{p.clientes}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
          {!P.length && <Vacio>Sin ventas en el período.</Vacio>}
        </Panel>
        <Panel titulo="Por canal">
          <TablaApilada>
            <thead><tr><th>Canal</th><th className="num">Unid.</th><th>Participación</th><th className="num">Importe</th><th className="num">Clientes</th></tr></thead>
            <tbody>
              {K.map((k) => (
                <tr key={k.clave}>
                  <td>{k.clave === 'sin_cliente' ? 'Consumidor final' : et(k.clave)}</td><td className="num">{numero(k.unidades)}</td>
                  <td><Participacion valor={k.unidades} total={u} /></td><td className="num">{pesos(k.importe)}</td><td className="num">{k.clientes}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        </Panel>
        <Panel titulo="Mejores clientes" accion={<ExportarCSV nombre="clientes-ranking" filas={C.map((c) => ({ Cliente: c.etiqueta, Unidades: c.unidades, Importe: c.importe, Compras: c.operaciones }))} />}>
          <TablaApilada>
            <thead><tr><th>#</th><th>Cliente</th><th className="num">Unid.</th><th className="num">Importe</th><th className="num">Compras</th></tr></thead>
            <tbody>
              {C.slice(0, 20).map((c, i) => (
                <tr key={c.clave}><td className="text-muted-foreground">{i + 1}</td><td>{c.etiqueta}</td><td className="num">{numero(c.unidades)}</td><td className="num">{pesos(c.importe)}</td><td className="num">{c.operaciones}</td></tr>
              ))}
            </tbody>
          </TablaApilada>
        </Panel>
        {interno && !d && (
          <Panel titulo="Por distribuidor">
            <TablaApilada>
              <thead><tr><th>Distribuidor</th><th className="num">Unid.</th><th>Participación</th><th className="num">Importe</th><th className="num">Clientes</th></tr></thead>
              <tbody>
                {D.map((x) => (
                  <tr key={x.clave}><td>{x.etiqueta}</td><td className="num">{numero(x.unidades)}</td><td><Participacion valor={x.unidades} total={u} /></td><td className="num">{pesos(x.importe)}</td><td className="num">{x.clientes}</td></tr>
                ))}
              </tbody>
            </TablaApilada>
          </Panel>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stock: movimientos y rotación
// ---------------------------------------------------------------------------
async function Stock({ desde, hasta, d, interno, clase, qs }: { desde: string; hasta: string; d: string | null; interno: boolean; clase?: string; qs: (e: Record<string, string>) => string }) {
  const { supabase } = await sesion();
  const armar = () => {
    const q = supabase.from('v_rotacion').select('*').order('dias_sin_venta', { ascending: false, nullsFirst: false }).order('distribuidor_id').order('producto_id');
    return d ? q.eq('distribuidor_id', d) : q;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [{ data: rot }, { data: movs }] = await Promise.all([traerTodo<any>(armar).then((data) => ({ data })), supabase.rpc('est_movimientos', { p_desde: desde, p_hasta: hasta, p_distribuidor: d })]);
  type Rot = { distribuidor_id: string; distribuidor: string; producto_id: string; producto: string; firme: number; consignacion: number; total: number; vendidas_30d: number; vendidas_90d: number; ultima_venta: string | null; dias_sin_venta: number | null; dias_cobertura: number | null; rotacion_anual: number | null; valor_a_costo: number; clasificacion: string };
  const R = ((rot ?? []) as Rot[]).filter((r) => r.clasificacion !== 'sin_stock');
  const orden = ['inmovilizado', 'lento', 'riesgo_quiebre', 'normal'];
  const filas = R.filter((r) => !clase || r.clasificacion === clase).sort((a, b) => orden.indexOf(a.clasificacion) - orden.indexOf(b.clasificacion) || Number(b.valor_a_costo) - Number(a.valor_a_costo) || b.total - a.total);
  const cuenta = (c: string) => R.filter((r) => r.clasificacion === c);
  const valor = (rs: Rot[]) => rs.reduce((s, r) => s + Number(r.valor_a_costo), 0);
  const unidades = (rs: Rot[]) => rs.reduce((s, r) => s + r.total, 0);
  type Mov = { mes: string; entregas: number; ventas: number; devoluciones: number; ajustes: number; neto: number };
  const MV = (movs ?? []) as Mov[];

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {orden.map((c) => (
          <Kpi
            key={c}
            etiqueta={CLASES[c].label}
            valor={`${cuenta(c).length} ítems`}
            detalle={`${numero(unidades(cuenta(c)))} u.${interno ? ` · ${pesos(valor(cuenta(c)))} a costo` : ''}`}
            tono={c === 'inmovilizado' ? 'peligro' : 'neutro'}
            href={qs({ tab: 'stock', clase: c })}
          />
        ))}
      </div>
      <Panel
        titulo={clase ? `Rotación — ${CLASES[clase]?.label}` : 'Rotación por producto'}
        accion={<div className="flex gap-3">{clase && <Link href={qs({ tab: 'stock' })} className="link text-xs">Ver todos</Link>}<ExportarCSV nombre="rotacion" filas={filas.map((r) => ({ Distribuidor: r.distribuidor, Producto: r.producto, Stock: r.total, 'Vendidas 90d': r.vendidas_90d, 'Ultima venta': r.ultima_venta ?? '', 'Dias sin venta': r.dias_sin_venta ?? '', 'Cobertura dias': r.dias_cobertura ?? '', 'Rotacion anual': r.rotacion_anual ?? '', Clasificacion: CLASES[r.clasificacion]?.label }))} /></div>}
      >
        <TablaApilada>
          <thead><tr>{interno && <th>Distribuidor</th>}<th>Producto</th><th className="num">Stock</th><th className="num">Vend. 30d</th><th className="num">Vend. 90d</th><th>Última venta</th><th className="num">Días sin venta</th><th className="num">Cobertura</th><th className="num">Rotación anual</th>{interno && <th className="num">Valor a costo</th>}<th>Estado</th></tr></thead>
          <tbody>
            {filas.map((r) => (
              <tr key={r.distribuidor_id + r.producto_id}>
                {interno && <td>{r.distribuidor}</td>}
                <td>{r.producto}</td>
                <td className="num">{r.total}{r.consignacion > 0 && <div className="text-xs text-muted-foreground">{r.consignacion} consig.</div>}</td>
                <td className="num">{r.vendidas_30d}</td>
                <td className="num">{r.vendidas_90d}</td>
                <td>{r.ultima_venta ? fecha(r.ultima_venta) : <span className="text-muted-foreground">nunca</span>}</td>
                <td className="num">{r.dias_sin_venta ?? '—'}</td>
                <td className="num">{r.dias_cobertura === null ? '∞' : `${r.dias_cobertura} d`}</td>
                <td className="num">{r.rotacion_anual === null ? '—' : `${r.rotacion_anual}×`}</td>
                {interno && <td className="num">{pesos(r.valor_a_costo)}</td>}
                <td><Insignia tono={tonoDeColor(CLASES[r.clasificacion]?.tono)}>{CLASES[r.clasificacion]?.label}</Insignia></td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!filas.length && <Vacio>Nada en esta categoría.</Vacio>}
        <p className="mt-3 text-xs text-muted-foreground">
          Inmovilizado: con stock y sin ventas en 90 días. Rotación lenta: el stock alcanza para más de 120 días. Riesgo de quiebre: alcanza para menos de 15 días.
          Rotación anual = ventas anualizadas ÷ stock actual (cuántas veces “da vuelta” el stock por año).
        </p>
      </Panel>
      <Panel titulo="Movimiento de stock por mes (unidades)">
        <TablaApilada>
          <thead><tr><th>Mes</th><th className="num">Entregas (sell-in)</th><th className="num">Ventas (sell-out)</th><th className="num">Devoluciones</th><th className="num">Ajustes</th><th className="num">Variación neta</th><th className="num">Sell-out / sell-in</th></tr></thead>
          <tbody>
            {MV.map((m) => (
              <tr key={m.mes}>
                <td>{mesCorto(m.mes)}</td>
                <td className="num">{numero(m.entregas)}</td>
                <td className="num">{numero(m.ventas)}</td>
                <td className="num">{numero(m.devoluciones)}</td>
                <td className={`num ${m.ajustes < 0 ? 'text-destructive' : ''}`}>{numero(m.ajustes)}</td>
                <td className={`num font-medium ${m.neto < 0 ? 'text-success' : ''}`}>{m.neto > 0 ? '+' : ''}{numero(m.neto)}</td>
                <td className="num">{m.entregas ? pct((m.ventas / m.entregas) * 100) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!MV.length && <Vacio>Sin movimientos en el período.</Vacio>}
        <p className="mt-3 text-xs text-muted-foreground">Si las entregas superan sistemáticamente a las ventas, el canal se está cargando de stock (riesgo de que deje de comprar o pida descuentos).</p>
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Precios: lista vs venta real vs competencia; comparación entre listas
// ---------------------------------------------------------------------------
async function Precios({ interno }: { interno: boolean }) {
  const { supabase } = await sesion();
  const [{ data: pm }, { data: listas }, { data: items }, { data: rel }] = await Promise.all([
    supabase.from('v_precios_mercado').select('*').order('marca').order('producto'),
    interno ? supabase.from('listas_precio').select('id,nombre,es_base').eq('activa', true).order('nombre') : Promise.resolve({ data: [] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    interno ? traerTodo<any>(() => supabase.from('lista_precio_items').select('lista_id,producto_id,precio_distribuidor').order('lista_id').order('producto_id')).then((data) => ({ data })) : Promise.resolve({ data: [] }),
    supabase
      .from('relevamientos_precio')
      .select('fecha, precio, producto_competencia_id, productos_competencia(nombre, competidores(nombre), productos(nombre))')
      .eq('tipo_precio', 'publico')
      .gte('fecha', diasDesdeHoy(-365))
      .order('fecha'),
  ]);

  // Evolución mensual de precio de cada producto de la competencia
  type Rel = { fecha: string; precio: number; producto_competencia_id: string; productos_competencia: { nombre: string; competidores: { nombre: string } | null; productos: { nombre: string } | null } | null };
  const evol = new Map<string, { nombre: string; ref: string; meses: Map<string, number[]> }>();
  for (const r of (rel ?? []) as unknown as Rel[]) {
    const k = r.producto_competencia_id;
    if (!evol.has(k)) evol.set(k, { nombre: `${r.productos_competencia?.competidores?.nombre ?? ''} — ${r.productos_competencia?.nombre ?? ''}`, ref: r.productos_competencia?.productos?.nombre ?? '—', meses: new Map() });
    const m = r.fecha.slice(0, 7);
    const e = evol.get(k)!;
    e.meses.set(m, [...(e.meses.get(m) ?? []), Number(r.precio)]);
  }
  const meses = [...new Set([...evol.values()].flatMap((e) => [...e.meses.keys()]))].sort().slice(-6);
  const prom = (xs?: number[]) => (xs?.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  return (
    <div className="space-y-6">
      <Panel
        titulo={interno ? 'Lista base vs. precio real de venta vs. competencia (últimos 90 días)' : 'Tu lista vs. tus precios de venta vs. competencia (últimos 90 días)'}
        accion={<ExportarCSV nombre="precios-mercado" filas={(pm ?? []).map((p) => ({ Producto: p.producto, 'Precio distribuidor': p.precio_distribuidor ?? '', 'Sugerido mayorista': p.precio_sugerido_mayorista ?? '', 'Sugerido publico': p.precio_sugerido_publico ?? '', 'Venta promedio': p.venta_promedio ?? '', 'Markup real %': p.markup_real_pct ?? '', 'Desvio vs sugerido %': p.desvio_sugerido_pct ?? '', 'Competencia promedio': p.competencia_promedio ?? '', 'Brecha publico %': p.brecha_publico_pct ?? '' }))} />}
      >
        <TablaApilada>
          <thead>
            <tr>
              <th>Producto</th><th className="num">{interno ? 'Precio distrib.' : 'Tu costo'}</th><th className="num">Sug. mayorista</th><th className="num">Sug. público</th>
              <th className="num">Venta real prom.</th><th className="num">Rango venta</th><th className="num">Markup real</th><th className="num">vs. sugerido</th>
              <th className="num">Competencia prom.</th><th className="num">Rango compet.</th><th className="num">Brecha</th>
            </tr>
          </thead>
          <tbody>
            {pm?.map((p) => (
              <tr key={p.producto_id}>
                <td>{p.producto}<div className="text-xs text-muted-foreground">{p.marca}</div></td>
                <td className="num">{pesos(p.precio_distribuidor)}</td>
                <td className="num">{pesos(p.precio_sugerido_mayorista)}</td>
                <td className="num">{pesos(p.precio_sugerido_publico)}</td>
                <td className="num font-medium">{pesos(p.venta_promedio)}{p.venta_unidades && <div className="text-xs text-muted-foreground">{p.venta_unidades} u.</div>}</td>
                <td className="num text-xs">{p.venta_minima ? `${pesos(p.venta_minima)} – ${pesos(p.venta_maxima)}` : '—'}</td>
                <td className="num">{pct(p.markup_real_pct)}</td>
                <td className={`num ${Math.abs(p.desvio_sugerido_pct ?? 0) > 10 ? 'font-medium text-warning-foreground' : ''}`}>{p.desvio_sugerido_pct == null ? '—' : `${p.desvio_sugerido_pct > 0 ? '+' : ''}${pct(p.desvio_sugerido_pct)}`}</td>
                <td className="num">{pesos(p.competencia_promedio)}{p.relevamientos && <div className="text-xs text-muted-foreground">{p.relevamientos} relev.</div>}</td>
                <td className="num text-xs">{p.competencia_minima ? `${pesos(p.competencia_minima)} – ${pesos(p.competencia_maxima)}` : '—'}</td>
                <td className={`num font-medium ${(p.brecha_publico_pct ?? 0) > 10 ? 'text-destructive' : (p.brecha_publico_pct ?? 0) < -10 ? 'text-info' : ''}`}>{p.brecha_publico_pct == null ? '—' : `${p.brecha_publico_pct > 0 ? '+' : ''}${pct(p.brecha_publico_pct)}`}</td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        <p className="mt-3 text-xs text-muted-foreground">
          Markup real: {interno ? 'cuánto por encima de su precio de compra vende el distribuidor' : 'cuánto por encima de tu precio de compra vendés'} en promedio. “vs. sugerido”: desvío del precio real contra el mayorista sugerido (alerta si supera ±10%).
          Brecha: precio sugerido al público contra el promedio de la competencia relevada (+ = más caro).
        </p>
      </Panel>

      {interno && (listas?.length ?? 0) > 1 && (
        <Panel titulo="Comparación entre listas (precio distribuidor)">
          <TablaApilada>
            <thead><tr><th>Producto</th>{listas!.map((l) => <th key={l.id} className="num">{l.nombre}{l.es_base && ' (base)'}</th>)}</tr></thead>
            <tbody>
              {pm?.map((p) => {
                const base = items?.find((i) => i.producto_id === p.producto_id && listas!.find((l) => l.es_base)?.id === i.lista_id)?.precio_distribuidor;
                return (
                  <tr key={p.producto_id}>
                    <td>{p.producto}</td>
                    {listas!.map((l) => {
                      const v = items?.find((i) => i.lista_id === l.id && i.producto_id === p.producto_id)?.precio_distribuidor;
                      return (
                        <td key={l.id} className="num">
                          {pesos(v)}
                          {v && base && !l.es_base && <div className="text-xs text-muted-foreground">{v >= base ? '+' : ''}{pct(((v - base) / base) * 100)}</div>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </TablaApilada>
        </Panel>
      )}

      <Panel titulo="Evolución de precios de la competencia (promedio mensual al público)">
        {evol.size ? (
          <TablaApilada>
            <thead><tr><th>Producto competidor</th><th>Compite con</th>{meses.map((m) => <th key={m} className="num">{mesCorto(m)}</th>)}<th className="num">Variación</th></tr></thead>
            <tbody>
              {[...evol.entries()].map(([k, e]) => {
                const vals = meses.map((m) => prom(e.meses.get(m)));
                const conDato = vals.filter((v): v is number => v !== null);
                const varp = conDato.length > 1 ? ((conDato[conDato.length - 1] / conDato[0]) - 1) * 100 : null;
                return (
                  <tr key={k}>
                    <td>{e.nombre}</td><td className="text-xs">{e.ref}</td>
                    {vals.map((v, i) => <td key={i} className="num">{v === null ? '·' : pesos(v)}</td>)}
                    <td className={`num font-medium ${varp !== null && varp > 0 ? 'text-warning-foreground' : ''}`}>{varp === null ? '—' : `${varp > 0 ? '+' : ''}${pct(varp)}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </TablaApilada>
        ) : <Vacio>Sin relevamientos en el último año. <Link href="/competencia" className="link">Cargar precios</Link></Vacio>}
      </Panel>
    </div>
  );
}
