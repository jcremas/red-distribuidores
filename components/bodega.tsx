import Link from 'next/link';
import { et, litros } from '@/lib/format';

// Color del vino (identidad, no rango): tinto, blanco, rosado, naranjo; sin dato = gris
export const COLOR_VINO: Record<string, string> = {
  tinto: '#7a2333',
  blanco: '#c9a227',
  rosado: '#d9788c',
  naranjo: '#c8762f',
};
export const colorVino = (c: string | null | undefined) => (c && COLOR_VINO[c]) || '#7d7d88';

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
        <ellipse cx="50" cy="36" rx="46" ry="32" fill="#f4efe9" />
        <rect x="0" y={68 - (64 * pct) / 100} width="100" height={(64 * pct) / 100 + 4} fill={fill} clipPath={`url(#${id})`} opacity={fuera ? 0.35 : 1} />
        <ellipse cx="50" cy="36" rx="46" ry="32" fill="none" stroke="#8a6a4a" strokeWidth="2" />
        <line x1="28" y1="7" x2="28" y2="65" stroke="#8a6a4a" strokeWidth="1.5" opacity="0.6" />
        <line x1="72" y1="7" x2="72" y2="65" stroke="#8a6a4a" strokeWidth="1.5" opacity="0.6" />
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
          <line x1="0" y1="0" x2="0" y2="8" stroke="#a3a3a3" strokeWidth="2" />
        </pattern>
      </defs>
      <path d={cuerpo} fill="#f3f4f6" />
      <rect x="0" y={132 - (128 * pct) / 100} width="100" height={(128 * pct) / 100 + 4} fill={fill} clipPath={`url(#${id})`} opacity={fuera ? 0.35 : 1} />
      {fuera && <rect x="0" y="0" width="100" height="136" fill={`url(#r-${v.id})`} clipPath={`url(#${id})`} opacity="0.5" />}
      <path d={cuerpo} fill="none" stroke="#9ca3af" strokeWidth="2" />
    </svg>
  );
}

/** Tarjeta del mapa: dibujo + código + litros + lote. */
export function VasijaTarjeta({ v }: { v: VasijaMapa }) {
  const vacia = Number(v.litros) === 0;
  return (
    <Link
      href={`/bodega/vasijas/${v.id}`}
      className="group flex w-32 flex-col items-center rounded-xl border border-neutral-200 bg-white p-2 text-center transition hover:border-vino/40 hover:shadow-sm"
    >
      <VasijaDibujo v={v} ancho={v.tipo === 'barrica' ? 84 : 58} />
      <div className="mt-1 text-sm font-semibold text-tinta">{v.codigo}</div>
      <div className="text-xs tabular-nums text-neutral-600">
        {vacia ? 'Vacía' : `${Math.round(Number(v.ocupacion_pct))}%`} · {litros(v.capacidad_l)}
      </div>
      <div className="mt-0.5 h-4 w-full truncate text-xs text-neutral-500" title={v.lote_nombre ?? ''}>
        {v.lote_codigo ?? (v.estado !== 'operativa' ? et(v.estado) : v.limpia ? 'Limpia' : 'Sin lavar')}
      </div>
      {(Number(v.lotes) > 1 || (v.propietario && v.propietario !== 'Bodega') || Number(v.reservado) > 0) && (
        <div className="mt-1 flex flex-wrap justify-center gap-1">
          {v.propietario && v.propietario !== 'Bodega' && <span className="rounded bg-sky-50 px-1 text-[10px] text-sky-700">Tercero</span>}
          {Number(v.lotes) > 1 && <span className="rounded bg-amber-50 px-1 text-[10px] text-amber-800">{v.lotes} lotes</span>}
          {Number(v.reservado) > 0 && <span className="rounded bg-neutral-100 px-1 text-[10px] text-neutral-600">Pendiente</span>}
        </div>
      )}
    </Link>
  );
}

/** Referencia de colores del mapa. */
export function LeyendaColores() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600">
      {Object.entries(COLOR_VINO).map(([k, c]) => (
        <span key={k} className="inline-flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-sm" style={{ background: c }} /> {et(k)}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <span className="inline-block h-3 w-3 rounded-sm border border-neutral-300 bg-neutral-100" /> Vacía
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="inline-block h-3 w-3 rounded-sm" style={{ background: 'repeating-linear-gradient(45deg,#d4d4d4 0 2px,#f5f5f5 2px 5px)' }} /> No operativa
      </span>
    </div>
  );
}

/** Barras horizontales simples (una serie): etiqueta, barra y valor. */
export function Barras({ filas, total, formato = litros }: { filas: { etiqueta: string; valor: number; color?: string; href?: string }[]; total?: number; formato?: (n: number) => string }) {
  const max = total ?? Math.max(1, ...filas.map((f) => f.valor));
  if (!filas.length) return <p className="py-4 text-center text-sm text-neutral-500">Sin datos</p>;
  return (
    <div className="space-y-2">
      {filas.map((f) => {
        const ancho = `${Math.max(0.5, (f.valor * 100) / max)}%`;
        const fila = (
          <div className="grid grid-cols-[8rem_1fr_6rem] items-center gap-3 text-sm">
            <span className="truncate text-neutral-700" title={f.etiqueta}>{f.etiqueta}</span>
            <span className="h-3 rounded-r bg-neutral-100">
              <span className="block h-3 rounded-r" style={{ width: ancho, background: f.color ?? '#6b1f2a' }} />
            </span>
            <span className="text-right tabular-nums text-neutral-700">{formato(f.valor)}</span>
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
      <span className="inline-block h-2 w-20 rounded-full bg-neutral-100">
        <span className="block h-2 rounded-full bg-vino" style={{ width: `${p}%` }} />
      </span>
      <span className="tabular-nums text-xs text-neutral-600">{Math.round(p)}%</span>
    </span>
  );
}
