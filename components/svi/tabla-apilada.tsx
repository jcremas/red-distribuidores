import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';

/**
 * Tabla de la PC que en el celular se apila: cada renglón es una tarjeta y cada celda muestra
 * el título de su columna a la izquierda (`data-etiqueta`, sale del <th> de la misma posición).
 * Es el reemplazo de `Tabla` (components/ui) para las tablas de detalle; para las listas
 * principales sigue siendo mejor `ListaAdaptable` con una `FilaTarjeta` pensada para el celular.
 * Celdas sin título (las de acciones) quedan a lo ancho. Mismo contenido en los dos tamaños:
 * nada se duplica, así que un formulario dentro de una celda sigue siendo uno solo.
 */
type ConHijos = ReactElement<{ children?: ReactNode; className?: string; colSpan?: number; 'data-etiqueta'?: string }>;

const texto = (n: ReactNode): string => {
  if (n == null || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(texto).join('');
  if (isValidElement(n)) return texto((n as ConHijos).props.children);
  return '';
};
const elementos = (n: ReactNode) => Children.toArray(n).filter(isValidElement) as ConHijos[];

/** `alRas`: para una tabla que ya va pegada al borde de su tarjeta (sin el margen negativo del Panel). */
export function TablaApilada({ children, className = '', alRas = false }: { children: ReactNode; className?: string; alRas?: boolean }) {
  const partes = elementos(children);
  const cabeza = partes.find((p) => p.type === 'thead');
  const filaCabeza = cabeza ? elementos(cabeza.props.children).find((p) => p.type === 'tr') : undefined;
  // un th con colSpan ocupa varias posiciones
  const titulos: string[] = [];
  for (const th of filaCabeza ? elementos(filaCabeza.props.children) : []) {
    const t = texto(th.props.children).trim();
    for (let i = 0; i < (Number(th.props.colSpan) || 1); i++) titulos.push(i ? '' : t);
  }
  const marcarFila = (tr: ConHijos) => {
    let col = 0;
    return cloneElement(tr, {}, elementos(tr.props.children).map((td) => {
      const t = titulos[col] ?? '';
      col += Number(td.props.colSpan) || 1;
      return td.type === 'td' && t && !td.props['data-etiqueta'] ? cloneElement(td, { 'data-etiqueta': t }) : td;
    }));
  };
  const marcar = (nodo: ConHijos): ReactNode => {
    if (nodo.type === 'tr') return marcarFila(nodo);
    if (nodo.type === 'tbody' || nodo.type === 'tfoot') return cloneElement(nodo, {}, elementos(nodo.props.children).map((tr) => (tr.type === 'tr' ? marcarFila(tr) : tr)));
    return nodo;
  };
  return (
    <div className={`${alRas ? 'max-md:px-4' : '-mx-5 max-md:mx-0'} overflow-x-auto max-md:overflow-visible`}>
      <table className={`tabla tabla-apilada min-w-full text-sm ${className}`}>{partes.map(marcar)}</table>
    </div>
  );
}
