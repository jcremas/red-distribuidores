import Link from 'next/link';
import { litros as fmtLitros, numero } from '@/lib/format';
import { PuntoVino } from './insignias';
import { Aparecer } from './pagina';
import type { EstablecimientoMapa } from '@/lib/mapa-vasijas';

// Ficha de vasija del mapa (skill migracion-svi, mapa-vasijas-prototipo): la forma según el tipo,
// el vino como fondo hasta su nivel, código, porcentaje, lote y punto de color encima.
// El porcentaje sale de v_vasijas (no se recalcula); el dibujo solo recorta la altura a 0–100.
export type VasijaFicha = {
  id: string; codigo: string; capacidad_l: number; litros: number; ocupacion_pct: number | null; estado: string;
  lote_codigo: string | null; lote_color: string | null; tipo?: string | null; lotes?: number | null;
  /** Destino; por defecto la ficha de la vasija. */ href?: string;
  /** Si la ficha es un grupo de barricas: cuántas son. */ barricas?: number;
};

/** Forma de la ficha: tanque, pileta y barrica como el prototipo; los demás tipos, la ficha de siempre. */
export const FORMA_FICHA: Record<string, string> = {
  tanque: 'rounded-t-3xl rounded-b-lg',
  pileta: 'rounded-lg',
  barrica: 'rounded-[40%/22%]',
};
// Líquido: claro como el prototipo (tinto 0,32, blanco y rosado 0,55); en nocturno más tenue
// para que el texto claro de encima se lea (contraste ≥ 4,5:1, medido en la guía).
const LIQUIDO: Record<string, string> = {
  tinto: 'bg-wine-tinto opacity-[0.32] dark:opacity-[0.42]',
  blanco: 'bg-wine-blanco opacity-[0.55] dark:opacity-[0.25]',
  rosado: 'bg-wine-rosado opacity-[0.55] dark:opacity-[0.25]',
  naranjo: 'bg-wine-naranjo opacity-[0.45] dark:opacity-[0.26]',
};
const SIN_COLOR = 'bg-muted-foreground opacity-[0.22] dark:opacity-[0.25]';

type Situacion = 'vino' | 'vacia' | 'sin_lote' | 'sin_datos';
export function situacionVasija(v: Pick<VasijaFicha, 'litros' | 'ocupacion_pct' | 'lote_codigo'>): Situacion {
  if (v.litros == null || v.ocupacion_pct == null || Number.isNaN(Number(v.ocupacion_pct))) return 'sin_datos';
  if (Number(v.litros) <= 0) return 'vacia';
  if (!v.lote_codigo) return 'sin_lote';
  return 'vino';
}

/** Ficha de una vasija; enlace a su ficha. `grande` = 112 px de alto. */
export function FichaVasija({ v, grande = false, orden = 0 }: { v: VasijaFicha; grande?: boolean; orden?: number }) {
  const sit = situacionVasija(v);
  const real = Number(v.ocupacion_pct);
  const alto = Math.max(0, Math.min(100, real));
  const fuera = v.estado !== 'operativa';
  const varios = Number(v.lotes ?? 0) > 1;
  const pctTexto = `${numero(Math.round(real))} %`;
  const loteTexto = sit === 'vacia' ? (fuera ? 'No operativa' : 'Vacía')
    : sit === 'sin_lote' ? 'Sin lote' : sit === 'sin_datos' ? 'Sin datos' : varios ? `${v.lotes} lotes` : v.lote_codigo;
  const titulo = [
    v.barricas ? `Grupo ${v.codigo} · ${v.barricas} barricas` : `Vasija ${v.codigo}`,
    sit === 'vino' ? v.lote_codigo : loteTexto,
    sit === 'sin_datos' ? null : `${fmtLitros(Number(v.litros))} de ${fmtLitros(Number(v.capacidad_l))}`,
    sit === 'sin_datos' || sit === 'vacia' ? null : pctTexto,
    fuera ? (v.barricas ? 'alguna barrica no operativa' : 'no operativa') : null,
  ].filter(Boolean).join(' · ');
  const conVino = sit === 'vino' || sit === 'sin_lote';
  return (
    <Link href={v.href ?? `/bodega/vasijas/${v.id}`} title={titulo} aria-label={titulo}
      className={`group relative flex w-full flex-col justify-between overflow-hidden border p-2 text-left transition hover:-translate-y-0.5 hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${grande ? 'h-28' : 'h-24'} ${FORMA_FICHA[v.tipo ?? ''] ?? 'rounded-xl'} ${conVino ? 'border-border bg-card' : 'border-dashed border-muted-foreground/50 bg-transparent'} ${fuera ? 'border-dashed' : ''}`}>
      {conVino && alto > 0 && (
        <span aria-hidden className="svi-nivel absolute inset-x-0 bottom-0" style={{ height: `max(2px, ${alto}%)`, animationDelay: `${Math.min(orden, 12) * 30}ms` }}>
          <span className={`absolute inset-0 ${(v.lote_color && sit === 'vino' && LIQUIDO[v.lote_color]) || SIN_COLOR}`} />
        </span>
      )}
      <span className="relative flex items-center justify-between gap-1">
        <span className="truncate text-[11px] font-semibold tracking-wide text-foreground">{v.codigo}</span>
        {sit === 'vino' && v.lote_color && <PuntoVino color={v.lote_color} />}
      </span>
      <span className="relative min-w-0">
        <span className="block text-sm font-semibold leading-none tabular-nums text-foreground">{conVino ? pctTexto : '—'}</span>
        <span className="mt-0.5 block truncate text-[10px] text-foreground/90">{loteTexto}</span>
      </span>
    </Link>
  );
}

export function LeyendaVino({ borde = true }: { borde?: boolean }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground ${borde ? 'border-t border-border pt-3' : ''}`}>
      {(['tinto', 'blanco', 'rosado'] as const).map((c) => (
        <span key={c} className="inline-flex items-center gap-1.5"><PuntoVino color={c} /> {c[0].toUpperCase() + c.slice(1)}</span>
      ))}
      <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-muted-foreground" /> Vacía</span>
    </div>
  );
}

/** Grilla de fichas de una nave: 3 columnas en el celular, 4 desde 640 px, 6 desde 1024 px y 4 desde 1280 px (dos paneles por fila). */
export function GrillaVasijas({ vasijas, columnas = 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-4' }: { vasijas: VasijaFicha[]; columnas?: string }) {
  return (
    <div className={`grid gap-2.5 ${columnas}`}>
      {vasijas.map((v, i) => <FichaVasija key={v.id} v={v} orden={i} />)}
    </div>
  );
}

export const pctOcupado = (l: number, c: number) => (c > 0 ? `${numero(Math.round((l * 100) / c))} % ocupado` : 'sin capacidad cargada');

/** Mapa completo: un bloque por establecimiento (entra con 280 ms, 45 ms entre bloques) y un panel por nave. */
export function MapaEstablecimientos({ mapa, localidad }: { mapa: EstablecimientoMapa[]; localidad?: Map<string, string | null> }) {
  return (
    <div className="mb-10 space-y-8">
      {mapa.map((e, i) => (
        <Aparecer key={e.id} orden={i}>
          <section aria-labelledby={`est-${e.id}`}>
            <h2 id={`est-${e.id}`} className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display text-2xl font-semibold text-foreground">{e.nombre}</span>
              <span className="text-sm text-muted-foreground">{[localidad?.get(e.id), fmtLitros(e.litros), pctOcupado(e.litros, e.capacidad)].filter(Boolean).join(' · ')}</span>
            </h2>
            <div className="grid gap-4 xl:grid-cols-2">
              {e.naves.map((n) => (
                <section key={n.id} aria-label={`${n.nombre}, ${e.nombre}`} className="card-soft min-w-0 p-5">
                  <h3 className="font-semibold text-foreground">{n.nombre}</h3>
                  <p className="mb-4 text-xs text-muted-foreground">{numero(n.vasijas)} {n.vasijas === 1 ? 'vasija' : 'vasijas'} · {fmtLitros(n.litros)} · {numero(n.libres)} {n.libres === 1 ? 'libre' : 'libres'}</p>
                  <GrillaVasijas vasijas={n.fichas} />
                </section>
              ))}
            </div>
          </section>
        </Aparecer>
      ))}
    </div>
  );
}
