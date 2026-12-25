import type { ReactNode } from 'react';
import { Insignia } from './insignias';

// Cartelitos sobre tarjetas con imagen (skill sistema-ui-svi, referencias/carteles.md).
// Solo muestran lo que resolvió la base: acá no se calculan campañas, mínimos ni stock.
export type SituacionStock = 'disponible' | 'ultimas' | 'sin_stock';

/** Cartel comercial, arriba a la izquierda de la imagen (uno solo). Fondo opaco: se lee sobre cualquier foto. */
export function CartelArriba({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <span className="pointer-events-none absolute left-3 top-3 z-[1] flex max-w-[calc(100%-1.5rem)] rounded-full bg-card shadow-soft">
      <Insignia tono="oro" className="min-w-0"><span className="truncate">{children}</span></Insignia>
    </span>
  );
}

/** Cartel de stock, debajo del precio. «Disponible» o sin dato: no muestra nada. */
export function CartelStock({ situacion }: { situacion?: SituacionStock | null }) {
  if (situacion === 'ultimas') return <Insignia tono="alerta" punto>Últimas cajas</Insignia>;
  if (situacion === 'sin_stock') return <Insignia tono="neutro" punto>Sin stock</Insignia>;
  return null;
}

/** En el carrito y al confirmar: lo «Sin stock» se puede pedir igual (decisión de Javier). */
export function AvisoSinStock({ situacion }: { situacion?: SituacionStock | null }) {
  if (situacion !== 'sin_stock') return null;
  return <p className="mt-0.5 text-xs text-foreground"><span className="font-medium">Sin stock por ahora.</span> Podés pedirlo igual: tu distribuidor te confirma cuándo lo tiene.</p>;
}
