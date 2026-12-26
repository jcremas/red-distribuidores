/**
 * Qué respuesta de la base cuenta como «no se pudo cargar» (lógica pura, con pruebas).
 *
 * PostgREST devuelve 200 con una lista vacía cuando RLS no deja ver filas: eso NO es una falla.
 * Un permiso que falta (401/403) o un dato mal enviado (400, 404, 409) tampoco: son errores de la
 * consulta, no de la carga, y la pantalla ya los resolvía así. Lo que se marca es lo que deja la
 * pantalla con listas vacías o totales en $0 que no son reales:
 *  - 57014 statement_timeout (la base cortó la consulta a los 8 s; PostgREST responde 500),
 *  - cualquier 5xx (base caída, reinicio, proxy) y 408 / 429 (tiempo de espera, demasiados pedidos),
 *  - que la conexión no llegue a responder (fetch tira error).
 */
export type FallaCarga = { motivo: 'tiempo' | 'servidor' | 'conexion'; recurso: string };

export function clasificarRespuesta(status: number, codigo?: string | null): FallaCarga['motivo'] | null {
  if (codigo === '57014') return 'tiempo';
  if (status === 408 || status === 504) return 'tiempo';
  if (status === 429 || status >= 500) return 'servidor';
  return null;
}

/** «/rest/v1/v_saldos?select=*» → «v_saldos»; «/rest/v1/rpc/resumen_cheques» → «resumen_cheques». Solo la API de datos. */
export function recursoDeUrl(url: string): string | null {
  let ruta: string;
  try { ruta = new URL(url).pathname; } catch { return null; }
  const m = ruta.match(/^\/rest\/v1\/(?:rpc\/)?([^/]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}
