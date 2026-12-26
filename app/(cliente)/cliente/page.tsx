import { sesionCliente } from '@/lib/auth';
import { productosTienda, type CartelCliente, type FichaCliente, type PrecioCliente } from '@/lib/portal';
import { ExportarCSV } from '@/components/client';
import { Aparecer } from '@/components/svi/pagina';
import { Catalogo, type SpCatalogo } from '@/components/tienda/catalogo';
import { FotoProducto } from '@/components/tienda/foto-producto';
import { VolverAPedir } from '@/components/tienda/confirmar';
import { AvisoFallaCarga } from '@/components/svi/aviso-falla-carga';

// Tienda del portal: catálogo con los precios de precios_cliente() (su lista o el sugerido mayorista).
// El carrito vive en el dispositivo; el pedido se confirma en /cliente/pedidos/nuevo con crearPedidoCliente.

export default async function Tienda({ searchParams }: { searchParams: Promise<SpCatalogo> }) {
  const sp = await searchParams;
  const { supabase, cliente, perfil } = await sesionCliente();
  const [{ data }, { data: ultimo }, { data: carteles }, { data: fichas }] = await Promise.all([
    supabase.rpc('precios_cliente'),
    supabase.from('pedidos_cliente').select('numero, pedido_cliente_items(producto_id, cantidad)').not('estado', 'in', '(cancelado,rechazado)').order('numero', { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc('carteles_cliente'),
    supabase.rpc('ficha_productos_cliente'),
  ]);
  const repetir = ((ultimo?.pedido_cliente_items ?? []) as { producto_id: string; cantidad: number }[]);
  const crudos = (data ?? []) as PrecioCliente[];
  const P = productosTienda(crudos, carteles as CartelCliente[] | null, fichas as FichaCliente[] | null);
  const conLista = crudos.some((p) => p.precio_lista != null);
  const vitrina = P.slice(0, 3);
  const etq = conLista ? 'Tu precio' : 'Mayorista';

  return (
    <div className="font-svi">
      <AvisoFallaCarga />
      <section className="relative mb-8 overflow-hidden rounded-2xl bg-sidebar dark:ring-1 dark:ring-border px-6 py-8 text-sidebar-foreground sm:px-10 sm:py-10">
        <div className="relative z-10 max-w-xl">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-gold">Hola, {perfil.nombre.split(' ')[0]}</p>
          <h1 className="mt-2 font-display text-4xl font-semibold leading-[1.05] sm:text-6xl">Hacé tu pedido en minutos</h1>
          <p className="mt-3 max-w-md text-sm text-sidebar-muted sm:text-base">
            Elegí los vinos, revisá y confirmá. La bodega se lo pasa a {cliente.distribuidor}, que te confirma el precio final y la entrega. Sin pago en línea.
          </p>
          {repetir.length > 0 && (
            <div className="mt-5">
              <VolverAPedir items={repetir} texto={`Repetir mi último pedido (#${ultimo!.numero})`}
                clase="inline-flex h-11 items-center gap-2 rounded-lg bg-gold px-4 text-sm font-semibold text-sidebar transition hover:bg-gold/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-foreground" />
            </div>
          )}
        </div>
        <div className="pointer-events-none absolute -bottom-6 right-6 hidden items-end gap-3 sm:flex lg:right-16" aria-hidden>
          {vitrina.map((p, i) => (
            <Aparecer key={p.id} orden={i + 1} className={i === 1 ? '-translate-y-3' : ''}>
              <div style={{ transform: `rotate(${(i - 1) * 5}deg)` }}><FotoProducto p={p} className={i === 1 ? 'h-64' : 'h-52'} /></div>
            </Aparecer>
          ))}
        </div>
      </section>

      <Catalogo ruta="/cliente" sp={sp} productos={P} etiquetaPrecio={etq}
        vacio={{ titulo: 'Todavía no hay vinos para vos', texto: `${cliente.distribuidor} todavía no tiene una lista de precios asignada. Consultale directamente.` }} />

      <div className="mt-8 flex flex-col items-start gap-2 border-t border-border pt-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>{conLista ? `«Tu precio» es el de la lista que ${cliente.distribuidor} tiene para tu comercio.` : `Precios sugeridos por la bodega para la red de ${cliente.distribuidor}.`} El precio final te lo confirma tu distribuidor en cada pedido.</p>
        <ExportarCSV nombre="catalogo" filas={crudos.map((p) => ({
          Marca: p.marca, Producto: p.nombre, SKU: p.sku, 'Unidades por caja': p.unidades_por_caja,
          [`${etq} por unidad`]: p.precio_lista ?? p.precio_sugerido_mayorista ?? '',
          [`${etq} por caja`]: (p.precio_lista ?? p.precio_sugerido_mayorista) == null ? '' : Number(p.precio_lista ?? p.precio_sugerido_mayorista) * p.unidades_por_caja,
          'Público por unidad': p.precio_sugerido_publico ?? '',
        }))} />
      </div>
    </div>
  );
}
