// Botella ilustrada: la alternativa cuando el producto no tiene foto (todavía no hay fotos de producto en el sistema).
// No usa el color del vino porque el producto no lo tiene cargado: vidrio oscuro neutro con la etiqueta de la marca.
export function Botella({ marca, detalle, className = 'h-40' }: { marca: string; detalle?: string | null; className?: string }) {
  const inicial = marca.trim().slice(0, 1).toUpperCase();
  return (
    <svg viewBox="0 0 60 200" className={`svi-botella w-auto drop-shadow-sm ${className}`} role="img" aria-label={`Botella de ${marca}${detalle ? ` ${detalle}` : ''} (ilustración)`}>
      <path d="M24 4h12v8c0 2 1 3 1 6v30c0 10 14 16 14 34v108c0 4-3 6-6 6H15c-3 0-6-2-6-6V82c0-18 14-24 14-34V18c0-3 1-4 1-6z" className="svi-vidrio" />
      <rect x="23" y="2" width="14" height="13" rx="2" className="fill-primary" />
      <path d="M17 60c2-4 4-6 5-9" className="svi-brillo" fill="none" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="14" y="104" width="32" height="56" rx="3" className="fill-card" />
      <rect x="14" y="104" width="32" height="56" rx="3" fill="none" className="stroke-border" strokeWidth="0.8" />
      <text x="30" y="128" textAnchor="middle" className="fill-primary font-display" fontSize="15" fontWeight="600">{inicial}</text>
      <line x1="20" y1="136" x2="40" y2="136" className="stroke-border" strokeWidth="0.8" />
      <text x="30" y="146" textAnchor="middle" className="fill-muted-foreground" fontSize="4.6" letterSpacing="0.6">{marca.toUpperCase().slice(0, 14)}</text>
    </svg>
  );
}
