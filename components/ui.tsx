import Link from 'next/link';
import type { ReactNode } from 'react';

export function PageHeader({ titulo, sub, acciones }: { titulo: string; sub?: ReactNode; acciones?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-tinta">{titulo}</h1>
        {sub && <p className="mt-1 text-sm text-neutral-500">{sub}</p>}
      </div>
      {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
    </div>
  );
}

export function Card({ titulo, children, acciones, className = '', id }: { titulo?: ReactNode; children: ReactNode; acciones?: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`rounded-xl border border-neutral-200 bg-white ${className}`}>
      {(titulo || acciones) && (
        <header className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-tinta">{titulo}</h2>
          {acciones}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Stat({ label, valor, detalle, tono = 'neutro', href }: { label: string; valor: ReactNode; detalle?: ReactNode; tono?: 'neutro' | 'alerta' | 'ok'; href?: string }) {
  const color = tono === 'alerta' ? 'text-red-700' : tono === 'ok' ? 'text-emerald-700' : 'text-tinta';
  const body = (
    <div className="rounded-xl border border-neutral-200 bg-white p-4 transition hover:border-neutral-300">
      <div className="text-xs font-medium uppercase tracking-wide text-neutral-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>{valor}</div>
      {detalle && <div className="mt-1 text-xs text-neutral-500">{detalle}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

const tonos: Record<string, string> = {
  gris: 'bg-neutral-100 text-neutral-700',
  verde: 'bg-emerald-50 text-emerald-700',
  rojo: 'bg-red-50 text-red-700',
  ambar: 'bg-amber-50 text-amber-800',
  azul: 'bg-sky-50 text-sky-700',
  vino: 'bg-vino-claro text-vino',
};
const tonoPorEstado: Record<string, string> = {
  entregado: 'verde', aprobado: 'verde', confirmado: 'azul', convertido: 'verde',
  solicitado: 'ambar', pendiente: 'ambar', informado: 'ambar', nuevo: 'ambar', borrador: 'gris',
  anulado: 'rojo', rechazado: 'rojo', perdido: 'rojo', contactado: 'azul', en_negociacion: 'azul',
  consignacion: 'vino', firme: 'gris', alta: 'rojo', media: 'ambar', baja: 'gris',
  pagada: 'verde', parcial: 'azul', vencida: 'rojo', ganada: 'verde', perdida: 'rojo', abierta: 'azul',
  pagado: 'verde', vencido: 'rojo', en_cartera: 'azul', depositado: 'ambar', acreditado: 'verde', endosado: 'gris',
  emitido: 'ambar', debitado: 'verde', enviado: 'ambar', derivado: 'vino', cancelado: 'gris', nueva: 'ambar', en_curso: 'azul', resuelta: 'verde', rechazada: 'rojo',
  recibida: 'ambar', encubada: 'verde', anulada: 'rojo', abierto: 'ambar', cerrado: 'verde', hecha: 'verde', cancelada: 'gris',
  apto: 'verde', seguir: 'azul', corregir: 'ambar', descartar: 'rojo',
  aprobada: 'verde', comprada: 'vino', descartada: 'gris', en_evaluacion: 'azul', ejecutado: 'vino', descartado: 'gris',
  planificado: 'ambar', embotellado: 'verde',
  propuesta: 'azul', aceptado: 'verde', desistido: 'gris',
};
export function Badge({ children, tono, estado }: { children: ReactNode; tono?: keyof typeof tonos; estado?: string }) {
  const t = tono ?? (estado ? tonoPorEstado[estado] : undefined) ?? 'gris';
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tonos[t]}`}>{children}</span>;
}

export function Tabla({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="tabla min-w-full text-sm">{children}</table>
    </div>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-neutral-500">{children}</p>;
}

export function Campo({ label, children, ayuda, className = '' }: { label: string; children: ReactNode; ayuda?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-neutral-600">{label}</span>
      {children}
      {ayuda && <span className="mt-1 block text-xs text-neutral-400">{ayuda}</span>}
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
    return <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{sp.error}</div>;
  if (sp.ok)
    return <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{sp.ok}</div>;
  return null;
}

export function Filtros({ children }: { children: ReactNode }) {
  return <form className="mb-4 flex flex-wrap items-end gap-3">{children}</form>;
}
