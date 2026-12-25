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
 * Distribuidores y revendedores directos piden para ellos; un interno elige para quién (`d`) y ve la lista de ese
 * distribuidor (sin `d` la página muestra el selector). Quién puede enviar y a qué precio lo decide enviar_pedido().
 */
export async function datosTienda(depId?: string, distId?: string) {
  const s = await sesion();
  if (s.soloBodega || (!s.interno && (!s.esDistribuidor || !s.perfil.distribuidor_id))) redirect('/');
  const { supabase } = s;
  const { data: dists } = s.interno
    ? await supabase.from('distribuidores').select('id,razon_social,tipo,lista_precio_id').eq('activo', true).order('razon_social')
    : { data: null };
  const elegido = s.interno ? (dists ?? []).find((d) => d.id === distId) ?? null : null;
  const distribuidorId = s.interno ? elegido?.id ?? null : s.perfil.distribuidor_id!;
  let qLista = supabase.from('lista_precio_items').select('producto_id,precio_distribuidor,precio_sugerido_publico');
  if (s.interno) qLista = qLista.eq('lista_id', elegido?.lista_precio_id ?? '00000000-0000-0000-0000-000000000000');
  const [{ data: prods }, { data: lpi }, { data: depsData }, { data: campanas }] = await Promise.all([
    supabase.from('productos').select('id,sku,nombre,marca,linea,varietal,formato_ml,unidades_por_caja,color,imagen,imagen_alt,descripcion_tienda').eq('activo', true).eq('en_tienda', true),
    qLista,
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
      color: p.color ?? null, foto: urlFotoProducto(p.imagen), alt: p.imagen_alt ?? null, descripcion: p.descripcion_tienda ?? null,
      ...(dep ? { disponible: disp.get(p.id) ?? 0 } : {}),
    }));
  return {
    interno: s.interno, distribuidores: (dists ?? []).map((d) => ({ id: d.id, nombre: d.razon_social, directo: d.tipo === 'revendedor_directo', conLista: !!d.lista_precio_id })),
    distribuidorId, distribuidor: s.interno ? elegido?.razon_social ?? '' : s.distribuidor?.razon_social ?? '',
    deps, dep, productos, campanas: campanas ?? [],
  };
}
