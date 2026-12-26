import { cache } from 'react';
import { clasificarRespuesta, recursoDeUrl, type FallaCarga } from './falla-carga';

/**
 * Lecturas de la base que fallaron durante el armado de ESTA página (un registro por pedido,
 * `cache` de React). Las anota el `fetch` del cliente de Supabase del servidor y las muestra
 * `AvisoFallaCarga` (dentro de `Encabezado`). Fuera de una página (acciones, middleware) el
 * registro es nuevo en cada llamada y no se muestra en ningún lado: no cambia nada.
 */
export const fallasDelPedido = cache((): { lista: FallaCarga[]; mostrado: boolean } => ({ lista: [], mostrado: false }));

/** `fetch` que no cambia la respuesta: solo anota las fallas de carga. */
export const fetchVigilado: typeof fetch = async (entrada, init) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
  const recurso = recursoDeUrl(url);
  try {
    const r = await fetch(entrada, init);
    if (recurso && r.status >= 400) {
      let codigo: string | null = null;
      if (r.status >= 500) {
        try { codigo = ((await r.clone().json()) as { code?: string })?.code ?? null; } catch { /* sin cuerpo JSON */ }
      }
      const motivo = clasificarRespuesta(r.status, codigo);
      if (motivo) {
        fallasDelPedido().lista.push({ motivo, recurso });
        console.error(`[carga] ${recurso}: ${r.status} ${codigo ?? ''}`.trim());
      }
    }
    return r;
  } catch (e) {
    if (recurso) {
      fallasDelPedido().lista.push({ motivo: 'conexion', recurso });
      console.error(`[carga] ${recurso}: sin respuesta`);
    }
    throw e;
  }
};
