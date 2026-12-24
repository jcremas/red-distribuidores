import Link from 'next/link';
import { X } from 'lucide-react';
import { Suspense, type ReactNode } from 'react';
import { AvisoHoja } from './aviso-hoja';
import { FocoHoja } from './foco-hoja';

/**
 * Panel lateral sobre la lista (la lista no se pierde). Se abre y cierra por la URL,
 * así se puede compartir el enlace y el botón Atrás del navegador funciona.
 */
export function FichaLateral({ cerrar, titulo, children }: { cerrar: string; titulo: string; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 print:static">
      <Link href={cerrar} scroll={false} aria-label="Cerrar la ficha" className="absolute inset-0 bg-[rgb(20_10_14/0.45)] print:hidden" />
      <aside role="dialog" aria-modal="true" aria-label={titulo}
        className="svi-panel absolute inset-y-0 right-0 flex w-full max-w-3xl flex-col overflow-hidden border-l border-border bg-background shadow-lift">
        <Link href={cerrar} scroll={false} aria-label="Cerrar" className="absolute right-3 top-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground print:hidden">
          <X className="h-5 w-5" />
        </Link>
        <FocoHoja cerrar={cerrar} />
        <Suspense><AvisoHoja /></Suspense>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-7">{children}</div>
      </aside>
    </div>
  );
}

/** Pestañas por URL. */
export function Pestanas({ items, activa, href }: { items: { id: string; texto: string }[]; activa: string; href: (id: string) => string }) {
  return (
    <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-border" aria-label="Secciones">
      {items.map((t) => (
        <Link key={t.id} href={href(t.id)} scroll={false} aria-current={t.id === activa ? 'page' : undefined}
          className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm transition ${t.id === activa ? 'border-primary font-medium text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
          {t.texto}
        </Link>
      ))}
    </nav>
  );
}
