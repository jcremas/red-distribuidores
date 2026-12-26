import Link from 'next/link';
import { ListOrdered, Warehouse } from 'lucide-react';
import { Aviso } from '@/components/ui';
import { Encabezado, Vacio } from '@/components/svi/pagina';
import { Chip, armarUrl } from '@/components/svi/lista';
import { BotonCarrito, CarritoProvider } from '@/components/tienda/carrito';
import { Catalogo, type SpCatalogo } from '@/components/tienda/catalogo';
import { RepetirAlAbrir } from '@/components/tienda/confirmar';
import { claveCarritoRed, datosTienda } from './datos';

// Tienda del distribuidor: el mismo catálogo y carrito que el portal de clientes, con su lista de precios y el
// disponible del depósito de la bodega. El pedido se confirma en /pedidos/tienda/confirmar con enviarPedido.
type Sp = SpCatalogo & { dep?: string; d?: string; ok?: string; error?: string; repetir?: string };

export default async function TiendaDistribuidor({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const d = await datosTienda(sp.dep, sp.d);
  if (!d.distribuidorId) return <ElegirDistribuidor ds={d.distribuidores} />;
  const depQ = `?${new URLSearchParams({ ...(d.interno ? { d: d.distribuidorId } : {}), ...(d.dep ? { dep: d.dep.id } : {}) })}`;
  // «Volver a pedir»: lo pedido (pagadas + sin cargo, como se pidió) de un pedido de este distribuidor; RLS decide si se ve.
  const repetir = sp.repetir && /^[0-9a-f-]{36}$/i.test(sp.repetir)
    ? (await d.supabase.from('pedidos').select('numero, pedido_items(producto_id,cantidad,bonificadas)').eq('id', sp.repetir).eq('distribuidor_id', d.distribuidorId).maybeSingle()).data
    : null;
  const aRepetir = ((repetir?.pedido_items ?? []) as { producto_id: string; cantidad: number; bonificadas: number | null }[])
    .map((i) => ({ producto_id: i.producto_id, cantidad: i.cantidad + (i.bonificadas ?? 0) }));
  const url = armarUrl('/pedidos/tienda', { d: d.interno ? d.distribuidorId : undefined, marca: sp.marca, q: sp.q, orden: sp.orden, color: sp.color, vista: sp.vista });
  return (
    <CarritoProvider clave={claveCarritoRed(d.distribuidorId)} productos={d.productos} enCuenta={!d.interno}
      rutas={{ catalogo: `/pedidos/tienda${depQ}`, confirmar: `/pedidos/tienda/confirmar${depQ}`, nota: 'Precios de tu lista; las campañas vigentes se aplican solas al enviar.' }}>
      <div className="font-svi">
        <Encabezado sobre={d.interno ? `Pedido para ${d.distribuidor}` : d.distribuidor} titulo="Hacer un pedido"
          bajada={d.interno ? <>Con la lista de precios de {d.distribuidor}. <Link className="font-medium text-primary hover:underline" href="/pedidos/tienda">Cambiar de distribuidor</Link></> : 'Elegí los vinos por caja, revisá y confirmá. Lo que no tenga stock se pide con fecha y la bodega te responde.'}
          acciones={<>
            <Link href="/pedidos-todos" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-accent"><ListOrdered className="h-4 w-4" aria-hidden /> {d.interno ? 'Pedidos' : 'Mis pedidos'}</Link>
            <BotonCarrito />
          </>} />
        <Aviso sp={sp} />
        <RepetirAlAbrir items={aRepetir} numero={repetir?.numero} />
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
          <Vacio titulo={d.interno ? 'Sin lista de precios' : 'Todavía no tenés lista de precios'} texto={d.interno ? `${d.distribuidor} no tiene una lista de precios asignada. Asignásela en su ficha para cargarle pedidos.` : 'Pedile a la bodega que te asigne una lista para poder pedir desde la tienda.'} />
        ) : (
          <Catalogo ruta="/pedidos/tienda" sp={sp} productos={d.productos} etiquetaPrecio={d.interno ? 'Precio de su lista' : 'Tu precio'} extra={{ d: d.interno ? d.distribuidorId : undefined, dep: sp.dep }}
            vacio={{ titulo: 'Todavía no tenés lista de precios', texto: 'Pedile a la bodega que te asigne una.' }} />
        )}
        <p className="mt-8 border-t border-border pt-5 text-xs text-muted-foreground">
          ¿Necesitás botellas sueltas o pedir sin depósito? Usá la <Link className="font-medium text-primary hover:underline" href={`/pedidos?nuevo=1${d.interno ? `&d=${d.distribuidorId}` : ''}`}>carga rápida</Link>.
        </p>
      </div>
    </CarritoProvider>
  );
}

/** Paso previo para un interno: para quién es el pedido. */
function ElegirDistribuidor({ ds }: { ds: { id: string; nombre: string; directo: boolean; conLista: boolean }[] }) {
  return (
    <div className="font-svi">
      <Encabezado sobre="Pedidos" titulo="Hacer un pedido" bajada="Elegí para quién es. Vas a ver su lista de precios y el stock de la bodega, igual que en su tienda." />
      {!ds.length ? <Vacio titulo="No hay distribuidores activos" /> : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ds.map((x) => (
            <li key={x.id}>
              <Link href={`/pedidos/tienda?d=${x.id}`} className="card-soft flex h-full flex-col gap-1 p-4 transition hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="font-medium text-foreground">{x.nombre}</span>
                <span className="text-xs text-muted-foreground">{x.directo ? 'Revendedor directo' : 'Distribuidor'}{x.conLista ? '' : ' · sin lista de precios'}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-xs text-muted-foreground">¿Consignación o botellas sueltas? Usá la <Link className="font-medium text-primary hover:underline" href="/pedidos?nuevo=1">carga rápida</Link>.</p>
    </div>
  );
}
