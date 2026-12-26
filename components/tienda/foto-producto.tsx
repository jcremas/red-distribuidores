import { Botella } from './botella';

// Foto original del producto si está cargada; si no, la botella ilustrada con el color del vino.
// La foto no se recorta ni se retoca: se muestra entera (object-contain).
// `chica`: tarjetas y renglones usan la miniatura de 480 px (0063) si está; si no, la copia de siempre.
export function FotoProducto({ p, className = 'h-40', chica = false }: {
  p: { marca: string; nombre: string; varietal?: string | null; color?: string | null; foto?: string | null; miniatura?: string | null; alt?: string | null };
  className?: string; chica?: boolean;
}) {
  const src = (chica && p.miniatura) || p.foto;
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={p.alt?.trim() || `${p.marca} ${p.nombre}`} loading="lazy" decoding="async" className={`w-auto max-w-full object-contain drop-shadow-md ${className}`} />;
  }
  return <Botella marca={p.marca} detalle={p.varietal} color={p.color} className={className} />;
}

/** Miniatura para renglones de pedidos: la misma foto o botella en una caja fija, decorativa (el nombre va al lado). */
export function MiniaturaProducto({ p, className = 'h-12 w-9' }: {
  p?: { marca: string; nombre: string; varietal?: string | null; color?: string | null; foto?: string | null; miniatura?: string | null; alt?: string | null } | null;
  className?: string;
}) {
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-md bg-gradient-to-b from-muted to-card ${className}`} aria-hidden>
      {p ? <FotoProducto p={{ ...p, alt: '' }} className="h-full" chica /> : <Botella marca="" className="h-full" />}
    </span>
  );
}
