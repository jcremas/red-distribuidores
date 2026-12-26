/**
 * Carteles de promoción de la tienda del distribuidor (/pedidos/tienda). Solo presentación: el descuento y las
 * botellas sin cargo los aplica la base al cargar el pedido (trigger antes_pedido_item, campañas con audiencia
 * «distribuidores»). Acá solo se anuncia qué campaña vigente alcanza a cada producto, con el mismo texto que el
 * portal de clientes (carteles_cliente, 0056): «10 % off», «11 + 1» o «En promoción» si hay varias.
 */
export type CampanaRed = {
  id: string; nombre: string; tipo: 'porcentaje' | 'bonificacion';
  descuento_pct: number | string | null; compra_unidades: number | null; bonifica_unidades: number | null;
  minimo_unidades: number | null; desde: string; hasta: string;
  todos_distribuidores: boolean; todos_productos: boolean;
};

export type CartelRed = { cartel: string; nota: string };

const pct = (v: number | string | null) => String(Number(v ?? 0)).replace('.', ',');

/** Texto corto de una campaña, como lo pone la base en el portal. */
export const textoCampana = (c: CampanaRed) =>
  c.tipo === 'porcentaje' ? `${pct(c.descuento_pct)} % off` : `${c.compra_unidades} + ${c.bonifica_unidades}`;

/** Botellas mínimas del renglón para que la base aplique la campaña (misma condición que antes_pedido_item). */
export const minimoCampana = (c: CampanaRed) =>
  c.tipo === 'porcentaje'
    ? Math.max(0, c.minimo_unidades ?? 0)
    : Math.max(c.minimo_unidades ?? 0, (c.compra_unidades ?? 0) + (c.bonifica_unidades ?? 0));

const condicion = (c: CampanaRed) => {
  const min = minimoCampana(c);
  const t = c.tipo === 'porcentaje'
    ? `${pct(c.descuento_pct)} % de descuento`
    : `cada ${(c.compra_unidades ?? 0) + (c.bonifica_unidades ?? 0)} botellas, ${c.bonifica_unidades} sin cargo`;
  return `${c.nombre}: ${t}${min > 1 ? ` desde ${min} botellas` : ''}`;
};

/**
 * Para cada producto, las campañas vigentes que lo alcanzan para ese distribuidor.
 * `deDistribuidor`: ids de campañas que nombran a este distribuidor (campana_distribuidores).
 * `deProducto`: por campaña, los productos que nombra (campana_productos).
 */
export function cartelesRed(
  campanas: CampanaRed[], productos: string[], hoy: string,
  deDistribuidor: Set<string>, deProducto: Map<string, Set<string>>,
): Map<string, CartelRed> {
  const vigentes = campanas.filter((c) => c.desde <= hoy && hoy <= c.hasta && (c.todos_distribuidores || deDistribuidor.has(c.id)));
  const r = new Map<string, CartelRed>();
  for (const id of productos) {
    const suyas = vigentes.filter((c) => c.todos_productos || deProducto.get(c.id)?.has(id));
    if (!suyas.length) continue;
    r.set(id, {
      cartel: suyas.length === 1 ? textoCampana(suyas[0]) : 'En promoción',
      nota: `${suyas.map(condicion).join(' · ')}. Lo aplica la bodega al cargar el pedido.`,
    });
  }
  return r;
}
