import { sesion } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { FiltroCartera } from '@/components/cartera';
import { et, fecha, numero, pesos } from '@/lib/format';
import { Aviso, Badge, BotonLink, Card, Filtros, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { anularVenta } from '../acciones';
import { consultaVentas } from '@/lib/consultas/ventas';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';

export default async function Ventas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; desde?: string; hasta?: string; v?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const c = interno ? await cartera(supabase, sp.v, user.id) : null;
  const pagina = numeroPagina(sp.pagina);
  // La lista va de a 50 por página; el total del período (unidades e importe, sin anuladas) lo suma la base
  // con est_sellout por distribuidor, así abarca todas las ventas filtradas y no solo las que se ven.
  const q = consultaVentas(supabase, { d: sp.d, desde: sp.desde, hasta: sp.hasta, ids: c?.ids ?? null }, { count: 'exact' }).range(...rangoPagina(pagina));
  const [{ data: ventas, count }, { data: ds }, { data: totales, error: errTot }] = await Promise.all([
    q,
    interno ? supabase.from('distribuidores').select('id,razon_social').order('razon_social') : Promise.resolve({ data: [] }),
    supabase.rpc('est_sellout', { p_desde: sp.desde || '1900-01-01', p_hasta: sp.hasta || '2999-12-31', p_dim: 'distribuidor', p_distribuidor: sp.d || null }),
  ]);
  if (errTot) throw new Error(errTot.message);

  type Item = { cantidad: number; modalidad: string; precio_venta: number | null; productos: { nombre: string } };
  const porDist = ((totales ?? []) as { clave: string; unidades: number; importe: number }[]).filter((t) => !c?.ids || c.ids.includes(t.clave));
  const unidades = porDist.reduce((s, t) => s + Number(t.unidades), 0);
  const importe = porDist.reduce((s, t) => s + Number(t.importe), 0);
  const url = armarUrl('/ventas', { d: sp.d, desde: sp.desde, hasta: sp.hasta, v: sp.v });

  return (
    <>
      <PageHeader sobre={interno ? 'Red · Ventas' : 'Mi negocio'}
        titulo={interno ? 'Ventas de distribuidores' : 'Mis ventas'}
        sub={interno ? 'Sell-out: lo que cada distribuidor le vende a sus clientes' : 'Registrá lo que le vendés a tus clientes: se descuenta de tu stock'}
        acciones={<><ExportarCSV nombre="ventas" exportar={{ clave: 'ventas', filtros: { d: sp.d, desde: sp.desde, hasta: sp.hasta, v: sp.v } }} /><BotonLink href="/ventas/nueva">Registrar venta</BotonLink></>}
      />
      <Aviso sp={sp} />
      <Filtros>
        {c && <FiltroCartera c={c} />}
        {interno && (
          <select name="d" defaultValue={sp.d ?? ''} className="input">
            <option value="">Todos los distribuidores</option>
            {ds?.filter((d) => !c?.ids || c.ids.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
          </select>
        )}
        <input type="date" name="desde" defaultValue={sp.desde} className="input" />
        <input type="date" name="hasta" defaultValue={sp.hasta} className="input" />
        <button className="btn-sec">Filtrar</button>
        <span className="pb-2 text-sm text-muted-foreground">{numero(count ?? 0)} ventas · {numero(unidades)} unidades · {pesos(importe)}</span>
      </Filtros>
      <Card>
        <Tabla>
          <thead><tr><th>Fecha</th>{interno && <th>Distribuidor</th>}<th>Cliente</th><th>Comprobante</th><th>Productos</th><th className="num">Unid.</th><th className="num">Importe</th>{interno && <th></th>}</tr></thead>
          <tbody>
            {ventas?.map((v) => {
              const its = v.venta_items as Item[];
              return (
                <tr key={v.id} className={v.anulada ? 'opacity-50' : ''}>
                  <td>{fecha(v.fecha)}</td>
                  {interno && <td>{v.distribuidores?.razon_social}</td>}
                  <td>{v.clientes?.razon_social ?? <span className="text-muted-foreground">Consumidor final</span>}</td>
                  <td className="text-xs">{v.comprobante}</td>
                  <td className="whitespace-normal text-xs">
                    {its.map((i, k) => (
                      <div key={k}>{i.cantidad} × {i.productos.nombre} {i.modalidad === 'consignacion' && <Badge estado="consignacion">consig.</Badge>}</div>
                    ))}
                  </td>
                  <td className="num">{its.reduce((a, i) => a + i.cantidad, 0)}</td>
                  <td className="num">{pesos(its.reduce((a, i) => a + i.cantidad * Number(i.precio_venta ?? 0), 0))}</td>
                  {interno && (
                    <td>
                      {v.anulada ? <Badge estado="anulado">Anulada</Badge> : (
                        <form action={anularVenta}><input type="hidden" name="id" value={v.id} /><Enviar variante="peligro" confirmar="¿Anular esta venta? Se repone el stock y se revierte la deuda de consignación.">Anular</Enviar></form>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </Tabla>
        {!ventas?.length && <Vacio>No hay ventas registradas.</Vacio>}
      </Card>
      <Paginador total={count ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => url({ pagina: n > 1 ? String(n) : undefined })} />
      {!interno && <p className="mt-3 text-xs text-muted-foreground">¿Te equivocaste al cargar una venta? Avisanos y la anulamos.</p>}
    </>
  );
}
