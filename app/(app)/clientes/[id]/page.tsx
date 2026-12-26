import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { CANALES, et, fecha } from '@/lib/format';
import { Aviso, Campo, Card, Tabla, PageHeader } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarCliente } from '../../acciones';

export default async function EditarCliente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  // RLS: el distribuidor solo encuentra sus clientes; los internos, todos
  const { data: c } = await supabase.from('clientes').select('*, distribuidores(razon_social)').eq('id', id).maybeSingle();
  if (!c) notFound();
  const [{ data: ds }, { data: listas }, { data: historialListas }] = await Promise.all([
    interno ? supabase.from('distribuidores').select('id,razon_social,tipo').eq('activo', true).order('razon_social') : Promise.resolve({ data: [] }),
    supabase.from('listas_cliente').select('id,nombre,activa').eq('distribuidor_id', c.distribuidor_id).order('nombre'),
    supabase.from('historial_listas_asignadas').select('*').eq('cliente_id', id).order('fecha', { ascending: false }),
  ]);

  return (
    <>
      <PageHeader sobre={interno ? 'Red de Distribuidores' : 'Mi negocio'} titulo={c.razon_social} sub={`Cliente de ${c.distribuidores?.razon_social ?? '—'}`} acciones={<Link href="/clientes" className="btn-sec">Volver a clientes</Link>} />
      <Aviso sp={sp} />
      <Card titulo="Datos del cliente">
        <form action={guardarCliente} className="space-y-3">
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="volver" value={`/clientes/${c.id}`} />
          <div className="grid-form">
            {interno && (
              <Campo label="Distribuidor" ayuda="Para pasarlo a otro distribuidor. Las ventas ya registradas quedan con el anterior.">
                <select name="distribuidor_id" defaultValue={c.distribuidor_id} className="input w-full">
                  {ds?.filter((d) => d.tipo !== 'revendedor_directo' || d.id === c.distribuidor_id).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
                  {!ds?.some((d) => d.id === c.distribuidor_id) && <option value={c.distribuidor_id}>{c.distribuidores?.razon_social}</option>}
                </select>
              </Campo>
            )}
            <Campo label="Lista de precios" ayuda="Sus pedidos arrancan con estos precios">
              <select name="lista_cliente_id" defaultValue={c.lista_cliente_id ?? ''} className="input w-full">
                <option value="">Sin lista (sugerido mayorista de la bodega)</option>
                {listas?.filter((l) => l.activa || l.id === c.lista_cliente_id).map((l) => <option key={l.id} value={l.id}>{l.nombre}{l.activa ? '' : ' (inactiva)'}</option>)}
              </select>
            </Campo>
            <Campo label="Razón social *"><input name="razon_social" required defaultValue={c.razon_social} className="input w-full" /></Campo>
            <Campo label="Nombre de fantasía"><input name="nombre_fantasia" defaultValue={c.nombre_fantasia ?? ''} className="input w-full" /></Campo>
            <Campo label="CUIT"><input name="cuit" defaultValue={c.cuit ?? ''} className="input w-full" /></Campo>
            <Campo label="Canal">
              <select name="canal" defaultValue={c.canal} className="input w-full">{CANALES.map((x) => <option key={x} value={x}>{et(x)}</option>)}</select>
            </Campo>
            <Campo label="Provincia"><input name="provincia" defaultValue={c.provincia ?? ''} className="input w-full" /></Campo>
            <Campo label="Localidad"><input name="localidad" defaultValue={c.localidad ?? ''} className="input w-full" /></Campo>
            <Campo label="Dirección"><input name="direccion" defaultValue={c.direccion ?? ''} className="input w-full" /></Campo>
            <Campo label="Contacto"><input name="contacto" defaultValue={c.contacto ?? ''} className="input w-full" /></Campo>
            <Campo label="Teléfono"><input name="telefono" defaultValue={c.telefono ?? ''} className="input w-full" /></Campo>
            <Campo label="Email"><input name="email" type="email" defaultValue={c.email ?? ''} className="input w-full" /></Campo>
          </div>
          <Campo label="Notas"><textarea name="notas" rows={3} defaultValue={c.notas ?? ''} className="input w-full" /></Campo>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="activo" defaultChecked={c.activo} /> Activo (si lo desactivás, no aparece para nuevas ventas y su acceso al portal queda sin efecto)
          </label>
          <Enviar>Guardar cambios</Enviar>
        </form>
        {c.lista_cliente_id && (
          <p className="mt-3 text-sm"><Link href={`/listas-clientes/${c.lista_cliente_id}`} className="link">Ver los precios de su lista</Link></p>
        )}
      </Card>
      <Card titulo="Historial de listas de precios" className="mt-6">
        {historialListas?.length ? (
          <Tabla>
            <thead><tr><th>Fecha</th><th>Tenía</th><th>Pasó a</th></tr></thead>
            <tbody>
              {historialListas.map((h) => (
                <tr key={h.id}>
                  <td>{fecha(h.fecha)}</td>
                  <td>{h.lista_anterior ? h.nombre_anterior ?? 'Lista' : <span className="text-muted-foreground">Sin lista</span>}</td>
                  <td>{h.lista_nueva ? h.nombre_nuevo ?? 'Lista' : <span className="text-muted-foreground">Sin lista</span>}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        ) : <p className="text-sm text-muted-foreground">Todavía no se le asignó ninguna lista.</p>}
        <p className="mt-2 text-xs text-muted-foreground">Si el cliente pasa a otro distribuidor, pierde la lista (era del anterior) y hay que asignarle una del nuevo.</p>
      </Card>
    </>
  );
}
