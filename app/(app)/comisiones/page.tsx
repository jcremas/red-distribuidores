import Link from 'next/link';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { traerTodo } from '@/lib/traer-todo';
import { sesionInterna } from '@/lib/auth';
import { fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, Stat, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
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

  return (
    <>
      <PageHeader sobre="Administración · Finanzas"
        titulo={actual ? `Comisiones · ${actual.vendedor}` : 'Comisiones'}
        sub={
          <>
            {admin && sel && <><Link href="/comisiones" className="link">← Todos los vendedores</Link> · </>}
            Se ganan sobre lo cobrado (precios netos de impuestos), con el % vigente el día de cada factura. Al liquidar quedan como factura a pagar del vendedor.
          </>
        }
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

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="A liquidar" valor={pesos(tot('a_liquidar'))} detalle="Comisión de lo ya cobrado, sin liquidar" tono={tot('a_liquidar') > 0 ? 'alerta' : 'neutro'} />
        <Stat label="Liquidado pendiente de pago" valor={pesos(tot('pendiente_pago'))} detalle="Facturas de los vendedores a pagar" tono={tot('pendiente_pago') > 0 ? 'alerta' : 'ok'} href="/pagos" />
        <Stat label="Pagado" valor={pesos(tot('pagado'))} detalle={`${tot('liquidaciones')} liquidaciones`} />
        <Stat label="Por cobrar" valor={pesos(tot('a_cobrar'))} detalle="Comisión de lo facturado que falta cobrar" />
      </div>

      <Card titulo="Vendedores" className="mb-6">
        {filas.length ? (
          <Tabla>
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
                    {admin ? <Link href={`/comisiones?vendedor=${r.vendedor_id}`} className="link">{r.vendedor}</Link> : r.vendedor}
                    {r.proveedor_id && <div className="text-xs"><Link href={`/proveedores/${r.proveedor_id}`} className="link">Cuenta como proveedor</Link></div>}
                  </td>
                  <td className="num">{r.pct_actual == null ? <span className="text-muted-foreground">sin %</span> : `${Number(r.pct_actual)}%`}</td>
                  <td className="num">{pesos(r.facturado)}</td>
                  <td className="num">{pesos(r.cobrado)}</td>
                  <td className="num">{pesos(r.devengada)}</td>
                  <td className="num">{pesos(r.liquidado)}</td>
                  <td className="num">{pesos(r.pagado)}</td>
                  <td className="num">{Number(r.pendiente_pago) > 0 ? <strong>{pesos(r.pendiente_pago)}</strong> : pesos(0)}</td>
                  <td className="num font-medium">{pesos(r.a_liquidar)}</td>
                  {admin && (
                    <td>
                      {Number(r.a_liquidar) > 0 ? (
                        <form action={liquidarComisiones} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="vendedor_id" value={r.vendedor_id} />
                          <input type="hidden" name="volver" value={sel ? `/comisiones?vendedor=${sel}` : '/comisiones'} />
                          <input type="date" name="fecha" defaultValue={hoy()} className="input" aria-label="Fecha de la liquidación" />
                          <input name="numero" className="input w-36" placeholder="N° factura (opc.)" aria-label={`Número de factura de ${r.vendedor}`} />
                          <Enviar variante="secundario" confirmar={`¿Liquidar ${pesos(r.a_liquidar)} de comisiones a ${r.vendedor}? Queda como factura a pagar.`}>Liquidar</Enviar>
                        </form>
                      ) : (
                        <span className="text-xs text-muted-foreground">Nada a liquidar</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Tabla>
        ) : (
          <Vacio>{admin ? 'Todavía no hay vendedores con comisión. Cargá el % de cada uno abajo y asignales distribuidores.' : 'No tenés comisiones cargadas.'}</Vacio>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Cada factura es del vendedor asignado al distribuidor cuando se facturó. Lo cobrado de cada factura se calcula como en la cuenta corriente (por vencimiento): primero las notas de crédito y ajustes, que achican la venta, y después los pagos. Si no ponés número de factura, la liquidación se numera COM-00001, COM-00002…
        </p>
      </Card>

      <Card titulo={`Liquidaciones${actual ? ` de ${actual.vendedor}` : ''}`} className="mb-6">
        {liquidaciones.length ? (
          <Tabla>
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
                  <td>{fecha(l.fecha)}</td>
                  {!sel && <td>{l.vendedor}</td>}
                  <td>{admin ? <Link href={`/proveedores/${l.proveedor_id}`} className="link">{l.comprobante}</Link> : l.comprobante}</td>
                  <td>{fecha(l.vencimiento)}</td>
                  <td className="num">{pesos(l.importe)}</td>
                  <td className="num">{pesos(l.pagado)}</td>
                  <td className="num">{pesos(l.pendiente)}</td>
                  <td><Badge estado={l.estado === 'anulada' ? 'anulado' : l.estado}>{ESTADO[l.estado] ?? l.estado}</Badge></td>
                  {admin && (
                    <td>
                      {!l.anulada && Number(l.pagado) === 0 && (
                        <form action={anularLiquidacionComisiones}>
                          <input type="hidden" name="id" value={l.id} />
                          <input type="hidden" name="volver" value={sel ? `/comisiones?vendedor=${sel}` : '/comisiones'} />
                          <Enviar variante="peligro" confirmar={`¿Anular la liquidación #${l.numero}? Se borra la factura ${l.comprobante} y las comisiones vuelven a quedar a liquidar.`}>Anular</Enviar>
                        </form>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Tabla>
        ) : (
          <Vacio>No hay liquidaciones.</Vacio>
        )}
        <Paginador total={liq.count ?? 0} pagina={numeroPagina(sp.pagina)} porPagina={POR_PAGINA} href={(n) => armarUrl('/comisiones', { vendedor: sp.vendedor })({ pagina: n > 1 ? String(n) : undefined })} />
        {admin && (
          <p className="mt-2 text-xs text-muted-foreground">
            Para pagar una liquidación: <Link href="/pagos/nuevo" className="link">registrá un pago</Link> al proveedor del vendedor y aplicalo a la factura. Queda en la cuenta del proveedor y en el cashflow.
          </p>
        )}
      </Card>

      {sel && (
        <Card titulo="Facturas y comisión" className="mb-6">
          {facturas.length ? (
            <Tabla>
              <thead>
                <tr>
                  <th>Fecha</th><th>Distribuidor</th><th>Comprobante</th><th className="num">Importe</th><th className="num">Cobrado</th>
                  <th className="num">%</th><th className="num">Devengada</th><th className="num">Liquidado</th><th className="num">A liquidar</th>{admin && <th>Vendedor</th>}
                </tr>
              </thead>
              <tbody>
                {facturas.map((f) => (
                  <tr key={f.id}>
                    <td>{fecha(f.fecha)}</td>
                    <td>{f.distribuidor}</td>
                    <td>{f.comprobante ?? (f.tipo === 'consumo_consignacion' ? 'Consignación vendida' : '—')}</td>
                    <td className="num">{pesos(f.importe)}</td>
                    <td className="num">{Number(f.cobrado) >= Number(f.importe) ? pesos(f.cobrado) : <>{pesos(f.cobrado)} <span className="text-xs text-muted-foreground">de {pesos(f.importe)}</span></>}</td>
                    <td className="num">{Number(f.pct)}%</td>
                    <td className="num">{pesos(f.devengada)}</td>
                    <td className="num">{pesos(f.liquidado)}</td>
                    <td className="num font-medium">{pesos(f.a_liquidar)}</td>
                    {admin && (
                      <td>
                        {Number(f.liquidado) === 0 && (
                          <form action={asignarVendedorFactura} className="flex items-center gap-1">
                            <input type="hidden" name="cc_id" value={f.id} />
                            <input type="hidden" name="volver" value={`/comisiones?vendedor=${sel}`} />
                            <select name="vendedor_id" defaultValue={f.vendedor_id} className="input py-1 text-xs" aria-label="Vendedor de la factura">
                              {(vendedores ?? []).map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
                            </select>
                            <Enviar variante="secundario">Cambiar</Enviar>
                          </form>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Tabla>
          ) : (
            <Vacio>No hay facturas de distribuidores asignados a este vendedor.</Vacio>
          )}
        </Card>
      )}

      <Card titulo="Porcentaje de comisión por vendedor">
        {admin && (
          <form action={guardarPctComision} className="mb-4 flex flex-wrap items-end gap-3">
            <input type="hidden" name="volver" value={sel ? `/comisiones?vendedor=${sel}` : '/comisiones'} />
            <Campo label="Vendedor *">
              <select name="vendedor_id" required defaultValue={sel ?? ''} className="input">
                <option value="" disabled>Elegí…</option>
                {(vendedores ?? []).map((v) => <option key={v.id} value={v.id}>{v.nombre}{v.rol === 'admin' ? ' (admin)' : ''}</option>)}
              </select>
            </Campo>
            <Campo label="% de comisión *"><input name="pct" type="number" step="0.01" min="0" max="100" required className="input w-28" /></Campo>
            <Campo label="Vigente desde" ayuda="Aplica a lo facturado desde esa fecha"><input name="vigente_desde" type="date" defaultValue={hoy()} className="input" /></Campo>
            <Enviar>Guardar</Enviar>
          </form>
        )}
        {pcts?.length ? (
          <Tabla>
            <thead><tr><th>Vendedor</th><th>Vigente desde</th><th className="num">%</th>{admin && <th />}</tr></thead>
            <tbody>
              {pcts.filter((p) => !sel || p.vendedor_id === sel).map((p) => (
                <tr key={`${p.vendedor_id}-${p.vigente_desde}`}>
                  <td>{(p.perfiles as unknown as { nombre: string } | null)?.nombre ?? '—'}</td>
                  <td>{fecha(p.vigente_desde)}</td>
                  <td className="num">{Number(p.pct)}%</td>
                  {admin && (
                    <td>
                      <form action={borrarPctComision}>
                        <input type="hidden" name="vendedor_id" value={p.vendedor_id} />
                        <input type="hidden" name="vigente_desde" value={p.vigente_desde} />
                        <input type="hidden" name="volver" value={sel ? `/comisiones?vendedor=${sel}` : '/comisiones'} />
                        <Enviar variante="peligro" confirmar="¿Borrar este porcentaje? Lo facturado en ese período pasa a tomar el % anterior (o ninguno).">Borrar</Enviar>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Tabla>
        ) : (
          <Vacio>No hay porcentajes cargados.</Vacio>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Para que una factura tenga comisión, el distribuidor tiene que tener vendedor asignado (en su ficha) y el vendedor un % vigente a la fecha de la factura. Si cambiás el %, lo ya facturado conserva el anterior.
        </p>
      </Card>
    </>
  );
}
