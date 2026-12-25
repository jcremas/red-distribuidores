import { litros } from '@/lib/format';

// ---------------------------------------------------------------------
// Río del vino (0045): cada lote es un cauce que corre de izquierda a
// derecha; su ancho son los litros en cada borde de período. Los afluentes
// (uva, saldos iniciales, compras) bajan desde arriba; los efluentes
// (embotellado, salidas, mermas) caen hacia abajo; los cortes y divisiones
// juntan o abren cauces. Cada cauce y cada afluente lleva su nombre escrito
// y su tooltip: el color no es la única pista.
// ---------------------------------------------------------------------
export type RioDatos = {
  periodo: string;
  periodos: { i: number; desde: string; hasta: string }[];
  lotes: { id: string; codigo: string; nombre: string | null; color: string | null; regimen: string; estado: string }[];
  saldos: { lote: string; b: number; litros: number }[];
  flujos: { p: number; de: string; a: string; litros: number }[];
};

export const CATEGORIAS_RIO: Record<string, { etiqueta: string; color: string }> = {
  saldo_inicial: { etiqueta: 'Saldo inicial', color: 'oklch(var(--gold) / 0.7)' },
  uva: { etiqueta: 'Uva encubada', color: 'oklch(var(--success))' },
  uva_terceros: { etiqueta: 'Uva de terceros', color: 'oklch(var(--info))' },
  ingreso: { etiqueta: 'Compra de vino', color: 'oklch(var(--warning))' },
  embotellado: { etiqueta: 'Embotellado', color: 'oklch(var(--info) / 0.65)' },
  salida: { etiqueta: 'Salida a granel', color: 'oklch(var(--success) / 0.75)' },
  merma: { etiqueta: 'Merma', color: 'oklch(var(--destructive))' },
  inventario: { etiqueta: 'Inventario', color: 'oklch(var(--muted-foreground))' },
  ajuste: { etiqueta: 'Ajuste', color: 'oklch(var(--muted-foreground) / 0.7)' },
  otros_lotes: { etiqueta: 'Otros lotes', color: 'oklch(var(--muted-foreground) / 0.5)' },
  otro: { etiqueta: 'Otro', color: 'oklch(var(--muted-foreground) / 0.5)' },
};
export const COLOR_VINO: Record<string, string> = { tinto: 'oklch(var(--wine-tinto))', blanco: 'oklch(var(--wine-blanco))', rosado: 'oklch(var(--wine-rosado))', naranjo: 'oklch(var(--wine-naranjo))' };
const colorLote = (c: string | null) => COLOR_VINO[c ?? ''] ?? 'oklch(var(--gold))';
const categoria = (id: string) => CATEGORIAS_RIO[id.slice(2)] ?? { etiqueta: id.slice(2), color: 'oklch(var(--muted-foreground) / 0.5)' };

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function nombrePeriodo(desde: string, periodo: string) {
  const [a, m, d] = desde.split('-');
  if (periodo === 'semana') return `${Number(d)} ${MESES[Number(m) - 1]}`;
  if (periodo === 'trimestre') return `T${Math.floor((Number(m) - 1) / 3) + 1} ${a.slice(2)}`;
  return `${MESES[Number(m) - 1]} ${a.slice(2)}`;
}

type Nodo = { id: string; x: number; y: number; h: number; color: string; etiqueta: string; valor: number; tipo: 'lote' | 'fuente' | 'destino'; b: number };
type Enlace = { de: Nodo; a: Nodo; valor: number; color: string; titulo: string };

export function Rio({ datos, resaltar }: { datos: RioDatos; resaltar?: string }) {
  const N = datos.periodos.length;
  if (!N || (!datos.flujos.length && !datos.saldos.length)) return <p className="py-6 text-center text-sm text-muted-foreground">No hay vino en el período elegido.</p>;
  const lotes = new Map(datos.lotes.map((l) => [l.id, l]));
  const saldo = new Map(datos.saldos.map((s) => [`${s.lote}:${s.b}`, Number(s.litros)]));
  const sal = (l: string, b: number) => Math.max(0, saldo.get(`${l}:${b}`) ?? 0);
  const fl = datos.flujos.map((f) => ({ ...f, litros: Number(f.litros) })).filter((f) => f.litros > 0);
  const esLote = (id: string) => lotes.has(id);
  const nombreP = (p: number) => nombrePeriodo(datos.periodos[p].desde, datos.periodo);

  // cauce que sigue (el mismo lote de un borde al siguiente)
  const sigue = new Map<string, number>();
  for (const l of lotes.keys())
    for (let p = 0; p < N; p++) {
      const sale = fl.filter((f) => f.p === p && f.de === l).reduce((s, f) => s + f.litros, 0);
      const c = sal(l, p) - sale;
      if (c > 0.005) sigue.set(`${l}:${p}`, c);
    }
  const entra = (l: string, b: number) => (b === 0 ? sal(l, 0) : (sigue.get(`${l}:${b - 1}`) ?? 0) + fl.filter((f) => f.p === b - 1 && f.a === l).reduce((s, f) => s + f.litros, 0));
  const sale = (l: string, b: number) => (b === N ? sal(l, N) : (sigue.get(`${l}:${b}`) ?? 0) + fl.filter((f) => f.p === b && f.de === l).reduce((s, f) => s + f.litros, 0));
  const valorLote = (l: string, b: number) => Math.max(entra(l, b), sale(l, b));

  // orden fijo de los cauces: por el primer borde en que aparecen
  const primero = new Map<string, number>();
  for (const l of lotes.keys()) for (let b = 0; b <= N; b++) if (valorLote(l, b) > 0.005) { primero.set(l, b); break; }
  // un lote nuevo se ubica junto a los cauces de donde viene (promedio ponderado por litros)
  const pos = new Map<string, number>();
  [...primero.keys()]
    .sort((a, b) => primero.get(a)! - primero.get(b)! || lotes.get(a)!.codigo.localeCompare(lotes.get(b)!.codigo))
    .forEach((l, i) => {
      const padres = fl.filter((f) => f.a === l && f.p === primero.get(l)! - 1 && pos.has(f.de));
      const tot = padres.reduce((s, f) => s + f.litros, 0);
      pos.set(l, tot > 0 ? padres.reduce((s, f) => s + pos.get(f.de)! * f.litros, 0) / tot + 0.5 : i + 1000);
    });
  const orden = [...pos.keys()].sort((a, b) => pos.get(a)! - pos.get(b)!);

  const PW = datos.periodo === 'semana' ? 96 : datos.periodo === 'trimestre' ? 190 : 140;
  const ML = 180, MR = 200, NW = 5, GAP = orden.length > 30 ? 3 : 7, RIO = 340, T = 30;
  const W = ML + N * PW + MR;
  const xb = (b: number) => ML + b * PW;
  const totalBorde = (b: number) => orden.reduce((s, l) => s + valorLote(l, b), 0);
  const presentes = (b: number) => orden.filter((l) => valorLote(l, b) > 0.005).length;
  const kRio = Math.min(...Array.from({ length: N + 1 }, (_, b) => b).filter((b) => totalBorde(b) > 0).map((b) => (RIO - GAP * Math.max(0, presentes(b) - 1)) / totalBorde(b)));
  const fuentesP = (p: number) => [...new Set(fl.filter((f) => f.p === p && f.de.startsWith('f:')).map((f) => f.de))];
  const destinosP = (p: number) => [...new Set(fl.filter((f) => f.p === p && f.a.startsWith('s:')).map((f) => f.a))];
  const sumaCat = (p: number, id: string) => fl.filter((f) => f.p === p && (f.de === id || f.a === id)).reduce((s, f) => s + f.litros, 0);
  const altoBanda = (p: number, ids: string[]) => ids.reduce((s, id) => s + Math.max(2, sumaCat(p, id) * kRio), 0) + 22 * ids.length;
  const ARRIBA = Math.max(30, ...Array.from({ length: N }, (_, p) => altoBanda(p, fuentesP(p))));
  const ABAJO = Math.max(30, ...Array.from({ length: N }, (_, p) => altoBanda(p, destinosP(p))));
  const y0Rio = T + ARRIBA + 16;
  const H = y0Rio + RIO + 16 + ABAJO + 8;

  // nodos de lote en cada borde, centrados en la franja del río
  const nodos = new Map<string, Nodo>();
  for (let b = 0; b <= N; b++) {
    const ls = orden.filter((l) => valorLote(l, b) > 0.005);
    const alto = ls.reduce((s, l) => s + Math.max(2, valorLote(l, b) * kRio), 0) + GAP * Math.max(0, ls.length - 1);
    let y = y0Rio + (RIO - alto) / 2;
    for (const l of ls) {
      const h = Math.max(2, valorLote(l, b) * kRio);
      const lo = lotes.get(l)!;
      nodos.set(`${l}:${b}`, { id: l, x: xb(b) - NW / 2, y, h, color: colorLote(lo.color), etiqueta: lo.codigo, valor: valorLote(l, b), tipo: 'lote', b });
      y += h + GAP;
    }
  }
  // afluentes arriba y efluentes abajo, a mitad de cada período
  for (let p = 0; p < N; p++) {
    let y = y0Rio - 16;
    for (const id of fuentesP(p).reverse()) {
      const h = Math.max(2, sumaCat(p, id) * kRio);
      y -= h;
      const c = categoria(id);
      nodos.set(`${id}:${p}`, { id, x: xb(p) + PW * 0.42, y, h, color: c.color, etiqueta: c.etiqueta, valor: sumaCat(p, id), tipo: 'fuente', b: p });
      y -= 22;
    }
    y = y0Rio + RIO + 16;
    for (const id of destinosP(p)) {
      const h = Math.max(2, sumaCat(p, id) * kRio);
      const c = categoria(id);
      nodos.set(`${id}:${p}`, { id, x: xb(p) + PW * 0.58, y, h, color: c.color, etiqueta: c.etiqueta, valor: sumaCat(p, id), tipo: 'destino', b: p });
      y += h + 22;
    }
  }

  const enlaces: Enlace[] = [];
  for (const [k, v] of sigue) {
    const [l, ps] = k.split(':');
    const p = Number(ps);
    const de = nodos.get(`${l}:${p}`), a = nodos.get(`${l}:${p + 1}`);
    if (de && a) enlaces.push({ de, a, valor: v, color: de.color, titulo: `${de.etiqueta} sigue en ${nombreP(p)}: ${litros(v)}` });
  }
  for (const f of fl) {
    const de = esLote(f.de) ? nodos.get(`${f.de}:${f.p}`) : nodos.get(`${f.de}:${f.p}`);
    const a = esLote(f.a) ? nodos.get(`${f.a}:${f.p + 1}`) : nodos.get(`${f.a}:${f.p}`);
    if (!de || !a) continue;
    const color = de.tipo === 'fuente' ? de.color : a.tipo === 'destino' ? a.color : de.color;
    enlaces.push({ de, a, valor: f.litros, color, titulo: `${de.etiqueta} → ${a.etiqueta} (${nombreP(f.p)}): ${litros(f.litros)}` });
  }

  // apilar las bandas en cada nodo según la posición del otro extremo
  const usoSal = new Map<Nodo, number>(), usoEnt = new Map<Nodo, number>();
  const conY = [...enlaces]
    .sort((a, b) => a.a.y - b.a.y || a.de.y - b.de.y)
    .map((e) => {
      const h = e.valor * kRio;
      const y0 = e.de.y + (usoSal.get(e.de) ?? 0);
      usoSal.set(e.de, (usoSal.get(e.de) ?? 0) + h);
      return { ...e, h, y0 };
    })
    .sort((a, b) => a.de.y - b.de.y || a.y0 - b.y0)
    .map((e) => {
      const y1 = e.a.y + (usoEnt.get(e.a) ?? 0);
      usoEnt.set(e.a, (usoEnt.get(e.a) ?? 0) + e.h);
      return { ...e, y1 };
    });

  const tenue = (e: { de: Nodo; a: Nodo }) => resaltar && e.de.id !== resaltar && e.a.id !== resaltar;

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Río del vino: lotes a lo largo del tiempo con sus afluentes y efluentes">
        {/* períodos */}
        {datos.periodos.map((p, i) => (
          <g key={p.i}>
            <rect x={xb(i)} y={T} width={PW} height={H - T} fill={i % 2 ? 'oklch(var(--muted) / 0.4)' : 'oklch(var(--card))'} />
            <text x={xb(i) + PW / 2} y={T - 10} textAnchor="middle" fontSize={11} fill="oklch(var(--muted-foreground))">{nombreP(i)}</text>
          </g>
        ))}
        <text x={8} y={T + 12} fontSize={10} fill="oklch(var(--muted-foreground))">afluentes ↓</text>
        <text x={8} y={y0Rio + RIO + 28} fontSize={10} fill="oklch(var(--muted-foreground))">efluentes ↓</text>
        {conY.map((e, i) => {
          const x0 = e.de.x + NW, x1 = e.a.x, mx = (x0 + x1) / 2;
          return (
            <path
              key={i}
              d={`M${x0},${e.y0} C${mx},${e.y0} ${mx},${e.y1} ${x1},${e.y1} L${x1},${e.y1 + e.h} C${mx},${e.y1 + e.h} ${mx},${e.y0 + e.h} ${x0},${e.y0 + e.h} Z`}
              fill={e.color}
              fillOpacity={tenue(e) ? 0.1 : e.de.tipo === 'lote' && e.a.tipo === 'lote' && e.de.id === e.a.id ? 0.55 : 0.42}
              className="svi-flujo transition-[fill-opacity] hover:[fill-opacity:0.8]"
            >
              <title>{e.titulo}</title>
            </path>
          );
        })}
        {[...nodos.values()].map((n) => {
          const etiquetaLote = n.tipo === 'lote' && (n.b === 0 || n.b === N || primero.get(n.id) === n.b);
          return (
            <g key={`${n.id}:${n.b}:${n.tipo}`}>
              <rect x={n.x} y={n.y} width={NW} height={n.h} rx={2} fill={n.color} opacity={resaltar && n.tipo === 'lote' && n.id !== resaltar ? 0.35 : 1}>
                <title>{`${n.etiqueta}: ${litros(n.valor)}`}</title>
              </rect>
              {n.tipo !== 'lote' && (
                <text x={n.x + NW / 2} y={n.tipo === 'fuente' ? n.y - 4 : n.y + n.h + 11} textAnchor="middle" fontSize={10} fill="oklch(var(--foreground))">
                  {n.etiqueta} <tspan fill="oklch(var(--muted-foreground))">{litros(n.valor)}</tspan>
                </text>
              )}
              {etiquetaLote && n.h >= 8 && (
                <text
                  x={n.b === N ? n.x + NW + 6 : n.b === 0 ? n.x - 6 : n.x + NW + 4}
                  y={n.y + Math.min(n.h / 2, 10) + 3}
                  textAnchor={n.b === 0 ? 'end' : 'start'}
                  fontSize={11}
                  fill="oklch(var(--foreground))"
                  fontWeight={n.id === resaltar ? 700 : 500}
                >
                  {n.etiqueta}
                  {(n.b === 0 || n.b === N) && <tspan fill="oklch(var(--muted-foreground))" fontWeight={400}>{` ${litros(n.valor)}`}</tspan>}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// Resumen por lote del río (vista de tabla del gráfico)
export function resumenRio(datos: RioDatos) {
  const N = datos.periodos.length;
  return datos.lotes
    .map((l) => {
      const s = (b: number) => Number(datos.saldos.find((x) => x.lote === l.id && x.b === b)?.litros ?? 0);
      const f = datos.flujos.map((x) => ({ ...x, litros: Number(x.litros) }));
      return {
        ...l,
        inicio: s(0),
        afluentes: f.filter((x) => x.a === l.id && x.de.startsWith('f:')).reduce((a, x) => a + x.litros, 0),
        deLotes: f.filter((x) => x.a === l.id && !x.de.startsWith('f:')).reduce((a, x) => a + x.litros, 0),
        aLotes: f.filter((x) => x.de === l.id && !x.a.startsWith('s:')).reduce((a, x) => a + x.litros, 0),
        efluentes: f.filter((x) => x.de === l.id && x.a.startsWith('s:')).reduce((a, x) => a + x.litros, 0),
        fin: s(N),
      };
    })
    .sort((a, b) => b.fin - a.fin || a.codigo.localeCompare(b.codigo));
}
