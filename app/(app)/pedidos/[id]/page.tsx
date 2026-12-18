import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { cajas, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, PageHeader, Tabla } from '@/components/ui';
import { Enviar, Imprimir } from '@/components/client';
import { cambiarEstadoPedido, entregarPedido, facturarPedido, quitarItemPedido } from '../../acciones';

export default async function Pedido({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const [{ data: p }, { data: items }, { data: factura }] = await Promise.all([
    supabase.from('v_pedidos').select('*').eq('id', id).single(),
    supabase.from('pedido_items').select('*, productos(sku,nombre,unidades_por_caja), campanas(nombre)').eq('pedido_id', id),
    supabase.from('cc_movimientos').select('id,comprobante,fecha,vencimiento,importe').eq('pedido_id', id).eq('tipo', 'factura').maybeSingle(),
  ]);
  if (!p) notFound();
  const { data: depositos } = interno
    ? await supabase.from('depositos').select('id,nombre').eq('activo', true).order('tipo').order('nombre')
    : { data: [] };
  const entregable = interno && ['solicitado', 'borrador', 'confirmado'].includes(p.estado);
  const editable = entregable && !factura; // un pedido facturado no cambia sus ítems
  const facturable = interno && p.modalidad === 'firme' && ['confirmado', 'entregado'].includes(p.estado) && !factura;

  return (
    <>
      <PageHeader
        titulo={`Pedido #${p.numero}`}
        sub={<>{interno && <Link className="link" href={`/distribuidores/${p.distribuidor_id}`}>{p.distribuidor}</Link>} · {fecha(p.fecha)}</>}
        acciones={<><Badge estado={p.modalidad}>{et(p.modalidad)}</Badge><Badge estado={p.estado}>{et(p.estado)}</Badge><Imprimir /></>}
      />
      <Aviso sp={sp} />
      <Card>
        <Tabla>
          <thead><tr><th>Producto</th><th className="num">Cantidad (paga)</th><th className="num">Sin cargo</th><th className="num">Precio lista (unidad)</th><th className="num">Desc.</th><th className="num">Precio neto (unidad)</th><th className="num">Subtotal</th><th>Campaña</th>{editable && <th></th>}</tr></thead>
          <tbody>
            {items?.map((i) => (
              <tr key={i.id}>
                <td>{i.productos.nombre}<div className="font-mono text-xs text-neutral-400">{i.productos.sku}</div></td>
                <td className="num">{i.cantidad}<div className="text-xs text-neutral-400">{cajas(i.cantidad, i.productos.unidades_por_caja)}</div></td>
                <td className="num">{i.bonificadas || '—'}</td>
                <td className="num">{pesos(i.precio_lista)}</td>
                <td className="num">{Number(i.descuento_pct) ? `${i.descuento_pct}%` : '—'}</td>
                <td className="num">{pesos(i.precio_unitario)}</td>
                <td className="num font-medium">{pesos(i.subtotal)}</td>
                <td className="text-xs">{i.campanas?.nombre}</td>
                {editable && (
                  <td>
                    <form action={quitarItemPedido}>
                      <input type="hidden" name="id" value={id} /><input type="hidden" name="item_id" value={i.id} />
                      <button className="text-xs text-neutral-400 hover:text-red-600">Quitar</button>
                    </form>
                  </td>
                )}
              </tr>
            ))}
            <tr>
              <td className="font-medium">Total</td>
              <td className="num font-medium">{p.unidades} u.</td>
              <td colSpan={4}></td>
              <td className="num text-base font-semibold">{pesos(p.total)}</td>
              <td colSpan={editable ? 2 : 1}></td>
            </tr>
          </tbody>
        </Tabla>
        {p.observaciones && <p className="mt-3 text-sm text-neutral-600">Obs.: {p.observaciones}</p>}
        {(p.estado === 'entregado' || factura) && (
          <p className="mt-3 text-sm text-neutral-600">
            {p.estado === 'entregado' && `Entregado el ${fecha(p.fecha_entrega)}`}
            {p.estado === 'entregado' && factura && ' · '}
            {factura && `Factura ${factura.comprobante} del ${fecha(factura.fecha)} por ${pesos(factura.importe)} · Vence ${fecha(factura.vencimiento)}`}
          </p>
        )}
        {p.modalidad === 'firme' && p.estado === 'entregado' && !factura && (
          <p className="mt-3 text-sm text-amber-700">Entregado y todavía sin facturar: no genera deuda hasta que se facture.</p>
        )}
      </Card>

      {(entregable || facturable) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2 print:hidden">
          {facturable && (
            <Card titulo="Facturar">
              <p className="mb-3 text-sm text-neutral-600">
                Genera la factura en la cuenta corriente del distribuidor: recién ahí nace la deuda. Se puede facturar antes o después de entregar. Una vez facturado, el pedido no cambia sus ítems ni se anula (se corrige con nota de crédito).
              </p>
              <form action={facturarPedido} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="id" value={id} />
                <Campo label="N° de factura *"><input name="numero" required className="input" placeholder="A-0001-00001234" /></Campo>
                <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
                <Campo label="Vencimiento" ayuda="Vacío: fecha + plazo de pago del distribuidor."><input type="date" name="vencimiento" className="input" /></Campo>
                <Enviar confirmar={`¿Facturar el pedido #${p.numero} por ${pesos(p.total)}?`}>Facturar</Enviar>
              </form>
            </Card>
          )}
          {entregable && (
          <Card titulo="Entregar">
            <p className="mb-3 text-sm text-neutral-600">
              {p.modalidad === 'firme'
                ? factura
                  ? 'Suma la mercadería al stock del distribuidor. El pedido ya está facturado.'
                  : 'Suma la mercadería al stock del distribuidor. No genera deuda: queda a facturar, salvo que marques "Facturar ahora".'
                : 'Suma la mercadería al stock en consignación del distribuidor. No genera deuda: lo que venda a sus clientes queda a facturar.'}
            </p>
            <form action={entregarPedido} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="id" value={id} />
              <Campo label="Fecha de entrega"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
              {!!depositos?.length && (
                <Campo label="Sale del depósito">
                  <select name="deposito_id" className="input">
                    <option value="">No descontar de un depósito</option>
                    {depositos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                  </select>
                </Campo>
              )}
              {p.modalidad === 'firme' && !factura && (
                <>
                  <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="facturar" /> Facturar ahora</label>
                  <Campo label="N° de factura"><input name="nro_factura" className="input" placeholder="A-0001-00001234" /></Campo>
                </>
              )}
              <Enviar confirmar="¿Confirmás la entrega? No se puede deshacer (luego se corrige con una devolución).">Entregar pedido</Enviar>
            </form>
          </Card>
          )}
          {entregable && !factura && (
          <Card titulo="Estado">
            <form action={cambiarEstadoPedido} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={id} />
              {p.estado !== 'confirmado' && <button name="estado" value="confirmado" className="btn-sec">Confirmar</button>}
              <button name="estado" value="anulado" className="btn-peligro">Anular pedido</button>
            </form>
          </Card>
          )}
        </div>
      )}
      {!interno && p.estado === 'solicitado' && (
        <p className="mt-4 text-sm text-neutral-600">Recibimos tu pedido. Te avisamos cuando esté confirmado y despachado.</p>
      )}
    </>
  );
}
