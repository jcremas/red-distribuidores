import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { DetalleSolicitud, type Solicitud } from '@/components/apoyo';
import { actualizarSolicitudApoyo, registrarGastoApoyo } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Campo } from '@/components/svi/hoja';

export default async function SolicitudApoyo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const { data } = await supabase.from('solicitudes_apoyo').select('*, clientes(razon_social,contacto,telefono,localidad), distribuidores(razon_social)').eq('id', id).maybeSingle();
  if (!data) notFound();
  const s = data as Solicitud & { clientes: { razon_social: string; contacto: string | null; telefono: string | null; localidad: string | null } | null };
  const titulo = `Solicitud de apoyo #${s.numero}`;
  const volver = <Link href="/apoyo" className="btn-sec">Volver</Link>;

  if (!interno) {
    return (
      <>
        <Encabezado sobre={interno ? 'Red · Ventas' : 'Comercial'} titulo={titulo} bajada={s.solicitado_por === 'cliente' ? `Pedida por tu cliente ${s.clientes?.razon_social}` : undefined} acciones={volver} />
        <Aviso sp={sp} />
        <div className="max-w-3xl"><DetalleSolicitud s={s} /></div>
      </>
    );
  }

  const [{ data: notas }, { data: equipo }, { data: gasto }] = await Promise.all([
    supabase.from('solicitudes_apoyo_notas').select('notas').eq('solicitud_id', id).maybeSingle(),
    supabase.from('perfiles').select('id,nombre').in('rol', ['admin', 'vendedor']).eq('activo', true).order('nombre'),
    s.gasto_id ? supabase.from('gastos_comerciales').select('fecha,importe,categoria,descripcion').eq('id', s.gasto_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const de = s.solicitado_por === 'cliente' ? `${s.clientes?.razon_social} (cliente de ${s.distribuidores?.razon_social})` : s.solicitado_por === 'bodega' ? `cargada por la bodega para ${s.distribuidores?.razon_social}` : `${s.distribuidores?.razon_social}`;

  return (
    <>
      <Encabezado sobre="Red · Ventas" titulo={titulo} bajada={`${et(s.tipo)} · de ${de}`} acciones={volver} />
      <Aviso sp={sp} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <DetalleSolicitud s={s} />
          {s.clientes && (
            <Panel titulo="Cliente">
              <div className="text-sm">{s.clientes.razon_social}{s.clientes.localidad ? ` · ${s.clientes.localidad}` : ''}{s.clientes.contacto ? ` · ${s.clientes.contacto}` : ''}{s.clientes.telefono ? ` · ${s.clientes.telefono}` : ''}</div>
            </Panel>
          )}
        </div>
        <div className="space-y-6">
          <Panel titulo="Atender">
            <form action={actualizarSolicitudApoyo} className="space-y-3">
              <input type="hidden" name="id" value={s.id} />
              <Campo etiqueta="Estado">
                <select name="estado" defaultValue={s.estado} className="input w-full">
                  {['nueva', 'en_curso', 'resuelta', 'rechazada'].map((e) => <option key={e} value={e}>{et(e)}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Responsable">
                <select name="responsable_id" defaultValue={s.responsable_id ?? ''} className="input w-full">
                  <option value="">—</option>
                  {equipo?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Respuesta" ayuda="La ve quien la pidió. Obligatoria para rechazar.">
                <textarea name="respuesta" rows={3} defaultValue={s.respuesta ?? ''} className="input w-full" />
              </Campo>
              <Campo etiqueta="Notas internas" ayuda="Solo las ve el equipo de la bodega">
                <textarea name="notas" rows={3} defaultValue={notas?.notas ?? ''} className="input w-full" />
              </Campo>
              <Enviar>Guardar</Enviar>
            </form>
          </Panel>
          <Panel titulo="Gasto comercial">
            {gasto ? (
              <p className="text-sm">
                Registrado: {pesos(gasto.importe)} el {fecha(gasto.fecha)} ({et(gasto.categoria)}). Suma en el ROI de {s.distribuidores?.razon_social}. Se ve en <Link className="link" href="/costos">Costos y gastos</Link>.
              </p>
            ) : (
              <form action={registrarGastoApoyo} className="space-y-3">
                <input type="hidden" name="id" value={s.id} />
                <p className="text-xs text-muted-foreground">Lo que costó atenderla (vino, personal, material). Se imputa a {s.distribuidores?.razon_social} y entra en su ROI.</p>
                <div className="grid grid-cols-2 gap-3">
                  <Campo etiqueta="Importe *"><input name="importe" type="number" min={1} step="0.01" required className="input w-full" /></Campo>
                  <Campo etiqueta="Fecha"><input name="fecha" type="date" defaultValue={hoy()} className="input w-full" /></Campo>
                </div>
                <Campo etiqueta="Descripción"><input name="descripcion" className="input w-full" placeholder={`Apoyo comercial #${s.numero}`} /></Campo>
                <Enviar variante="secundario">Registrar gasto</Enviar>
              </form>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
