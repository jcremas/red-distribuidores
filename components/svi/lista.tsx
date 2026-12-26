import Link from 'next/link';
import { Search, X, ChevronRight, ChevronLeft, LayoutGrid, List } from 'lucide-react';
import type { ReactNode } from 'react';
import { nf } from '@/lib/format';

/**
 * Barra de una colección (estilo 3.0): búsqueda local + filtros (chips) + total de lo visible + Limpiar.
 * Todo vive en la URL: la búsqueda es un formulario GET que conserva los demás criterios (inputs ocultos).
 * En el celular la búsqueda ocupa el ancho y los chips envuelven; nunca quedan fuera de pantalla.
 */
export function BarraLista({ ruta, params, q, placeholder = 'Buscá…', chips, total, acciones }: {
  ruta: string; params: Record<string, string | undefined>; q?: string; placeholder?: string;
  chips?: ReactNode; total?: ReactNode; acciones?: ReactNode;
}) {
  // buscar vuelve a la primera página
  const otros = Object.entries(params).filter(([k, v]) => k !== 'q' && v && !['ok', 'error', 'ver', 'nuevo', 'pagina'].includes(k));
  const hay = !!q || otros.some(([k]) => !['vista'].includes(k));
  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <form action={ruta} className="relative min-w-0 flex-1 basis-64" role="search">
          {otros.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input name="q" defaultValue={q} placeholder={placeholder} aria-label="Buscar en la lista" enterKeyHint="search"
            className="h-11 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-[15px] text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" />
        </form>
        {acciones}
      </div>
      {(chips || total || hay) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {chips && <div className="flex flex-wrap gap-1.5">{chips}</div>}
          <div className="ml-auto flex items-center gap-3 text-sm text-muted-foreground">
            {total && <span className="tabular-nums">{total}</span>}
            {hay && <Link href={ruta + (params.vista ? `?vista=${params.vista}` : '')} scroll={false} className="inline-flex min-h-[44px] md:min-h-[36px] items-center gap-1 font-medium text-primary hover:underline"><X className="h-3.5 w-3.5" aria-hidden />Limpiar</Link>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Chip de filtro por enlace. Activo: «Etiqueta: valor» en bordó; tocar el activo lo quita. */
export function Chip({ href, activo, children }: { href: string; activo?: boolean; children: ReactNode }) {
  return (
    <Link href={href} scroll={false} aria-current={activo ? 'true' : undefined}
      className={`relative inline-flex min-h-[40px] md:min-h-[36px] items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-accent'}`}>
      {children}{activo && <X className="h-3 w-3" aria-hidden />}
    </Link>
  );
}

/** Arma URLs de una colección conservando los criterios y omitiendo vacíos. */
export function armarUrl(ruta: string, base: Record<string, string | undefined>) {
  return (cambios: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...base, ...cambios })) if (v && !['ok', 'error'].includes(k)) u.set(k, v);
    return `${ruta}${u.size ? `?${u}` : ''}`;
  };
}

/** Fila de una lista en el celular (y también en PC cuando la lista es simple): identidad, detalle, estado y cifra. */
export function FilaTarjeta({ href, titulo, detalle, estado, cifra, subcifra, marca, activa }: {
  href: string; titulo: ReactNode; detalle?: ReactNode; estado?: ReactNode; cifra?: ReactNode; subcifra?: ReactNode; marca?: ReactNode; activa?: boolean;
}) {
  return (
    <Link href={href} scroll={false} className={`flex min-h-[64px] items-center gap-3 px-4 py-3 transition hover:bg-accent/50 focus-visible:bg-accent/60 focus-visible:outline-none ${activa ? 'bg-primary/5' : ''}`}>
      {marca}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">{titulo}</span>
        {detalle && <span className="block truncate text-xs text-muted-foreground">{detalle}</span>}
        {estado && <span className="mt-1 flex flex-wrap gap-1">{estado}</span>}
      </span>
      {(cifra || subcifra) && (
        <span className="shrink-0 text-right">
          {cifra && <span className="block text-sm font-semibold tabular-nums text-foreground">{cifra}</span>}
          {subcifra && <span className="block text-xs tabular-nums text-muted-foreground">{subcifra}</span>}
        </span>
      )}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" aria-hidden />
    </Link>
  );
}

/** Contenedor de lista: en PC muestra `tabla`; en el celular, las `tarjetas`. Mismos datos, misma ficha. */
export function ListaAdaptable({ tabla, tarjetas, vacio }: { tabla: ReactNode; tarjetas: ReactNode; vacio?: ReactNode }) {
  if (vacio) return <section className="card-soft p-5">{vacio}</section>;
  return (
    <section className="card-soft overflow-hidden">
      <div className="hidden overflow-x-auto md:block">{tabla}</div>
      <ul className="divide-y divide-border md:hidden">{tarjetas}</ul>
    </section>
  );
}

/**
 * Selector de vista compartido (como Órdenes): tarjetas o lista sobre la MISMA consulta y los mismos filtros.
 * Va en `acciones` de BarraLista. Cambiar de vista no cambia la URL más que en `vista`.
 */
export function SelectorVista({ lista, hrefTarjetas, hrefLista, textoTarjetas = 'Tarjetas', textoLista = 'Lista' }: {
  lista: boolean; hrefTarjetas: string; hrefLista: string; textoTarjetas?: string; textoLista?: string;
}) {
  const boton = (activo: boolean) => `inline-flex min-h-[44px] md:min-h-[36px] items-center gap-1.5 rounded-md px-3 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activo ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-accent'}`;
  return (
    <div className="flex rounded-lg border border-border bg-card p-0.5" role="group" aria-label="Cómo mostrar">
      <Link href={hrefTarjetas} scroll={false} aria-current={!lista ? 'true' : undefined} className={boton(!lista)}><LayoutGrid className="h-4 w-4" aria-hidden />{textoTarjetas}</Link>
      <Link href={hrefLista} scroll={false} aria-current={lista ? 'true' : undefined} className={boton(lista)}><List className="h-4 w-4" aria-hidden />{textoLista}</Link>
    </div>
  );
}

/**
 * Paginador de una lista (parámetro `pagina` en la URL). «51–100 de 1.234», Anterior / Siguiente.
 * `href(n)` arma el enlace a la página n conservando los filtros. Con una sola página no muestra nada.
 */
export function Paginador({ total, pagina, porPagina, href }: { total: number; pagina: number; porPagina: number; href: (n: number) => string }) {
  const ultima = Math.max(1, Math.ceil(total / porPagina));
  if (total <= porPagina && pagina === 1) return null;
  const desde = Math.min(total, (pagina - 1) * porPagina + 1);
  const hasta = Math.min(total, pagina * porPagina);
  const boton = 'inline-flex min-h-[44px] md:min-h-[36px] items-center gap-1 rounded-lg border border-border bg-card px-3 text-sm font-medium transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <nav aria-label="Páginas de la lista" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="tabular-nums text-muted-foreground">{total ? `${nf(desde)}–${nf(hasta)} de ${nf(total)}` : 'Sin resultados en esta página'}</p>
      <div className="flex items-center gap-2">
        {pagina > 1
          ? <Link href={href(pagina - 1)} rel="prev" className={boton}><ChevronLeft className="h-4 w-4" aria-hidden />Anterior</Link>
          : <span className={`${boton} pointer-events-none opacity-40`} aria-disabled="true"><ChevronLeft className="h-4 w-4" aria-hidden />Anterior</span>}
        <span className="tabular-nums text-muted-foreground">Página {nf(Math.min(pagina, ultima))} de {nf(ultima)}</span>
        {pagina < ultima
          ? <Link href={href(pagina + 1)} rel="next" className={boton}>Siguiente<ChevronRight className="h-4 w-4" aria-hidden /></Link>
          : <span className={`${boton} pointer-events-none opacity-40`} aria-disabled="true">Siguiente<ChevronRight className="h-4 w-4" aria-hidden /></span>}
      </div>
    </nav>
  );
}

/**
 * Formulario de filtros (GET) del estilo 3.0: recuadro, controles de 44 px en el celular, dos por renglón,
 * botón abajo. Reemplaza a `Filtros` de components/ui con el mismo comportamiento (mismos `name=`).
 */
export function FormFiltros({ children, action }: { children: ReactNode; action?: string }) {
  return (
    <form action={action} className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-3 max-sm:[&>label]:min-w-[8.5rem] max-sm:[&>label]:flex-1 max-sm:[&_.input]:w-full max-sm:[&>button]:w-full print:hidden">{children}</form>
  );
}
