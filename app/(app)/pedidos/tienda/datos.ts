import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { hoy } from '@/lib/format';
import { fichaTienda, urlFotoProducto } from '@/lib/portal';
import { cartelesRed, type CampanaRed } from '@/lib/cartel-campanas';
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
    supabase.from('productos').select('*').eq('activo', true).eq('en_tienda', true),
    qLista,
    supabase.rpc('depositos_red'),
    supabase.from('campanas').select('id,nombre,descripcion,tipo,descuento_pct,compra_unidades,bonifica_unidades,minimo_unidades,desde,hasta,todos_distribuidores,todos_productos').eq('audiencia', 'distribuidores').eq('activa', true).lte('desde', hoy()).gte('hasta', hoy()),
  ]);
  const deps = (depsData ?? []) as DepositoRed[];
  const dep = deps.find((d) => d.id === depId) ?? deps[0] ?? null;
  const { data: stockData } = dep ? await supabase.rpc('stock_red', { p_dep: dep.id }) : { data: [] };
  const disp = new Map(((stockData ?? []) as FilaStockRed[]).map((f) => [f.producto_id, Number(f.disponible)]));
  const precios = new Map((lpi ?? []).map((x) => [x.producto_id, x]));
  // Carteles de promoción: solo anuncian; el descuento lo aplica la base al cargar el pedido.
  const ids = (campanas ?? []).map((c) => c.id);
  const [{ data: cDist }, { data: cProd }] = ids.length && distribuidorId
    ? await Promise.all([
        supabase.from('campana_distribuidores').select('campana_id').in('campana_id', ids).eq('distribuidor_id', distribuidorId),
        supabase.from('campana_productos').select('campana_id,producto_id').in('campana_id', ids),
      ])
    : [{ data: [] }, { data: [] }];
  const deProducto = new Map<string, Set<string>>();
  for (const x of cProd ?? []) (deProducto.get(x.campana_id) ?? deProducto.set(x.campana_id, new Set()).get(x.campana_id)!).add(x.producto_id);
  const carteles = distribuidorId
    ? cartelesRed((campanas ?? []) as CampanaRed[], [...precios.keys()], hoy(), new Set((cDist ?? []).map((x) => x.campana_id)), deProducto)
    : new Map();
  const productos: ProductoTienda[] = (prods ?? [])
    .filter((p) => precios.has(p.id))
    .map((p) => ({
      id: p.id, sku: p.sku, nombre: p.nombre, marca: p.marca, linea: p.linea, varietal: p.varietal,
      formato_ml: p.formato_ml, por_caja: p.unidades_por_caja ?? 1,
      precio: Number(precios.get(p.id)!.precio_distribuidor), publico: precios.get(p.id)!.precio_sugerido_publico == null ? null : Number(precios.get(p.id)!.precio_sugerido_publico),
      color: p.color ?? null, foto: urlFotoProducto(p.imagen), alt: p.imagen_alt ?? null, descripcion: p.descripcion_tienda ?? null,
      cartel: carteles.get(p.id)?.cartel ?? null, es_promo: carteles.has(p.id), promo_nota: carteles.get(p.id)?.nota ?? null,
      ...(dep ? { disponible: disp.get(p.id) ?? 0 } : {}),
      // ficha del vino (0063); con select('*') no falla si la migración todavía no está aplicada
      ...fichaTienda(p, !!p.novedad_hasta && p.novedad_hasta >= hoy()),
    }));
  return { supabase,
    interno: s.interno, distribuidores: (dists ?? []).map((d) => ({ id: d.id, nombre: d.razon_social, directo: d.tipo === 'revendedor_directo', conLista: !!d.lista_precio_id })),
    distribuidorId, distribuidor: s.interno ? elegido?.razon_social ?? '' : s.distribuidor?.razon_social ?? '',
    deps, dep, productos, campanas: campanas ?? [],
  };
}
