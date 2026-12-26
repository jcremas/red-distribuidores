import Link from 'next/link';
import { LayoutGrid, List, Search, Star } from 'lucide-react';
import { pesos } from '@/lib/format';
import { Aparecer, Vacio } from '@/components/svi/pagina';
import { FichaLateral } from '@/components/svi/ficha-lateral';
import { Chip, armarUrl } from '@/components/svi/lista';
import { CartelArriba, CartelStock } from '@/components/svi/cartel';
import { Insignia } from '@/components/svi/insignias';
import { FotoProducto } from './foto-producto';
import { ControlProducto, type ProductoTienda } from './carrito';

// Catálogo de la tienda, compartido por el portal de clientes (/cliente) y la tienda del distribuidor (/pedidos/tienda):
// filtros por marca y color, búsqueda, orden y vista en tarjetas o en lista (vista=lista). Solo presentación:
// los precios y el stock llegan ya resueltos por la base.
// `ver` abre la ficha del producto al costado, sin perder los filtros.
export type SpCatalogo = { marca?: string; q?: string; orden?: string; color?: string; vista?: string; ver?: string; estado?: string };
const COLORES = ['tinto', 'blanco', 'rosado', 'naranjo'];
const ORDENES = [{ id: 'marca', texto: 'Por marca' }, { id: 'menor', texto: 'Menor precio' }, { id: 'mayor', texto: 'Mayor precio' }];
const sinAcentos = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** «Nuevo» y «Destacado» (0063) arriba a la derecha de la foto; el cartel de promoción queda a la izquierda. */
function Marcas({ p }: { p: ProductoTienda }) {
  if (!p.nuevo && !p.destacado) return null;
  return (
    <span className="pointer-events-none absolute right-3 top-3 z-[1] flex flex-col items-end gap-1">
      {p.nuevo && <span className="rounded-full bg-card shadow-soft"><Insignia tono="vino">Nuevo</Insignia></span>}
      {p.destacado && <span className="rounded-full bg-card shadow-soft"><Insignia tono="info"><Star className="h-3 w-3" aria-hidden /> Destacado</Insignia></span>}
    </span>
  );
}

const graduacion = (g: number) => `${g.toLocaleString('es-AR', { maximumFractionDigits: 1 })} % vol.`;

function Disponible({ p }: { p: ProductoTienda }) {
  if (p.disponible === undefined) return null;
  const d = Number(p.disponible ?? 0);
  return d > 0
    ? <p className="text-xs text-success">Disponible: {d} {d === 1 ? 'botella' : 'botellas'}</p>
    : <p className="text-xs text-warning-foreground">Sin stock: se pide con fecha y la bodega te responde</p>;
}

export function Catalogo({ ruta, sp, productos, etiquetaPrecio, extra = {}, vacio }: {
  ruta: string; sp: SpCatalogo; productos: ProductoTienda[]; etiquetaPrecio: string;
  /** Parámetros propios de la página que se conservan al filtrar (p. ej. el depósito). */
  extra?: Record<string, string | undefined>;
  vacio: { titulo: string; texto: string };
}) {
  const P = productos;
  const marcas = [...new Set(P.map((p) => p.marca))];
  const orden = ORDENES.some((o) => o.id === sp.orden) ? sp.orden! : 'marca';
  const lista = sp.vista === 'lista';
  const texto = sinAcentos((sp.q ?? '').trim());
  const hayDestacados = P.some((p) => p.destacado);
  const soloDestacados = sp.estado === 'destacados' && hayDestacados;
  const filas = P
    .filter((p) => !soloDestacados || p.destacado)
    .filter((p) => !sp.marca || p.marca === sp.marca)
    .filter((p) => !sp.color || p.color === sp.color)
    .filter((p) => !texto || sinAcentos(`${p.marca} ${p.nombre} ${p.varietal ?? ''} ${p.linea ?? ''} ${p.sku}`).includes(texto))
    .sort((a, b) => {
      if (orden === 'menor' || orden === 'mayor') {
        const x = a.precio ?? Infinity, y = b.precio ?? Infinity;
        return orden === 'menor' ? x - y : (y === Infinity ? -1 : x === Infinity ? 1 : y - x);
      }
      // por marca, los destacados primero
      if (!!a.destacado !== !!b.destacado) return a.destacado ? -1 : 1;
      return `${a.marca} ${a.nombre}`.localeCompare(`${b.marca} ${b.nombre}`, 'es');
    });
  const url = armarUrl(ruta, { ...extra, marca: sp.marca, q: sp.q, orden: sp.orden, color: sp.color, vista: sp.vista, estado: soloDestacados ? 'destacados' : undefined });
  const colores = COLORES.filter((c) => P.some((p) => p.color === c));
  const conFiltros = !!(sp.marca || sp.q || sp.color || soloDestacados);
  const vistaBtn = (activo: boolean) => `inline-flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activo ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`;
  const precio = (p: ProductoTienda) => p.precio == null
    ? <p className="text-sm font-medium text-muted-foreground">Precio a consultar</p>
    : <>
      <p className="text-lg font-semibold tabular-nums leading-tight text-foreground">{pesos(p.precio)} <span className="text-xs font-normal text-muted-foreground">la botella</span></p>
      <p className="text-xs text-muted-foreground">{etiquetaPrecio}{p.por_caja > 1 ? ` · caja x ${p.por_caja}: ${pesos(p.precio * p.por_caja)}` : ''}</p>
    </>;
  const punto = (p: ProductoTienda) => p.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `oklch(var(--wine-${p.color}))` }} role="img" aria-label={`Vino ${p.color}`} />;

  const abrir = (p: ProductoTienda) => url({ ver: p.id });
  const ficha = sp.ver ? P.find((p) => p.id === sp.ver) : undefined;

  return (
    <>
      {ficha && (
        <FichaLateral cerrar={url({})} titulo={`${ficha.marca} ${ficha.nombre}`}>
          <div className="grid gap-6 sm:grid-cols-[220px_minmax(0,1fr)]">
            <div className="relative grid h-72 place-items-center rounded-2xl bg-gradient-to-b from-muted to-card sm:h-96">
              <CartelArriba>{ficha.cartel}</CartelArriba>
              <Marcas p={ficha} />
              <FotoProducto p={ficha} className="h-64 sm:h-80" />
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{punto(ficha)}{ficha.marca}{ficha.linea ? ` · ${ficha.linea}` : ''}</p>
              <h2 className="font-display text-3xl font-semibold leading-tight text-foreground">{ficha.nombre}</h2>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                {ficha.varietal && <><dt className="text-muted-foreground">Varietal</dt><dd className="text-foreground">{ficha.varietal}</dd></>}
                {ficha.color && <><dt className="text-muted-foreground">Color</dt><dd className="text-foreground">{ficha.color[0].toUpperCase() + ficha.color.slice(1)}</dd></>}
                {ficha.cosecha != null && <><dt className="text-muted-foreground">Cosecha</dt><dd className="text-foreground">{ficha.cosecha}</dd></>}
                {ficha.graduacion != null && <><dt className="text-muted-foreground">Graduación</dt><dd className="text-foreground">{graduacion(ficha.graduacion)}</dd></>}
                {ficha.crianza && <><dt className="text-muted-foreground">Crianza</dt><dd className="text-foreground">{ficha.crianza}</dd></>}
                <dt className="text-muted-foreground">Botella</dt><dd className="text-foreground">{ficha.formato_ml} ml</dd>
                <dt className="text-muted-foreground">Caja</dt><dd className="text-foreground">{ficha.por_caja} {ficha.por_caja === 1 ? 'botella' : 'botellas'}</dd>
                <dt className="text-muted-foreground">Código</dt><dd className="text-foreground">{ficha.sku}</dd>
              </dl>
              {ficha.descripcion && <p className="whitespace-pre-line text-[15px] leading-relaxed text-foreground/85">{ficha.descripcion}</p>}
              {ficha.notas_cata && <section className="space-y-0.5"><h3 className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Notas de cata</h3><p className="whitespace-pre-line text-sm leading-relaxed text-foreground/85">{ficha.notas_cata}</p></section>}
              {ficha.maridaje && <section className="space-y-0.5"><h3 className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Maridaje</h3><p className="whitespace-pre-line text-sm leading-relaxed text-foreground/85">{ficha.maridaje}</p></section>}
              <div className="mt-2 space-y-1 border-t border-border pt-3">
                {precio(ficha)}
                {ficha.publico != null && <p className="text-xs text-muted-foreground">Público sugerido: {pesos(ficha.publico)}</p>}
                <Disponible p={ficha} />
                {ficha.es_promo && (ficha.promo_nota
                  ? <p className="text-xs text-muted-foreground">{ficha.promo_nota}</p>
                  : <p className="text-xs text-muted-foreground">Promoción: se aplica cuando tu distribuidor confirma. <Link href="/cliente/promociones" className="font-medium text-primary hover:underline">Ver condiciones</Link></p>)}
                {ficha.situacion && <div className="pt-1"><CartelStock situacion={ficha.situacion} /></div>}
              </div>
              <div className="pt-2"><ControlProducto id={ficha.id} /></div>
            </div>
          </div>
        </FichaLateral>
      )}
      <div className="mb-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Marca">
          {hayDestacados && <Chip href={url({ estado: soloDestacados ? undefined : 'destacados' })} activo={soloDestacados}><span className="inline-flex items-center gap-1.5"><Star className="h-3.5 w-3.5" aria-hidden />Destacados</span></Chip>}
          <Chip href={url({ marca: undefined })} activo={false}>Todas las marcas</Chip>
          {marcas.map((m) => <Chip key={m} href={url({ marca: sp.marca === m ? undefined : m })} activo={sp.marca === m}>{m}</Chip>)}
          {colores.length > 1 && <span className="mx-1 h-5 w-px bg-border" aria-hidden />}
          {colores.length > 1 && colores.map((c) => (
            <Chip key={c} href={url({ color: sp.color === c ? undefined : c })} activo={sp.color === c}>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full ring-1 ring-border" style={{ background: `oklch(var(--wine-${c}))` }} aria-hidden />{c[0].toUpperCase() + c.slice(1)}</span>
            </Chip>
          ))}
        </div>
        <form action={ruta} className="flex min-w-0 gap-2" role="search">
          {Object.entries({ ...extra, marca: sp.marca, orden: sp.orden, color: sp.color, vista: sp.vista, estado: soloDestacados ? 'destacados' : undefined }).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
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
          {conFiltros && <> · <Link href={url({ marca: undefined, q: undefined, color: undefined, estado: undefined })} scroll={false} className="font-medium text-primary hover:underline">Quitar filtros</Link></>}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Ordenar">
            <span className="text-xs">Ordenar:</span>
            {ORDENES.map((o) => (
              <Link key={o.id} href={url({ orden: o.id === 'marca' ? undefined : o.id })} scroll={false} aria-current={orden === o.id ? 'true' : undefined}
                className={`inline-flex min-h-[44px] md:min-h-[36px] items-center rounded-md px-2 text-xs ${orden === o.id ? 'bg-accent font-semibold text-foreground' : 'hover:text-foreground'}`}>{o.texto}</Link>
            ))}
          </div>
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5" role="group" aria-label="Vista">
            <Link href={url({ vista: undefined })} scroll={false} aria-label="Ver en tarjetas" title="Tarjetas" aria-current={!lista ? 'true' : undefined} className={vistaBtn(!lista)}><LayoutGrid className="h-4 w-4" aria-hidden /></Link>
            <Link href={url({ vista: 'lista' })} scroll={false} aria-label="Ver en lista" title="Lista" aria-current={lista ? 'true' : undefined} className={vistaBtn(lista)}><List className="h-4 w-4" aria-hidden /></Link>
          </div>
        </div>
      </div>

      {!P.length ? (
        <Vacio titulo={vacio.titulo} texto={vacio.texto} />
      ) : filas.length === 0 ? (
        <Vacio titulo="No encontramos ese vino" texto="Probá con otra marca o quitá los filtros." />
      ) : lista ? (
        <ul className="card-soft divide-y divide-border">
          {filas.map((p) => (
            <li key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 md:grid-cols-[auto_minmax(0,1fr)_200px_220px]">
              <Link href={abrir(p)} scroll={false} aria-label={`Ver ${p.marca} ${p.nombre}`}><FotoProducto p={p} className="h-14" chica /></Link>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{punto(p)}{p.marca}{p.linea ? ` · ${p.linea}` : ''}</p>
                <Link href={abrir(p)} scroll={false} className="block truncate font-medium text-foreground hover:underline">{p.nombre}{p.varietal ? <span className="font-normal text-muted-foreground"> · {p.varietal}</span> : null}</Link>
                <Disponible p={p} />
                {(p.cartel || p.situacion || p.nuevo || p.destacado) && (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {p.nuevo && <Insignia tono="vino">Nuevo</Insignia>}
                    {p.destacado && <Insignia tono="info"><Star className="h-3 w-3" aria-hidden /> Destacado</Insignia>}
                    {p.cartel && <span title={p.promo_nota ?? undefined}><Insignia tono="oro">{p.cartel}</Insignia></span>}
                    {p.situacion && <CartelStock situacion={p.situacion} />}
                  </div>
                )}
              </div>
              <div className="col-start-2 md:col-start-auto">{precio(p)}</div>
              <div className="col-start-2 md:col-start-auto"><ControlProducto id={p.id} /></div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {filas.map((p, i) => (
            <li key={p.id}>
              <Aparecer orden={i} className="h-full">
                <article className="card-soft group flex h-full flex-col overflow-hidden">
                  <Link href={abrir(p)} scroll={false} tabIndex={-1} aria-hidden className="relative grid h-48 place-items-center bg-gradient-to-b from-muted to-card sm:h-56">
                    <CartelArriba>{p.cartel}</CartelArriba>
                    <Marcas p={p} />
                    <FotoProducto p={p} chica className="h-40 transition-transform duration-300 ease-out group-hover:-translate-y-1 motion-reduce:transition-none sm:h-48" />
                  </Link>
                  <div className="flex flex-1 flex-col gap-1.5 p-4">
                    <p className="flex items-center gap-1.5 truncate text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{punto(p)}{p.marca}{p.linea ? ` · ${p.linea}` : ''}</p>
                    <h2 className="font-display text-xl font-semibold leading-tight text-foreground sm:text-2xl"><Link href={abrir(p)} scroll={false} className="hover:underline">{p.nombre}</Link></h2>
                    <p className="text-xs text-muted-foreground">{p.varietal ? `${p.varietal} · ` : ''}{p.cosecha != null ? `${p.cosecha} · ` : ''}{p.formato_ml} ml</p>
                    {p.descripcion && <p className="line-clamp-3 text-sm text-foreground/80">{p.descripcion}</p>}
                    <div className="mt-auto pt-2">
                      {precio(p)}
                      {p.publico != null && <p className="text-xs text-muted-foreground">Público sugerido: {pesos(p.publico)}</p>}
                      <Disponible p={p} />
                      {p.es_promo && (p.promo_nota
                        ? <p className="mt-1 text-xs text-muted-foreground">{p.promo_nota}</p>
                        : <p className="mt-1 text-xs text-muted-foreground">Promoción: se aplica cuando tu distribuidor confirma. <Link href="/cliente/promociones" className="font-medium text-primary hover:underline">Ver condiciones</Link></p>)}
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
    </>
  );
}
