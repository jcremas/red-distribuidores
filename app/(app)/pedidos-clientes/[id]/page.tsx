import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { fecha, hoy, numero, pesos } from '@/lib/format';
import { precioItem, totalPedido, urlFotoProducto, type PedidoCliente } from '@/lib/portal';
import { MiniaturaProducto } from '@/components/tienda/foto-producto';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { Seguimiento } from '@/components/pedidos-cliente';
import { confirmarPedidoCliente, confirmarVentaDirecta, derivarPedidoCliente, editarPedidoCliente, entregarPedidoCliente, rechazarPedidoCliente } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

type Cli = { razon_social: string; localidad: string | null; direccion: string | null; contacto: string | null; telefono: string | null; email: string | null };

export default async function PedidoDeCliente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const { data } = await supabase
    .from('pedidos_cliente')
    .select('*, pedido_cliente_items(*), clientes(razon_social,localidad,direccion,contacto,telefono,email), distribuidores!pedidos_cliente_distribuidor_id_fkey(razon_social,lista_precio_id)')
    .eq('id', id)
    .maybeSingle();
  if (!data) notFound();
  const p = data as PedidoCliente & { clientes: Cli | null; distribuidores: { razon_social: string; lista_precio_id: string | null } | null };
  const items = [...(p.pedido_cliente_items ?? [])].sort((a, b) => a.producto.localeCompare(b.producto));
  const t = totalPedido(items);

  // stock del distribuidor de cada producto del pedido, y productos que la bodega puede agregar
  const [{ data: stock }, { data: lista }, { data: cliExtra }, { data: dists }] = await Promise.all([
    supabase.from('v_stock').select('producto_id,firme,consignacion').eq('distribuidor_id', p.distribuidor_id).in('producto_id', items.map((i) => i.producto_id)),
    interno && p.estado === 'enviado' && p.distribuidores?.lista_precio_id
      ? supabase.from('lista_precio_items').select('producto_id, productos!inner(nombre,activo)').eq('lista_id', p.distribuidores.lista_precio_id).eq('productos.activo', true)
      : Promise.resolve({ data: [] }),
    // derivado a un distribuidor que no es el del cliente: el elegido no lee la tabla clientes (0052)
    p.clientes ? Promise.resolve({ data: [] }) : supabase.rpc('clientes_de_pedidos', { p_pedidos: [p.id] }),
    interno && p.estado === 'enviado'
      ? supabase.from('distribuidores').select('id,razon_social').eq('tipo', 'distribuidor').eq('activo', true).order('razon_social')
      : Promise.resolve({ data: [] }),
  ]);
  const cli: Cli | null = p.clientes ?? ((cliExtra ?? []) as Cli[])[0] ?? null;
  const original = (p as { distribuidor_original_id?: string | null }).distribuidor_original_id;
  const directo = !!p.directo;
  const quien = directo ? 'Descomunal (venta directa)' : p.distribuidores?.razon_social;
  const confirmaDirecto = interno && directo && p.estado === 'derivado';
  const [{ data: cajas }, { data: deps }, { data: restos }, { data: origen }, { data: listas }, { data: cuenta }, { data: cfg }, { data: pedidosBodega }] = await Promise.all([
    supabase.from('productos').select('id,unidades_por_caja,marca,nombre,varietal,color,imagen,imagen_alt').in('id', items.map((i) => i.producto_id)),
    confirmaDirecto ? supabase.from('depositos').select('id,nombre').eq('activo', true).order('tipo').order('nombre') : Promise.resolve({ data: [] }),
    supabase.from('pedidos_cliente').select('id,numero,estado').eq('pedido_origen_id', p.id),
    p.pedido_origen_id ? supabase.from('pedidos_cliente').select('id,numero').eq('id', p.pedido_origen_id).maybeSingle() : Promise.resolve({ data: null }),
    confirmaDirecto ? supabase.from('listas_precio').select('id,nombre').order('nombre') : Promise.resolve({ data: [] }),
    confirmaDirecto ? supabase.from('distribuidores').select('id,razon_social,lista_precio_id').eq('cliente_id', p.cliente_id).maybeSingle() : Promise.resolve({ data: null }),
    confirmaDirecto ? supabase.from('config_venta_directa').select('pct_distribuidor,flete_importe,flete_gratis_desde').maybeSingle() : Promise.resolve({ data: null }),
    interno && directo ? supabase.from('pedidos').select('id,numero,estado,sin_stock').eq('pedido_cliente_id', p.id).order('numero') : Promise.resolve({ data: [] }),
  ]);
  const foto = (prod: string) => {
    const c = (cajas ?? []).find((x) => x.id === prod);
    return c ? { marca: c.marca, nombre: c.nombre, varietal: c.varietal, color: c.color, foto: urlFotoProducto(c.imagen), alt: c.imagen_alt } : null;
  };
  const caja = (prod: string) => Math.max(1, Number((cajas ?? []).find((c) => c.id === prod)?.unidades_por_caja ?? 1));
  const { data: distOriginal } = interno && original ? await supabase.from('distribuidores').select('razon_social').eq('id', original).maybeSingle() : { data: null };
  const st = (prod: string) => (stock ?? []).find((s) => s.producto_id === prod) as { firme: number; consignacion: number } | undefined;
  const agregables = ((lista ?? []) as unknown as { producto_id: string; productos: { nombre: string } }[])
    .filter((l) => !items.some((i) => i.producto_id === l.producto_id))
    .sort((a, b) => a.productos.nombre.localeCompare(b.productos.nombre));

  const editable = interno && p.estado === 'enviado';
  const confirmable = p.estado === 'derivado';
  const entregable = p.estado === 'confirmado';
  const rechazable = interno ? ['enviado', 'derivado', 'confirmado'].includes(p.estado) : ['derivado', 'confirmado'].includes(p.estado);

  return (
    <>
      <Encabezado sobre={interno ? 'Red · Ventas' : 'Mi negocio'}
        titulo={`Pedido de cliente #${p.numero}`}
        bajada={<>{cli?.razon_social} → {quien}{p.fecha_deseada ? ` · para el ${fecha(p.fecha_deseada)}` : ''}</>}
        acciones={<Link href="/pedidos-clientes" className="btn-sec">Volver</Link>}
      />
      <Aviso sp={sp} />
      <Seguimiento p={p} />
      {(origen || !!restos?.length) && (
        <p className="mt-3 rounded-lg border border-border bg-card px-4 py-2 text-sm">
          {origen && <>Es el resto del <Link href={`/pedidos-clientes/${origen.id}`} className="link">pedido #{origen.numero}</Link>, que el distribuidor aceptó en parte. </>}
          {restos?.map((r) => <span key={r.id}>Lo que no se aceptó siguió en el <Link href={`/pedidos-clientes/${r.id}`} className="link">pedido #{r.numero}</Link> ({r.estado}). </span>)}
        </p>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Panel titulo="Productos" className="xl:col-span-2">
          <form action={editarPedidoCliente}>
            <input type="hidden" name="id" value={p.id} />
            <TablaApilada>
              <thead>
                <tr><th>Producto</th><th className="num">Cantidad</th><th className="num">Sugerido</th><th className="num">Precio final</th><th className="num">Subtotal</th><th className="num">{directo ? 'Stock (no aplica)' : 'Stock del distribuidor'}</th></tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const s = st(i.producto_id);
                  const falta = (s?.firme ?? 0) + (s?.consignacion ?? 0) < i.cantidad;
                  return (
                    <tr key={i.id}>
                      <td><div className="flex items-center gap-3"><MiniaturaProducto p={foto(i.producto_id)} className="h-10 w-7" /><div>{i.producto}<div className="text-xs text-muted-foreground">{i.sku}</div></div></div></td>
                      <td className="num">
                        {editable ? <input name={`cant_${i.producto_id}`} type="number" min={0} defaultValue={i.cantidad} className="input w-24 py-1 text-right" /> : numero(i.cantidad)}
                        {i.cantidad_pedida && i.cantidad_pedida !== i.cantidad ? <div className="text-xs text-muted-foreground">pidió {numero(i.cantidad_pedida)}</div> : null}
                      </td>
                      <td className="num">{i.precio_referencia == null ? '—' : pesos(i.precio_referencia)}</td>
                      <td className="num">{i.precio_final == null ? '—' : pesos(i.precio_final)}</td>
                      <td className="num">{precioItem(i) ? pesos(i.cantidad * precioItem(i)) : '—'}</td>
                      <td className={`num ${falta && !['entregado', 'rechazado', 'cancelado'].includes(p.estado) ? 'text-destructive' : ''}`}>
                        {numero(s?.firme ?? 0)} firme{s?.consignacion ? ` + ${numero(s.consignacion)} consig.` : ''}
                      </td>
                    </tr>
                  );
                })}
                <tr className="font-medium"><td>Total</td><td className="num">{numero(t.unidades)}</td><td></td><td></td><td className="num">{pesos(t.importe)}</td><td></td></tr>
              </tbody>
            </TablaApilada>
            {editable && (
              <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
                <Campo etiqueta="Agregar producto">
                  <select name="nuevo_producto" className="input">
                    <option value="">—</option>
                    {agregables.map((a) => <option key={a.producto_id} value={a.producto_id}>{a.productos.nombre}</option>)}
                  </select>
                </Campo>
                <Campo etiqueta="Unidades"><input name="nuevo_cantidad" type="number" min={1} className="input w-24" /></Campo>
                <Enviar variante="secundario">Guardar cambios</Enviar>
                <span className="text-xs text-muted-foreground">Cantidad 0 = quitar el producto</span>
              </div>
            )}
          </form>
          {p.observaciones && <p className="mt-3 text-sm text-muted-foreground"><b>Observaciones del cliente:</b> {p.observaciones}</p>}
          {p.nota_bodega && <p className="mt-1 text-sm text-muted-foreground"><b>Nota de la bodega:</b> {p.nota_bodega}</p>}
          {p.venta_id && <p className="mt-2 text-sm text-success">La venta al cliente quedó registrada en Ventas{interno ? ' de distribuidores' : ''} y descontó el stock.</p>}
        </Panel>

        <div className="space-y-6">
          <Panel titulo="Cliente">
            <div className="space-y-1 text-sm">
              <div className="font-medium">{cli?.razon_social}</div>
              {cli?.direccion && <div>{cli.direccion}{cli.localidad ? `, ${cli.localidad}` : ''}</div>}
              {cli?.contacto && <div>{cli.contacto}</div>}
              {cli?.telefono && <div>{cli.telefono}</div>}
              {cli?.email && <div>{cli.email}</div>}
              {distOriginal && <p className="pt-2 text-xs text-muted-foreground">Es cliente de {distOriginal.razon_social}; este pedido se derivó a {p.distribuidores?.razon_social}.</p>}
            </div>
          </Panel>

          {editable && (
            <Panel titulo="Derivar al distribuidor">
              <form action={derivarPedidoCliente} className="space-y-3">
                <input type="hidden" name="id" value={p.id} />
                <Campo etiqueta="Quién lo atiende" ayuda="De entrada, el distribuidor del cliente. Si elegís otro o la venta directa, va solo este pedido: el cliente sigue siendo de su distribuidor.">
                  <select name="distribuidor_id" defaultValue={p.distribuidor_id} className="input w-full">
                    {!(dists ?? []).some((d) => d.id === p.distribuidor_id) && <option value={p.distribuidor_id}>{p.distribuidores?.razon_social}</option>}
                    {(dists ?? []).map((d) => <option key={d.id} value={d.id}>{d.razon_social}{d.id === p.distribuidor_id ? ' (del cliente)' : ''}</option>)}
                    <option value="directo">Descomunal – venta directa (lo atiende la bodega)</option>
                  </select>
                </Campo>
                <Campo etiqueta="Nota (la ven el cliente y el distribuidor)"><input name="nota" className="input w-full" placeholder="Opcional" /></Campo>
                <Enviar>Derivar el pedido</Enviar>
              </form>
            </Panel>
          )}

          {confirmaDirecto && (
            <Panel titulo="Confirmar la venta directa">
              <form action={confirmarVentaDirecta} className="space-y-3">
                <input type="hidden" name="id" value={p.id} />
                <p className="text-xs text-muted-foreground">
                  Se arma el pedido de la bodega a la cuenta directa del cliente. El precio sale de su lista; la deuda nace con la factura.
                  {cuenta ? <> Cuenta: <Link className="link" href={`/distribuidores/${cuenta.id}`}>{cuenta.razon_social}</Link>.</> : ' Es su primera compra directa: se le crea la cuenta (contado).'}
                </p>
                <Campo etiqueta={`Lista de precios${cuenta?.lista_precio_id ? '' : ' *'}`} ayuda="La de este cliente (por zona, volumen…).">
                  <select name="lista_id" required={!cuenta?.lista_precio_id} defaultValue={cuenta?.lista_precio_id ?? ''} className="input w-full">
                    <option value="">Elegí la lista</option>
                    {(listas ?? []).map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
                  </select>
                </Campo>
                <Campo etiqueta="Sale del depósito *">
                  <select name="deposito_id" required className="input w-full">
                    <option value="">Elegí el depósito</option>
                    {(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                  </select>
                </Campo>
                <Campo etiqueta="% para el distribuidor del cliente" ayuda="Nota de crédito en su cuenta al facturar. Puede ser 0.">
                  <input name="pct_distribuidor" type="number" min={0} max={100} step="0.5" defaultValue={Number(cfg?.pct_distribuidor ?? 0)} className="input w-full" />
                </Campo>
                {items.map((i) => (
                  <Campo key={i.id} etiqueta={`${i.producto} · pidió ${i.cantidad} u.${caja(i.producto_id) > 1 ? ` (caja de ${caja(i.producto_id)})` : ''}`}>
                    <input name={`cant_${i.id}`} type="number" min={0} max={i.cantidad} step={caja(i.producto_id)} defaultValue={i.cantidad} className="input w-full" />
                  </Campo>
                ))}
                {Number(cfg?.flete_importe ?? 0) > 0 && (
                  <p className="text-xs text-muted-foreground">Flete {pesos(Number(cfg?.flete_importe))}{cfg?.flete_gratis_desde != null ? `, sin cargo desde ${pesos(Number(cfg.flete_gratis_desde))}` : ''}: se agrega solo si corresponde.</p>
                )}
                <Enviar>Confirmar venta directa</Enviar>
              </form>
            </Panel>
          )}

          {!!pedidosBodega?.length && (
            <Panel titulo="Pedido de la bodega">
              <ul className="space-y-1 text-sm">
                {pedidosBodega.map((pb) => (
                  <li key={pb.id}><Link className="link" href={`/pedidos/${pb.id}`}>Pedido #{pb.numero}</Link> · {pb.estado}{pb.sin_stock ? ' · sin stock' : ''}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">La entrega, la factura, los conceptos y el envío se hacen ahí. Este pedido se actualiza solo.</p>
            </Panel>
          )}

          {confirmable && !directo && (
            <Panel titulo="Confirmar">
              <form action={confirmarPedidoCliente} className="space-y-3">
                <input type="hidden" name="id" value={p.id} />
                <p className="text-xs text-muted-foreground">Por cada producto: cuántas botellas {directo ? 'entrega la bodega' : 'entregás'} (en cajas cerradas) y el precio final por botella (vacío = el sugerido). Lo que no se acepte vuelve a la bodega en un pedido aparte.</p>
                {items.map((i) => (
                  <fieldset key={i.id} className="space-y-1">
                    <legend className="text-xs font-medium text-muted-foreground">{i.producto} · pidió {i.cantidad} u.{caja(i.producto_id) > 1 ? ` (caja de ${caja(i.producto_id)})` : ''}</legend>
                    <div className="grid grid-cols-2 gap-2">
                      <label><span className="sr-only">Botellas que se entregan de {i.producto}</span>
                        <input name={`cant_${i.id}`} type="number" min={0} max={i.cantidad} step={caja(i.producto_id)} defaultValue={i.cantidad} className="input w-full" aria-describedby={`u_${i.id}`} />
                        <span id={`u_${i.id}`} className="text-[11px] text-muted-foreground">botellas</span></label>
                      <label><span className="sr-only">Precio final de {i.producto}</span>
                        <input name={`precio_${i.id}`} type="number" min={0} step="0.01" placeholder={i.precio_referencia == null ? 'Precio' : String(i.precio_referencia)} className="input w-full" />
                        <span className="text-[11px] text-muted-foreground">precio por botella</span></label>
                    </div>
                  </fieldset>
                ))}
                <Enviar>Confirmar pedido</Enviar>
              </form>
            </Panel>
          )}

          {entregable && !directo && (
            <Panel titulo="Entregar">
              <form action={entregarPedidoCliente} className="space-y-3">
                <input type="hidden" name="id" value={p.id} />
                <Campo etiqueta="Fecha de entrega"><input type="date" name="fecha" defaultValue={hoy()} max={hoy()} className="input w-full" /></Campo>
                <Campo etiqueta="Comprobante" ayuda="Tu factura o remito al cliente"><input name="comprobante" className="input w-full" /></Campo>
                <p className="text-xs text-muted-foreground">{'Se registra la venta al cliente y se descuenta el stock: primero lo que tenés en firme y el resto de consignación.'}</p>
                <Enviar confirmar="¿Marcar como entregado y registrar la venta?">Marcar entregado</Enviar>
              </form>
            </Panel>
          )}

          {rechazable && (
            <Panel titulo="Rechazar">
              <form action={rechazarPedidoCliente} className="space-y-3">
                <input type="hidden" name="id" value={p.id} />
                <Campo etiqueta="Motivo (lo ve el cliente)"><input name="motivo" required className="input w-full" placeholder="Sin stock, fuera de zona…" /></Campo>
                <Enviar variante="peligro" confirmar="¿Rechazar el pedido?">Rechazar</Enviar>
              </form>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
