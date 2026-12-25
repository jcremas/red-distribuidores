'use client';

import { useEffect, useRef, useState } from 'react';
import { CartelArriba } from '@/components/svi/cartel';
import { FotoProducto } from './foto-producto';

// Vista previa de la tarjeta de la tienda mientras se edita un producto. Lee los campos del formulario
// que la contiene (por su name=) y la foto elegida (evento EVENTO_FOTO de SubirFotoProducto).
// Solo dibuja: no guarda nada. El precio depende de la lista de cada cliente, por eso no se muestra.
export const EVENTO_FOTO = 'svi-foto-producto';

type Datos = { marca: string; nombre: string; varietal: string; color: string; descripcion: string; cartel: string; formato: number; porCaja: number; foto: string | null; alt?: string; borrador?: boolean };

export function VistaPreviaProducto({ inicial }: { inicial: Datos }) {
  const [d, setD] = useState<Datos>(inicial);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const leer = () => {
      const v = (n: string) => ((form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '').trim();
      setD((x) => ({ ...x, marca: v('marca'), nombre: v('nombre'), varietal: v('varietal'), color: v('color'), descripcion: v('descripcion_tienda'), cartel: v('cartel_tienda'), porCaja: Number(v('unidades_por_caja')) || 0, alt: v('imagen_alt'),
        borrador: (form.elements.namedItem('en_tienda') as HTMLInputElement | null)?.checked === false }));
    };
    const foto = (e: Event) => setD((x) => ({ ...x, foto: (e as CustomEvent<string | null>).detail }));
    form.addEventListener('input', leer);
    form.addEventListener('change', leer);
    form.addEventListener(EVENTO_FOTO, foto);
    return () => { form.removeEventListener('input', leer); form.removeEventListener('change', leer); form.removeEventListener(EVENTO_FOTO, foto); };
  }, []);

  return (
    <div ref={ref} aria-live="polite">
      <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Así lo ve el cliente</p>
      {d.borrador && <p className="mb-2 rounded-md border border-border bg-muted px-2 py-1.5 text-xs text-foreground">Borrador: hoy no aparece en la tienda.</p>}
      <article className="card-soft flex flex-col overflow-hidden">
        <div className="relative grid h-48 place-items-center bg-gradient-to-b from-muted to-card">
          <CartelArriba>{d.cartel}</CartelArriba>
          <FotoProducto p={{ marca: d.marca || 'Marca', nombre: d.nombre, varietal: d.varietal, color: d.color || null, foto: d.foto, alt: d.alt }} className="h-40" />
        </div>
        <div className="flex flex-col gap-1.5 p-4">
          <p className="flex items-center gap-1.5 truncate text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            {d.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `oklch(var(--wine-${d.color}))` }} aria-hidden />}
            {d.marca || 'Marca'}
          </p>
          <h3 className="font-display text-xl font-semibold leading-tight text-foreground">{d.nombre || 'Nombre del vino'}</h3>
          <p className="text-xs text-muted-foreground">{d.varietal ? `${d.varietal} · ` : ''}{d.formato} ml{d.porCaja ? ` · caja de ${d.porCaja}` : ''}</p>
          {d.descripcion && <p className="line-clamp-3 text-sm text-foreground/80">{d.descripcion}</p>}
          <p className="pt-2 text-xs text-muted-foreground">El precio sale de la lista de cada cliente.</p>
        </div>
      </article>
    </div>
  );
}
