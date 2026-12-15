import { notFound } from 'next/navigation';
import { sesionCliente } from '@/lib/auth';
import { fecha, numero, pesos } from '@/lib/format';
import { precioItem, totalPedido, type PedidoCliente } from '@/lib/portal';
import { Aviso, Card, PageHeader, Tabla } from '@/components/ui';
import { Enviar } from '@/components/client';
import { Seguimiento } from '@/components/pedidos-cliente';
import { cancelarPedidoCliente } from '@/app/(app)/acciones';

export default async function PedidoDelCliente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, cliente } = await sesionCliente();
  const { data } = await supabase.from('pedidos_cliente').select('*, pedido_cliente_items(*)').eq('id', id).maybeSingle();
  if (!data) notFound();
  const p = data as PedidoCliente;
  const items = [...(p.pedido_cliente_items ?? [])].sort((a, b) => a.producto.localeCompare(b.producto));
  const t = totalPedido(items);
  const confirmado = !!p.confirmado_en;

  return (
    <>
      <PageHeader titulo={`Pedido #${p.numero}`} sub={`A ${cliente.distribuidor}${p.fecha_deseada ? ` · para el ${fecha(p.fecha_deseada)}` : ''}`} />
      <Aviso sp={sp} />
      <Seguimiento p={p} paraCliente />
      {p.nota_bodega && <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900"><b>Nota de la bodega:</b> {p.nota_bodega}</div>}
      <Card titulo="Productos" className="mt-6">
        <Tabla>
          <thead><tr><th>Producto</th><th className="num">Cantidad</th><th className="num">{confirmado ? 'Precio' : 'Precio estimado'}</th><th className="num">Subtotal</th></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td>{i.producto}</td>
                <td className="num">{numero(i.cantidad)}</td>
                <td className="num">{precioItem(i) ? pesos(precioItem(i)) : '—'}</td>
                <td className="num">{precioItem(i) ? pesos(i.cantidad * precioItem(i)) : '—'}</td>
              </tr>
            ))}
            <tr className="font-medium"><td>Total</td><td className="num">{numero(t.unidades)}</td><td></td><td className="num">{pesos(t.importe)}</td></tr>
          </tbody>
        </Tabla>
        {p.observaciones && <p className="mt-3 text-sm text-neutral-600"><b>Tus observaciones:</b> {p.observaciones}</p>}
        {!confirmado && <p className="mt-2 text-xs text-neutral-500">El precio final te lo confirma tu distribuidor.</p>}
      </Card>
      {p.estado === 'enviado' && (
        <form action={cancelarPedidoCliente} className="mt-4">
          <input type="hidden" name="id" value={p.id} />
          <Enviar variante="peligro" confirmar="¿Cancelar este pedido?">Cancelar pedido</Enviar>
        </form>
      )}
    </>
  );
}
