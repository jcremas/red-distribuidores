import Link from 'next/link';
import { sesion } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { FiltroCartera } from '@/components/cartera';
import { et, fecha, numero, pesos } from '@/lib/format';
import { fechaHora, totalPedido, type PedidoCliente } from '@/lib/portal';
import { Aviso, Badge, Card, Filtros, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';

type Fila = PedidoCliente & { clientes: { razon_social: string; localidad: string | null } | null; distribuidores: { razon_social: string } | null };
const ESTADOS = ['enviado', 'derivado', 'confirmado', 'entregado', 'rechazado', 'cancelado'];

export default async function PedidosClientes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; estado?: string; d?: string; v?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const c = interno ? await cartera(supabase, sp.v, user.id) : null;
  // Por defecto, lo abierto: la bodega ve lo que tiene que revisar y lo que ya derivó y sigue en curso; el distribuidor, lo que confirma y entrega
  const pendientes = interno ? ['enviado', 'derivado', 'confirmado'] : ['derivado', 'confirmado'];
  const estado = sp.estado ?? 'pendientes';
  let q = supabase
    .from('pedidos_cliente')
    .select('*, pedido_cliente_items(*), clientes(razon_social,localidad), distribuidores!pedidos_cliente_distribuidor_id_fkey(razon_social)', { count: 'exact' })
    .order('numero', { ascending: false })
    .order('id')
    // de a 50 por página, con el total: antes se veían los últimos 300 sin aviso
    .range(...rangoPagina(numeroPagina(sp.pagina)));
  if (estado === 'pendientes') q = q.in('estado', pendientes);
  else if (estado) q = q.eq('estado', estado);
  if (interno && sp.d) q = q.eq('distribuidor_id', sp.d);
  if (c?.ids) q = q.in('distribuidor_id', c.ids);
  const [{ data, count }, { data: ds }] = await Promise.all([
    q,
    interno ? supabase.from('distribuidores').select('id,razon_social').eq('tipo', 'distribuidor').order('razon_social') : Promise.resolve({ data: [] }),
  ]);
  const P = (data ?? []) as Fila[];
  const url = armarUrl('/pedidos-clientes', { estado: sp.estado, d: sp.d, v: sp.v });
  // pedidos derivados a este distribuidor de clientes de otro: el nombre viene de clientes_de_pedidos (0052)
  const sinCli = P.filter((p) => !p.clientes).map((p) => p.id);
  const { data: extra } = sinCli.length ? await supabase.rpc('clientes_de_pedidos', { p_pedidos: sinCli }) : { data: [] };
  const cliDe = (p: Fila) => p.clientes ?? ((extra ?? []) as { pedido_id: string; razon_social: string; localidad: string | null }[]).find((x) => x.pedido_id === p.id) ?? null;

  return (
    <>
      <PageHeader sobre={interno ? 'Red · Ventas' : 'Mi negocio'}
        titulo="Pedidos de clientes"
        sub={
          interno
            ? 'Lo que piden las vinotecas y restaurantes desde el portal: revisalos y derivalos a su distribuidor'
            : 'Pedidos de tus clientes que la bodega te derivó: confirmalos con tu precio y marcalos entregados (se registra la venta sola)'
        }
      />
      <Aviso sp={sp} />
      <Filtros>
        <select name="estado" defaultValue={estado} className="input">
          <option value="pendientes">{interno ? 'Abiertos (por revisar y en curso)' : 'Por confirmar o entregar'}</option>
          <option value="">Todos</option>
          {ESTADOS.filter((e) => interno || e !== 'enviado').map((e) => <option key={e} value={e}>{et(e)}</option>)}
        </select>
        {c && <FiltroCartera c={c} />}
        {interno && (
          <select name="d" defaultValue={sp.d ?? ''} className="input">
            <option value="">Todos los distribuidores</option>
            {ds?.filter((d) => !c?.ids || c.ids.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
          </select>
        )}
        <button className="btn-sec">Filtrar</button>
      </Filtros>
      <Card>
        <Tabla>
          <thead>
            <tr><th>Pedido</th><th>Enviado</th><th>Cliente</th>{interno && <th>Distribuidor</th>}<th>Para el</th><th>Estado</th><th className="num">Unidades</th><th className="num">Importe</th></tr>
          </thead>
          <tbody>
            {P.map((p) => {
              const t = totalPedido(p.pedido_cliente_items);
              return (
                <tr key={p.id}>
                  <td><Link className="link" href={`/pedidos-clientes/${p.id}`}>#{p.numero}</Link></td>
                  <td>{fechaHora(p.enviado_en)}</td>
                  <td>{cliDe(p)?.razon_social}<div className="text-xs text-muted-foreground">{cliDe(p)?.localidad}</div></td>
                  {interno && <td>{p.directo ? 'Descomunal (venta directa)' : p.distribuidores?.razon_social}</td>}
                  <td>{p.fecha_deseada ? fecha(p.fecha_deseada) : '—'}</td>
                  <td><Badge estado={p.estado}>{et(p.estado)}</Badge></td>
                  <td className="num">{numero(t.unidades)}</td>
                  <td className="num">{pesos(t.importe)}{!p.confirmado_en && <div className="text-xs text-muted-foreground">sugerido</div>}</td>
                </tr>
              );
            })}
          </tbody>
        </Tabla>
        {!P.length && <Vacio>{estado === 'pendientes' ? 'No hay pedidos abiertos.' : 'No hay pedidos.'}</Vacio>}
      </Card>
      <Paginador total={count ?? 0} pagina={numeroPagina(sp.pagina)} porPagina={POR_PAGINA} href={(n) => url({ pagina: n > 1 ? String(n) : undefined })} />
    </>
  );
}
