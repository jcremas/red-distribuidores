import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { hoy } from '@/lib/format';
import { urlFotoProducto } from '@/lib/portal';
import type { DepositoRed, FilaStockRed } from '@/components/stock-bodega';
import type { ProductoTienda } from '@/components/tienda/carrito';

/** Clave del carrito de la tienda del distribuidor en el dispositivo (distinta de la del portal de clientes). */
export const claveCarritoRed = (distribuidorId: string) => `svi-carrito-red:${distribuidorId}`;

/**
 * Datos de la tienda del distribuidor: los productos de SU lista de precios (RLS: solo lee la suya), el precio
 * de distribuidor (las campañas las aplica la base al enviar) y el disponible del depósito de la bodega elegido.
 * Solo distribuidores y revendedores directos; los internos siguen cargando en el panel de Pedidos.
 */
export async function datosTienda(depId?: string) {
  const s = await sesion();
  if (s.interno || !s.esDistribuidor || !s.perfil.distribuidor_id) redirect('/pedidos?nuevo=1');
  const { supabase } = s;
  const [{ data: prods }, { data: lpi }, { data: depsData }, { data: campanas }] = await Promise.all([
    supabase.from('productos').select('id,sku,nombre,marca,linea,varietal,formato_ml,unidades_por_caja,color,imagen,descripcion_tienda').eq('activo', true),
    supabase.from('lista_precio_items').select('producto_id,precio_distribuidor,precio_sugerido_publico'),
    supabase.rpc('depositos_red'),
    supabase.from('campanas').select('nombre,descripcion').eq('audiencia', 'distribuidores').eq('activa', true).lte('desde', hoy()).gte('hasta', hoy()),
  ]);
  const deps = (depsData ?? []) as DepositoRed[];
  const dep = deps.find((d) => d.id === depId) ?? deps[0] ?? null;
  const { data: stockData } = dep ? await supabase.rpc('stock_red', { p_dep: dep.id }) : { data: [] };
  const disp = new Map(((stockData ?? []) as FilaStockRed[]).map((f) => [f.producto_id, Number(f.disponible)]));
  const precios = new Map((lpi ?? []).map((x) => [x.producto_id, x]));
  const productos: ProductoTienda[] = (prods ?? [])
    .filter((p) => precios.has(p.id))
    .map((p) => ({
      id: p.id, sku: p.sku, nombre: p.nombre, marca: p.marca, linea: p.linea, varietal: p.varietal,
      formato_ml: p.formato_ml, por_caja: p.unidades_por_caja ?? 1,
      precio: Number(precios.get(p.id)!.precio_distribuidor), publico: precios.get(p.id)!.precio_sugerido_publico == null ? null : Number(precios.get(p.id)!.precio_sugerido_publico),
      color: p.color ?? null, foto: urlFotoProducto(p.imagen), descripcion: p.descripcion_tienda ?? null,
      ...(dep ? { disponible: disp.get(p.id) ?? 0 } : {}),
    }));
  return {
    distribuidorId: s.perfil.distribuidor_id, nombre: s.perfil.nombre, distribuidor: s.distribuidor?.razon_social ?? '',
    esDirecto: s.esDirecto, deps, dep, productos, campanas: campanas ?? [],
  };
}
