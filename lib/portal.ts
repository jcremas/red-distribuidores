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
  precio_lista?: number | null; // precio de la lista asignada al cliente (0024); null si no tiene
  color?: string | null; // 0050: tinto | blanco | rosado | naranjo
  imagen?: string | null; // 0050: ruta en el bucket público productos
  descripcion_tienda?: string | null;
  imagen_alt?: string | null; // 0057: texto alternativo de la foto
};

/** carteles_cliente() (0056): un renglón por producto. La base decide; acá no se calcula stock ni campañas. */
export type CartelCliente = {
  producto_id: string;
  cartel: string | null;
  es_promo: boolean;
  situacion: 'disponible' | 'ultimas' | 'sin_stock' | null; // null: su distribuidor no muestra stock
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

export type EstadoPedidoCliente = 'enviado' | 'derivado' | 'confirmado' | 'entregado' | 'rechazado' | 'cancelado';
export type ItemPedidoCliente = {
  id: string;
  producto_id: string;
  producto: string;
  sku: string;
  cantidad: number;
  precio_referencia: number | null;
  precio_final: number | null;
  cantidad_pedida?: number | null;
};
export type PedidoCliente = {
  id: string;
  numero: number;
  cliente_id: string;
  distribuidor_id: string;
  directo?: boolean;
  pedido_origen_id?: string | null;
  estado: EstadoPedidoCliente;
  observaciones: string | null;
  fecha_deseada: string | null;
  nota_bodega: string | null;
  motivo_rechazo: string | null;
  rechazado_por: 'bodega' | 'distribuidor' | null;
  enviado_en: string;
  derivado_en: string | null;
  confirmado_en: string | null;
  entregado_en: string | null;
  rechazado_en: string | null;
  cancelado_en: string | null;
  venta_id: string | null;
  pedido_cliente_items?: ItemPedidoCliente[];
};

/** Precio de un renglón: el final si el distribuidor ya lo confirmó, si no el de referencia */
export const precioItem = (i: Pick<ItemPedidoCliente, 'precio_final' | 'precio_referencia'>) => Number(i.precio_final ?? i.precio_referencia ?? 0);
export const totalPedido = (items: ItemPedidoCliente[] = []) => ({
  unidades: items.reduce((s, i) => s + i.cantidad, 0),
  importe: items.reduce((s, i) => s + i.cantidad * precioItem(i), 0),
});

/** Fecha y hora en Argentina de un timestamptz */
export const fechaHora = (ts: string | null | undefined) =>
  ts ? new Date(ts).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

/** Producto de la tienda del portal a partir de precios_cliente(): precio de su lista, si no el sugerido mayorista. */
// URL pública de la foto de un producto (bucket público "productos", 0050).
export const urlFotoProducto = (ruta: string | null | undefined) =>
  ruta ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/productos/${ruta.split('/').map(encodeURIComponent).join('/')}` : null;

export const productoTienda = (p: PrecioCliente, c?: CartelCliente) => ({
  id: p.producto_id, sku: p.sku, nombre: p.nombre, marca: p.marca, linea: p.linea, varietal: p.varietal,
  formato_ml: p.formato_ml, por_caja: p.unidades_por_caja,
  precio: p.precio_lista ?? p.precio_sugerido_mayorista ?? null, publico: p.precio_sugerido_publico ?? null,
  color: p.color ?? null, foto: urlFotoProducto(p.imagen), alt: p.imagen_alt ?? null, descripcion: p.descripcion_tienda ?? null,
  cartel: c?.cartel ?? null, es_promo: c?.es_promo ?? false, situacion: c?.situacion ?? null,
});

/** Foto (o datos de la botella) por producto, para las miniaturas de los pedidos. */
export const fotosPorProducto = (precios: PrecioCliente[] | null) =>
  new Map((precios ?? []).map((p) => [p.producto_id, { marca: p.marca, nombre: p.nombre, varietal: p.varietal, color: p.color ?? null, foto: urlFotoProducto(p.imagen), alt: p.imagen_alt ?? null }]));

/** ficha_productos_cliente() (0063): datos de la ficha del vino, sin precios. */
export type FichaCliente = {
  producto_id: string; cosecha: number | null; graduacion: number | null; crianza: string | null; notas_cata: string | null;
  maridaje: string | null; destacado: boolean; novedad: boolean; imagen_miniatura: string | null;
};

/** Los campos de la ficha (0063) que usa la tienda, desde una fila de productos o de ficha_productos_cliente(). */
export const fichaTienda = (f?: { cosecha?: number | null; graduacion?: number | string | null; crianza?: string | null; notas_cata?: string | null; maridaje?: string | null; destacado?: boolean | null; imagen_miniatura?: string | null } | null, nuevo = false) => f ? {
  miniatura: urlFotoProducto(f.imagen_miniatura), cosecha: f.cosecha ?? null, graduacion: f.graduacion == null ? null : Number(f.graduacion),
  crianza: f.crianza ?? null, notas_cata: f.notas_cata ?? null, maridaje: f.maridaje ?? null, destacado: !!f.destacado, nuevo,
} : {};

/** Catálogo con sus carteles: junta precios_cliente(), carteles_cliente() y la ficha (0063) por producto. */
export const productosTienda = (precios: PrecioCliente[] | null, carteles: CartelCliente[] | null, fichas?: FichaCliente[] | null) => {
  const c = new Map((carteles ?? []).map((x) => [x.producto_id, x]));
  const f = new Map((fichas ?? []).map((x) => [x.producto_id, x]));
  return (precios ?? []).map((p) => { const x = f.get(p.producto_id); return { ...productoTienda(p, c.get(p.producto_id)), ...fichaTienda(x, x?.novedad ?? false) }; });
};
