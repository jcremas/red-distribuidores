import Link from 'next/link';
import { sesionInterna } from '@/lib/auth';
import { hoy, pesos } from '@/lib/format';
import { traerTodo } from '@/lib/traer-todo';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Campo } from '@/components/svi/hoja';
import { EnviarSvi } from '@/components/svi/enviar';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { crearPedidoClienteInterno } from '@/app/(app)/acciones';

// Pedido de un cliente del portal cargado por la bodega (0061, crear_pedido_cliente_interno): por ejemplo, el que
// llamó por teléfono. Es el mismo pedido que arma el cliente en su tienda y sigue el mismo recorrido. El precio de
// referencia lo fija la base con la lista del cliente; acá se muestra solo como guía. Se pide por cajas cerradas.
type Cli = { id: string; razon_social: string; localidad: string | null; lista_cliente_id: string | null; distribuidores: { razon_social: string; lista_precio_id: string | null } | null };

export default async function NuevoPedidoCliente({ searchParams }: { searchParams: Promise<{ cliente?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const clientes = (await traerTodo<any>(() => supabase.from('clientes')
    .select('id,razon_social,localidad,lista_cliente_id,distribuidores!inner(razon_social,lista_precio_id,activo)')
    .eq('activo', true).eq('distribuidores.activo', true).order('razon_social').order('id'))) as Cli[];
  const cli = clientes.find((c) => c.id === sp.cliente) ?? null;

  let productos: { id: string; nombre: string; marca: string; sku: string; caja: number; precio: number | null }[] = [];
  if (cli?.distribuidores?.lista_precio_id) {
    const [{ data: lpi }, { data: lci }] = await Promise.all([
      supabase.from('lista_precio_items').select('producto_id,precio_sugerido_mayorista,productos!inner(id,nombre,marca,sku,unidades_por_caja,activo,en_tienda)')
        .eq('lista_id', cli.distribuidores.lista_precio_id).eq('productos.activo', true).eq('productos.en_tienda', true),
      cli.lista_cliente_id
        ? supabase.from('lista_cliente_items').select('producto_id,precio').eq('lista_id', cli.lista_cliente_id)
        : Promise.resolve({ data: [] as { producto_id: string; precio: number }[] }),
    ]);
    const propio = new Map((lci ?? []).map((x) => [x.producto_id, Number(x.precio)]));
    type Fila = { producto_id: string; precio_sugerido_mayorista: number | null; productos: { id: string; nombre: string; marca: string; sku: string; unidades_por_caja: number | null } };
    productos = ((lpi ?? []) as unknown as Fila[])
      .map((x) => ({
        id: x.productos.id, nombre: x.productos.nombre, marca: x.productos.marca, sku: x.productos.sku,
        caja: x.productos.unidades_por_caja ?? 1,
        precio: propio.get(x.producto_id) ?? (x.precio_sugerido_mayorista == null ? null : Number(x.precio_sugerido_mayorista)),
      }))
      .sort((a, b) => a.marca.localeCompare(b.marca) || a.nombre.localeCompare(b.nombre));
  }

  return (
    <div className="font-svi">
      <Encabezado sobre="Red · Ventas" titulo="Cargar un pedido de cliente"
        bajada="Para un cliente de la red que pide por teléfono o en persona. Queda como si lo hubiera hecho desde el portal: lo ve en Mis pedidos y sigue el mismo recorrido."
        acciones={<Link href="/pedidos-clientes" className={BOTON.borde}>← Pedidos de clientes</Link>} />
      <Aviso sp={sp} />

      <Panel titulo="1. Cliente" className="mb-4">
        <form action="/pedidos-clientes/nuevo" className="flex flex-wrap items-end gap-2">
          <Campo etiqueta="Cliente" className="min-w-0 flex-1 basis-72">
            <select name="cliente" defaultValue={sp.cliente ?? ''} required className="input w-full">
              <option value="">Elegí el cliente…</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.razon_social}{c.localidad ? ` · ${c.localidad}` : ''} — {c.distribuidores?.razon_social}</option>)}
            </select>
          </Campo>
          <button className={BOTON.borde}>Elegir</button>
        </form>
      </Panel>

      {cli && (!productos.length ? (
        <Vacio titulo="Sin productos para este cliente" texto="Su distribuidor no tiene lista de precios con productos publicados en la tienda." />
      ) : (
        <form action={crearPedidoClienteInterno}>
          <input type="hidden" name="cliente_id" value={cli.id} />
          <Panel titulo="2. Productos" bajada={`Lista de ${cli.distribuidores?.razon_social}. Cantidades en botellas, por caja cerrada. El precio es la referencia del cliente: lo confirma la base al guardar y el precio final lo pone su distribuidor.`} className="mb-4">
            <TablaApilada alRas>
              <thead><tr><th>Producto</th><th>SKU</th><th className="text-right">Precio de referencia</th><th className="text-right">Botellas</th></tr></thead>
              <tbody>
                {productos.map((p) => (
                  <tr key={p.id}>
                    <td><span className="text-muted-foreground">{p.marca}</span> {p.nombre}</td>
                    <td className="text-muted-foreground">{p.sku}</td>
                    <td className="text-right tabular-nums">{p.precio == null ? '—' : pesos(p.precio)}</td>
                    <td className="text-right">
                      <input type="number" name={`cant_${p.id}`} min={0} step={p.caja} defaultValue="" inputMode="numeric"
                        aria-label={`Botellas de ${p.nombre}${p.caja > 1 ? `, de a ${p.caja}` : ''}`} className="input w-28 text-right" />
                      {p.caja > 1 && <p className="mt-0.5 text-xs text-muted-foreground">Caja de {p.caja}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          </Panel>
          <Panel titulo="3. Datos del pedido" className="mb-4 max-w-xl">
            <div className="space-y-3">
              <Campo etiqueta="Para cuándo lo necesita (opcional)"><input type="date" name="fecha_deseada" min={hoy()} className="input w-full" /></Campo>
              <Campo etiqueta="Observaciones (opcional)"><textarea name="observaciones" rows={3} className="input w-full" placeholder="Ej.: pidió por teléfono, entregar por la mañana" /></Campo>
              <EnviarSvi>Cargar el pedido</EnviarSvi>
            </div>
          </Panel>
        </form>
      ))}
    </div>
  );
}
