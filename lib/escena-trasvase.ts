// Modelo de presentación del trasvase (migracion-svi, operaciones-animadas.md).
// Solo arma lo que se DIBUJA a partir de lo que la persona eligió y de los datos que ya trae
// el formulario (capacidad y litros de v_vasijas). No valida reglas de negocio: eso lo hace
// registrar_movimiento_vino en la base. Mirar la vista previa no mueve ni un litro.

export type VasijaEscena = { codigo: string; tipo: string | null; capacidad: number | null; litros: number | null };
export type SalidaEscena = { vasija_id: string; lote: string; litros: number };
export type EntradaEscena = { vasija_id: string; litros: number };

export type NodoEscena = {
  id: string; codigo: string; tipo: string | null;
  capacidad: number | null; antes: number | null; despues: number | null;
  pctAntes: number | null; pctDespues: number | null;
  litros: number; // lo que sale (origen) o entra (destino)
};
export type AporteEscena = { lote: string; vasija: string; litros: number; pct: number };
export type Escena = {
  estado: 'vacia' | 'invalida' | 'sin_datos' | 'ok';
  motivo?: string;
  origenes: NodoEscena[];
  destinos: NodoEscena[];
  aportes: AporteEscena[];
  total: number;
  firma: string; // cambia con la selección: reinicia la escena
};

const redondeo = (n: number) => Math.round(n * 100) / 100;
const pct = (l: number | null, c: number | null) => (l == null || c == null || c <= 0 ? null : Math.round((l * 1000) / c) / 10);
const valido = (n: number) => Number.isFinite(n) && n > 0;

export function armarEscena(salidas: SalidaEscena[], entradas: EntradaEscena[], vasijas: Map<string, VasijaEscena>): Escena {
  const sal = salidas.filter((s) => s.vasija_id);
  const ent = entradas.filter((e) => e.vasija_id);
  const firma = JSON.stringify([sal.map((s) => [s.vasija_id, s.lote, s.litros]), ent.map((e) => [e.vasija_id, e.litros])]);
  const vacia: Escena = { estado: 'vacia', origenes: [], destinos: [], aportes: [], total: 0, firma };
  if (!sal.length || !ent.length) return vacia;
  if (sal.some((s) => !valido(s.litros)) || ent.some((e) => !valido(e.litros))) {
    return { ...vacia, estado: 'invalida', motivo: 'Cargá litros mayores que cero en cada renglón.' };
  }

  const totalSale = redondeo(sal.reduce((a, s) => a + s.litros, 0));
  const totalEntra = redondeo(ent.reduce((a, e) => a + e.litros, 0));

  // cambio neto por vasija (una vasija puede estar en los dos lados)
  const neto = new Map<string, number>();
  for (const s of sal) neto.set(s.vasija_id, (neto.get(s.vasija_id) ?? 0) - s.litros);
  for (const e of ent) neto.set(e.vasija_id, (neto.get(e.vasija_id) ?? 0) + e.litros);

  const nodo = (id: string, litros: number): NodoEscena => {
    const v = vasijas.get(id);
    const cap = v?.capacidad != null && v.capacidad > 0 ? v.capacidad : null;
    const antes = v?.litros ?? null;
    const despues = antes == null ? null : redondeo(antes + (neto.get(id) ?? 0));
    return { id, codigo: v?.codigo ?? '?', tipo: v?.tipo ?? null, capacidad: cap, antes, despues, pctAntes: pct(antes, cap), pctDespues: pct(despues, cap), litros: redondeo(litros) };
  };
  const agrupar = (xs: { vasija_id: string; litros: number }[]) => {
    const m = new Map<string, number>();
    for (const x of xs) m.set(x.vasija_id, (m.get(x.vasija_id) ?? 0) + x.litros);
    return [...m.entries()].map(([id, l]) => nodo(id, l));
  };
  const origenes = agrupar(sal);
  const destinos = agrupar(ent);
  const aportes: AporteEscena[] = totalSale > 0
    ? sal.map((s) => ({ lote: s.lote, vasija: vasijas.get(s.vasija_id)?.codigo ?? '?', litros: redondeo(s.litros), pct: Math.round((s.litros * 1000) / totalSale) / 10 }))
    : [];
  const base = { origenes, destinos, aportes, total: totalSale, firma };

  if (Math.abs(totalSale - totalEntra) >= 0.005) return { ...base, estado: 'invalida', motivo: 'Lo que sale y lo que entra tiene que coincidir.' };
  const todos = [...origenes, ...destinos];
  if (todos.some((n) => n.capacidad == null || n.antes == null)) {
    return { ...base, estado: 'sin_datos', motivo: 'Falta la capacidad o el contenido de alguna vasija: no se dibujan los niveles.' };
  }
  const negativa = todos.find((n) => (n.despues ?? 0) < -0.005);
  if (negativa) return { ...base, estado: 'invalida', motivo: `${negativa.codigo} no tiene tanto vino.` };
  const rebalsa = todos.find((n) => (n.despues ?? 0) > (n.capacidad ?? 0) + 0.005);
  if (rebalsa) return { ...base, estado: 'invalida', motivo: `No entra en ${rebalsa.codigo} (capacidad ${rebalsa.capacidad} L).` };
  return { ...base, estado: 'ok' };
}

/** Resumen en texto (lector de pantalla y «reducir movimiento»). */
export function resumenEscena(e: Escena): string {
  if (e.estado === 'vacia') return 'Elegí de dónde sale el vino, a dónde va y cuántos litros.';
  if (e.estado !== 'ok') return e.motivo ?? '';
  const linea = (n: NodoEscena) => `${n.codigo} pasa de ${n.antes} L a ${n.despues} L`;
  return [...e.origenes, ...e.destinos].map(linea).join('; ') + '.';
}
