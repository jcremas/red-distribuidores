import Link from 'next/link';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Aparecer } from './pagina';
import { TEXTO_TONO, type Tono } from './tonos';

export type Variacion = {
  texto: string;
  sube: boolean;
  /** buena (verde), mala (rojo) o neutra (gris): según lo que significa para la bodega, no por subir o bajar. */
  sentido: 'buena' | 'mala' | 'neutra';
};

export function Kpi({ etiqueta, valor, unidad, detalle, tono = 'neutro', tonoDetalle, variacion, comparado = 'en 30 días', icono: Icono, href, orden = 0 }: {
  etiqueta: string; valor: ReactNode; unidad?: string; detalle?: ReactNode; tono?: Tono; tonoDetalle?: Tono;
  variacion?: Variacion; comparado?: string; icono?: LucideIcon; href?: string; orden?: number;
}) {
  const largo = typeof valor === 'string' || typeof valor === 'number' ? String(valor).length : 6;
  const Flecha = variacion?.sube ? ArrowUpRight : ArrowDownRight;
  const colorVar = variacion?.sentido === 'buena' ? 'text-success' : variacion?.sentido === 'mala' ? 'text-destructive' : 'text-muted-foreground';
  const cuerpo = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] leading-tight font-medium uppercase tracking-[0.1em] sm:text-[11px] sm:tracking-[0.12em] text-muted-foreground">{etiqueta}</span>
        {Icono && <Icono className="hidden h-4 w-4 shrink-0 sm:block text-muted-foreground/70" aria-hidden />}
      </div>
      <p className={`mt-2 font-display ${largo > 11 ? 'text-[1.4rem] sm:text-[1.9rem]' : largo > 8 ? 'text-[1.65rem] sm:text-[2.2rem]' : 'text-[2rem] sm:text-[2.5rem]'} font-semibold leading-none tracking-[-0.01em] [overflow-wrap:anywhere] ${tono === 'neutro' ? 'text-foreground' : TEXTO_TONO[tono]}`}>
        {valor}
        {unidad && <span className="ml-1 font-svi text-base font-medium tracking-normal text-muted-foreground">{unidad}</span>}
      </p>
      {detalle && <p className={`mt-2 text-sm ${tonoDetalle ? `font-medium ${TEXTO_TONO[tonoDetalle]}` : 'text-muted-foreground'}`}>{detalle}</p>}
      {variacion && (
        <p className="mt-3 flex items-center gap-1 border-t border-border pt-3 text-xs text-muted-foreground">
          <span className={`inline-flex items-center gap-0.5 whitespace-nowrap font-semibold ${colorVar}`}><Flecha className="h-3.5 w-3.5" aria-hidden />{variacion.texto}</span>
          {comparado}
        </p>
      )}
    </>
  );
  return (
    <Aparecer orden={orden} className="h-full">
      {href ? (
        <Link href={href} className="card-soft block h-full p-4 sm:p-5 transition-shadow hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{cuerpo}</Link>
      ) : (
        <div className="card-soft h-full p-4 sm:p-5">{cuerpo}</div>
      )}
    </Aparecer>
  );
}
