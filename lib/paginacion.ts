// Paginación de listas: la página va en la URL (`pagina`) y la base devuelve solo esa porción
// (`.range()` + `count: 'exact'`), así una lista larga nunca se corta en 1000 filas sin avisar.

export const POR_PAGINA = 50;

/** Número de página de la URL: entero desde 1; cualquier otra cosa es la 1. */
export function numeroPagina(v?: string | null): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 1;
}

/** Desde y hasta (inclusive) para `.range()`. */
export function rangoPagina(pagina: number, por = POR_PAGINA): [number, number] {
  const desde = (pagina - 1) * por;
  return [desde, desde + por - 1];
}

export function totalPaginas(total: number, por = POR_PAGINA): number {
  return Math.max(1, Math.ceil(total / por));
}

/**
 * Página de dos listas unidas. Cada lista trae sus primeras `pagina × por` filas en el mismo orden
 * (`cmp`): con eso alcanza para saber cuáles van en esa página de la unión.
 */
export function paginaDeUnion<T>(a: T[], b: T[], cmp: (x: T, y: T) => number, pagina: number, por = POR_PAGINA): T[] {
  const [desde, hasta] = rangoPagina(pagina, por);
  return [...a, ...b].sort(cmp).slice(desde, hasta + 1);
}
