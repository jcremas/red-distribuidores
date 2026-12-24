import { sesion } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { FiltroCartera } from '@/components/cartera';
import { et, fecha, numero, pesos } from '@/lib/format';
import { Aviso, Badge, BotonLink, Card, Filtros, PageHeader, Tabla, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { anularVenta } from '../acciones';

export default async function Ventas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; desde?: string; hasta?: string; v?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const c = interno ? await cartera(supabase, sp.v, user.id) : null;
  let q = supabase
    .from('ventas')
    .select('*, clientes(razon_social), distribuidores(razon_social), venta_items(cantidad, modalidad, precio_venta, productos(nombre))')
    .order('fecha', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(300);
  if (sp.d) q = q.eq('distribuidor_id', sp.d);
  if (c?.ids) q = q.in('distribuidor_id', c.ids);
  if (sp.desde) q = q.gte('fecha', sp.desde);
  if (sp.hasta) q = q.lte('fecha', sp.hasta);
  const [{ data: ventas }, { data: ds }] = await Promise.all([q, interno ? supabase.from('distribuidores').select('id,razon_social').order('razon_social') : Promise.resolve({ data: [] })]);

  type Item = { cantidad: number; modalidad: string; precio_venta: number | null; productos: { nombre: string } };
  const activas = (ventas ?? []).filter((v) => !v.anulada);
  const unidades = activas.reduce((s, v) => s + (v.venta_items as Item[]).reduce((a, i) => a + i.cantidad, 0), 0);
  const importe = activas.reduce((s, v) => s + (v.venta_items as Item[]).reduce((a, i) => a + i.cantidad * Number(i.precio_venta ?? 0), 0), 0);

  const csv = activas.flatMap((v) =>
    (v.venta_items as Item[]).map((i) => ({ Fecha: v.fecha, Distribuidor: v.distribuidores?.razon_social, Cliente: v.clientes?.razon_social ?? '', Comprobante: v.comprobante ?? '', Producto: i.productos.nombre, Modalidad: i.modalidad, Cantidad: i.cantidad, Precio: i.precio_venta ?? '' })),
  );

  return (
    <>
      <PageHeader
        titulo={interno ? 'Ventas de los distribuidores' : 'Mis ventas'}
        sub={interno ? 'Sell-out: lo que cada distribuidor le vende a sus clientes' : 'Registrá lo que le vendés a tus clientes: se descuenta de tu stock'}
        acciones={<><ExportarCSV nombre="ventas" filas={csv} /><BotonLink href="/ventas/nueva">Registrar venta</BotonLink></>}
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
        <span className="pb-2 text-sm text-muted-foreground">{numero(unidades)} unidades · {pesos(importe)}</span>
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
      {!interno && <p className="mt-3 text-xs text-muted-foreground">¿Te equivocaste al cargar una venta? Avisanos y la anulamos.</p>}
    </>
  );
}
