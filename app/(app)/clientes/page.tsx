import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesion } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { CANALES, et, fecha, numero, pesos, diasDesdeHoy } from '@/lib/format';
import { Plus } from 'lucide-react';
import { Aviso } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo, Dato, Hoja, NumeroGrande } from '@/components/svi/hoja';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, armarUrl } from '@/components/svi/lista';
import { guardarCliente, solicitarAccesoCliente } from '../acciones';

export default async function Clientes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; canal?: string; q?: string; v?: string; ver?: string; nuevo?: string }> }) {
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
  const desde = diasDesdeHoy(-90);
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
    if (conUsuario.has(id)) return <Insignia tono="ok">Con acceso</Insignia>;
    const x = ultimaSolicitud.get(id);
    if (x?.estado === 'aprobada') return <Insignia tono="ok">Con acceso</Insignia>;
    if (x?.estado === 'pendiente') return <Insignia tono="alerta">Acceso pedido</Insignia>;
    if (x?.estado === 'rechazada') return <span title={x.motivo ?? ''}><Insignia>Rechazado</Insignia></span>;
    return admin ? <Link href={`/usuarios?cliente=${id}`} className="link text-xs">Dar acceso</Link> : null;
  };
  const tieneAcceso = (id: string) => conUsuario.has(id) || ultimaSolicitud.get(id)?.estado === 'aprobada';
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

  const base = { d: sp.d, canal: sp.canal, q: sp.q, v: sp.v };
  const url = armarUrl('/clientes', base);
  const elegido = filas.find((x) => x.id === sp.ver);
  // guardarCliente y solicitarAccesoCliente vuelven a /clientes?error=…: con error se reabre el alta (si el error era
  // del pedido de acceso, ese formulario sigue en la página y Conservar formularios le devuelve lo escrito).
  const alta = sp.nuevo === '1' || !!sp.error;
  const conCompras = filas.filter((x) => x.ultima).length;
  const nombreD = sp.d ? ds?.find((d) => d.id === sp.d)?.razon_social : null;
  const mia = c?.vendedores.some((x) => x.id === c.yo);
  const activos = filas.filter((x) => x.activo);

  return (
    <div className="font-svi">
      <Encabezado sobre={interno ? 'Red de Distribuidores' : 'Mi negocio'}
        titulo={interno ? 'Clientes' : 'Mis clientes'}
        bajada={interno ? 'Vinotecas, restaurantes y comercios que atiende cada distribuidor' : 'Los comercios a los que les vendés'}
        acciones={<>
          <ExportarCSV nombre="clientes" filas={filas.map((c) => ({ Cliente: c.razon_social, CUIT: c.cuit ?? '', Canal: et(c.canal), Localidad: c.localidad ?? '', Distribuidor: c.distribuidores?.razon_social, Contacto: c.contacto ?? '', Telefono: c.telefono ?? '', Email: c.email ?? '', Origen: c.origen, 'Unidades 90d': c.unidades }))} />
          <Link href={url({ nuevo: '1', ver: undefined })} scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden />Nuevo cliente</Link>
        </>} />
      {!alta && !elegido && <Aviso sp={sp} />}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi etiqueta="Clientes" valor={numero(filas.length)} detalle={`${numero(activos.length)} activos`} />
        <Kpi etiqueta="Compraron en 90 días" valor={numero(conCompras)} orden={1} />
        <Kpi etiqueta="Sin compras en 90 días" valor={numero(filas.length - conCompras)} tono={filas.length - conCompras > 0 ? 'alerta' : 'neutro'} orden={2} />
        <Kpi etiqueta="Compras 90 días" valor={pesos(filas.reduce((s, x) => s + x.importe, 0))} detalle={`${numero(filas.reduce((s, x) => s + x.unidades, 0))} unidades`} orden={3} />
      </div>

      <BarraLista ruta="/clientes" params={base} q={sp.q} placeholder="Buscá por razón social…"
        total={`${numero(filas.length)} ${filas.length === 1 ? 'cliente' : 'clientes'}`}
        acciones={interno ? (
          <form action="/clientes" className="flex gap-2">
            {Object.entries({ canal: sp.canal, q: sp.q, v: sp.v }).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
            <select name="d" defaultValue={sp.d ?? ''} aria-label="Distribuidor" className="h-11 rounded-lg border border-border bg-card px-3 text-sm md:h-9">
              <option value="">Todos los distribuidores</option>
              {ds?.filter((d) => !c?.ids || c.ids.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
            </select>
            <button className={BOTON.borde}>Ver</button>
          </form>
        ) : undefined}
        chips={<>
          {CANALES.map((x) => {
            const activo = sp.canal === x;
            return <Chip key={x} href={url({ canal: activo ? undefined : x, ver: undefined })} activo={activo}>{et(x)}</Chip>;
          })}
          {c && c.vendedores.length > 0 && (mia
            ? <Chip href={url({ v: c.v === c.yo ? undefined : c.yo, ver: undefined })} activo={c.v === c.yo}>Mi cartera</Chip>
            : c.v ? <Chip href={url({ v: undefined })} activo>Cartera de {c.vendedores.find((x) => x.id === c.v)?.nombre}</Chip> : null)}
          {sp.d && <Chip href={url({ d: undefined, ver: undefined })} activo>{nombreD ?? 'Distribuidor'}</Chip>}
        </>} />

      <ListaAdaptable
        vacio={filas.length ? undefined : (sp.q || sp.canal || sp.d || sp.v)
          ? <Vacio titulo="Ningún cliente coincide" texto="Sacá un filtro o tocá Limpiar." />
          : <Vacio titulo="Todavía no hay clientes cargados" texto="Creá el primero con «Nuevo cliente»." />}
        tabla={
          <table className="tabla w-full text-sm">
            <thead><tr><th>Cliente</th><th>Canal</th><th>Localidad</th>{interno && <th>Distribuidor</th>}<th>Contacto</th><th className="num">Unid. 90d</th><th className="num">Compras 90d</th><th>Última compra</th><th>Portal</th></tr></thead>
            <tbody>
              {filas.map((c) => (
                <tr key={c.id} className={`${c.activo ? '' : 'opacity-60'} ${sp.ver === c.id ? 'bg-primary/5' : ''}`}>
                  <td>
                    <Link href={url({ ver: c.id })} scroll={false} className="link">{c.razon_social}</Link>
                    {c.origen === 'referido' && <Insignia tono="info" className="ml-2">Referido</Insignia>}
                    {!c.activo && <Insignia className="ml-2">Inactivo</Insignia>}
                    <div className="text-xs text-muted-foreground">{c.cuit}</div>
                  </td>
                  <td>{et(c.canal)}</td>
                  <td>{c.localidad}</td>
                  {interno && <td>{c.distribuidores?.razon_social}</td>}
                  <td className="text-xs">{c.contacto}<div className="text-muted-foreground">{c.telefono} {c.email}</div></td>
                  <td className="num">{numero(c.unidades)}</td>
                  <td className="num">{pesos(c.importe)}</td>
                  <td className={c.ultima ? 'tabular-nums' : 'text-warning-foreground'}>{c.ultima ? fecha(c.ultima) : 'Sin compras'}</td>
                  <td>{portal(c.id)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={filas.map((c) => (
          <li key={c.id}><FilaTarjeta href={url({ ver: c.id })} activa={sp.ver === c.id}
            titulo={c.razon_social}
            detalle={[et(c.canal), c.localidad, interno ? c.distribuidores?.razon_social : null, c.ultima ? `última ${fecha(c.ultima)}` : 'sin compras en 90 días'].filter(Boolean).join(' · ')}
            estado={<>{portal(c.id)}{c.origen === 'referido' && <Insignia tono="info">Referido</Insignia>}{!c.activo && <Insignia>Inactivo</Insignia>}</>}
            cifra={pesos(c.importe)} /></li>
        ))}
      />

      {esDistribuidor && !!filas.length && (
        <Panel titulo="Dar acceso al portal a un cliente" className="mt-6"
          bajada="Tu cliente entra con su usuario y ve el catálogo con los precios sugeridos de tu lista, las promociones de la bodega y lo que le vendiste. Nunca ve tu precio de compra ni tu cuenta con la bodega. La bodega revisa el pedido y crea el usuario.">
          <form action={solicitarAccesoCliente} className="grid gap-4 md:grid-cols-4 md:items-end">
            <Campo etiqueta="Cliente *">
              <select name="cliente_id" required className="input w-full">
                <option value="">Elegí…</option>
                {activos.map((c) => <option key={c.id} value={c.id}>{c.razon_social}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Nombre de quien va a entrar *"><input name="nombre" required className="input w-full" /></Campo>
            <Campo etiqueta="Email *" ayuda="Va a ser su usuario"><input name="email" type="email" required className="input w-full" /></Campo>
            <div><EnviarSvi>Pedir acceso</EnviarSvi></div>
          </form>
        </Panel>
      )}

      {alta && (
        <Hoja cerrar={url({})} ancho="lg" sobre="Registrar" titulo="Nuevo cliente" bajada={interno ? 'Queda en la cartera del distribuidor elegido.' : 'Queda en tu cartera.'}>
          <Aviso sp={sp} />
          <form action={guardarCliente} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {interno ? (
                <Campo etiqueta="Distribuidor *">
                  <select name="distribuidor_id" required defaultValue={sp.d ?? ''} className="input w-full">
                    <option value="">Elegí…</option>
                    {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
                  </select>
                </Campo>
              ) : (
                <input type="hidden" name="distribuidor_id" value={ds?.[0]?.id ?? ''} />
              )}
              <Campo etiqueta="Razón social *"><input name="razon_social" required className="input w-full" /></Campo>
              <Campo etiqueta="Nombre de fantasía"><input name="nombre_fantasia" className="input w-full" /></Campo>
              <Campo etiqueta="CUIT"><input name="cuit" className="input w-full" /></Campo>
              <Campo etiqueta="Canal"><select name="canal" className="input w-full">{CANALES.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select></Campo>
              <Campo etiqueta="Provincia"><input name="provincia" className="input w-full" /></Campo>
              <Campo etiqueta="Localidad"><input name="localidad" className="input w-full" /></Campo>
              <Campo etiqueta="Dirección"><input name="direccion" className="input w-full" /></Campo>
              <Campo etiqueta="Contacto"><input name="contacto" className="input w-full" /></Campo>
              <Campo etiqueta="Teléfono"><input name="telefono" className="input w-full" /></Campo>
              <Campo etiqueta="Email"><input name="email" type="email" className="input w-full" /></Campo>
              {(esDistribuidor || interno) && (
                <Campo etiqueta="Lista de precios" ayuda={interno ? 'Tiene que ser del distribuidor elegido' : 'Su pedido arranca con esos precios'}>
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
            <EnviarSvi>Agregar cliente</EnviarSvi>
          </form>
        </Hoja>
      )}

      {elegido && !alta && (
        <Hoja cerrar={url({})} sobre={et(elegido.canal)} titulo={elegido.razon_social}
          insignias={<>{portal(elegido.id)}{!elegido.activo && <Insignia>Inactivo</Insignia>}{elegido.origen === 'referido' && <Insignia tono="info">Referido</Insignia>}</>}
          pie={<Link href={`/clientes/${elegido.id}`} className={`${BOTON.primario} flex-1`}>Abrir ficha y editar</Link>}>
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
            <NumeroGrande etiqueta="Compras 90 días" valor={pesos(elegido.importe)} />
            <NumeroGrande etiqueta="Unidades 90 días" valor={numero(elegido.unidades)} />
          </div>
          <dl className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-4">
            <Dato etiqueta="Última compra">{elegido.ultima ? fecha(elegido.ultima) : 'Sin compras en 90 días'}</Dato>
            <Dato etiqueta="CUIT">{elegido.cuit || '—'}</Dato>
            {interno && <Dato etiqueta="Distribuidor">{elegido.distribuidores?.razon_social ?? '—'}</Dato>}
            <Dato etiqueta="Localidad">{elegido.localidad || '—'}</Dato>
            <Dato etiqueta="Contacto">{elegido.contacto || '—'}</Dato>
            <Dato etiqueta="Teléfono">{elegido.telefono || '—'}</Dato>
            <Dato etiqueta="Email">{elegido.email || '—'}</Dato>
            <Dato etiqueta="Portal">{tieneAcceso(elegido.id) ? 'Con acceso' : ultimaSolicitud.get(elegido.id)?.estado === 'pendiente' ? 'Acceso pedido' : 'Sin acceso'}</Dato>
          </dl>
        </Hoja>
      )}
    </div>
  );
}
