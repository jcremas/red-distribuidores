// Tipos y utilidades del portal de clientes (lo que devuelven las funciones de la base)
export type PrecioCliente = {
  producto_id: string;
  sku: string;
  nombre: string;
  marca: string;
  linea: string | null;
  varietal: string | null;
  formato_ml: number;
  unidades_por_caja: number;
  precio_sugerido_mayorista: number | null;
  precio_sugerido_publico: number | null;
};

export type PromoCliente = {
  campana_id: string;
  nombre: string;
  descripcion: string | null;
  tipo: 'porcentaje' | 'bonificacion';
  descuento_pct: number | null;
  compra_unidades: number | null;
  bonifica_unidades: number | null;
  minimo_unidades: number;
  desde: string;
  hasta: string;
  productos: string | null;
};

export type CompraCliente = {
  venta_id: string;
  fecha: string;
  comprobante: string | null;
  producto_id: string;
  sku: string;
  producto: string;
  cantidad: number;
  precio_venta: number | null;
};

export const beneficio = (p: Pick<PromoCliente, 'tipo' | 'descuento_pct' | 'compra_unidades' | 'bonifica_unidades'>) =>
  p.tipo === 'porcentaje' ? `${Number(p.descuento_pct)}% off` : `${p.compra_unidades} + ${p.bonifica_unidades} sin cargo`;
