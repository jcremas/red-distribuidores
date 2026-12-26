'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { RotateCcw } from 'lucide-react';

/** Vuelve a pedir la misma pantalla al servidor (conserva la URL y los filtros). */
export function Reintentar() {
  const router = useRouter();
  const [cargando, iniciar] = useTransition();
  return (
    <button type="button" onClick={() => iniciar(() => router.refresh())} disabled={cargando}
      className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-destructive/30 bg-card px-3 text-sm font-medium text-destructive hover:bg-destructive/5 disabled:opacity-60 md:min-h-9">
      <RotateCcw className={`mr-2 h-4 w-4 ${cargando ? 'animate-spin' : ''}`} aria-hidden />{cargando ? 'Cargando…' : 'Reintentar'}
    </button>
  );
}
