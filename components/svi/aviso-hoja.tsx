'use client';
import { useSearchParams } from 'next/navigation';

/** El resultado de la última acción (?ok= / ?error=) dentro de la ficha lateral: si no, queda tapado detrás. */
export function AvisoHoja() {
  const sp = useSearchParams();
  const error = sp.get('error');
  const ok = sp.get('ok');
  if (error) return <div role="alert" className="mx-6 mt-4 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>;
  if (ok) return <div role="status" className="mx-6 mt-4 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-success">{ok}</div>;
  return null;
}
