// Lee una consulta completa en tandas de 1000 filas (el máximo que devuelve la API de Supabase).
// Sin esto, una consulta sin tope se corta en 1000 sin avisar.
// La consulta tiene que tener un orden total (terminar en una columna única, como id): si no,
// dos tandas pueden repetir o saltear filas.

type Tanda<T> = { range(desde: number, hasta: number): PromiseLike<{ data: T[] | null; error: { message: string } | null }> };

export const TANDA = 1000;
/** Tope de seguridad: más filas que esto se rechaza con un mensaje para acotar con filtros. */
export const TOPE_FILAS = 50000;

export class DemasiadasFilas extends Error {}

export async function traerTodo<T>(armar: () => Tanda<T>, tope = TOPE_FILAS): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += TANDA) {
    const { data, error } = await armar().range(desde, desde + TANDA - 1);
    if (error) throw new Error(error.message);
    filas.push(...(data ?? []));
    if (!data || data.length < TANDA) return filas;
    if (filas.length >= tope) throw new DemasiadasFilas(`Hay más de ${tope.toLocaleString('es-AR')} registros: acotá con los filtros (fechas, distribuidor) y volvé a exportar.`);
  }
}

/** Las primeras `n` filas en tandas de 1000 (para páginas profundas de una lista que une dos consultas). */
export async function traerPrimeros<T>(armar: () => Tanda<T>, n: number): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; desde < n; desde += TANDA) {
    const hasta = Math.min(desde + TANDA, n) - 1;
    const { data, error } = await armar().range(desde, hasta);
    if (error) throw new Error(error.message);
    filas.push(...(data ?? []));
    if (!data || data.length < hasta - desde + 1) break;
  }
  return filas;
}
