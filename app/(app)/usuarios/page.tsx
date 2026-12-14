import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { et } from '@/lib/format';
import { Aviso, Campo, Card, PageHeader, Tabla } from '@/components/ui';
import { Enviar } from '@/components/client';
import { actualizarPerfil, crearUsuario } from '../acciones';

export default async function Usuarios({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, admin } = await sesion();
  if (!admin) redirect('/');
  const [{ data: perfiles }, { data: ds }] = await Promise.all([
    supabase.from('perfiles').select('*').order('rol').order('nombre'),
    supabase.from('distribuidores').select('id,razon_social').order('razon_social'),
  ]);

  return (
    <>
      <PageHeader titulo="Usuarios" sub="Quién entra a la app: tu equipo (admin / vendedor) y los usuarios del portal de cada distribuidor" />
      <Aviso sp={sp} />
      <Card>
        <Tabla>
          <thead><tr><th>Usuario</th><th>Rol</th><th>Distribuidor</th><th>Activo</th><th></th></tr></thead>
          <tbody>
            {perfiles?.map((p) => (
              <tr key={p.id}>
                <td colSpan={5} className="p-0">
                  <form action={actualizarPerfil} className="flex flex-wrap items-center gap-3 px-4 py-2">
                    <input type="hidden" name="id" value={p.id} />
                    <div className="w-64">
                      <input name="nombre" defaultValue={p.nombre} className="input w-full py-1" />
                      <div className="mt-0.5 text-xs text-neutral-400">{p.email}</div>
                    </div>
                    <select name="rol" defaultValue={p.rol} className="input py-1">
                      {['pendiente', 'admin', 'vendedor', 'distribuidor'].map((r) => <option key={r} value={r}>{r === 'pendiente' ? 'Pendiente (sin acceso)' : et(r)}</option>)}
                    </select>
                    <select name="distribuidor_id" defaultValue={p.distribuidor_id ?? ''} className="input w-64 py-1">
                      <option value="">— (solo para rol distribuidor)</option>
                      {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
                    </select>
                    <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="activo" defaultChecked={p.activo} /> Activo</label>
                    <Enviar variante="secundario">Guardar</Enviar>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </Tabla>
      </Card>
      <Card titulo="Crear usuario" className="mt-6">
        <form action={crearUsuario} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Campo label="Nombre *"><input name="nombre" required className="input w-full" /></Campo>
          <Campo label="Email *"><input name="email" type="email" required className="input w-full" /></Campo>
          <Campo label="Contraseña inicial *" ayuda="Mínimo 8 caracteres; la puede cambiar después"><input name="password" required minLength={8} className="input w-full" /></Campo>
          <Campo label="Rol">
            <select name="rol" className="input w-full">
              <option value="distribuidor">Distribuidor (portal)</option>
              <option value="vendedor">Vendedor (equipo interno)</option>
              <option value="admin">Administrador</option>
            </select>
          </Campo>
          <Campo label="Distribuidor (si el rol es distribuidor)">
            <select name="distribuidor_id" className="input w-full"><option value="">—</option>{ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}</select>
          </Campo>
          <div className="flex items-end"><Enviar>Crear usuario</Enviar></div>
        </form>
      </Card>
    </>
  );
}
