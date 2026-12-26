import Link from 'next/link';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { ListaAdaptable, Paginador, armarUrl } from '@/components/svi/lista';
import { traerTodo } from '@/lib/traer-todo';
import { sesionInterna } from '@/lib/auth';
import { fecha, hoy, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo } from '@/components/svi/hoja';

const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';
const fila = 'space-y-2 px-4 py-3 text-sm';
import { anularLiquidacionComisiones, asignarVendedorFactura, borrarPctComision, guardarPctComision, liquidarComisiones } from '../acciones';

type Resumen = {
  vendedor_id: string; vendedor: string; pct_actual: number | null; proveedor_id: string | null; facturas: number;
  facturado: number; cobrado: number; comision_total: number; devengada: number; a_cobrar: number; a_liquidar: number;
  liquidaciones: number; liquidado: number; pagado: number; pendiente_pago: number;
};
type Factura = {
  id: string; distribuidor_id: string; distribuidor: string; vendedor_id: string; vendedor: string; fecha: string; tipo: string;
  comprobante: string | null; importe: number; cobrado: number; a_cobrar: number; pct: number; comision_total: number;
  devengada: number; liquidado: number; a_liquidar: number;
};
type Liquidacion = {
  id: string; numero: number; vendedor_id: string; vendedor: string; fecha: string; importe: number; proveedor_id: string; proveedor: string;
  comprobante: string; vencimiento: string | null; anulada: boolean; anulada_en: string | null; notas: string | null;
  pagado: number; pendiente: number; estado: string;
};

const ESTADO: Record<string, string> = { pendiente: 'Pendiente de pago', vencida: 'Vencida', parcial: 'Pago parcial', pagada: 'Pagada', anulada: 'Anulada' };

export default async function Comisiones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; vendedor?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, admin, perfil } = await sesionInterna();
  // Un vendedor ve solo lo suyo (además lo filtra la base)
  const sel = admin ? sp.vendedor : perfil.id;

  const [{ data: res }, { data: pcts }, { data: vendedores }, fac, liq] = await Promise.all([
    supabase.from('v_comisiones_vendedores').select('*').order('vendedor'),
    supabase.from('comisiones_vendedores').select('vendedor_id, vigente_desde, pct, perfiles!comisiones_vendedores_vendedor_id_fkey(nombre)').order('vigente_desde', { ascending: false }),
    admin ? supabase.from('perfiles').select('id,nombre,rol').in('rol', ['admin', 'vendedor']).eq('activo', true).order('nombre') : Promise.resolve({ data: [] as { id: string; nombre: string; rol: string }[] }),
    sel
      ? traerTodo<Factura>(() => supabase.from('v_comisiones_facturas').select('*').eq('vendedor_id', sel).order('fecha', { ascending: false }).order('id')).then((data) => ({ data }))
      : Promise.resolve({ data: [] as Factura[] }),
    supabase
      .from('v_comisiones_liquidaciones')
      .select('*', { count: 'exact' })
      .match(sel ? { vendedor_id: sel } : {})
      .order('fecha', { ascending: false })
      .order('numero', { ascending: false })
      .order('id')
      .range(...rangoPagina(numeroPagina(sp.pagina))),
  ]);
  const resumen = (res ?? []) as Resumen[];
  const facturas = (fac.data ?? []) as Factura[];
  const liquidaciones = (liq.data ?? []) as Liquidacion[];
  const actual = sel ? resumen.find((r) => r.vendedor_id === sel) : undefined;
  const filas = sel ? resumen.filter((r) => r.vendedor_id === sel) : resumen;
  const tot = (k: keyof Resumen) => filas.reduce((s, r) => s + Number(r[k] ?? 0), 0);

  const volverA = sel ? `/comisiones?vendedor=${sel}` : '/comisiones';
  const formLiquidar = (r: Resumen) => Number(r.a_liquidar) > 0 ? (
    <form action={liquidarComisiones} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="vendedor_id" value={r.vendedor_id} />
      <input type="hidden" name="volver" value={volverA} />
      <input type="date" name="fecha" defaultValue={hoy()} className={`${caja} w-auto`} aria-label="Fecha de la liquidación" />
      <input name="numero" className={`${caja} w-40`} placeholder="N° factura (opc.)" aria-label={`Número de factura de ${r.vendedor}`} />
      <Enviar variante="secundario" confirmar={`¿Liquidar ${pesos(r.a_liquidar)} de comisiones a ${r.vendedor}? Queda como factura a pagar.`}>Liquidar</Enviar>
    </form>
  ) : <span className="text-xs text-muted-foreground">Nada a liquidar</span>;
  const nombreVendedor = (r: Resumen) => admin ? <Link href={`/comisiones?vendedor=${r.vendedor_id}`} className="link">{r.vendedor}</Link> : r.vendedor;
  const pctTexto = (r: Resumen) => r.pct_actual == null ? <span className="text-muted-foreground">sin %</span> : `${Number(r.pct_actual)}%`;
  const formAnular = (l: Liquidacion) => admin && !l.anulada && Number(l.pagado) === 0 ? (
    <form action={anularLiquidacionComisiones}>
      <input type="hidden" name="id" value={l.id} />
      <input type="hidden" name="volver" value={volverA} />
      <Enviar variante="peligro" confirmar={`¿Anular la liquidación #${l.numero}? Se borra la factura ${l.comprobante} y las comisiones vuelven a quedar a liquidar.`}>Anular</Enviar>
    </form>
  ) : null;
  const insigniaLiq = (l: Liquidacion) => <Insignia tono={tonoEstado(l.estado === 'anulada' ? 'anulado' : l.estado)}>{ESTADO[l.estado] ?? l.estado}</Insignia>;
  const formVendedor = (f: Factura) => admin && Number(f.liquidado) === 0 ? (
    <form action={asignarVendedorFactura} className="flex items-center gap-1.5">
      <input type="hidden" name="cc_id" value={f.id} />
      <input type="hidden" name="volver" value={`/comisiones?vendedor=${sel}`} />
      <select name="vendedor_id" defaultValue={f.vendedor_id} className={`${caja} w-auto`} aria-label="Vendedor de la factura">
        {(vendedores ?? []).map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
      </select>
      <EnviarSvi variante="borde">Cambiar</EnviarSvi>
    </form>
  ) : null;
  const comprobante = (f: Factura) => f.comprobante ?? (f.tipo === 'consumo_consignacion' ? 'Consignación vendida' : '—');
  const pctsVisibles = (pcts ?? []).filter((p) => !sel || p.vendedor_id === sel);
  const formBorrarPct = (p: (typeof pctsVisibles)[number]) => admin ? (
    <form action={borrarPctComision}>
      <input type="hidden" name="vendedor_id" value={p.vendedor_id} />
      <input type="hidden" name="vigente_desde" value={p.vigente_desde} />
      <input type="hidden" name="volver" value={volverA} />
      <Enviar variante="peligro" confirmar="¿Borrar este porcentaje? Lo facturado en ese período pasa a tomar el % anterior (o ninguno).">Borrar</Enviar>
    </form>
  ) : null;
  const nombrePct = (p: (typeof pctsVisibles)[number]) => (p.perfiles as unknown as { nombre: string } | null)?.nombre ?? '—';

  return (
    <div className="font-svi">
      {admin && sel && <Link href="/comisiones" className="mb-3 inline-flex min-h-[44px] items-center text-sm font-medium text-primary hover:underline md:min-h-0">← Todos los vendedores</Link>}
      <Encabezado sobre="Administración · Finanzas"
        titulo={actual ? `Comisiones · ${actual.vendedor}` : 'Comisiones'}
        bajada="Se ganan sobre lo cobrado (precios netos de impuestos), con el % vigente el día de cada factura. Al liquidar quedan como factura a pagar del vendedor."
        acciones={
          sel ? (
            <ExportarCSV
              nombre={`comisiones-${actual?.vendedor ?? 'vendedor'}`}
              filas={facturas.map((f) => ({
                Fecha: f.fecha, Distribuidor: f.distribuidor, Comprobante: f.comprobante, Importe: f.importe, Cobrado: f.cobrado,
                Porcentaje: f.pct, Devengada: f.devengada, Liquidado: f.liquidado, 'A liquidar': f.a_liquidar,
              }))}
            />
          ) : undefined
        }
      />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi etiqueta="A liquidar" valor={pesos(tot('a_liquidar'))} detalle="Comisión de lo ya cobrado, sin liquidar" tono={tot('a_liquidar') > 0 ? 'alerta' : 'neutro'} />
        <Kpi etiqueta="Liquidado pendiente de pago" valor={pesos(tot('pendiente_pago'))} detalle="Facturas de los vendedores a pagar" tono={tot('pendiente_pago') > 0 ? 'alerta' : 'ok'} href="/pagos" orden={1} />
        <Kpi etiqueta="Pagado" valor={pesos(tot('pagado'))} detalle={`${tot('liquidaciones')} liquidaciones`} orden={2} />
        <Kpi etiqueta="Por cobrar" valor={pesos(tot('a_cobrar'))} detalle="Comisión de lo facturado que falta cobrar" orden={3} />
      </div>

      <section className="mb-6">
        <h2 className="mb-2 text-[15px] font-semibold">Vendedores</h2>
        <ListaAdaptable
          vacio={filas.length ? undefined : <Vacio titulo="Sin comisiones" texto={admin ? 'Todavía no hay vendedores con comisión. Cargá el % de cada uno abajo y asignales distribuidores.' : 'No tenés comisiones cargadas.'} />}
          tabla={
            <table className="tabla w-full text-sm">
              <thead>
                <tr>
                  <th>Vendedor</th><th className="num">%</th><th className="num">Facturado</th><th className="num">Cobrado</th>
                  <th className="num">Devengada</th><th className="num">Liquidado</th><th className="num">Pagado</th>
                  <th className="num">Pendiente de pago</th><th className="num">A liquidar</th>{admin && <th>Liquidar</th>}
                </tr>
              </thead>
              <tbody>
                {filas.map((r) => (
                  <tr key={r.vendedor_id}>
                    <td>
                      {nombreVendedor(r)}
                      {r.proveedor_id && <div className="text-xs"><Link href={`/proveedores/${r.proveedor_id}`} className="link">Cuenta como proveedor</Link></div>}
                    </td>
                    <td className="num">{pctTexto(r)}</td>
                    <td className="num">{pesos(r.facturado)}</td>
                    <td className="num">{pesos(r.cobrado)}</td>
                    <td className="num">{pesos(r.devengada)}</td>
                    <td className="num">{pesos(r.liquidado)}</td>
                    <td className="num">{pesos(r.pagado)}</td>
                    <td className="num">{Number(r.pendiente_pago) > 0 ? <strong>{pesos(r.pendiente_pago)}</strong> : pesos(0)}</td>
                    <td className="num font-medium">{pesos(r.a_liquidar)}</td>
                    {admin && <td>{formLiquidar(r)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={filas.map((r) => (
            <li key={r.vendedor_id} className={fila}>
              <div className="flex items-start gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{nombreVendedor(r)} <span className="text-xs font-normal text-muted-foreground">· {pctTexto(r)}</span></span>
                  <span className="block text-xs text-muted-foreground">Cobrado {pesos(r.cobrado)} de {pesos(r.facturado)} · liquidado {pesos(r.liquidado)} · pagado {pesos(r.pagado)}</span>
                  {Number(r.pendiente_pago) > 0 && <span className="block text-xs">Pendiente de pago <strong>{pesos(r.pendiente_pago)}</strong></span>}
                  {r.proveedor_id && <Link href={`/proveedores/${r.proveedor_id}`} className="link text-xs">Cuenta como proveedor</Link>}
                </span>
                <span className="text-right"><span className="block font-medium tabular-nums">{pesos(r.a_liquidar)}</span><span className="block text-xs text-muted-foreground">a liquidar</span></span>
              </div>
              {admin && formLiquidar(r)}
            </li>
          ))} />
        <p className="mt-2 text-xs text-muted-foreground">
          Cada factura es del vendedor asignado al distribuidor cuando se facturó. Lo cobrado de cada factura se calcula como en la cuenta corriente (por vencimiento): primero las notas de crédito y ajustes, que achican la venta, y después los pagos. Si no ponés número de factura, la liquidación se numera COM-00001, COM-00002…
        </p>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-[15px] font-semibold">Liquidaciones{actual ? ` de ${actual.vendedor}` : ''}</h2>
        <ListaAdaptable
          vacio={liquidaciones.length ? undefined : <Vacio titulo="Sin liquidaciones" />}
          tabla={
            <table className="tabla w-full text-sm">
              <thead>
                <tr>
                  <th>N°</th><th>Fecha</th>{!sel && <th>Vendedor</th>}<th>Factura</th><th>Vence</th>
                  <th className="num">Importe</th><th className="num">Pagado</th><th className="num">Pendiente</th><th>Estado</th>{admin && <th />}
                </tr>
              </thead>
              <tbody>
                {liquidaciones.map((l) => (
                  <tr key={l.id} className={l.anulada ? 'text-muted-foreground' : ''}>
                    <td>#{l.numero}</td>
                    <td className="tabular-nums">{fecha(l.fecha)}</td>
                    {!sel && <td>{l.vendedor}</td>}
                    <td>{admin ? <Link href={`/proveedores/${l.proveedor_id}`} className="link">{l.comprobante}</Link> : l.comprobante}</td>
                    <td className="tabular-nums">{fecha(l.vencimiento)}</td>
                    <td className="num">{pesos(l.importe)}</td>
                    <td className="num">{pesos(l.pagado)}</td>
                    <td className="num">{pesos(l.pendiente)}</td>
                    <td>{insigniaLiq(l)}</td>
                    {admin && <td>{formAnular(l)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={liquidaciones.map((l) => (
            <li key={l.id} className={`${fila} ${l.anulada ? 'text-muted-foreground' : ''}`}>
              <div className="flex items-start gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">#{l.numero} · {admin ? <Link href={`/proveedores/${l.proveedor_id}`} className="link">{l.comprobante}</Link> : l.comprobante}</span>
                  <span className="block text-xs text-muted-foreground">{fecha(l.fecha)}{!sel ? ` · ${l.vendedor}` : ''}{l.vencimiento ? ` · vence ${fecha(l.vencimiento)}` : ''} · pagado {pesos(l.pagado)}</span>
                </span>
                <span className="text-right"><span className="block font-medium tabular-nums">{pesos(l.importe)}</span>{insigniaLiq(l)}</span>
              </div>
              {formAnular(l)}
            </li>
          ))} />
        <Paginador total={liq.count ?? 0} pagina={numeroPagina(sp.pagina)} porPagina={POR_PAGINA} href={(n) => armarUrl('/comisiones', { vendedor: sp.vendedor })({ pagina: n > 1 ? String(n) : undefined })} />
        {admin && (
          <p className="mt-2 text-xs text-muted-foreground">
            Para pagar una liquidación: <Link href="/pagos/nuevo" className="link">registrá un pago</Link> al proveedor del vendedor y aplicalo a la factura. Queda en la cuenta del proveedor y en el cashflow.
          </p>
        )}
      </section>

      {sel && (
        <section className="mb-6">
          <h2 className="mb-2 text-[15px] font-semibold">Facturas y comisión</h2>
          <ListaAdaptable
            vacio={facturas.length ? undefined : <Vacio titulo="Sin facturas" texto="No hay facturas de distribuidores asignados a este vendedor." />}
            tabla={
              <table className="tabla w-full text-sm">
                <thead>
                  <tr>
                    <th>Fecha</th><th>Distribuidor</th><th>Comprobante</th><th className="num">Importe</th><th className="num">Cobrado</th>
                    <th className="num">%</th><th className="num">Devengada</th><th className="num">Liquidado</th><th className="num">A liquidar</th>{admin && <th>Vendedor</th>}
                  </tr>
                </thead>
                <tbody>
                  {facturas.map((f) => (
                    <tr key={f.id}>
                      <td className="tabular-nums">{fecha(f.fecha)}</td>
                      <td>{f.distribuidor}</td>
                      <td>{comprobante(f)}</td>
                      <td className="num">{pesos(f.importe)}</td>
                      <td className="num">{Number(f.cobrado) >= Number(f.importe) ? pesos(f.cobrado) : <>{pesos(f.cobrado)} <span className="text-xs text-muted-foreground">de {pesos(f.importe)}</span></>}</td>
                      <td className="num">{Number(f.pct)}%</td>
                      <td className="num">{pesos(f.devengada)}</td>
                      <td className="num">{pesos(f.liquidado)}</td>
                      <td className="num font-medium">{pesos(f.a_liquidar)}</td>
                      {admin && <td>{formVendedor(f)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            }
            tarjetas={facturas.map((f) => (
              <li key={f.id} className={fila}>
                <div className="flex items-start gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{f.distribuidor}</span>
                    <span className="block text-xs text-muted-foreground">{fecha(f.fecha)} · {comprobante(f)} · cobrado {pesos(f.cobrado)} de {pesos(f.importe)} · {Number(f.pct)}%</span>
                  </span>
                  <span className="text-right"><span className="block font-medium tabular-nums">{pesos(f.a_liquidar)}</span><span className="block text-xs text-muted-foreground">a liquidar</span></span>
                </div>
                {formVendedor(f)}
              </li>
            ))} />
        </section>
      )}

      <Panel titulo="Porcentaje de comisión por vendedor"
        bajada="Para que una factura tenga comisión, el distribuidor tiene que tener vendedor asignado (en su ficha) y el vendedor un % vigente a la fecha de la factura. Si cambiás el %, lo ya facturado conserva el anterior.">
        {admin && (
          <form action={guardarPctComision} className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
            <input type="hidden" name="volver" value={volverA} />
            <Campo etiqueta="Vendedor *">
              <select name="vendedor_id" required defaultValue={sel ?? ''} className={caja}>
                <option value="" disabled>Elegí…</option>
                {(vendedores ?? []).map((v) => <option key={v.id} value={v.id}>{v.nombre}{v.rol === 'admin' ? ' (admin)' : ''}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="% de comisión *"><input name="pct" type="number" step="0.01" min="0" max="100" required inputMode="decimal" className={caja} /></Campo>
            <Campo etiqueta="Vigente desde" ayuda="Aplica a lo facturado desde esa fecha"><input name="vigente_desde" type="date" defaultValue={hoy()} className={caja} /></Campo>
            <div><EnviarSvi>Guardar</EnviarSvi></div>
          </form>
        )}
        {pctsVisibles.length ? (
          <ul className="divide-y divide-border">
            {pctsVisibles.map((p) => (
              <li key={`${p.vendedor_id}-${p.vigente_desde}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                <span className="min-w-0 flex-1 font-medium">{nombrePct(p)}</span>
                <span className="tabular-nums text-muted-foreground">desde {fecha(p.vigente_desde)}</span>
                <span className="w-14 text-right font-medium tabular-nums">{Number(p.pct)}%</span>
                {formBorrarPct(p)}
              </li>
            ))}
          </ul>
        ) : (
          <Vacio titulo="Sin porcentajes cargados" />
        )}
      </Panel>
    </div>
  );
}
