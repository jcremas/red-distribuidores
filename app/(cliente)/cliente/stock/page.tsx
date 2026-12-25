import { sesionCliente } from '@/lib/auth';
import { productosTienda, type CartelCliente, type PrecioCliente } from '@/lib/portal';
import { Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { CartelStock } from '@/components/svi/cartel';
import { FotoProducto } from '@/components/tienda/foto-producto';
import { ControlProducto } from '@/components/tienda/carrito';

// Situación del stock del distribuidor del cliente (carteles_cliente(), 0056). Nunca cantidades.
const ORDEN = { disponible: 0, ultimas: 1, sin_stock: 2 };

export default async function StockDistribuidor() {
  const { supabase, cliente } = await sesionCliente();
  const [{ data: precios }, { data: carteles }] = await Promise.all([supabase.rpc('precios_cliente'), supabase.rpc('carteles_cliente')]);
  const filas = productosTienda(precios as PrecioCliente[] | null, carteles as CartelCliente[] | null)
    .filter((p) => p.situacion)
    .sort((a, b) => ORDEN[a.situacion!] - ORDEN[b.situacion!] || `${a.marca} ${a.nombre}`.localeCompare(`${b.marca} ${b.nombre}`, 'es'));
  return (
    <div className="font-svi">
      <Encabezado sobre="Comercial" titulo="Stock de tu distribuidor" bajada={`Lo que ${cliente.distribuidor} tiene para entregarte. Lo que está sin stock también lo podés pedir: te confirma cuándo lo tiene.`} />
      {!filas.length ? (
        <Vacio titulo="Todavía no hay datos de stock" texto={`${cliente.distribuidor} todavía no muestra su stock acá. Podés pedir igual desde la tienda: te confirma la entrega.`} />
      ) : (
        <ul className="card-soft divide-y divide-border">
          {filas.map((p) => (
            <li key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 p-4 sm:grid-cols-[auto_minmax(0,1fr)_14rem]">
              <FotoProducto p={p} className="h-16" />
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{p.marca}</p>
                <h2 className="text-[15px] font-semibold text-foreground">{p.nombre}</h2>
                {p.situacion === 'disponible' ? <Insignia tono="ok" punto>Disponible</Insignia> : <CartelStock situacion={p.situacion} />}
              </div>
              <div className="col-span-2 sm:col-span-1"><ControlProducto id={p.id} /></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
