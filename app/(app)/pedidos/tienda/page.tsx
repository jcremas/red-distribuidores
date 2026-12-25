import Link from 'next/link';
import { ListOrdered, Warehouse } from 'lucide-react';
import { Aviso } from '@/components/ui';
import { Encabezado, Vacio } from '@/components/svi/pagina';
import { Chip, armarUrl } from '@/components/svi/lista';
import { BotonCarrito, CarritoProvider } from '@/components/tienda/carrito';
import { Catalogo, type SpCatalogo } from '@/components/tienda/catalogo';
import { claveCarritoRed, datosTienda } from './datos';

// Tienda del distribuidor: el mismo catálogo y carrito que el portal de clientes, con su lista de precios y el
// disponible del depósito de la bodega. El pedido se confirma en /pedidos/tienda/confirmar con enviarPedido.
type Sp = SpCatalogo & { dep?: string; ok?: string; error?: string };

export default async function TiendaDistribuidor({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const d = await datosTienda(sp.dep);
  const depQ = d.dep ? `?dep=${d.dep.id}` : '';
  const url = armarUrl('/pedidos/tienda', { marca: sp.marca, q: sp.q, orden: sp.orden, color: sp.color, vista: sp.vista });
  return (
    <CarritoProvider clave={claveCarritoRed(d.distribuidorId)} productos={d.productos}
      rutas={{ catalogo: `/pedidos/tienda${depQ}`, confirmar: `/pedidos/tienda/confirmar${depQ}`, nota: 'Precios de tu lista; las campañas vigentes se aplican solas al enviar.' }}>
      <div className="font-svi">
        <Encabezado sobre={d.distribuidor} titulo="Hacer un pedido" bajada="Elegí los vinos por caja, revisá y confirmá. Lo que no tenga stock se pide con fecha y la bodega te responde."
          acciones={<>
            <Link href="/pedidos" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-accent"><ListOrdered className="h-4 w-4" aria-hidden /> Mis pedidos</Link>
            <BotonCarrito />
          </>} />
        <Aviso sp={sp} />
        {d.deps.length > 1 && (
          <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Depósito">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Warehouse className="h-4 w-4" aria-hidden /> Sale de</span>
            {d.deps.map((x) => <Chip key={x.id} href={url({ dep: x.id })} activo={d.dep?.id === x.id}>{x.nombre}</Chip>)}
          </div>
        )}
        {!!d.campanas.length && (
          <p className="mb-4 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-foreground">
            <b>Campañas vigentes:</b> {d.campanas.map((c) => `${c.nombre}${c.descripcion ? ` (${c.descripcion})` : ''}`).join(' · ')}
          </p>
        )}
        {!d.productos.length ? (
          <Vacio titulo="Todavía no tenés lista de precios" texto="Pedile a la bodega que te asigne una lista para poder pedir desde la tienda." />
        ) : (
          <Catalogo ruta="/pedidos/tienda" sp={sp} productos={d.productos} etiquetaPrecio="Tu precio" extra={{ dep: sp.dep }}
            vacio={{ titulo: 'Todavía no tenés lista de precios', texto: 'Pedile a la bodega que te asigne una.' }} />
        )}
        <p className="mt-8 border-t border-border pt-5 text-xs text-muted-foreground">
          ¿Necesitás botellas sueltas o pedir sin depósito? Usá la <Link className="font-medium text-primary hover:underline" href="/pedidos?nuevo=1">carga rápida</Link>.
        </p>
      </div>
    </CarritoProvider>
  );
}
