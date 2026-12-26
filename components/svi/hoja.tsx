import Link from 'next/link';
import { X } from 'lucide-react';
import { Suspense, type ReactNode } from 'react';
import { AvisoHoja } from './aviso-hoja';
import { FocoHoja } from './foco-hoja';

/**
 * Panel lateral del estilo 3.0 (el `Sheet` del prototipo), abierto por URL: la lista de atrás no se pierde,
 * el enlace se comparte y Atrás del navegador lo cierra.
 * Encabezado: sobre-título en mayúsculas, título en Cormorant y bajada. Cuerpo con scroll. Pie fijo opcional.
 */
export function Hoja({ cerrar, sobre, titulo, bajada, insignias, pie, ancho = 'md', children }: {
  cerrar: string; sobre?: string; titulo: ReactNode; bajada?: ReactNode; insignias?: ReactNode; pie?: ReactNode;
  ancho?: 'md' | 'lg' | 'xl'; children: ReactNode;
}) {
  const w = ancho === 'md' ? 'sm:max-w-md' : ancho === 'lg' ? 'sm:max-w-lg' : 'sm:max-w-3xl';
  return (
    <div className="fixed inset-0 z-50 font-svi">
      <Link href={cerrar} scroll={false} aria-label="Cerrar" className="absolute inset-0 bg-[rgb(20_10_14/0.45)] backdrop-blur-[2px]" />
      <aside role="dialog" aria-modal="true" aria-label={typeof titulo === 'string' ? titulo : undefined}
        className={`svi-panel absolute inset-y-0 right-0 flex w-full ${w} flex-col border-l border-border bg-background shadow-lift`}>
        <Link href={cerrar} scroll={false} aria-label="Cerrar" className="absolute right-3 top-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
          <X className="h-4 w-4" />
        </Link>
        <FocoHoja cerrar={cerrar} />
        <header className="border-b border-border px-6 py-5 pr-12">
          {insignias && <div className="mb-1 flex flex-wrap items-center gap-2">{insignias}</div>}
          {sobre && <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{sobre}</p>}
          <h2 className="font-display text-3xl font-semibold leading-tight text-foreground">{titulo}</h2>
          {bajada && <p className="mt-1 text-sm text-muted-foreground">{bajada}</p>}
        </header>
        <Suspense><AvisoHoja /></Suspense>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">{children}</div>
        {pie && <footer className="flex gap-2 border-t border-border px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{pie}</footer>}
      </aside>
    </div>
  );
}

/** Pie de un panel de registro: Cancelar (vuelve a la lista) y Guardar (envía el formulario `form`). */
export function PieRegistrar({ cerrar, form, guardar = 'Guardar' }: { cerrar: string; form: string; guardar?: string }) {
  return (
    <>
      <Link href={cerrar} scroll={false} className="inline-flex h-11 flex-1 items-center justify-center rounded-lg border border-border bg-card text-sm font-medium text-foreground hover:bg-accent">Cancelar</Link>
      <button form={form} className="inline-flex h-11 flex-1 items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90">{guardar}</button>
    </>
  );
}

export function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-[0.1em] text-muted-foreground">{etiqueta}</dt>
      <dd className="mt-0.5 truncate text-sm font-medium text-foreground">{children}</dd>
    </div>
  );
}

export function NumeroGrande({ etiqueta, valor, unidad, clase = '' }: { etiqueta: string; valor: ReactNode; unidad?: string; clase?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card px-4 py-3">
      <p className="truncate text-[11px] uppercase tracking-[0.1em] text-muted-foreground">{etiqueta}</p>
      <p className={`mt-1 font-display text-3xl font-semibold leading-none text-foreground ${clase}`}>
        {valor}{unidad && <span className="ml-1 font-svi text-sm font-medium text-muted-foreground">{unidad}</span>}
      </p>
    </div>
  );
}

export type Hito = { id: string; titulo: ReactNode; detalle?: ReactNode; pie?: ReactNode };
export function LineaDeTiempo({ hitos }: { hitos: Hito[] }) {
  return (
    <ol className="relative ml-2 border-l border-border">
      {hitos.map((h, i) => (
        <li key={h.id} className="relative pb-5 pl-6 last:pb-0">
          <span className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-background ${i === 0 ? 'bg-primary' : 'bg-gold'}`} />
          <p className="text-sm font-medium text-foreground">{h.titulo}</p>
          {h.detalle && <p className="text-sm text-muted-foreground">{h.detalle}</p>}
          {h.pie && <p className="mt-0.5 text-xs text-muted-foreground/80">{h.pie}</p>}
        </li>
      ))}
    </ol>
  );
}

/** Chips de estado con contador arriba de una lista ("Todos · 30", "Por confirmar · 5"). */
export function ChipsEstado({ opciones, activo, href }: { opciones: { id: string; texto: string; n: number }[]; activo: string; href: (id: string) => string }) {
  return (
    <div className="mb-4 flex flex-wrap gap-1.5">
      {opciones.map((o) => (
        <Link key={o.id} href={href(o.id)} scroll={false} aria-current={o.id === activo ? 'page' : undefined}
          className={`relative inline-flex min-h-[36px] items-center rounded-full border px-3 py-1.5 text-xs font-medium transition after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${o.id === activo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-accent'}`}>
          {o.texto}<span className="ml-1.5 tabular-nums">{o.n}</span>
        </Link>
      ))}
    </div>
  );
}

/** Campos del panel: etiqueta chica arriba, control alto (h-11) a lo ancho, unidad dentro del input. */
export const CAMPO = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-[15px] text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15';
export function Campo({ etiqueta, ayuda, unidad, children, className = '' }: { etiqueta: ReactNode; ayuda?: ReactNode; unidad?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block space-y-1.5 ${className}`}>
      <span className="block text-xs font-medium text-muted-foreground">{etiqueta}</span>
      {unidad ? <span className="relative block">{children}<span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{unidad}</span></span> : children}
      {ayuda && <span className="block text-xs text-muted-foreground">{ayuda}</span>}
    </label>
  );
}
