import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { CANALES, et, fecha } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo } from '@/components/svi/hoja';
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
    <div className="font-svi">
      <Link href="/clientes" className="mb-3 inline-flex min-h-[44px] items-center text-sm font-medium text-primary hover:underline md:min-h-0">← Clientes</Link>
      <Encabezado sobre={interno ? 'Red de Distribuidores' : 'Mi negocio'} titulo={c.razon_social}
        bajada={<>Cliente de {c.distribuidores?.razon_social ?? '—'}{!c.activo && <Insignia className="ml-2">Inactivo</Insignia>}</>} />
      <Aviso sp={sp} />
      <Panel titulo="Datos del cliente">
        <form action={guardarCliente} className="space-y-3">
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="volver" value={`/clientes/${c.id}`} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {interno && (
              <Campo etiqueta="Distribuidor" ayuda="Para pasarlo a otro distribuidor. Las ventas ya registradas quedan con el anterior.">
                <select name="distribuidor_id" defaultValue={c.distribuidor_id} className="input w-full">
                  {ds?.filter((d) => d.tipo !== 'revendedor_directo' || d.id === c.distribuidor_id).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
                  {!ds?.some((d) => d.id === c.distribuidor_id) && <option value={c.distribuidor_id}>{c.distribuidores?.razon_social}</option>}
                </select>
              </Campo>
            )}
            <Campo etiqueta="Lista de precios" ayuda="Sus pedidos arrancan con estos precios">
              <select name="lista_cliente_id" defaultValue={c.lista_cliente_id ?? ''} className="input w-full">
                <option value="">Sin lista (sugerido mayorista de la bodega)</option>
                {listas?.filter((l) => l.activa || l.id === c.lista_cliente_id).map((l) => <option key={l.id} value={l.id}>{l.nombre}{l.activa ? '' : ' (inactiva)'}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Razón social *"><input name="razon_social" required defaultValue={c.razon_social} className="input w-full" /></Campo>
            <Campo etiqueta="Nombre de fantasía"><input name="nombre_fantasia" defaultValue={c.nombre_fantasia ?? ''} className="input w-full" /></Campo>
            <Campo etiqueta="CUIT"><input name="cuit" defaultValue={c.cuit ?? ''} className="input w-full" /></Campo>
            <Campo etiqueta="Canal">
              <select name="canal" defaultValue={c.canal} className="input w-full">{CANALES.map((x) => <option key={x} value={x}>{et(x)}</option>)}</select>
            </Campo>
            <Campo etiqueta="Provincia"><input name="provincia" defaultValue={c.provincia ?? ''} className="input w-full" /></Campo>
            <Campo etiqueta="Localidad"><input name="localidad" defaultValue={c.localidad ?? ''} className="input w-full" /></Campo>
            <Campo etiqueta="Dirección"><input name="direccion" defaultValue={c.direccion ?? ''} className="input w-full" /></Campo>
            <Campo etiqueta="Contacto"><input name="contacto" defaultValue={c.contacto ?? ''} className="input w-full" /></Campo>
            <Campo etiqueta="Teléfono"><input name="telefono" defaultValue={c.telefono ?? ''} className="input w-full" /></Campo>
            <Campo etiqueta="Email"><input name="email" type="email" defaultValue={c.email ?? ''} className="input w-full" /></Campo>
          </div>
          <Campo etiqueta="Notas"><textarea name="notas" rows={3} defaultValue={c.notas ?? ''} className="input w-full" /></Campo>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input type="checkbox" name="activo" defaultChecked={c.activo} className="h-4 w-4" /> Activo (si lo desactivás, no aparece para nuevas ventas y su acceso al portal queda sin efecto)
          </label>
          <EnviarSvi>Guardar cambios</EnviarSvi>
        </form>
        {c.lista_cliente_id && (
          <p className="mt-3 text-sm"><Link href={`/listas-clientes/${c.lista_cliente_id}`} className="link">Ver los precios de su lista</Link></p>
        )}
      </Panel>
      <Panel titulo="Historial de listas de precios" className="mt-6"
        bajada="Si el cliente pasa a otro distribuidor, pierde la lista (era del anterior) y hay que asignarle una del nuevo.">
        {historialListas?.length ? (
          <ul className="divide-y divide-border">
            {historialListas.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 text-sm">
                <span className="w-24 shrink-0 tabular-nums text-muted-foreground">{fecha(h.fecha)}</span>
                <span>{h.lista_anterior ? h.nombre_anterior ?? 'Lista' : <span className="text-muted-foreground">Sin lista</span>}</span>
                <span aria-hidden className="text-muted-foreground">→</span><span className="sr-only">pasó a</span>
                <span className="font-medium">{h.lista_nueva ? h.nombre_nuevo ?? 'Lista' : <span className="font-normal text-muted-foreground">Sin lista</span>}</span>
              </li>
            ))}
          </ul>
        ) : <Vacio titulo="Sin cambios de lista" texto="Todavía no se le asignó ninguna lista." />}
      </Panel>
    </div>
  );
}
