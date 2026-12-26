import type { CSSProperties, ReactNode } from 'react';
import { AvisoFallaCarga } from './aviso-falla-carga';

/** Entrada suave escalonada (45 ms por elemento, máximo 12). */
export function Aparecer({ orden = 0, className = '', children }: { orden?: number; className?: string; children: ReactNode }) {
  const estilo: CSSProperties = { animationDelay: `${Math.min(orden, 6) * 40}ms` };
  return <div className={`svi-aparecer ${className}`} style={estilo}>{children}</div>;
}

export function Encabezado({ sobre, titulo, bajada, acciones }: { sobre?: string; titulo: string; bajada?: ReactNode; acciones?: ReactNode }) {
  return (
    <>
    <AvisoFallaCarga />
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {sobre && <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{sobre}</p>}
        <h1 className="font-display text-4xl font-semibold leading-tight tracking-[-0.01em] text-foreground sm:text-[2.75rem]">{titulo}</h1>
        {bajada && <p className="mt-1 text-sm text-muted-foreground">{bajada}</p>}
      </div>
      {acciones && <div className="flex shrink-0 flex-wrap items-center gap-2">{acciones}</div>}
    </div>
    </>
  );
}

export function Panel({ titulo, bajada, accion, children, className = '', id }: { titulo?: ReactNode; bajada?: ReactNode; accion?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`card-soft ${className}`}>
      {(titulo || accion) && (
        <header className="flex items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0">
            {titulo && <h2 className="text-[15px] font-semibold text-foreground">{titulo}</h2>}
            {bajada && <div className="mt-0.5 text-xs text-muted-foreground">{bajada}</div>}
          </div>
          {accion && <div className="shrink-0">{accion}</div>}
        </header>
      )}
      <div className={titulo || accion ? 'p-5 pt-4' : 'p-5'}>{children}</div>
    </section>
  );
}

export function Vacio({ titulo, texto }: { titulo: string; texto?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-10 text-center">
      <p className="font-display text-2xl font-semibold text-foreground">{titulo}</p>
      {texto && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{texto}</p>}
    </div>
  );
}

/** Botones del estilo 3.0 para enlaces y formularios. */
export const BOTON = {
  primario: 'inline-flex min-h-[44px] md:min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
  borde: 'inline-flex min-h-[44px] md:min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
  fantasma: 'inline-flex min-h-[44px] md:min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-foreground transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
} as const;
