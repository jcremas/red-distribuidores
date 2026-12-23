import Link from 'next/link';
import { sesion } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { FiltroCartera } from '@/components/cartera';
import { et, fecha, pesos } from '@/lib/format';
import { Aviso, Badge, BotonLink, Card, Filtros, PageHeader, Tabla, Vacio } from '@/components/ui';

export default async function Pedidos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; estado?: string; v?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const c = interno ? await cartera(supabase, sp.v, user.id) : null;
  let q = supabase.from('v_pedidos').select('*').order('numero', { ascending: false }).limit(200);
  if (sp.d) q = q.eq('distribuidor_id', sp.d);
  if (c?.ids) q = q.in('distribuidor_id', c.ids);
  if (sp.estado) q = q.eq('estado', sp.estado);
  const [{ data: pedidos }, { data: ds }, { data: aResponder }] = await Promise.all([
    q,
    interno ? supabase.from('distribuidores').select('id,razon_social').order('razon_social') : Promise.resolve({ data: [] }),
    supabase.from('v_pedidos').select('id,numero,distribuidor,fecha_necesidad,fecha_propuesta,estado_stock,unidades')
      .eq('sin_stock', true).in('estado', ['solicitado', 'borrador', 'confirmado'])
      .eq('estado_stock', interno ? 'pendiente' : 'propuesta').order('fecha_necesidad'),
  ]);

  return (
    <>
      <PageHeader
        titulo={interno ? 'Pedidos' : 'Mis pedidos'}
        sub={interno ? 'Lo que le vendés (en firme) o enviás en consignación a cada distribuidor' : 'Tus pedidos a la bodega'}
        acciones={<BotonLink href="/pedidos/nuevo">{interno ? 'Nuevo pedido' : 'Hacer un pedido'}</BotonLink>}
      />
      <Aviso sp={sp} />
      {!!aResponder?.length && (
        <Card titulo={interno ? 'Pedidos sin stock para responder' : 'La bodega te propuso otra fecha'} className="mb-6">
          <ul className="space-y-1 text-sm">
            {aResponder.map((p) => (
              <li key={p.id}>
                <Link className="link" href={`/pedidos/${p.id}`}>#{p.numero}</Link>
                {interno && <> · {p.distribuidor}</>} · {p.unidades} u. · lo necesita el {fecha(p.fecha_necesidad)}
                {p.fecha_propuesta && <> · propuesta: <b>{fecha(p.fecha_propuesta)}</b></>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Filtros>
        {c && <FiltroCartera c={c} />}
        {interno && (
          <select name="d" defaultValue={sp.d ?? ''} className="input">
            <option value="">Todos los distribuidores</option>
            {ds?.filter((d) => !c?.ids || c.ids.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
          </select>
        )}
        <select name="estado" defaultValue={sp.estado ?? ''} className="input">
          <option value="">Todos los estados</option>
          {['solicitado', 'borrador', 'confirmado', 'entregado', 'anulado'].map((e) => <option key={e} value={e}>{et(e)}</option>)}
        </select>
        <button className="btn-sec">Filtrar</button>
      </Filtros>
      <Card>
        <Tabla>
          <thead><tr><th>#</th><th>Fecha</th>{interno && <th>Distribuidor</th>}<th>Tipo</th><th>Estado</th><th>Factura</th><th className="num">Unidades</th><th className="num">Total</th></tr></thead>
          <tbody>
            {pedidos?.map((p) => (
              <tr key={p.id}>
                <td><Link className="link" href={`/pedidos/${p.id}`}>#{p.numero}</Link></td>
                <td>{fecha(p.fecha)}</td>
                {interno && <td>{p.distribuidor}</td>}
                <td>
                  <Badge estado={p.modalidad}>{et(p.modalidad)}</Badge>
                  {p.sin_stock && <> <Badge tono="vino">Sin stock</Badge> <Badge estado={p.estado_stock}>{et(p.estado_stock)}</Badge></>}
                  {p.entrega === 'retira' && !p.sin_stock && <div className="text-xs text-neutral-500">Retira {fecha(p.fecha_retiro)}</div>}
                </td>
                <td><Badge estado={p.estado}>{et(p.estado)}</Badge></td>
                <td className="text-xs">{p.nro_factura}</td>
                <td className="num">{p.unidades}</td>
                <td className="num">{pesos(p.total)}</td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!pedidos?.length && <Vacio>No hay pedidos.</Vacio>}
      </Card>
    </>
  );
}
