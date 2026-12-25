import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { ArrowRight, Plus } from 'lucide-react';
import { sesionCliente } from '@/lib/auth';
import { fecha, numero, pesos } from '@/lib/format';
import { fechaHora, fotosPorProducto, totalPedido, type PedidoCliente, type PrecioCliente } from '@/lib/portal';
import { seguimientoCliente, siguientePaso } from '@/lib/seguimiento';
import { Aviso } from '@/components/ui';
import { Aparecer, BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Chip, armarUrl } from '@/components/svi/lista';
import { RecorridoPedido } from '@/components/svi/seguimiento';
import { VolverAPedir } from '@/components/tienda/confirmar';
import { MiniaturaProducto } from '@/components/tienda/foto-producto';

const FILTROS = [
  { id: 'curso', texto: 'En curso', estados: ['enviado', 'derivado', 'confirmado'] },
  { id: 'entregados', texto: 'Entregados', estados: ['entregado'] },
  { id: 'cerrados', texto: 'Cancelados o rechazados', estados: ['cancelado', 'rechazado'] },
];

export default async function MisPedidos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; f?: string }> }) {
  const sp = await searchParams;
  const { supabase, cliente } = await sesionCliente();
  const [{ data }, { data: precios }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('pedidos_cliente').select('*, pedido_cliente_items(*)').order('numero', { ascending: false }).order('id')).then((data) => ({ data })),
    supabase.rpc('precios_cliente'),
  ]);
  const fotos = fotosPorProducto(precios as PrecioCliente[] | null);
  const todos = (data ?? []) as PedidoCliente[];
  const filtro = FILTROS.find((x) => x.id === sp.f);
  const P = filtro ? todos.filter((p) => filtro.estados.includes(p.estado)) : todos;
  const url = armarUrl('/cliente/pedidos', { f: sp.f });

  return (
    <div className="font-svi">
      <Encabezado sobre="Portal de clientes" titulo="Mis pedidos" bajada={`Lo que pediste desde el portal y por dónde va. Te los confirma y entrega ${cliente.distribuidor}.`}
        acciones={<Link href="/cliente" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Nuevo pedido</Link>} />
      <Aviso sp={sp} />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTROS.map((x) => {
          const n = todos.filter((p) => x.estados.includes(p.estado)).length;
          return <Chip key={x.id} href={url({ f: sp.f === x.id ? undefined : x.id })} activo={sp.f === x.id}>{x.texto} <span className="ml-1 tabular-nums">{n}</span></Chip>;
        })}
      </div>
      {!P.length ? (
        <Vacio titulo={todos.length ? 'No hay pedidos con ese filtro' : 'Todavía no hiciste pedidos'} texto={todos.length ? undefined : <Link href="/cliente" className="font-medium text-primary hover:underline">Elegí vinos en la tienda</Link>} />
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {P.map((p, i) => {
            const t = totalPedido(p.pedido_cliente_items);
            const s = seguimientoCliente(p, p.derivado_en ? (p.directo ? 'Descomunal' : cliente.distribuidor) : null);
            const sigue = siguientePaso(s, p.directo ? 'Descomunal' : cliente.distribuidor);
            const items = p.pedido_cliente_items ?? [];
            return (
              <li key={p.id}>
                <Aparecer orden={i}>
                  <article className="card-soft space-y-4 p-5">
                    <header className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="font-display text-2xl font-semibold text-foreground">Pedido #{p.numero}</h2>
                        <p className="text-xs text-muted-foreground">Enviado {fechaHora(p.enviado_en)}{p.fecha_deseada ? ` · para el ${fecha(p.fecha_deseada)}` : ''}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-semibold tabular-nums text-foreground">{pesos(t.importe)}</p>
                        <p className="text-xs text-muted-foreground">{numero(t.unidades)} botellas{!p.confirmado_en ? ' · estimado' : ''}</p>
                      </div>
                    </header>
                    <RecorridoPedido s={s} compacto />
                    {sigue && <p className="text-sm text-foreground"><span className="font-medium">Qué sigue:</span> {sigue}</p>}
                    <div className="flex items-center gap-3">
                      {items.length > 0 && (
                        <span className="flex shrink-0 -space-x-2">
                          {items.slice(0, 4).map((x) => <MiniaturaProducto key={x.id} p={fotos.get(x.producto_id)} className="h-11 w-8 ring-2 ring-card" />)}
                        </span>
                      )}
                      <p className="min-w-0 truncate text-xs text-muted-foreground">{items.map((x) => `${x.cantidad} × ${x.producto}`).join(' · ')}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/cliente/pedidos/${p.id}`} className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">Ver detalle <ArrowRight className="h-4 w-4" aria-hidden /></Link>
                      {items.length > 0 && <VolverAPedir items={items.map((x) => ({ producto_id: x.producto_id, cantidad: x.cantidad }))} />}
                    </div>
                  </article>
                </Aparecer>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
