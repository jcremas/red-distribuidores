import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesion } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { FiltroCartera } from '@/components/cartera';
import { CANALES, et, fecha, numero, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, Filtros, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { guardarCliente, solicitarAccesoCliente } from '../acciones';

export default async function Clientes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; canal?: string; q?: string; v?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, admin, esDistribuidor, user } = await sesion();
  const c = interno ? await cartera(supabase, sp.v, user.id) : null;
  // Clientes y ventas de 90 días pueden pasar de 1000 filas: se leen en tandas (la lista y el CSV quedan completos).
  const consulta = () => {
    let q = supabase.from('clientes').select('*, distribuidores(razon_social)').order('razon_social').order('id');
    if (sp.d) q = q.eq('distribuidor_id', sp.d);
    if (c?.ids) q = q.in('distribuidor_id', c.ids);
    if (sp.canal) q = q.eq('canal', sp.canal);
    if (sp.q) q = q.ilike('razon_social', `%${sp.q}%`);
    return q;
  };
  const desde = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const [clientes, { data: ds }, ventas, { data: solicitudes }, { data: usuarios }, { data: listasCli }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(consulta),
    supabase.from('distribuidores').select('id,razon_social').order('razon_social'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('ventas').select('cliente_id, fecha, venta_items(cantidad, precio_venta)').eq('anulada', false).gte('fecha', desde).not('cliente_id', 'is', null).order('id')),
    supabase.from('solicitudes_acceso').select('cliente_id, estado, motivo, email, created_at').order('created_at'),
    interno ? supabase.from('perfiles').select('cliente_id').eq('rol', 'cliente').eq('activo', true) : Promise.resolve({ data: [] }),
    // RLS: el distribuidor ve solo sus listas; los internos, todas
    supabase.from('listas_cliente').select('id,nombre,distribuidor_id,distribuidores(razon_social)').eq('activa', true).order('nombre'),
  ]);
  const listasAlta = (listasCli ?? []).filter((l) => !sp.d || l.distribuidor_id === sp.d);
  // Acceso al portal de clientes: usuario activo (lo ven los internos) o la última solicitud del distribuidor
  type Sol = { cliente_id: string; estado: string; motivo: string | null; email: string };
  const ultimaSolicitud = new Map<string, Sol>();
  for (const x of (solicitudes ?? []) as Sol[]) ultimaSolicitud.set(x.cliente_id, x);
  const conUsuario = new Set(((usuarios ?? []) as { cliente_id: string | null }[]).map((u) => u.cliente_id));
  const portal = (id: string) => {
    if (conUsuario.has(id)) return <Badge tono="verde">Con acceso</Badge>;
    const x = ultimaSolicitud.get(id);
    if (x?.estado === 'aprobada') return <Badge tono="verde">Con acceso</Badge>;
    if (x?.estado === 'pendiente') return <Badge tono="ambar">Acceso pedido</Badge>;
    if (x?.estado === 'rechazada') return <span title={x.motivo ?? ''}><Badge tono="gris">Rechazado</Badge></span>;
    return admin ? <Link href={`/usuarios?cliente=${id}`} className="link text-xs">Dar acceso</Link> : null;
  };
  type V = { cliente_id: string; fecha: string; venta_items: { cantidad: number; precio_venta: number | null }[] };
  const stats = (id: string) => {
    const vs = ((ventas ?? []) as V[]).filter((v) => v.cliente_id === id);
    return {
      unidades: vs.reduce((s, v) => s + v.venta_items.reduce((a, i) => a + i.cantidad, 0), 0),
      importe: vs.reduce((s, v) => s + v.venta_items.reduce((a, i) => a + i.cantidad * Number(i.precio_venta ?? 0), 0), 0),
      ultima: vs.map((v) => v.fecha).sort().at(-1) ?? null,
    };
  };
  const filas = (clientes ?? []).map((c) => ({ ...c, ...stats(c.id) })).sort((a, b) => b.unidades - a.unidades);

  return (
    <>
      <PageHeader sobre={interno ? 'Red de Distribuidores' : 'Mi negocio'}
        titulo={interno ? 'Clientes' : 'Mis clientes'}
        sub={interno ? 'Vinotecas, restaurantes y comercios que atiende cada distribuidor' : 'Los comercios a los que les vendés'}
        acciones={<ExportarCSV nombre="clientes" filas={filas.map((c) => ({ Cliente: c.razon_social, CUIT: c.cuit ?? '', Canal: et(c.canal), Localidad: c.localidad ?? '', Distribuidor: c.distribuidores?.razon_social, Contacto: c.contacto ?? '', Telefono: c.telefono ?? '', Email: c.email ?? '', Origen: c.origen, 'Unidades 90d': c.unidades }))} />}
      />
      <Aviso sp={sp} />
      <Filtros>
        {c && <FiltroCartera c={c} />}
        {interno && (
          <select name="d" defaultValue={sp.d ?? ''} className="input">
            <option value="">Todos los distribuidores</option>
            {ds?.filter((d) => !c?.ids || c.ids.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
          </select>
        )}
        <select name="canal" defaultValue={sp.canal ?? ''} className="input">
          <option value="">Todos los canales</option>
          {CANALES.map((c) => <option key={c} value={c}>{et(c)}</option>)}
        </select>
        <input name="q" defaultValue={sp.q} placeholder="Buscar…" className="input" />
        <button className="btn-sec">Filtrar</button>
      </Filtros>
      <Card>
        <Tabla>
          <thead><tr><th>Cliente</th><th>Canal</th><th>Localidad</th>{interno && <th>Distribuidor</th>}<th>Contacto</th><th className="num">Unid. 90d</th><th className="num">Compras 90d</th><th>Última compra</th><th>Portal</th><th></th></tr></thead>
          <tbody>
            {filas.map((c) => (
              <tr key={c.id} className={c.activo ? '' : 'opacity-50'}>
                <td><Link href={`/clientes/${c.id}`} className="link">{c.razon_social}</Link><div className="text-xs text-muted-foreground">{c.cuit}</div></td>
                <td>{et(c.canal)}</td>
                <td>{c.localidad}</td>
                {interno && <td>{c.distribuidores?.razon_social}</td>}
                <td className="text-xs">{c.contacto}<div className="text-muted-foreground">{c.telefono} {c.email}</div></td>
                <td className="num">{numero(c.unidades)}</td>
                <td className="num">{pesos(c.importe)}</td>
                <td className={c.ultima ? '' : 'text-warning-foreground'}>{c.ultima ? fecha(c.ultima) : 'Sin compras'}</td>
                <td>{portal(c.id)}</td>
                <td className="whitespace-nowrap">
                  {c.origen === 'referido' && <><Badge tono="vino">Referido</Badge> </>}
                  <Link href={`/clientes/${c.id}`} className="btn-sec !py-1 text-xs">Editar</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!filas.length && <Vacio>No hay clientes cargados.</Vacio>}
      </Card>
      {esDistribuidor && !!filas.length && (
        <Card titulo="Dar acceso al portal a un cliente" className="mt-6">
          <p className="mb-3 text-sm text-muted-foreground">
            Tu cliente entra con su usuario y ve el catálogo con los precios sugeridos de tu lista, las promociones de la bodega y lo que le vendiste.
            Nunca ve tu precio de compra ni tu cuenta con la bodega. La bodega revisa el pedido y crea el usuario.
          </p>
          <form action={solicitarAccesoCliente} className="grid-form">
            <Campo label="Cliente *">
              <select name="cliente_id" required className="input w-full">
                <option value="">Elegí…</option>
                {filas.filter((c) => c.activo).map((c) => <option key={c.id} value={c.id}>{c.razon_social}</option>)}
              </select>
            </Campo>
            <Campo label="Nombre de quien va a entrar *"><input name="nombre" required className="input w-full" /></Campo>
            <Campo label="Email *" ayuda="Va a ser su usuario"><input name="email" type="email" required className="input w-full" /></Campo>
            <div className="flex items-end"><Enviar>Pedir acceso</Enviar></div>
          </form>
        </Card>
      )}
      <Card titulo="Nuevo cliente" className="mt-6">
        <form action={guardarCliente} className="space-y-3">
          <div className="grid-form">
            {interno ? (
              <Campo label="Distribuidor *">
                <select name="distribuidor_id" required defaultValue={sp.d ?? ''} className="input w-full">
                  <option value="">Elegí…</option>
                  {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
                </select>
              </Campo>
            ) : (
              <input type="hidden" name="distribuidor_id" value={ds?.[0]?.id ?? ''} />
            )}
            <Campo label="Razón social *"><input name="razon_social" required className="input w-full" /></Campo>
            <Campo label="Nombre de fantasía"><input name="nombre_fantasia" className="input w-full" /></Campo>
            <Campo label="CUIT"><input name="cuit" className="input w-full" /></Campo>
            <Campo label="Canal"><select name="canal" className="input w-full">{CANALES.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select></Campo>
            <Campo label="Provincia"><input name="provincia" className="input w-full" /></Campo>
            <Campo label="Localidad"><input name="localidad" className="input w-full" /></Campo>
            <Campo label="Dirección"><input name="direccion" className="input w-full" /></Campo>
            <Campo label="Contacto"><input name="contacto" className="input w-full" /></Campo>
            <Campo label="Teléfono"><input name="telefono" className="input w-full" /></Campo>
            <Campo label="Email"><input name="email" type="email" className="input w-full" /></Campo>
            {(esDistribuidor || interno) && (
              <Campo label="Lista de precios" ayuda={interno ? 'Tiene que ser del distribuidor elegido' : 'Su pedido arranca con esos precios'}>
                <select name="lista_cliente_id" defaultValue="" className="input w-full">
                  <option value="">Sin lista (sugerido mayorista)</option>
                  {listasAlta.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nombre}{interno ? ` · ${(l.distribuidores as unknown as { razon_social: string } | null)?.razon_social ?? ''}` : ''}
                    </option>
                  ))}
                </select>
              </Campo>
            )}
          </div>
          <Enviar>Agregar cliente</Enviar>
        </form>
      </Card>
    </>
  );
}
