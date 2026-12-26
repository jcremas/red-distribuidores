'use client';

import { RotateCcw, TriangleAlert } from 'lucide-react';
import Link from 'next/link';

// Esqueleto con la forma real de una pantalla: encabezado, indicadores y filas. Sin spinner.
export function EsqueletoPantalla({ tarjetas = 3, filas = 6 }: { tarjetas?: number; filas?: number }) {
  return (
    <div className="animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Cargando">
      <div className="mb-6 space-y-2">
        <div className="h-3 w-24 rounded bg-muted" />
        <div className="h-8 w-64 max-w-full rounded-lg bg-muted" />
        <div className="h-3 w-80 max-w-full rounded bg-muted" />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: tarjetas }, (_, i) => <div key={i} className="card-soft h-20" />)}
      </div>
      <div className="card-soft divide-y divide-border">
        {Array.from({ length: filas }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3.5">
            <div className="h-3 w-1/4 rounded bg-muted" />
            <div className="h-3 w-1/3 rounded bg-muted" />
            <div className="ml-auto h-3 w-16 rounded bg-muted" />
          </div>
        ))}
      </div>
      <span className="sr-only">Cargando…</span>
    </div>
  );
}

// Error de una pantalla en palabras del usuario, con Reintentar.
export function ErrorPantalla({ reset, inicio = '/' }: { reset: () => void; inicio?: string }) {
  return (
    <div role="alert" className="card-soft mx-auto mt-10 max-w-md p-6 text-center">
      <TriangleAlert className="mx-auto h-8 w-8 text-destructive" aria-hidden />
      <h1 className="mt-3 font-display text-2xl font-semibold text-foreground">No pudimos mostrar esta pantalla</h1>
      <p className="mt-2 text-sm text-muted-foreground">Puede ser la conexión, un problema momentáneo o una versión nueva del sistema. Lo que ya estaba guardado no se perdió.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => { reset(); location.reload(); }} className="btn"><RotateCcw className="mr-2 h-4 w-4" aria-hidden />Reintentar</button>
        <Link href={inicio} className="btn-sec">Ir al inicio</Link>
      </div>
    </div>
  );
}
