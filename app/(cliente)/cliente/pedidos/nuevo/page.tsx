import { sesionCliente } from '@/lib/auth';
import { hoy } from '@/lib/format';
import type { PrecioCliente } from '@/lib/portal';
import { Aviso, Campo, Card, PageHeader, Vacio } from '@/components/ui';
import { Enviar, ItemsEditor } from '@/components/client';
import { crearPedidoCliente } from '@/app/(app)/acciones';

export default async function NuevoPedidoCliente({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, cliente } = await sesionCliente();
  const { data } = await supabase.rpc('precios_cliente');
  const P = (data ?? []) as PrecioCliente[];

  return (
    <>
      <PageHeader titulo="Hacer pedido" sub={`La bodega lo revisa y se lo pasa a ${cliente.distribuidor}, que te lo confirma y te lo entrega.`} />
      <Aviso sp={sp} />
      {P.length ? (
        <Card className="max-w-4xl">
          <form action={crearPedidoCliente} className="space-y-4">
            <ItemsEditor productos={P.map((p) => ({ id: p.producto_id, nombre: p.nombre, sku: `${p.formato_ml} ml · caja x ${p.unidades_por_caja}`, precio: p.precio_lista ?? p.precio_sugerido_mayorista }))} />
            <p className="text-xs text-neutral-500">
              Cantidades en unidades (botellas). {P.some((p) => p.precio_lista != null) ? 'El importe es estimado con los precios de tu lista' : 'El importe es estimado con el precio sugerido mayorista'}: el precio final te lo confirma tu distribuidor.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo label="Para cuándo lo necesitás"><input type="date" name="fecha_deseada" min={hoy()} className="input w-full" /></Campo>
              <Campo label="Observaciones" className="sm:col-span-2"><input name="observaciones" className="input w-full" placeholder="Horario de entrega, forma de pago, etc." /></Campo>
            </div>
            <Enviar>Enviar pedido</Enviar>
          </form>
        </Card>
      ) : (
        <Card><Vacio>Tu distribuidor todavía no tiene una lista de precios asignada. Consultale directamente.</Vacio></Card>
      )}
    </>
  );
}
