import type { Cartera } from '@/lib/cartera';

/** Selector de cartera para los formularios de filtro (GET). Va dentro de <FormFiltros>. */
export function FiltroCartera({ c }: { c: Cartera }) {
  if (!c.vendedores.length) return null;
  const mia = c.vendedores.some((x) => x.id === c.yo);
  return (
    <select name="v" defaultValue={c.v} className="input" title="Cartera del vendedor">
      <option value="">Todas las carteras</option>
      {mia && <option value={c.yo}>Mi cartera</option>}
      {c.vendedores.filter((x) => x.id !== c.yo).map((x) => <option key={x.id} value={x.id}>Cartera de {x.nombre}</option>)}
    </select>
  );
}
