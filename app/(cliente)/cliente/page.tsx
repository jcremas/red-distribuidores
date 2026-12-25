import Link from 'next/link';
import { Search } from 'lucide-react';
import { sesionCliente } from '@/lib/auth';
import { pesos } from '@/lib/format';
import { productosTienda, type CartelCliente, type PrecioCliente } from '@/lib/portal';
import { ExportarCSV } from '@/components/client';
import { Aparecer, Vacio } from '@/components/svi/pagina';
import { Chip, armarUrl } from '@/components/svi/lista';
import { CartelArriba, CartelStock } from '@/components/svi/cartel';
import { FotoProducto } from '@/components/tienda/foto-producto';
import { ControlProducto } from '@/components/tienda/carrito';
import { VolverAPedir } from '@/components/tienda/confirmar';

// Tienda del portal: catálogo con los precios de precios_cliente() (su lista o el sugerido mayorista).
// El carrito vive en el dispositivo; el pedido se confirma en /cliente/pedidos/nuevo con crearPedidoCliente.
type Sp = { marca?: string; q?: string; orden?: string; color?: string };
const COLORES = ['tinto', 'blanco', 'rosado', 'naranjo'];
const ORDENES = [{ id: 'marca', texto: 'Por marca' }, { id: 'menor', texto: 'Menor precio' }, { id: 'mayor', texto: 'Mayor precio' }];
const sinAcentos = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default async function Tienda({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, cliente, perfil } = await sesionCliente();
  const [{ data }, { data: ultimo }, { data: carteles }] = await Promise.all([
    supabase.rpc('precios_cliente'),
    supabase.from('pedidos_cliente').select('numero, pedido_cliente_items(producto_id, cantidad)').not('estado', 'in', '(cancelado,rechazado)').order('numero', { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc('carteles_cliente'),
  ]);
  const repetir = ((ultimo?.pedido_cliente_items ?? []) as { producto_id: string; cantidad: number }[]);
  const crudos = (data ?? []) as PrecioCliente[];
  const P = productosTienda(crudos, carteles as CartelCliente[] | null);
  const conLista = crudos.some((p) => p.precio_lista != null);
  const marcas = [...new Set(P.map((p) => p.marca))];
  const orden = ORDENES.some((o) => o.id === sp.orden) ? sp.orden! : 'marca';
  const texto = sinAcentos((sp.q ?? '').trim());
  const filas = P
    .filter((p) => !sp.marca || p.marca === sp.marca)
    .filter((p) => !sp.color || p.color === sp.color)
    .filter((p) => !texto || sinAcentos(`${p.marca} ${p.nombre} ${p.varietal ?? ''} ${p.linea ?? ''} ${p.sku}`).includes(texto))
    .sort((a, b) => {
      if (orden === 'menor' || orden === 'mayor') {
        const x = a.precio ?? Infinity, y = b.precio ?? Infinity;
        return orden === 'menor' ? x - y : (y === Infinity ? -1 : x === Infinity ? 1 : y - x);
      }
      return `${a.marca} ${a.nombre}`.localeCompare(`${b.marca} ${b.nombre}`, 'es');
    });
  const url = armarUrl('/cliente', { marca: sp.marca, q: sp.q, orden: sp.orden, color: sp.color });
  const colores = COLORES.filter((c) => P.some((p) => p.color === c));
  const conFiltros = !!(sp.marca || sp.q || sp.color);
  const vitrina = P.slice(0, 3);
  const etq = conLista ? 'Tu precio' : 'Mayorista';

  return (
    <div className="font-svi">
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

      <div className="mb-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Marca">
          <Chip href={url({ marca: undefined })} activo={false}>Todas las marcas</Chip>
          {marcas.map((m) => <Chip key={m} href={url({ marca: sp.marca === m ? undefined : m })} activo={sp.marca === m}>{m}</Chip>)}
          {colores.length > 1 && <span className="mx-1 h-5 w-px bg-border" aria-hidden />}
          {colores.length > 1 && colores.map((c) => (
            <Chip key={c} href={url({ color: sp.color === c ? undefined : c })} activo={sp.color === c}>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full ring-1 ring-border" style={{ background: `oklch(var(--wine-${c}))` }} aria-hidden />{c[0].toUpperCase() + c.slice(1)}</span>
            </Chip>
          ))}
        </div>
        <form action="/cliente" className="flex min-w-0 gap-2" role="search">
          {sp.marca && <input type="hidden" name="marca" value={sp.marca} />}
          {sp.orden && <input type="hidden" name="orden" value={sp.orden} />}
          {sp.color && <input type="hidden" name="color" value={sp.color} />}
          <label className="relative min-w-0 flex-1 lg:w-64">
            <span className="sr-only">Buscar vino o varietal</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input type="search" name="q" defaultValue={sp.q ?? ''} placeholder="Buscar vino o varietal"
              className="h-11 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-[15px] text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" />
          </label>
          <button className="h-11 rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-accent">Buscar</button>
        </form>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p aria-live="polite">
          {filas.length} {filas.length === 1 ? 'vino' : 'vinos'}
          {conFiltros && <> · <Link href={url({ marca: undefined, q: undefined, color: undefined })} scroll={false} className="font-medium text-primary hover:underline">Quitar filtros</Link></>}
        </p>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Ordenar">
          <span className="text-xs">Ordenar:</span>
          {ORDENES.map((o) => (
            <Link key={o.id} href={url({ orden: o.id === 'marca' ? undefined : o.id })} scroll={false} aria-current={orden === o.id ? 'true' : undefined}
              className={`inline-flex min-h-[36px] items-center rounded-md px-2 text-xs ${orden === o.id ? 'bg-accent font-semibold text-foreground' : 'hover:text-foreground'}`}>{o.texto}</Link>
          ))}
        </div>
      </div>

      {!P.length ? (
        <Vacio titulo="Todavía no hay vinos para vos" texto={`${cliente.distribuidor} todavía no tiene una lista de precios asignada. Consultale directamente.`} />
      ) : filas.length === 0 ? (
        <Vacio titulo="No encontramos ese vino" texto="Probá con otra marca o quitá los filtros." />
      ) : (
        <ul className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {filas.map((p, i) => (
            <li key={p.id}>
              <Aparecer orden={i} className="h-full">
                <article className="card-soft group flex h-full flex-col overflow-hidden">
                  <div className="relative grid h-48 place-items-center bg-gradient-to-b from-muted to-card sm:h-56">
                    <CartelArriba>{p.cartel}</CartelArriba>
                    <FotoProducto p={p} className="h-40 transition-transform duration-300 ease-out group-hover:-translate-y-1 motion-reduce:transition-none sm:h-48" />
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5 p-4">
                    <p className="flex items-center gap-1.5 truncate text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{p.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `oklch(var(--wine-${p.color}))` }} role="img" aria-label={`Vino ${p.color}`} />}{p.marca}{p.linea ? ` · ${p.linea}` : ''}</p>
                    <h2 className="font-display text-xl font-semibold leading-tight text-foreground sm:text-2xl">{p.nombre}</h2>
                    <p className="text-xs text-muted-foreground">{p.varietal ? `${p.varietal} · ` : ''}{p.formato_ml} ml</p>
                    {p.descripcion && <p className="line-clamp-3 text-sm text-foreground/80">{p.descripcion}</p>}
                    <div className="mt-auto pt-2">
                      {p.precio == null ? (
                        <p className="text-sm font-medium text-muted-foreground">Precio a consultar</p>
                      ) : (
                        <>
                          <p className="text-lg font-semibold tabular-nums leading-tight text-foreground">{pesos(p.precio)} <span className="text-xs font-normal text-muted-foreground">la botella</span></p>
                          <p className="text-xs text-muted-foreground">{etq}{p.por_caja > 1 ? ` · caja x ${p.por_caja}: ${pesos(p.precio * p.por_caja)}` : ''}</p>
                        </>
                      )}
                      {p.publico != null && <p className="text-xs text-muted-foreground">Público sugerido: {pesos(p.publico)}</p>}
                      {p.es_promo && <p className="mt-1 text-xs text-muted-foreground">Promoción: se aplica cuando tu distribuidor confirma. <Link href="/cliente/promociones" className="font-medium text-primary hover:underline">Ver condiciones</Link></p>}
                      {p.situacion && <div className="mt-2 min-h-[22px]"><CartelStock situacion={p.situacion} /></div>}
                    </div>
                    <div className="pt-2"><ControlProducto id={p.id} /></div>
                  </div>
                </article>
              </Aparecer>
            </li>
          ))}
        </ul>
      )}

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
