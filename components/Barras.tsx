/**
 * Gráfico de barras verticales de una sola serie (SVG, sin librerías).
 * Pasá el mouse sobre cada barra para ver el valor exacto.
 */
export function Barras({
  datos,
  formato,
  alto = 200,
  titulo,
}: {
  datos: { etiqueta: string; valor: number; detalle?: string }[];
  formato: (n: number) => string;
  alto?: number;
  titulo?: string;
}) {
  if (!datos.length) return <p className="py-6 text-center text-sm text-muted-foreground">Sin datos en el período.</p>;
  const W = 640;
  const H = alto;
  const m = { t: 18, r: 8, b: 26, l: 8 };
  const max = Math.max(...datos.map((d) => d.valor), 0) || 1;
  const min = Math.min(...datos.map((d) => d.valor), 0);
  const rango = max - min || 1;
  const y = (v: number) => m.t + ((max - v) / rango) * (H - m.t - m.b);
  const paso = (W - m.l - m.r) / datos.length;
  const ancho = Math.max(4, Math.min(48, paso - 6));
  const cero = y(0);
  const iMax = datos.reduce((bi, d, i, a) => (d.valor > a[bi].valor ? i : bi), 0);
  const ultimo = datos.length - 1;

  return (
    <figure>
      {titulo && <figcaption className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{titulo}</figcaption>}
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={titulo}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={m.l} x2={W - m.r} y1={y(min + rango * f)} y2={y(min + rango * f)} stroke="oklch(var(--border))" strokeWidth={1} />
        ))}
        <line x1={m.l} x2={W - m.r} y1={cero} y2={cero} stroke="oklch(var(--muted-foreground) / 0.6)" strokeWidth={1} />
        {datos.map((d, i) => {
          const x = m.l + i * paso + (paso - ancho) / 2;
          const top = Math.min(y(d.valor), cero);
          const h = Math.max(1, Math.abs(cero - y(d.valor)));
          const etiquetar = i === iMax || i === ultimo;
          return (
            <g key={i}>
              <rect x={m.l + i * paso} y={m.t} width={paso} height={H - m.t - m.b} fill="transparent">
                <title>{`${d.etiqueta}: ${formato(d.valor)}${d.detalle ? ` · ${d.detalle}` : ''}`}</title>
              </rect>
              <rect x={x} y={top} width={ancho} height={h} rx={4} className="svi-barra-v" style={{ animationDelay: `${Math.min(i * 30, 240)}ms`, transformOrigin: d.valor < 0 ? 'top' : 'bottom' }} fill={d.valor < 0 ? 'oklch(var(--warning))' : 'oklch(var(--primary))'} pointerEvents="none" />
              {etiquetar && (
                <text x={x + ancho / 2} y={top - 5} textAnchor="middle" fontSize={11} className="svi-punto" fill="oklch(var(--foreground))">
                  {formato(d.valor)}
                </text>
              )}
              {(datos.length <= 14 || i % Math.ceil(datos.length / 12) === 0) && (
                <text x={x + ancho / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="oklch(var(--muted-foreground))">
                  {d.etiqueta}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Barra horizontal dentro de una celda: participación sobre el total. */
export function Participacion({ valor, total }: { valor: number; total: number }) {
  const pct = total > 0 ? Math.max(0, Math.min(100, (100 * valor) / total)) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-muted">
        <div className="svi-barra-h h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{pct.toFixed(0)}%</span>
    </div>
  );
}

/**
 * Barras horizontales de una sola serie (embudo por etapas, rankings).
 * Una barra por fila, valor al final; al pasar el mouse o con el teclado se ve el detalle.
 */
export function BarrasH({
  datos,
  formato,
  titulo,
}: {
  datos: { etiqueta: string; valor: number; detalle?: string[] }[];
  formato: (n: number) => string;
  titulo?: string;
}) {
  if (!datos.length) return <p className="py-6 text-center text-sm text-muted-foreground">Sin datos.</p>;
  const max = Math.max(...datos.map((d) => d.valor), 0) || 1;
  return (
    <figure>
      {titulo && <figcaption className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{titulo}</figcaption>}
      <ul className="space-y-1" role="list" aria-label={titulo}>
        {datos.map((d, i) => (
          <li
            key={d.etiqueta}
            tabIndex={0}
            aria-label={`${d.etiqueta}: ${formato(d.valor)}${d.detalle?.length ? `. ${d.detalle.join('. ')}` : ''}`}
            className="group relative grid grid-cols-[minmax(7rem,11rem)_1fr] items-center gap-3 rounded-md px-1 py-1.5 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            <span className="truncate text-sm text-foreground/80">{d.etiqueta}</span>
            <span className="flex items-center gap-2">
              <span
                className="svi-barra-h h-5 max-w-full rounded-r bg-primary/80"
                style={{ width: `${(Math.max(0, d.valor) / max) * 85}%`, minWidth: d.valor > 0 ? 2 : 0, animationDelay: `${Math.min(i * 30, 240)}ms` }}
              />
              <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{formato(d.valor)}</span>
            </span>
            {!!d.detalle?.length && (
              <span className="pointer-events-none absolute left-40 top-full z-10 mt-1 hidden min-w-48 rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground/80 shadow-lg group-hover:block group-focus-visible:block">
                <b className="block text-foreground">{d.etiqueta}</b>
                {d.detalle.map((x) => <span key={x} className="block">{x}</span>)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </figure>
  );
}
