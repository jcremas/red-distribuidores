// Búsqueda de texto en la base: el texto del usuario se limpia antes de armar el filtro de PostgREST
// (solo letras, números, espacios y . ' -), así no puede cortar ni agregar condiciones a `.or()`.
export function limpiarBusqueda(q?: string | null): string {
  return (q ?? '').replace(/[^\p{L}\p{N} .'-]/gu, ' ').trim().slice(0, 60);
}

/** `col1.ilike.%texto%,col2.ilike.%texto%` para `.or()`; el texto ya tiene que venir limpio. */
export function orIlike(columnas: string[], limpio: string): string {
  return columnas.map((c) => `${c}.ilike.%${limpio}%`).join(',');
}
