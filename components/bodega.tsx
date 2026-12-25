import Link from 'next/link';
import { et, litros, nf } from '@/lib/format';

// Color del vino (identidad, no rango): tinto, blanco, rosado, naranjo; sin dato = gris
export const COLOR_VINO: Record<string, string> = {
  tinto: 'oklch(var(--wine-tinto))',
  blanco: 'oklch(var(--wine-blanco))',
  rosado: 'oklch(var(--wine-rosado))',
  naranjo: 'oklch(var(--wine-naranjo))',
};
export const colorVino = (c: string | null | undefined) => (c && COLOR_VINO[c]) || 'oklch(var(--muted-foreground) / 0.7)';

export type VasijaMapa = {
  id: string;
  codigo: string;
  tipo: string;
  capacidad_l: number;
  litros: number;
  ocupacion_pct: number;
  reservado: number;
  estado: string;
  limpia: boolean;
  lotes: number | null;
  lote_codigo: string | null;
  lote_nombre: string | null;
  lote_color: string | null;
  propietario: string | null;
};

/** Dibujo de una vasija con el nivel de vino. Barricas acostadas, el resto parado. */
export function VasijaDibujo({ v, ancho = 64 }: { v: VasijaMapa; ancho?: number }) {
  const pct = Math.max(0, Math.min(100, Number(v.ocupacion_pct) || 0));
  const fill = colorVino(v.lote_color);
  const fuera = v.estado !== 'operativa';
  const id = `c-${v.id}`;
  const titulo = `${v.codigo} · ${litros(v.litros)} de ${litros(v.capacidad_l)}${v.lote_codigo ? ` · ${v.lote_codigo}` : ' · vacía'}${fuera ? ` · ${et(v.estado)}` : ''}`;

  if (v.tipo === 'barrica') {
    const h = Math.round(ancho * 0.72);
    return (
      <svg width={ancho} height={h} viewBox="0 0 100 72" role="img" aria-label={titulo}>
        <title>{titulo}</title>
        <defs>
          <clipPath id={id}><ellipse cx="50" cy="36" rx="46" ry="32" /></clipPath>
        </defs>
        <ellipse cx="50" cy="36" rx="46" ry="32" fill="oklch(var(--muted))" />
        <rect x="0" y={68 - (64 * pct) / 100} width="100" height={(64 * pct) / 100 + 4} className="svi-nivel-svg" fill={fill} clipPath={`url(#${id})`} opacity={fuera ? 0.35 : 1} />
        <ellipse cx="50" cy="36" rx="46" ry="32" fill="none" stroke="oklch(var(--muted-foreground))" strokeWidth="2" />
        <line x1="28" y1="7" x2="28" y2="65" stroke="oklch(var(--muted-foreground))" strokeWidth="1.5" opacity="0.6" />
        <line x1="72" y1="7" x2="72" y2="65" stroke="oklch(var(--muted-foreground))" strokeWidth="1.5" opacity="0.6" />
      </svg>
    );
  }
  const h = Math.round(ancho * 1.35);
  const cuerpo = v.tipo === 'pileta' ? 'M6 8 H94 V128 H6 Z' : 'M10 14 Q10 4 50 4 Q90 4 90 14 V122 Q90 132 50 132 Q10 132 10 122 Z';
  return (
    <svg width={ancho} height={h} viewBox="0 0 100 136" role="img" aria-label={titulo}>
      <title>{titulo}</title>
      <defs>
        <clipPath id={id}><path d={cuerpo} /></clipPath>
        <pattern id={`r-${v.id}`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="8" stroke="oklch(var(--muted-foreground))" strokeWidth="2" />
        </pattern>
      </defs>
      <path d={cuerpo} fill="oklch(var(--muted))" />
      <rect x="0" y={132 - (128 * pct) / 100} width="100" height={(128 * pct) / 100 + 4} className="svi-nivel-svg" fill={fill} clipPath={`url(#${id})`} opacity={fuera ? 0.35 : 1} />
      {fuera && <rect x="0" y="0" width="100" height="136" fill={`url(#r-${v.id})`} clipPath={`url(#${id})`} opacity="0.5" />}
      <path d={cuerpo} fill="none" stroke="oklch(var(--muted-foreground))" strokeWidth="2" />
    </svg>
  );
}

/** Tarjeta del mapa: dibujo + código + litros + lote. */
export function VasijaTarjeta({ v }: { v: VasijaMapa }) {
  const vacia = Number(v.litros) === 0;
  return (
    <Link
      href={`/bodega/vasijas/${v.id}`}
      className="group flex w-32 flex-col items-center rounded-xl border border-border bg-card p-2 text-center transition hover:border-primary/40 hover:shadow-sm"
    >
      <VasijaDibujo v={v} ancho={v.tipo === 'barrica' ? 84 : 58} />
      <div className="mt-1 text-sm font-semibold text-foreground">{v.codigo}</div>
      <div className="text-xs tabular-nums text-muted-foreground">
        {vacia ? 'Vacía' : `${Math.round(Number(v.ocupacion_pct))}%`} · {litros(v.capacidad_l)}
      </div>
      <div className="mt-0.5 h-4 w-full truncate text-xs text-muted-foreground" title={v.lote_nombre ?? ''}>
        {v.lote_codigo ?? (v.estado !== 'operativa' ? et(v.estado) : v.limpia ? 'Limpia' : 'Sin lavar')}
      </div>
      {(Number(v.lotes) > 1 || (v.propietario && v.propietario !== 'Bodega') || Number(v.reservado) > 0) && (
        <div className="mt-1 flex flex-wrap justify-center gap-1">
          {v.propietario && v.propietario !== 'Bodega' && <span className="rounded bg-info/10 px-1 text-[10px] text-info">Tercero</span>}
          {Number(v.lotes) > 1 && <span className="rounded bg-warning/15 px-1 text-[10px] text-warning-foreground">{v.lotes} lotes</span>}
          {Number(v.reservado) > 0 && <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">Pendiente</span>}
        </div>
      )}
    </Link>
  );
}

/** Referencia de colores del mapa. */
export function LeyendaColores() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      {Object.entries(COLOR_VINO).map(([k, c]) => (
        <span key={k} className="inline-flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-sm" style={{ background: c }} /> {et(k)}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <span className="inline-block h-3 w-3 rounded-sm border border-border bg-muted" /> Vacía
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="inline-block h-3 w-3 rounded-sm" style={{ background: 'repeating-linear-gradient(45deg,oklch(var(--border)) 0 2px,oklch(var(--muted)) 2px 5px)' }} /> No operativa
      </span>
    </div>
  );
}

/** Barras horizontales simples (una serie): etiqueta, barra y valor. */
export function Barras({ filas, total, formato = litros }: { filas: { etiqueta: string; valor: number; color?: string; href?: string }[]; total?: number; formato?: (n: number) => string }) {
  const max = total ?? Math.max(1, ...filas.map((f) => f.valor));
  if (!filas.length) return <p className="py-4 text-center text-sm text-muted-foreground">Sin datos</p>;
  return (
    <div className="space-y-2">
      {filas.map((f) => {
        const ancho = `${Math.max(0.5, (f.valor * 100) / max)}%`;
        const fila = (
          <div className="grid grid-cols-[8rem_1fr_6rem] items-center gap-3 text-sm">
            <span className="truncate text-foreground/80" title={f.etiqueta}>{f.etiqueta}</span>
            <span className="h-3 rounded-r bg-muted">
              <span className="svi-barra-h block h-3 rounded-r" style={{ width: ancho, background: f.color ?? 'oklch(var(--primary))' }} />
            </span>
            <span className="text-right tabular-nums text-foreground/80">{formato(f.valor)}</span>
          </div>
        );
        return f.href ? <Link key={f.etiqueta} href={f.href} className="block hover:opacity-80">{fila}</Link> : <div key={f.etiqueta}>{fila}</div>;
      })}
    </div>
  );
}

/** Medidor de ocupación de una vasija (barra con capacidad). */
export function Ocupacion({ pct }: { pct: number }) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-block h-2 w-20 rounded-full bg-muted">
        <span className="svi-barra-h block h-2 rounded-full bg-primary" style={{ width: `${p}%` }} />
      </span>
      <span className="tabular-nums text-xs text-muted-foreground">{Math.round(p)}%</span>
    </span>
  );
}

// ---------------------------------------------------------------------
// Gráficos simples en SVG (una serie por gráfico, sin doble eje).
// Tooltip nativo (<title>) en cada punto o barra.
// ---------------------------------------------------------------------
const fmtN = (n: number, dec = 1) => nf(n, { maximumFractionDigits: dec });
const ddmm = (t: number) => {
  const d = new Date(t - 3 * 3600 * 1000);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** Línea en el tiempo: densidad, temperatura… */
export function LineaTiempo({
  puntos,
  unidad = '',
  decimales = 1,
  color = 'oklch(var(--primary))',
  alto = 170,
  titulo,
}: {
  puntos: { t: number; y: number; detalle?: string }[];
  unidad?: string;
  decimales?: number;
  color?: string;
  alto?: number;
  titulo: string;
}) {
  if (puntos.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">Sin mediciones todavía</p>;
  const W = 600, H = alto, L = 62, R = 14, T = 12, B = 28;
  const ps = [...puntos].sort((a, b) => a.t - b.t);
  const t0 = ps[0].t, t1 = ps[ps.length - 1].t;
  let y0 = Math.min(...ps.map((p) => p.y)), y1 = Math.max(...ps.map((p) => p.y));
  const pad = (y1 - y0) * 0.1 || Math.max(Math.abs(y1) * 0.01, 1 / 10 ** decimales);
  y0 -= pad; y1 += pad;
  const x = (t: number) => (t1 === t0 ? L + (W - L - R) / 2 : L + ((t - t0) * (W - L - R)) / (t1 - t0));
  const y = (v: number) => T + ((y1 - v) * (H - T - B)) / (y1 - y0);
  const ticks = [y0 + pad, (y0 + y1) / 2, y1 - pad];
  const d = ps.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const ult = ps[ps.length - 1];
  return (
    <figure>
      <figcaption className="mb-1 flex items-baseline justify-between text-xs text-muted-foreground">
        <span className="font-medium text-foreground/80">{titulo}</span>
        <span>Último: <span className="font-semibold tabular-nums text-foreground">{fmtN(ult.y, decimales)}{unidad}</span></span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${titulo}: ${ps.length} mediciones, la última ${fmtN(ult.y, decimales)}${unidad}`}>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="oklch(var(--border))" strokeWidth={1} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize={14} fill="oklch(var(--muted-foreground))">{fmtN(v, decimales)}</text>
          </g>
        ))}
        <text x={L} y={H - 6} fontSize={14} fill="oklch(var(--muted-foreground))">{ddmm(t0)}</text>
        {t1 !== t0 && <text x={W - R} y={H - 6} textAnchor="end" fontSize={14} fill="oklch(var(--muted-foreground))">{ddmm(t1)}</text>}
        <path d={d} pathLength={1} className="svi-linea" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {ps.map((p, i) => (
          <g key={i}>
            <circle cx={x(p.t)} cy={y(p.y)} r={4} className="svi-punto" fill={color} stroke="oklch(var(--card))" strokeWidth={2} />
            <circle cx={x(p.t)} cy={y(p.y)} r={12} fill="transparent">
              <title>{`${ddmm(p.t)} ${new Date(p.t - 3 * 3600 * 1000).toISOString().slice(11, 16)} · ${fmtN(p.y, decimales)}${unidad}${p.detalle ? ` · ${p.detalle}` : ''}`}</title>
            </circle>
          </g>
        ))}
      </svg>
    </figure>
  );
}

/** Mini línea sin ejes para listas (p. ej. densidad de cada fermentación). */
export function Sparkline({ valores, color = 'oklch(var(--primary))', ancho = 120, alto = 32, titulo }: { valores: number[]; color?: string; ancho?: number; alto?: number; titulo: string }) {
  if (valores.length < 2) return <span className="text-xs text-muted-foreground">{valores.length ? '1 medición' : 'Sin datos'}</span>;
  const min = Math.min(...valores), max = Math.max(...valores), r = max - min || 1;
  const px = (i: number) => 3 + (i * (ancho - 6)) / (valores.length - 1);
  const py = (v: number) => 3 + ((max - v) * (alto - 6)) / r;
  const d = valores.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
  return (
    <svg width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label={titulo}>
      <title>{titulo}</title>
      <path d={d} pathLength={1} className="svi-linea" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={px(valores.length - 1)} cy={py(valores[valores.length - 1])} r={3} className="svi-punto" fill={color} />
    </svg>
  );
}

/** Columnas verticales (una serie), p. ej. kg recibidos por día. */
export function Columnas({ datos, formato = (n: number) => fmtN(n), color = 'oklch(var(--primary))', alto = 180, titulo }: { datos: { etiqueta: string; valor: number; detalle?: string }[]; formato?: (n: number) => string; color?: string; alto?: number; titulo: string }) {
  if (!datos.length) return <p className="py-6 text-center text-sm text-muted-foreground">Sin datos</p>;
  const W = 600, H = alto, L = 8, R = 8, T = 18, B = 22;
  const max = Math.max(1, ...datos.map((d) => d.valor));
  const paso = (W - L - R) / datos.length;
  const ancho = Math.max(2, Math.min(48, paso - 2));
  const cadaN = Math.ceil(datos.length / 12);
  const iMax = datos.findIndex((d) => d.valor === max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={titulo}>
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="oklch(var(--border))" strokeWidth={1} />
      {datos.map((d, i) => {
        const h = ((H - T - B) * d.valor) / max;
        const cx = L + paso * i + paso / 2;
        return (
          <g key={i}>
            <path
              d={`M${cx - ancho / 2},${H - B} V${H - B - h + Math.min(4, h)} q0,-${Math.min(4, h)} ${Math.min(4, ancho / 2)},-${Math.min(4, h)} H${cx + ancho / 2 - Math.min(4, ancho / 2)} q${Math.min(4, ancho / 2)},0 ${Math.min(4, ancho / 2)},${Math.min(4, h)} V${H - B} Z`}
              fill={color}
              className="svi-barra-v"
              style={{ animationDelay: `${Math.min(i * 30, 240)}ms` }}
            />
            <rect x={cx - paso / 2} y={T} width={paso} height={H - T - B} fill="transparent">
              <title>{`${d.etiqueta}: ${formato(d.valor)}${d.detalle ? ` · ${d.detalle}` : ''}`}</title>
            </rect>
            {i % cadaN === 0 && <text x={cx} y={H - 6} textAnchor="middle" fontSize={11} fill="oklch(var(--muted-foreground))">{d.etiqueta}</text>}
            {i === iMax && <text x={cx} y={H - B - h - 5} textAnchor="middle" fontSize={11} fill="oklch(var(--foreground))">{formato(d.valor)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------------
// Diagrama de flujo (Sankey) en SVG: nodos en columnas, bandas proporcionales.
// Cada nodo lleva su nombre y su valor escritos (el color no es la única pista).
// ---------------------------------------------------------------------
export type SankeyNodo = { id: string; etiqueta: string; col: number; color: string };
export type SankeyLink = { de: string; a: string; valor: number };

export function Sankey({ nodos, links, formato = litros, titulo, alto = 380 }: { nodos: SankeyNodo[]; links: SankeyLink[]; formato?: (n: number) => string; titulo: string; alto?: number }) {
  const ls = links.filter((l) => l.valor > 0 && nodos.some((n) => n.id === l.de) && nodos.some((n) => n.id === l.a));
  if (!ls.length) return <p className="py-6 text-center text-sm text-muted-foreground">Sin movimientos en el período</p>;
  const usados = nodos.filter((n) => ls.some((l) => l.de === n.id || l.a === n.id));
  const W = 960, H = alto, ML = 210, MR = 210, T = 28, B = 8, NW = 14, GAP = 14;
  const cols = Math.max(...usados.map((n) => n.col)) + 1;
  const valor = (id: string) =>
    Math.max(ls.filter((l) => l.de === id).reduce((s, l) => s + l.valor, 0), ls.filter((l) => l.a === id).reduce((s, l) => s + l.valor, 0));
  const porCol = Array.from({ length: cols }, (_, c) => usados.filter((n) => n.col === c));
  const k = Math.min(...porCol.filter((c) => c.length).map((c) => (H - T - B - GAP * (c.length - 1)) / c.reduce((s, n) => s + valor(n.id), 0)));
  const x = (c: number) => ML + (cols === 1 ? 0 : ((W - ML - MR - NW) * c) / (cols - 1));
  const pos = new Map<string, { x: number; y: number; h: number; n: SankeyNodo }>();
  porCol.forEach((c) => {
    const total = c.reduce((s, n) => s + Math.max(2, valor(n.id) * k), 0) + GAP * (c.length - 1);
    let y = T + (H - T - B - total) / 2;
    for (const n of c) {
      const h = Math.max(2, valor(n.id) * k);
      pos.set(n.id, { x: x(n.col), y, h, n });
      y += h + GAP;
    }
  });
  // apilar las bandas en cada nodo según la posición del otro extremo
  const salida = new Map<string, number>(), entrada = new Map<string, number>();
  const orden = [...ls].sort((a, b) => pos.get(a.a)!.y - pos.get(b.a)!.y || pos.get(a.de)!.y - pos.get(b.de)!.y);
  const bandas = orden.map((l) => {
    const o = pos.get(l.de)!, d = pos.get(l.a)!, h = l.valor * k;
    const y0 = o.y + (salida.get(l.de) ?? 0);
    salida.set(l.de, (salida.get(l.de) ?? 0) + h);
    return { l, o, d, h, y0 };
  });
  bandas.sort((a, b) => a.o.y - b.o.y || a.y0 - b.y0);
  const conDestino = bandas.map((b) => {
    const y1 = b.d.y + (entrada.get(b.l.a) ?? 0);
    entrada.set(b.l.a, (entrada.get(b.l.a) ?? 0) + b.h);
    return { ...b, y1 };
  });

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={titulo}>
      {conDestino.map(({ l, o, d, h, y0, y1 }, i) => {
        const x0 = o.x + NW, x1 = d.x, mx = (x0 + x1) / 2;
        const color = o.n.col === 0 || d.n.col === cols - 1 ? (o.n.col === 0 ? o.n.color : d.n.color) : o.n.color;
        return (
          <path
            key={i}
            d={`M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1} L${x1},${y1 + h} C${mx},${y1 + h} ${mx},${y0 + h} ${x0},${y0 + h} Z`}
            fill={color}
            fillOpacity={0.42}
            className="svi-flujo transition-[fill-opacity] hover:[fill-opacity:0.7]"
          >
            <title>{`${o.n.etiqueta} → ${d.n.etiqueta}: ${formato(l.valor)}`}</title>
          </path>
        );
      })}
      {[...pos.values()].map(({ x: nx, y, h, n }) => {
        const v = valor(n.id);
        const izq = n.col === 0, der = n.col === cols - 1;
        const tx = izq ? nx - 8 : der ? nx + NW + 8 : nx + NW / 2;
        const anchor = izq ? 'end' : der ? 'start' : 'middle';
        const ty = izq || der ? y + h / 2 : y - 10;
        return (
          <g key={n.id}>
            <rect x={nx} y={y} width={NW} height={h} rx={3} fill={n.color}>
              <title>{`${n.etiqueta}: ${formato(v)}`}</title>
            </rect>
            <text x={tx} y={ty} textAnchor={anchor} dominantBaseline={izq || der ? 'middle' : 'auto'} fontSize={13} fill="oklch(var(--foreground))">
              <tspan fontWeight={600}>{n.etiqueta}</tspan>
              <tspan fill="oklch(var(--muted-foreground))">{` ${formato(v)}`}</tspan>
            </text>
          </g>
        );
      })}
    </svg>
  );
}
