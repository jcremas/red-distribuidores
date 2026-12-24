import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { sesionCliente } from '@/lib/auth';
import { et, fecha, numero, pesos } from '@/lib/format';
import { precioItem, totalPedido, type PedidoCliente } from '@/lib/portal';
import { seguimientoCliente, siguientePaso } from '@/lib/seguimiento';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { Encabezado } from '@/components/svi/pagina';
import { RecorridoPedido } from '@/components/svi/seguimiento';
import { VaciarSiConfirmado, VolverAPedir } from '@/components/tienda/confirmar';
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
  const { data: env } = p.directo ? await supabase.rpc('envios_seguimiento', { p_pedidos_cliente: [p.id] }) : { data: [] };
  const envios = (env ?? []) as { envio_id: string; numero: number; transportista: string; estado: string; fecha: string; remito: string | null; seguimiento: string | null }[];
  const s = seguimientoCliente(p, p.derivado_en ? (p.directo ? 'Descomunal' : cliente.distribuidor) : null);
  const sigue = siguientePaso(s, p.directo ? 'Descomunal' : cliente.distribuidor);

  return (
    <div className="font-svi space-y-6">
      {sp.ok && <VaciarSiConfirmado />}
      <Link href="/cliente/pedidos" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" aria-hidden /> Mis pedidos</Link>
      <Encabezado sobre="Pedido" titulo={`Pedido #${p.numero}`} bajada={`A ${p.directo ? 'Descomunal (venta directa)' : cliente.distribuidor}${p.fecha_deseada ? ` · para el ${fecha(p.fecha_deseada)}` : ''}`}
        acciones={items.length ? <VolverAPedir items={items.map((x) => ({ producto_id: x.producto_id, cantidad: x.cantidad }))} /> : undefined} />
      <Aviso sp={sp} />
      <section className="card-soft space-y-3 p-5">
        <RecorridoPedido s={s} />
        {sigue && <p className="text-sm text-foreground"><span className="font-medium">Qué sigue:</span> {sigue}</p>}
      </section>
      {!!envios.length && (
        <section className="card-soft space-y-2 p-5">
          <h2 className="text-[15px] font-semibold text-foreground">Envío</h2>
          {envios.map((e) => (
            <p key={e.envio_id} className="text-sm text-foreground">
              {e.transportista} · {fecha(e.fecha)} · <b>{et(e.estado)}</b>
              {e.remito && <> · Remito {e.remito}</>}{e.seguimiento && <> · N° de seguimiento <b>{e.seguimiento}</b></>}
            </p>
          ))}
        </section>
      )}
      {p.nota_bodega && <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm text-foreground"><b>Nota de la bodega:</b> {p.nota_bodega}</p>}
      <section className="card-soft">
        <header className="border-b border-border px-5 py-4"><h2 className="text-[15px] font-semibold text-foreground">Productos</h2></header>
        <ul className="divide-y divide-border px-5">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3 text-sm">
              <span className="min-w-0 flex-1 text-foreground">{i.producto}</span>
              <span className="tabular-nums text-muted-foreground">{numero(i.cantidad)} × {precioItem(i) ? pesos(precioItem(i)) : '—'}</span>
              <span className="w-28 text-right font-medium tabular-nums text-foreground">{precioItem(i) ? pesos(i.cantidad * precioItem(i)) : '—'}</span>
            </li>
          ))}
        </ul>
        <footer className="flex items-end justify-between gap-3 border-t border-border px-5 py-4">
          <span className="text-sm text-muted-foreground">{confirmado ? 'Total' : 'Total de referencia'} · {numero(t.unidades)} botellas</span>
          <span className="font-display text-2xl font-semibold tabular-nums text-foreground">{pesos(t.importe)}</span>
        </footer>
      </section>
      {p.observaciones && <p className="text-sm text-muted-foreground"><b className="text-foreground">Tus observaciones:</b> {p.observaciones}</p>}
      {!confirmado && <p className="text-xs text-muted-foreground">El precio final te lo confirma {p.directo ? 'la bodega' : 'tu distribuidor'}.</p>}
      {p.directo && confirmado && <p className="text-xs text-muted-foreground">Es una compra directa a Descomunal: la factura y tu saldo están en <Link className="link" href="/cliente/mi-cuenta">Mi cuenta</Link>.</p>}
      {p.estado === 'enviado' && (
        <form action={cancelarPedidoCliente}>
          <input type="hidden" name="id" value={p.id} />
          <Enviar variante="peligro" confirmar="¿Cancelar este pedido?">Cancelar pedido</Enviar>
        </form>
      )}
    </div>
  );
}
