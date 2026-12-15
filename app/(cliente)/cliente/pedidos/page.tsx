import Link from 'next/link';
import { sesionCliente } from '@/lib/auth';
import { et, fecha, numero, pesos } from '@/lib/format';
import { fechaHora, totalPedido, type PedidoCliente } from '@/lib/portal';
import { Aviso, Badge, BotonLink, Card, PageHeader, Tabla, Vacio } from '@/components/ui';

export default async function MisPedidos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, cliente } = await sesionCliente();
  const { data } = await supabase.from('pedidos_cliente').select('*, pedido_cliente_items(*)').order('numero', { ascending: false }).limit(200);
  const P = (data ?? []) as PedidoCliente[];

  return (
    <>
      <PageHeader titulo="Mis pedidos" sub={`Los pedidos que hiciste desde el portal a ${cliente.distribuidor}`} acciones={<BotonLink href="/cliente/pedidos/nuevo">Hacer pedido</BotonLink>} />
      <Aviso sp={sp} />
      <Card>
        <Tabla>
          <thead><tr><th>Pedido</th><th>Enviado</th><th>Para el</th><th>Estado</th><th className="num">Unidades</th><th className="num">Importe</th></tr></thead>
          <tbody>
            {P.map((p) => {
              const t = totalPedido(p.pedido_cliente_items);
              return (
                <tr key={p.id}>
                  <td><Link className="link" href={`/cliente/pedidos/${p.id}`}>#{p.numero}</Link></td>
                  <td>{fechaHora(p.enviado_en)}</td>
                  <td>{p.fecha_deseada ? fecha(p.fecha_deseada) : '—'}</td>
                  <td><Badge estado={p.estado}>{et(p.estado)}</Badge></td>
                  <td className="num">{numero(t.unidades)}</td>
                  <td className="num">{pesos(t.importe)}{!p.confirmado_en && <div className="text-xs text-neutral-400">estimado</div>}</td>
                </tr>
              );
            })}
          </tbody>
        </Tabla>
        {!P.length && <Vacio>Todavía no hiciste pedidos.</Vacio>}
      </Card>
    </>
  );
}
