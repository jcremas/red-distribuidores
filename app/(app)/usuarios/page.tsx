import { redirect } from 'next/navigation';
import { traerTodo } from '@/lib/traer-todo';
import { sesion } from '@/lib/auth';
import { et, fecha } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { FormCrearUsuario } from '@/components/crear-usuario';
import { actualizarPerfil, cambiarClaveUsuario, crearUsuario, descartarSolicitudRegistro, rechazarSolicitudAcceso } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Usuarios({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; cliente?: string }> }) {
  const sp = await searchParams;
  const { supabase, admin, user } = await sesion();
  if (!admin) redirect('/');
  const [{ data: perfiles }, { data: ds }, { data: cls }, { data: solicitudes }, { data: registros }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('perfiles').select('*').order('rol').order('nombre').order('id')).then((data) => ({ data })),
    supabase.from('distribuidores').select('id,razon_social,contacto,email').order('razon_social'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('clientes').select('id,razon_social,contacto,email,distribuidores(razon_social)').eq('activo', true).order('razon_social').order('id')).then((data) => ({ data })),
    supabase.from('solicitudes_acceso').select('*, clientes(razon_social), distribuidores(razon_social)').eq('estado', 'pendiente').order('created_at'),
    supabase.from('solicitudes_registro').select('*').eq('estado', 'pendiente').order('created_at'),
  ]);
  const TIPO_REGISTRO: Record<string, string> = { distribuidor: 'Distribuidor (o quiere serlo)', cliente: 'Cliente de un distribuidor', otro: 'Otro' };
  type Cli = { id: string; razon_social: string; contacto: string | null; email: string | null; distribuidores: { razon_social: string } | null };
  const clientes = (cls ?? []) as unknown as Cli[];
  const opcionesClientes = clientes.map((c) => <option key={c.id} value={c.id}>{c.razon_social} ({c.distribuidores?.razon_social})</option>);

  return (
    <>
      <Encabezado sobre="Administración · Configuración" titulo="Usuarios" bajada="Quién entra a la app: tu equipo (admin / vendedor), los usuarios del portal de cada distribuidor y los clientes de la red" />
      <Aviso sp={sp} />
      {!!registros?.length && (
        <Panel titulo={`Solicitudes de acceso desde el login (${registros.length})`} className="mb-6">
          <p className="mb-3 text-sm text-muted-foreground">
            Personas sin usuario que pidieron acceso desde la pantalla de ingreso. Para aprobar, elegí el rol y a qué distribuidor o cliente
            pertenece, y poné una contraseña inicial: se crea el usuario y la solicitud queda aprobada. Si un cliente todavía no está cargado,
            primero cargalo en Clientes.
          </p>
          <div className="divide-y divide-border">
            {registros.map((x) => (
              <div key={x.id} className="space-y-2 py-3">
                <div className="text-sm">
                  <span className="font-medium">{x.nombre}</span> · {x.email}{x.telefono && ` · ${x.telefono}`}
                  <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{TIPO_REGISTRO[x.tipo] ?? x.tipo}</span>
                  <div className="text-xs text-muted-foreground">
                    {[x.empresa, x.cuit && `CUIT ${x.cuit}`, x.localidad, x.distribuidor_mencionado && `Distribuidor: ${x.distribuidor_mencionado}`,
                      fecha(x.created_at.slice(0, 10))].filter(Boolean).join(' · ')}
                  </div>
                  {x.mensaje && <div className="mt-1 text-xs italic text-muted-foreground">“{x.mensaje}”</div>}
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <form action={crearUsuario} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="registro_id" value={x.id} />
                    <Campo etiqueta="Nombre"><input name="nombre" defaultValue={x.nombre} required className="input w-40 py-1" /></Campo>
                    <Campo etiqueta="Email"><input name="email" type="email" defaultValue={x.email} required className="input w-48 py-1" /></Campo>
                    <Campo etiqueta="Rol">
                      <select name="rol" defaultValue={x.tipo === 'cliente' ? 'cliente' : 'distribuidor'} className="input py-1">
                        {['distribuidor', 'cliente', 'vendedor', 'admin', 'enologo', 'operario_bodega'].map((r) => <option key={r} value={r}>{et(r)}</option>)}
                      </select>
                    </Campo>
                    <Campo etiqueta="Distribuidor (rol distribuidor)">
                      <select name="distribuidor_id" defaultValue="" className="input w-48 py-1">
                        <option value="">—</option>
                        {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
                      </select>
                    </Campo>
                    <Campo etiqueta="Cliente (rol cliente)">
                      <select name="cliente_id" defaultValue="" className="input w-48 py-1">
                        <option value="">—</option>
                        {opcionesClientes}
                      </select>
                    </Campo>
                    <Campo etiqueta="Contraseña inicial"><input name="password" required minLength={8} className="input w-36 py-1" /></Campo>
                    <Enviar>Aprobar y crear</Enviar>
                  </form>
                  <form action={descartarSolicitudRegistro} className="flex items-end gap-2">
                    <input type="hidden" name="id" value={x.id} />
                    <Campo etiqueta="Motivo"><input name="motivo" required className="input w-40 py-1" placeholder="No es de la red" /></Campo>
                    <Enviar variante="secundario">Descartar</Enviar>
                  </form>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {!!solicitudes?.length && (
        <Panel titulo={`Solicitudes de acceso de clientes (${solicitudes.length})`} className="mb-6">
          <p className="mb-3 text-sm text-muted-foreground">
            Los distribuidores piden acceso al portal para sus clientes. Al aprobar se crea el usuario con rol Cliente: el cliente ve el catálogo con precios
            sugeridos, las promociones para clientes y sus compras; nunca el precio de compra del distribuidor.
          </p>
          <div className="divide-y divide-border">
            {solicitudes.map((x) => (
              <div key={x.id} className="flex flex-wrap items-end gap-3 py-3">
                <div className="w-64 text-sm">
                  <div className="font-medium">{x.clientes?.razon_social}</div>
                  <div className="text-xs text-muted-foreground">Pedido por {x.distribuidores?.razon_social}</div>
                </div>
                <form action={crearUsuario} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="rol" value="cliente" />
                  <input type="hidden" name="cliente_id" value={x.cliente_id} />
                  <input type="hidden" name="solicitud_id" value={x.id} />
                  <Campo etiqueta="Nombre"><input name="nombre" defaultValue={x.nombre} required className="input py-1" /></Campo>
                  <Campo etiqueta="Email"><input name="email" type="email" defaultValue={x.email} required className="input py-1" /></Campo>
                  <Campo etiqueta="Contraseña inicial"><input name="password" required minLength={8} className="input w-40 py-1" /></Campo>
                  <Enviar>Aprobar y crear</Enviar>
                </form>
                <form action={rechazarSolicitudAcceso} className="flex items-end gap-2">
                  <input type="hidden" name="id" value={x.id} />
                  <Campo etiqueta="Motivo"><input name="motivo" required className="input w-44 py-1" placeholder="Ya tiene usuario" /></Campo>
                  <Enviar variante="secundario">Rechazar</Enviar>
                </form>
              </div>
            ))}
          </div>
        </Panel>
      )}
      <Panel>
        <TablaApilada>
          <thead><tr><th>Usuario</th><th>Rol</th><th>Distribuidor / cliente</th><th>Activo</th><th></th></tr></thead>
          <tbody>
            {perfiles?.map((p) => (
              <tr key={p.id}>
                <td colSpan={5} className="p-0">
                  <form action={actualizarPerfil} className="flex flex-wrap items-center gap-3 px-4 py-2">
                    <input type="hidden" name="id" value={p.id} />
                    <div className="w-64">
                      <input name="nombre" defaultValue={p.nombre} className="input w-full py-1" />
                      <div className="mt-0.5 text-xs text-muted-foreground">{p.email}</div>
                    </div>
                    <select name="rol" defaultValue={p.rol} className="input py-1">
                      {['pendiente', 'admin', 'vendedor', 'distribuidor', 'cliente', 'enologo', 'operario_bodega'].map((r) => <option key={r} value={r}>{r === 'pendiente' ? 'Pendiente (sin acceso)' : et(r)}</option>)}
                    </select>
                    <select name="distribuidor_id" defaultValue={p.distribuidor_id ?? ''} className="input w-64 py-1">
                      <option value="">— (solo para rol distribuidor)</option>
                      {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
                    </select>
                    <select name="cliente_id" defaultValue={p.cliente_id ?? ''} className="input w-64 py-1">
                      <option value="">— (solo para rol cliente)</option>
                      {opcionesClientes}
                    </select>
                    <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="activo" defaultChecked={p.activo} /> Activo</label>
                    <label className="flex items-center gap-1 text-sm" title="Solo para rol enólogo: aprueba los cortes"><input type="checkbox" name="jefe_enologia" defaultChecked={!!p.jefe_enologia} /> Jefe de enología</label>
                    <Enviar variante="secundario">Guardar</Enviar>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
      </Panel>
      <Panel titulo="Cambiar la contraseña de un usuario" className="mt-6">
        <p className="mb-3 text-sm text-muted-foreground">
          Para cuando alguien se olvidó la clave y no puede recuperarla por email. Le ponés una nueva, se la pasás y después la cambia en "Mi usuario".
        </p>
        <form action={cambiarClaveUsuario} className="flex flex-wrap items-end gap-3">
          <Campo etiqueta="Usuario">
            <select name="id" required defaultValue="" className="input w-72">
              <option value="">Elegí…</option>
              {perfiles?.filter((p) => p.id !== user.id).map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.email} ({et(p.rol)})</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Nueva contraseña"><input name="password" required minLength={8} autoComplete="new-password" className="input w-48" /></Campo>
          <Enviar>Cambiar contraseña</Enviar>
        </form>
      </Panel>
      <Panel titulo="Crear usuario" className="mt-6">
        <FormCrearUsuario
          accion={crearUsuario}
          clienteInicial={sp.cliente}
          distribuidores={(ds ?? []).map((d) => ({ id: d.id, razon_social: d.razon_social, contacto: d.contacto, email: d.email, tieneUsuario: (perfiles ?? []).some((p) => p.distribuidor_id === d.id) }))}
          clientes={clientes.map((c) => ({ id: c.id, razon_social: c.razon_social, contacto: c.contacto, email: c.email, extra: c.distribuidores?.razon_social, tieneUsuario: (perfiles ?? []).some((p) => p.cliente_id === c.id) }))}
        />
      </Panel>
    </>
  );
}
