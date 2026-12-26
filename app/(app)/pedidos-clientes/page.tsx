import Link from 'next/link';
import { sesion } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { et, fecha, numero, pesos } from '@/lib/format';
import { fechaHora, totalPedido, type PedidoCliente } from '@/lib/portal';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { Chip, FilaTarjeta, ListaAdaptable, Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';

type Fila = PedidoCliente & { clientes: { razon_social: string; localidad: string | null } | null; distribuidores: { razon_social: string } | null };
const ESTADOS = ['enviado', 'derivado', 'confirmado', 'entregado', 'rechazado', 'cancelado'];

export default async function PedidosClientes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; estado?: string; d?: string; v?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const c = interno ? await cartera(supabase, sp.v, user.id) : null;
  // Por defecto, lo abierto: la bodega ve lo que tiene que revisar y lo que ya derivó y sigue en curso; el distribuidor, lo que confirma y entrega
  const pendientes = interno ? ['enviado', 'derivado', 'confirmado'] : ['derivado', 'confirmado'];
  // «Todos» usa estado=todos (armarUrl descarta los vacíos); estado= vacío de enlaces viejos sigue siendo «todos»
  const estado = sp.estado === 'todos' ? '' : sp.estado ?? 'pendientes';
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

  const filtro = (cambios: Record<string, string | undefined>) => url({ ...cambios, pagina: undefined });
  const mia = c?.vendedores.some((x) => x.id === c.yo);
  const nombreD = sp.d ? ds?.find((d) => d.id === sp.d)?.razon_social : null;
  const opciones = [
    { id: 'pendientes', texto: interno ? 'Abiertos' : 'Por confirmar o entregar' },
    ...ESTADOS.filter((e) => interno || e !== 'enviado').map((e) => ({ id: e, texto: et(e) })),
    { id: '', texto: 'Todos' },
  ];
  const quien = (p: Fila) => (p.directo ? 'Descomunal (venta directa)' : p.distribuidores?.razon_social);

  return (
    <div className="font-svi">
      <Encabezado sobre={interno ? 'Red · Ventas' : 'Mi negocio'}
        titulo="Pedidos de clientes"
        bajada={
          interno
            ? 'Lo que piden las vinotecas y restaurantes desde el portal: revisalos y derivalos a su distribuidor'
            : 'Pedidos de tus clientes que la bodega te derivó: confirmalos con tu precio y marcalos entregados (se registra la venta sola)'
        }
        acciones={interno ? <Link href="/pedidos-clientes/nuevo" className={BOTON.primario}>Cargar pedido de un cliente</Link> : undefined} />
      <Aviso sp={sp} />

      <div className="mb-4 space-y-3">
        {interno && (
          <form action="/pedidos-clientes" className="flex flex-wrap items-end gap-2">
            {sp.estado !== undefined && <input type="hidden" name="estado" value={sp.estado} />}
            {sp.v && <input type="hidden" name="v" value={sp.v} />}
            <select name="d" defaultValue={sp.d ?? ''} aria-label="Distribuidor" className="h-11 min-w-0 flex-1 basis-56 rounded-lg border border-border bg-card px-3 text-sm md:h-9 md:flex-none">
              <option value="">Todos los distribuidores</option>
              {ds?.filter((d) => !c?.ids || c.ids.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
            </select>
            <button className={BOTON.borde}>Ver</button>
          </form>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          {opciones.map((o) => <Chip key={o.id || 'todos'} href={filtro({ estado: o.id === 'pendientes' ? undefined : o.id || 'todos' })} activo={estado === o.id}>{o.texto}</Chip>)}
          {c && c.vendedores.length > 0 && (mia
            ? <Chip href={filtro({ v: c.v === c.yo ? undefined : c.yo })} activo={c.v === c.yo}>Mi cartera</Chip>
            : c.v ? <Chip href={filtro({ v: undefined })} activo>Cartera de {c.vendedores.find((x) => x.id === c.v)?.nombre}</Chip> : null)}
          {sp.d && <Chip href={filtro({ d: undefined })} activo>{nombreD ?? 'Distribuidor'}</Chip>}
          <span className="ml-auto text-sm tabular-nums text-muted-foreground">{numero(count ?? 0)} {count === 1 ? 'pedido' : 'pedidos'}</span>
        </div>
      </div>

      <ListaAdaptable
        vacio={P.length ? undefined : <Vacio titulo={estado === 'pendientes' ? 'No hay pedidos abiertos' : 'No hay pedidos con este filtro'} texto={estado === 'pendientes' ? 'Cuando un cliente pida desde el portal, aparece acá.' : 'Probá con otro estado.'} />}
        tabla={
          <table className="tabla w-full text-sm">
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
                    {interno && <td>{quien(p)}</td>}
                    <td className="tabular-nums">{p.fecha_deseada ? fecha(p.fecha_deseada) : '—'}</td>
                    <td><Insignia tono={tonoEstado(p.estado)}>{et(p.estado)}</Insignia></td>
                    <td className="num">{numero(t.unidades)}</td>
                    <td className="num">{pesos(t.importe)}{!p.confirmado_en && <div className="text-xs text-muted-foreground">sugerido</div>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        }
        tarjetas={P.map((p) => {
          const t = totalPedido(p.pedido_cliente_items);
          return (
            <li key={p.id}><FilaTarjeta href={`/pedidos-clientes/${p.id}`}
              titulo={<>#{p.numero} · {cliDe(p)?.razon_social ?? 'Cliente'}</>}
              detalle={[fechaHora(p.enviado_en), interno ? quien(p) : null, p.fecha_deseada ? `para el ${fecha(p.fecha_deseada)}` : null].filter(Boolean).join(' · ')}
              estado={<Insignia tono={tonoEstado(p.estado)}>{et(p.estado)}</Insignia>}
              cifra={pesos(t.importe)} subcifra={p.confirmado_en ? `${numero(t.unidades)} u.` : `${numero(t.unidades)} u. · sugerido`} /></li>
          );
        })}
      />
      <Paginador total={count ?? 0} pagina={numeroPagina(sp.pagina)} porPagina={POR_PAGINA} href={(n) => url({ pagina: n > 1 ? String(n) : undefined })} />
    </div>
  );
}
