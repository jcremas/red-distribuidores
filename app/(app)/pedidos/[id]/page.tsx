import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { cajas, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, PageHeader, Tabla } from '@/components/ui';
import { Enviar, Imprimir } from '@/components/client';
import { cambiarEstadoPedido, entregarPedido, quitarItemPedido } from '../../acciones';

export default async function Pedido({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const [{ data: p }, { data: items }] = await Promise.all([
    supabase.from('v_pedidos').select('*').eq('id', id).single(),
    supabase.from('pedido_items').select('*, productos(sku,nombre,unidades_por_caja), campanas(nombre)').eq('pedido_id', id),
  ]);
  if (!p) notFound();
  const { data: depositos } = interno
    ? await supabase.from('depositos').select('id,nombre').eq('activo', true).order('tipo').order('nombre')
    : { data: [] };
  const editable = interno && ['solicitado', 'borrador', 'confirmado'].includes(p.estado);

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
          <thead><tr><th>Producto</th><th className="num">Cantidad</th><th className="num">Bonif.</th><th className="num">Precio lista</th><th className="num">Desc.</th><th className="num">Precio neto</th><th className="num">Subtotal</th><th>Campaña</th>{editable && <th></th>}</tr></thead>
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
        {p.estado === 'entregado' && (
          <p className="mt-3 text-sm text-neutral-600">
            Entregado el {fecha(p.fecha_entrega)}{p.nro_factura && ` · Factura ${p.nro_factura}`}{p.vencimiento && ` · Vence ${fecha(p.vencimiento)}`}
          </p>
        )}
      </Card>

      {editable && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2 print:hidden">
          <Card titulo="Entregar">
            <p className="mb-3 text-sm text-neutral-600">
              {p.modalidad === 'firme'
                ? 'Suma la mercadería al stock del distribuidor y genera la factura en su cuenta corriente con vencimiento según su plazo de pago.'
                : 'Suma la mercadería al stock en consignación del distribuidor. No genera deuda hasta que la venda.'}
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
              {p.modalidad === 'firme' && <Campo label="N° de factura"><input name="nro_factura" defaultValue={p.nro_factura ?? ''} className="input" placeholder="A-0001-00001234" /></Campo>}
              <Enviar confirmar="¿Confirmás la entrega? No se puede deshacer (luego se corrige con una devolución).">Entregar pedido</Enviar>
            </form>
          </Card>
          <Card titulo="Estado">
            <form action={cambiarEstadoPedido} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={id} />
              {p.estado !== 'confirmado' && <button name="estado" value="confirmado" className="btn-sec">Confirmar</button>}
              <button name="estado" value="anulado" className="btn-peligro">Anular pedido</button>
            </form>
          </Card>
        </div>
      )}
      {!interno && p.estado === 'solicitado' && (
        <p className="mt-4 text-sm text-neutral-600">Recibimos tu pedido. Te avisamos cuando esté confirmado y despachado.</p>
      )}
    </>
  );
}
