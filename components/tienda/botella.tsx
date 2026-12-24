// Botella ilustrada: se usa cuando el producto no tiene su foto original cargada.
// El vidrio toma el color del vino del producto (0050); sin color, vidrio oscuro.
const VIDRIO: Record<string, string> = { blanco: 'oklch(var(--wine-blanco))', rosado: 'oklch(var(--wine-rosado))', naranjo: 'oklch(var(--wine-naranjo))' };
export function Botella({ marca, detalle, color, className = 'h-40' }: { marca: string; detalle?: string | null; color?: string | null; className?: string }) {
  const palabras = marca.trim().split(/\s+/).slice(0, 2);
  return (
    <svg viewBox="0 0 70 240" className={`svi-botella w-auto drop-shadow-md ${className}`} role="img" aria-label={`Botella de ${marca}${detalle ? ` ${detalle}` : ''} (ilustración)`}>
      {/* vidrio */}
      <path d="M28 30c0-6 0-10 1-12h12c1 2 1 6 1 12v26c0 10 4 15 9 22 5 8 9 13 9 27v118c0 5-4 9-9 9H19c-5 0-9-4-9-9V105c0-14 4-19 9-27 5-7 9-12 9-22z" className="svi-vidrio" style={color && VIDRIO[color] ? { fill: VIDRIO[color] } : undefined} />
      {/* cápsula */}
      <path d="M28.5 4h13v34c0 2-1 3-2.5 3h-8c-1.5 0-2.5-1-2.5-3z" className="fill-gold" />
      <path d="M28.5 30h13" className="stroke-sidebar/30" strokeWidth="0.8" />
      {/* brillos */}
      <path d="M16 112v96" className="svi-brillo" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M22 84c2-4 4-6 6-9" className="svi-brillo" strokeWidth="2" strokeLinecap="round" fill="none" />
      {/* etiqueta */}
      <rect x="15" y="128" width="40" height="62" rx="1.5" className="fill-sidebar" />
      <rect x="18" y="131" width="34" height="56" rx="1" fill="none" className="stroke-gold" strokeWidth="0.7" />
      {palabras.map((w, i) => (
        <text key={i} x="35" y={palabras.length > 1 ? 152 + i * 9 : 157} textAnchor="middle" className="fill-sidebar-foreground font-display" fontSize={w.length > 7 ? 6.5 : 8}>{w}</text>
      ))}
      <line x1="27" y1="172" x2="43" y2="172" className="stroke-gold" strokeWidth="0.5" />
      {detalle && <text x="35" y="179" textAnchor="middle" className="fill-gold" fontSize="3.6" letterSpacing="0.5">{detalle.toUpperCase().slice(0, 16)}</text>}
    </svg>
  );
}
