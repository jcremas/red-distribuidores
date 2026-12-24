import { sesionCliente } from '@/lib/auth';
import { hoy } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Encabezado } from '@/components/svi/pagina';
import { FormConfirmar } from '@/components/tienda/confirmar';
import { crearPedidoCliente } from '@/app/(app)/acciones';

// «Revisá y confirmá»: el carrito de la tienda se envía con la misma acción y función de siempre (crear_pedido_cliente),
// que fija el precio de referencia con la lista del cliente. Si falla, la acción vuelve acá y el carrito sigue en el dispositivo.
export default async function ConfirmarPedido({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { cliente } = await sesionCliente();
  return (
    <div className="font-svi pb-24 lg:pb-0">
      <Encabezado sobre="Último paso" titulo="Revisá y confirmá" bajada={`Al confirmar, la bodega recibe tu pedido y se lo pasa a ${cliente.distribuidor}. No se paga en línea.`} />
      <Aviso sp={sp} />
      <FormConfirmar accion={crearPedidoCliente} hoy={hoy()} distribuidor={cliente.distribuidor} huboError={!!sp.error} />
    </div>
  );
}
