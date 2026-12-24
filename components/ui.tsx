import Link from 'next/link';
import type { ReactNode } from 'react';

export function PageHeader({ titulo, sub, acciones }: { titulo: string; sub?: ReactNode; acciones?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-[2rem] font-semibold leading-tight tracking-[-0.01em] text-foreground sm:text-[2.4rem]">{titulo}</h1>
        {sub && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{sub}</p>}
      </div>
      {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
    </div>
  );
}

export function Card({ titulo, children, acciones, className = '', id }: { titulo?: ReactNode; children: ReactNode; acciones?: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`card-soft ${className}`}>
      {(titulo || acciones) && (
        <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="text-[15px] font-semibold text-foreground">{titulo}</h2>
          {acciones}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Stat({ label, valor, detalle, tono = 'neutro', href }: { label: string; valor: ReactNode; detalle?: ReactNode; tono?: 'neutro' | 'alerta' | 'ok'; href?: string }) {
  const color = tono === 'alerta' ? 'text-destructive' : tono === 'ok' ? 'text-success' : 'text-foreground';
  const body = (
    <div className="card-soft h-full p-4 transition-shadow hover:shadow-lift">
      <div className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{label}</div>
      <div className={`mt-1.5 font-display text-[1.9rem] font-semibold leading-none tabular-nums ${color}`}>{valor}</div>
      {detalle && <div className="mt-1.5 text-xs text-muted-foreground">{detalle}</div>}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}

const tonos: Record<string, string> = {
  gris: 'border-border bg-muted text-muted-foreground',
  verde: 'border-success/25 bg-success/10 text-success',
  rojo: 'border-destructive/25 bg-destructive/10 text-destructive',
  ambar: 'border-warning/35 bg-warning/15 text-warning-foreground',
  azul: 'border-info/25 bg-info/10 text-info',
  vino: 'border-primary/20 bg-primary/10 text-primary',
  oro: 'border-gold/50 bg-gold/20 text-foreground',
};
export const tonoPorEstado: Record<string, string> = {
  entregado: 'verde', aprobado: 'verde', confirmado: 'azul', en_viaje: 'azul', programado: 'gris', convertido: 'verde',
  solicitado: 'ambar', pendiente: 'ambar', informado: 'ambar', nuevo: 'ambar', borrador: 'gris',
  anulado: 'gris', rechazado: 'rojo', perdido: 'rojo', contactado: 'azul', en_negociacion: 'azul',
  consignacion: 'oro', firme: 'vino', alta: 'rojo', media: 'ambar', baja: 'gris',
  pagada: 'verde', parcial: 'ambar', vencida: 'rojo', ganada: 'verde', perdida: 'rojo', abierta: 'azul',
  pagado: 'verde', vencido: 'rojo', en_cartera: 'azul', depositado: 'ambar', acreditado: 'verde', endosado: 'gris',
  emitido: 'ambar', debitado: 'verde', enviado: 'ambar', derivado: 'vino', cancelado: 'gris', nueva: 'ambar', en_curso: 'azul', resuelta: 'verde', rechazada: 'rojo',
  recibida: 'ambar', encubada: 'verde', anulada: 'gris', abierto: 'ambar', cerrado: 'verde', hecha: 'verde', cancelada: 'gris',
  apto: 'verde', seguir: 'azul', corregir: 'ambar', descartar: 'rojo',
  aprobada: 'verde', comprada: 'vino', descartada: 'gris', en_evaluacion: 'azul', ejecutado: 'vino', descartado: 'gris',
  planificado: 'ambar', embotellado: 'verde',
  propuesta: 'azul', aceptado: 'verde', desistido: 'gris',
};
export function Badge({ children, tono, estado }: { children: ReactNode; tono?: keyof typeof tonos; estado?: string }) {
  const t = tono ?? (estado ? tonoPorEstado[estado] : undefined) ?? 'gris';
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 ${tonos[t]}`}>{children}</span>;
}

export function Tabla({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="tabla min-w-full text-sm">{children}</table>
    </div>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">{children}</p>;
}

export function Campo({ label, children, ayuda, className = '' }: { label: string; children: ReactNode; ayuda?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {ayuda && <span className="mt-1 block text-xs text-muted-foreground">{ayuda}</span>}
    </label>
  );
}

export function BotonLink({ href, children, variante = 'primario' }: { href: string; children: ReactNode; variante?: 'primario' | 'secundario' }) {
  return (
    <Link href={href} className={variante === 'primario' ? 'btn' : 'btn-sec'}>
      {children}
    </Link>
  );
}

/** Muestra el resultado de una acción (?ok=... o ?error=...) */
export function Aviso({ sp }: { sp: { ok?: string; error?: string } }) {
  if (sp.error)
    return <div role="alert" className="mb-4 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">{sp.error}</div>;
  if (sp.ok)
    return <div role="status" className="mb-4 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-success">{sp.ok}</div>;
  return null;
}

export function Filtros({ children }: { children: ReactNode }) {
  // En el celular cada campo ocupa su parte del ancho (dos por renglón) y el botón queda abajo.
  return <form className="mb-4 flex flex-wrap items-end gap-3 max-sm:[&>label]:min-w-[8.5rem] max-sm:[&>label]:flex-1 max-sm:[&_.input]:w-full max-sm:[&>button]:w-full">{children}</form>;
}
