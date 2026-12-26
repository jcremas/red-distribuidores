import { redirect } from 'next/navigation';
import { hoy } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Encabezado } from '@/components/svi/pagina';
import { CarritoProvider } from '@/components/tienda/carrito';
import { FormConfirmarRed } from '@/components/tienda/confirmar-red';
import { enviarPedido } from '../../../acciones';
import { claveCarritoRed, datosTienda } from '../datos';

// «Revisá y confirmá» del distribuidor. Si enviar_pedido() rechaza algo, la acción vuelve acá (campo `volver`)
// y el carrito sigue en el dispositivo; si sale bien, va al pedido creado, que vacía el carrito.
export default async function ConfirmarPedidoRed({ searchParams }: { searchParams: Promise<{ dep?: string; d?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const d = await datosTienda(sp.dep, sp.d);
  if (!d.distribuidorId) redirect('/pedidos/tienda');
  const depQ = `?${new URLSearchParams({ ...(d.interno ? { d: d.distribuidorId } : {}), ...(d.dep ? { dep: d.dep.id } : {}) })}`;
  return (
    <CarritoProvider clave={claveCarritoRed(d.distribuidorId)} productos={d.productos} enCuenta={!d.interno}
      rutas={{ catalogo: `/pedidos/tienda${depQ}`, confirmar: `/pedidos/tienda/confirmar${depQ}`, nota: '' }}>
      <div className="font-svi pb-24 lg:pb-0">
        <Encabezado sobre={d.interno ? `Pedido para ${d.distribuidor}` : 'Último paso'} titulo="Revisá y confirmá" bajada="Al confirmar, la bodega recibe tu pedido. Lo que esté en stock queda reservado para vos." />
        <Aviso sp={sp} />
        <FormConfirmarRed accion={enviarPedido} hoy={hoy()} distribuidorId={d.distribuidorId} deposito={d.dep} volver={`/pedidos/tienda/confirmar${depQ}`} huboError={!!sp.error} />
      </div>
    </CarritoProvider>
  );
}
