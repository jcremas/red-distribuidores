import { useId } from 'react';

/**
 * Silueta de una vasija según su tipo, con el nivel de llenado en el color del vino.
 * Copiar a components/svi/vasija-grafico.tsx (Tailwind 3 necesita ver estas clases).
 * Sin dependencias y sin 'use client': sirve en Server Components.
 *
 * Tipos = check de vasijas.tipo (0027): pileta, tanque, barrica, huevo, bin, cisterna, otro.
 * Colores = COLORES_VINO de lib/format: tinto, blanco, rosado, naranjo.
 * El contorno usa currentColor: el color lo pone el contenedor (text-muted-foreground, text-foreground…).
 */
export type TipoVasija = 'pileta' | 'tanque' | 'barrica' | 'huevo' | 'bin' | 'cisterna' | 'otro';

type Forma = { cuerpo: string; y0: number; y1: number; detalles: string[] };

// Lienzo de 64 × 72. `cuerpo` es el contorno cerrado que se llena; y0–y1 es el alto útil para el nivel.
export const FORMAS_VASIJA: Record<TipoVasija, Forma> = {
  // Tanque de acero: cilindro vertical con fondos bombeados, boca arriba, puerta y patas.
  tanque: {
    cuerpo: 'M14 22 Q32 9 50 22 V57 Q32 63 14 57 Z', y0: 15, y1: 60,
    detalles: ['M28 14.5 V10 H36 V14.5', 'M14 31 H50', 'M29 50 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0', 'M19 59 V68', 'M45 59 V68'],
  },
  // Pileta de hormigón: bloque rectangular con boca superior y puerta frontal.
  pileta: {
    cuerpo: 'M11 16 H53 Q55 16 55 18 V64 Q55 66 53 66 H11 Q9 66 9 64 V18 Q9 16 11 16 Z', y0: 16, y1: 66,
    detalles: ['M26 16 V11 H38 V16', 'M27 66 V57 Q27 55 29 55 H35 Q37 55 37 57 V66', 'M49 23 V45'],
  },
  // Barrica de roble acostada: panza, aros, tapón y cuna.
  barrica: {
    cuerpo: 'M14 22 H50 Q58 40 50 58 H14 Q6 40 14 22 Z', y0: 22, y1: 58,
    detalles: ['M21 22 Q17 40 21 58', 'M43 22 Q47 40 43 58', 'M30 22 V18.5 H34 V22', 'M18 58 L15 65', 'M46 58 L49 65', 'M11 65 H53'],
  },
  // Huevo de hormigón: ovoide con cuello y patas.
  huevo: {
    cuerpo: 'M32 11 C44 11 53 28 53 44 C53 56 44 64 32 64 C20 64 11 56 11 44 C11 28 20 11 32 11 Z', y0: 11, y1: 64,
    detalles: ['M28 12 V7.5 H36 V12', 'M22 62 L19 69', 'M42 62 L45 69'],
  },
  // Bin de vendimia: cajón abierto con borde, nervaduras y patas de pallet.
  bin: {
    cuerpo: 'M9 25 H55 L52 60 H12 Z', y0: 25, y1: 60,
    detalles: ['M7 21 H57 V25 H7 Z', 'M22 29 L23 56', 'M32 29 V56', 'M42 29 L41 56', 'M14 60 V66 H22 V60', 'M42 60 V66 H50 V60'],
  },
  // Cisterna: cilindro horizontal sobre apoyos, con boca arriba.
  cisterna: {
    cuerpo: 'M20 24 H44 A16 16 0 0 1 44 56 H20 A16 16 0 0 1 20 24 Z', y0: 24, y1: 56,
    detalles: ['M28 24 V19.5 H36 V24', 'M22 24 V56', 'M42 24 V56', 'M15 55.5 V65 H24 V57', 'M40 57 V65 H49 V55.5'],
  },
  // Otro: recipiente genérico.
  otro: {
    cuerpo: 'M16 15 H48 Q52 15 52 19 V62 Q52 66 48 66 H16 Q12 66 12 62 V19 Q12 15 16 15 Z', y0: 15, y1: 66,
    detalles: ['M25 15 V10.5 H39 V15'],
  },
};

const RELLENO: Record<string, string> = {
  tinto: 'fill-wine-tinto/45',
  blanco: 'fill-wine-blanco/70',
  rosado: 'fill-wine-rosado/60',
  naranjo: 'fill-wine-naranjo/50',
};
const SUPERFICIE: Record<string, string> = {
  tinto: 'stroke-wine-tinto',
  blanco: 'stroke-wine-blanco',
  rosado: 'stroke-wine-rosado',
  naranjo: 'stroke-wine-naranjo',
};

export function VasijaGrafico({ tipo, color, pct, estado = 'operativa', titulo, className = 'h-12 w-11 text-muted-foreground' }: {
  /** vasijas.tipo; un valor desconocido se dibuja como «otro». */
  tipo: string | null | undefined;
  /** Color del vino del lote (lotes.color). Sin color y con vino: relleno neutro. */
  color?: string | null;
  /** Ocupación de 0 a 100 (v_vasijas.ocupacion_pct). 0, null o sin dato: vacía. */
  pct?: number | string | null;
  /** vasijas.estado. Distinto de «operativa»: contorno punteado. */
  estado?: string | null;
  /** Texto para lectores de pantalla. Si la ficha ya lo dice en texto, no lo pases: queda decorativo. */
  titulo?: string;
  className?: string;
}) {
  const id = `vasija-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const forma = FORMAS_VASIJA[(tipo ?? 'otro') as TipoVasija] ?? FORMAS_VASIJA.otro;
  const nivel = Math.max(0, Math.min(100, Number(pct) || 0));
  const alto = ((forma.y1 - forma.y0) * nivel) / 100;
  const y = forma.y1 - alto;
  const fuera = !!estado && estado !== 'operativa';
  return (
    <svg viewBox="0 0 64 72" fill="none" className={`shrink-0 ${className}`}
      role={titulo ? 'img' : undefined} aria-label={titulo} aria-hidden={titulo ? undefined : true}>
      <defs><clipPath id={id}><path d={forma.cuerpo} /></clipPath></defs>
      <path d={forma.cuerpo} className="fill-card" />
      {nivel > 0 && (
        <g clipPath={`url(#${id})`}>
          <rect x="0" y={y} width="64" height={alto} className={(color && RELLENO[color]) || 'fill-muted-foreground/25'} />
          {nivel < 100 && <path d={`M0 ${y} H64`} strokeWidth="1.25" className={(color && SUPERFICIE[color]) || 'stroke-muted-foreground'} />}
        </g>
      )}
      <g stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={fuera ? '3 3.5' : undefined}>
        <path d={forma.cuerpo} />
        {forma.detalles.map((d) => <path key={d} d={d} />)}
      </g>
    </svg>
  );
}

/** Leyenda de tipos: silueta + nombre. Pasale `et` de lib/format para los nombres visibles. */
export function LeyendaVasijas({ tipos, etiqueta }: { tipos: string[]; etiqueta: (t: string) => string }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
      {tipos.map((t) => (
        <span key={t} className="inline-flex items-center gap-1.5">
          <VasijaGrafico tipo={t} className="h-6 w-[22px] text-muted-foreground" /> {etiqueta(t)}
        </span>
      ))}
    </div>
  );
}
