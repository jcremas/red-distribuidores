import { Botella } from './botella';

// Foto original del producto si está cargada; si no, la botella ilustrada con el color del vino.
// La foto no se recorta ni se retoca: se muestra entera (object-contain).
export function FotoProducto({ p, className = 'h-40' }: {
  p: { marca: string; nombre: string; varietal?: string | null; color?: string | null; foto?: string | null; alt?: string | null };
  className?: string;
}) {
  if (p.foto) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={p.foto} alt={p.alt?.trim() || `${p.marca} ${p.nombre}`} loading="lazy" decoding="async" className={`w-auto max-w-full object-contain drop-shadow-md ${className}`} />;
  }
  return <Botella marca={p.marca} detalle={p.varietal} color={p.color} className={className} />;
}
