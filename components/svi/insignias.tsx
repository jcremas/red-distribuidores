import type { ReactNode } from 'react';
import { TONO, NOMBRE_VINO, fondoVino, type Tono } from './tonos';

export function PuntoVino({ color, className = '' }: { color: string | null | undefined; className?: string }) {
  const nombre = (color && NOMBRE_VINO[color]) || 'Sin color';
  return (
    <span role="img" aria-label={nombre} title={nombre}
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-foreground/15 ${fondoVino(color)} ${className}`} />
  );
}

export function Insignia({ tono = 'neutro', punto = false, children, className = '' }: { tono?: Tono; punto?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 ${TONO[tono]} ${className}`}>
      {punto && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export type Prioridad = 'Alta' | 'Media' | 'Baja';
const TONO_PRIORIDAD: Record<Prioridad, Tono> = { Alta: 'peligro', Media: 'alerta', Baja: 'neutro' };
export function InsigniaPrioridad({ prioridad }: { prioridad: Prioridad }) {
  return <Insignia tono={TONO_PRIORIDAD[prioridad]} punto>{prioridad}</Insignia>;
}
