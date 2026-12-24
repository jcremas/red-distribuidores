// Agrupa las vasijas del mapa por establecimiento y nave (sector), siempre por ID: dos establecimientos
// pueden tener una nave con el mismo nombre. Las barricas con `grupo` se muestran como una sola ficha
// (suma de litros y capacidad oficiales de v_vasijas); el resto, una ficha por vasija.
// Sin imports: se prueba con `node --experimental-strip-types --test lib/__pruebas__`.

export type VasijaMapaFila = {
  id: string; codigo: string; tipo: string | null; grupo: string | null; capacidad_l: number; litros: number;
  ocupacion_pct: number | null; estado: string; lotes: number | null; lote_codigo: string | null; lote_color: string | null;
  establecimiento_id: string; establecimiento: string; sector_id: string; sector: string;
};
export type FichaMapa = {
  id: string; codigo: string; tipo: string | null; capacidad_l: number; litros: number; ocupacion_pct: number | null;
  estado: string; lotes: number | null; lote_codigo: string | null; lote_color: string | null;
  href: string; barricas?: number;
};
export type NaveMapa = { id: string; nombre: string; vasijas: number; litros: number; capacidad: number; libres: number; fichas: FichaMapa[] };
export type EstablecimientoMapa = { id: string; nombre: string; vasijas: number; litros: number; capacidad: number; naves: NaveMapa[] };

const n = (x: number | string | null | undefined) => Number(x ?? 0) || 0;

/** Ficha de un grupo de barricas: suma litros y capacidad; un solo lote o color si todas coinciden. */
export function fichaGrupo(grupo: string, barricas: VasijaMapaFila[]): FichaMapa {
  const litros = barricas.reduce((s, b) => s + n(b.litros), 0);
  const capacidad = barricas.reduce((s, b) => s + n(b.capacidad_l), 0);
  const sinDatos = barricas.some((b) => b.ocupacion_pct == null);
  const conVino = barricas.filter((b) => n(b.litros) > 0);
  const codigos = new Set(conVino.flatMap((b) => (b.lote_codigo ?? '').split(' + ').filter(Boolean)));
  const colores = new Set(conVino.map((b) => b.lote_color ?? ''));
  const sinLote = conVino.some((b) => !b.lote_codigo);
  return {
    id: `grupo:${barricas[0].sector_id}:${grupo}`,
    codigo: grupo,
    tipo: 'barrica',
    capacidad_l: capacidad,
    litros,
    ocupacion_pct: sinDatos || capacidad <= 0 ? null : Math.round((litros * 1000) / capacidad) / 10,
    estado: barricas.every((b) => b.estado === 'operativa') ? 'operativa' : 'mixto',
    lotes: codigos.size,
    lote_codigo: sinLote ? null : codigos.size === 1 ? [...codigos][0] : codigos.size > 1 ? [...codigos].join(' + ') : null,
    lote_color: colores.size === 1 ? [...colores][0] || null : null,
    href: `/bodega/barricas?g=${encodeURIComponent(grupo)}`,
    barricas: barricas.length,
  };
}

export function agruparMapa(filas: VasijaMapaFila[]): EstablecimientoMapa[] {
  const ests = new Map<string, EstablecimientoMapa>();
  const navesFilas = new Map<string, VasijaMapaFila[]>();
  for (const v of filas) {
    if (!ests.has(v.establecimiento_id)) ests.set(v.establecimiento_id, { id: v.establecimiento_id, nombre: v.establecimiento, vasijas: 0, litros: 0, capacidad: 0, naves: [] });
    const e = ests.get(v.establecimiento_id)!;
    e.vasijas += 1; e.litros += n(v.litros); e.capacidad += n(v.capacidad_l);
    const clave = `${v.establecimiento_id}|${v.sector_id}`;
    if (!navesFilas.has(clave)) {
      navesFilas.set(clave, []);
      e.naves.push({ id: v.sector_id, nombre: v.sector, vasijas: 0, litros: 0, capacidad: 0, libres: 0, fichas: [] });
    }
    navesFilas.get(clave)!.push(v);
  }
  for (const e of ests.values()) {
    for (const nave of e.naves) {
      const fs = navesFilas.get(`${e.id}|${nave.id}`) ?? [];
      nave.vasijas = fs.length;
      nave.litros = fs.reduce((s, v) => s + n(v.litros), 0);
      nave.capacidad = fs.reduce((s, v) => s + n(v.capacidad_l), 0);
      nave.libres = fs.filter((v) => n(v.litros) <= 0 && v.estado === 'operativa' && v.ocupacion_pct != null).length;
      const grupos = new Map<string, VasijaMapaFila[]>();
      for (const v of fs) {
        if (v.tipo === 'barrica' && v.grupo) {
          if (!grupos.has(v.grupo)) { grupos.set(v.grupo, []); nave.fichas.push({ id: `pendiente:${v.grupo}` } as FichaMapa); }
          grupos.get(v.grupo)!.push(v);
        } else {
          nave.fichas.push({
            id: v.id, codigo: v.codigo, tipo: v.tipo, capacidad_l: n(v.capacidad_l), litros: n(v.litros), ocupacion_pct: v.ocupacion_pct,
            estado: v.estado, lotes: v.lotes, lote_codigo: v.lote_codigo, lote_color: v.lote_color, href: `/bodega/vasijas/${v.id}`,
          });
        }
      }
      // el grupo ocupa el lugar de su primera barrica
      nave.fichas = nave.fichas.map((f) => (f.id.startsWith('pendiente:') ? fichaGrupo(f.id.slice(10), grupos.get(f.id.slice(10))!) : f));
    }
  }
  return [...ests.values()];
}
