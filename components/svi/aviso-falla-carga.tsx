import { TriangleAlert } from 'lucide-react';
import { fallasDelPedido } from '@/lib/fallas-carga-pedido';
import { Reintentar } from './reintentar';

/**
 * Aviso «No se pudo cargar todo» arriba de la pantalla cuando alguna lectura de la base falló por
 * tiempo, por el servidor o por la conexión (ver lib/falla-carga.ts). Sin esto, una consulta que se
 * corta a los 8 s se ve como una lista vacía o un total en $0. Va dentro de `Encabezado`, que se
 * dibuja después de las lecturas de la página; se muestra una sola vez por pantalla.
 */
export function AvisoFallaCarga() {
  const f = fallasDelPedido();
  if (!f.lista.length || f.mostrado) return null;
  f.mostrado = true;
  const tiempo = f.lista.some((x) => x.motivo === 'tiempo');
  return (
    <div role="alert" data-no-comparar className="mb-4 flex flex-col gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center print:hidden">
      <TriangleAlert className="hidden h-5 w-5 shrink-0 sm:block" aria-hidden />
      <p className="min-w-0 flex-1">
        <strong className="font-semibold">No se pudo cargar todo.</strong>{' '}
        {tiempo ? 'La base tardó demasiado en responder.' : 'La base no respondió.'}{' '}
        Lo que ves puede estar incompleto: una lista vacía o un total en $0 acá no son datos reales.
      </p>
      <Reintentar />
    </div>
  );
}
