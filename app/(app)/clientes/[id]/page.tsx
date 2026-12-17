import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { CANALES, et } from '@/lib/format';
import { Aviso, Campo, Card, PageHeader } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarCliente } from '../../acciones';

export default async function EditarCliente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  // RLS: el distribuidor solo encuentra sus clientes; los internos, todos
  const { data: c } = await supabase.from('clientes').select('*, distribuidores(razon_social)').eq('id', id).maybeSingle();
  if (!c) notFound();
  const { data: ds } = interno ? await supabase.from('distribuidores').select('id,razon_social,tipo').eq('activo', true).order('razon_social') : { data: [] };

  return (
    <>
      <PageHeader titulo={c.razon_social} sub={`Cliente de ${c.distribuidores?.razon_social ?? '—'}`} acciones={<Link href="/clientes" className="btn-sec">Volver a clientes</Link>} />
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
      </Card>
    </>
  );
}
