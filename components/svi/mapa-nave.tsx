import Link from 'next/link';
import { PuntoVino } from './insignias';

export type VasijaFicha = {
  id: string; codigo: string; capacidad_l: number; litros: number; ocupacion_pct: number; estado: string;
  lote_codigo: string | null; lote_color: string | null;
};

const TENUE: Record<string, string> = { tinto: 'bg-wine-tinto/20', blanco: 'bg-wine-blanco/40', rosado: 'bg-wine-rosado/35', naranjo: 'bg-wine-naranjo/25' };
const fmt = (n: number) => Math.round(n).toLocaleString('es-AR');

/** Ficha de vasija: llenado desde abajo con el color del vino, clic abre la vasija. */
export function FichaVasija({ v }: { v: VasijaFicha }) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(v.ocupacion_pct) || 0)));
  const vacia = Number(v.litros) <= 0;
  const fuera = v.estado !== 'operativa';
  const titulo = `${v.codigo} · ${vacia ? 'vacía' : `${v.lote_codigo ?? ''} · ${fmt(v.litros)} L de ${fmt(v.capacidad_l)} L`}${fuera ? ' · no operativa' : ''}`;
  return (
    <Link href={`/bodega/vasijas/${v.id}`} title={titulo} aria-label={titulo}
      className={`relative flex h-24 flex-col justify-between overflow-hidden rounded-xl border p-2.5 transition-shadow hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${vacia ? 'border-dashed border-border bg-card' : 'border-border bg-card'} ${fuera ? 'opacity-60' : ''}`}>
      {!vacia && <span aria-hidden className={`absolute inset-x-0 bottom-0 ${(v.lote_color && TENUE[v.lote_color]) || 'bg-muted'}`} style={{ height: `${pct}%` }} />}
      <span className="relative flex items-start justify-between gap-1">
        <span className="truncate text-[11px] font-semibold text-foreground">{v.codigo}</span>
        {!vacia && <PuntoVino color={v.lote_color} />}
      </span>
      <span className="relative">
        <span className="block text-sm font-semibold tabular-nums text-foreground">{vacia ? '—' : `${pct} %`}</span>
        <span className="block truncate text-[10px] text-muted-foreground">{vacia ? (fuera ? 'No operativa' : 'Vacía') : v.lote_codigo}</span>
      </span>
    </Link>
  );
}

export function LeyendaVino() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
      {(['tinto', 'blanco', 'rosado'] as const).map((c) => (
        <span key={c} className="inline-flex items-center gap-1.5"><PuntoVino color={c} /> {c[0].toUpperCase() + c.slice(1)}</span>
      ))}
      <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-muted-foreground" /> Vacía</span>
    </div>
  );
}
