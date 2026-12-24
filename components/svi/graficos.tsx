import { nf } from '@/lib/format';
/** Gráficos livianos del estilo 3.0, en SVG y renderizados en el servidor (sin librerías). */

const fmt = (n: number, d = 2) => nf(n, { minimumFractionDigits: 0, maximumFractionDigits: d });

/**
 * Línea de un parámetro en el tiempo, con el límite como línea punteada roja.
 * Cada punto lleva su fecha y valor (title) para leerlo al pasar el mouse.
 */
export function LineaLimite({ titulo, unidad, puntos, max, min, alto = 120, decimales = 2 }: {
  titulo: string; unidad?: string; puntos: { fecha: string; valor: number }[]; max?: number | null; min?: number | null; alto?: number; decimales?: number;
}) {
  const W = 320, H = alto, pl = 36, pr = 8, pt = 10, pb = 20;
  const vals = puntos.map((p) => p.valor);
  const lims = [max, min].filter((x): x is number => x != null);
  const lo = Math.min(...vals, ...lims), hi = Math.max(...vals, ...lims);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.15;
  const y0 = lo - pad, y1 = hi + pad;
  const x = (i: number) => pl + (puntos.length <= 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (puntos.length - 1));
  const y = (v: number) => pt + (1 - (v - y0) / (y1 - y0)) * (H - pt - pb);
  const fuera = (v: number) => (max != null && v > max) || (min != null && v < min);
  const ult = puntos.at(-1);
  return (
    <figure className="rounded-xl border border-border bg-card p-3">
      <figcaption className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{titulo}</span>
        {ult && <span className={`text-sm font-semibold tabular-nums ${fuera(ult.valor) ? 'text-destructive' : 'text-foreground'}`}>{fmt(ult.valor, decimales)}{unidad ? ` ${unidad}` : ''}</span>}
      </figcaption>
      {!puntos.length ? (
        <p className="py-6 text-center text-xs text-muted-foreground">Sin análisis todavía.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${titulo}: ${puntos.map((p) => `${p.fecha} ${fmt(p.valor, decimales)}`).join(', ')}`}>
          {[y0 + (y1 - y0) * 0.25, y0 + (y1 - y0) * 0.75].map((v) => (
            <g key={v}>
              <line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
              <text x={pl - 4} y={y(v) + 3} textAnchor="end" className="fill-muted-foreground text-[9px]">{fmt(v, decimales)}</text>
            </g>
          ))}
          {lims.map((l) => (
            <g key={l}>
              <line x1={pl} x2={W - pr} y1={y(l)} y2={y(l)} className="stroke-destructive" strokeWidth={1.25} strokeDasharray="4 3" />
              <text x={W - pr} y={y(l) - 3} textAnchor="end" className="fill-destructive text-[9px]">límite {fmt(l, decimales)}</text>
            </g>
          ))}
          <polyline points={puntos.map((p, i) => `${x(i)},${y(p.valor)}`).join(' ')} pathLength={1} fill="none" className="svi-linea stroke-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {puntos.map((p, i) => (
            <g key={i}>
              <circle cx={x(i)} cy={y(p.valor)} r={10} fill="transparent"><title>{`${p.fecha}: ${fmt(p.valor, decimales)}${unidad ? ` ${unidad}` : ''}`}</title></circle>
              <circle cx={x(i)} cy={y(p.valor)} r={3.5} strokeWidth={2} className={fuera(p.valor) ? 'fill-destructive stroke-card' : 'fill-primary stroke-card'} pointerEvents="none" />
            </g>
          ))}
          <text x={pl} y={H - 5} className="fill-muted-foreground text-[9px]">{puntos[0].fecha}</text>
          {puntos.length > 1 && <text x={W - pr} y={H - 5} textAnchor="end" className="fill-muted-foreground text-[9px]">{puntos.at(-1)!.fecha}</text>}
        </svg>
      )}
    </figure>
  );
}

/** Barra apilada horizontal con leyenda: composición varietal, costo por concepto. Colores en orden fijo. */
const SERIES = ['bg-[oklch(0.44_0.131_15.4)]', 'bg-[oklch(0.795_0.104_87.1)]', 'bg-[oklch(0.62_0.09_20)]', 'bg-[oklch(0.538_0.021_34.3)]', 'bg-[oklch(0.34_0.06_352)]', 'bg-[oklch(0.7_0.06_60)]'];
export function BarraApilada({ partes, formato = (n) => `${fmt(n, 1)} %` }: { partes: { etiqueta: string; valor: number }[]; formato?: (n: number) => string }) {
  const total = partes.reduce((s, p) => s + Math.max(0, p.valor), 0) || 1;
  const visibles = partes.filter((p) => p.valor > 0);
  return (
    <div>
      <div className="svi-barra-h flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-muted" role="img" aria-label={visibles.map((p) => `${p.etiqueta} ${formato(p.valor)}`).join(', ')}>
        {visibles.map((p, i) => <span key={p.etiqueta} className={`${SERIES[i % SERIES.length]} h-full first:rounded-l-full last:rounded-r-full`} style={{ width: `${(p.valor * 100) / total}%` }} title={`${p.etiqueta}: ${formato(p.valor)}`} />)}
      </div>
      <ul className="mt-2.5 grid gap-1 text-xs sm:grid-cols-2">
        {visibles.map((p, i) => (
          <li key={p.etiqueta} className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${SERIES[i % SERIES.length]}`} />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{p.etiqueta}</span>
            <span className="font-medium tabular-nums text-foreground">{formato(p.valor)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
