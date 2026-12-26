import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesionInterna } from '@/lib/auth';
import { et, fecha, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarOportunidad, moverOportunidad } from '../../../acciones';
import { FormActividad, Timeline, responsablesInternos } from '../../componentes';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { Campo } from '@/components/svi/hoja';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default async function Oportunidad({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; perder?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, user } = await sesionInterna();
  const { data: o } = await supabase.from('v_crm_oportunidades').select('*').eq('id', id).single();
  if (!o) notFound();
  const [{ data: etapas }, { data: contactos }, { data: acts }, { data: hist }, responsables] = await Promise.all([
    supabase.from('crm_etapas').select('*').eq('activa', true).order('orden'),
    supabase.from('crm_contactos').select('id,nombre,cargo,telefono,email').eq('cuenta_id', o.cuenta_id).eq('activo', true).order('principal', { ascending: false }),
    supabase.from('crm_actividades').select('*, crm_contactos(nombre), perfiles!crm_actividades_responsable_id_fkey(nombre)').eq('oportunidad_id', id).order('fecha', { ascending: false }),
    supabase.from('crm_historial_etapas').select('created_at, crm_etapas(nombre), perfiles(nombre)').eq('oportunidad_id', id).order('created_at'),
    responsablesInternos(supabase),
  ]);
  const actividades = (acts ?? []).map((a: any) => ({ ...a, contacto: a.crm_contactos?.nombre, responsable: a.perfiles?.nombre }));
  const aqui = `/crm/oportunidades/${id}`;
  const perdida = etapas?.find((e) => e.tipo === 'perdida');

  return (
    <>
      <Encabezado sobre="Red · Ventas"
        titulo={o.titulo}
        bajada={<><Link href="/crm" className="link">← CRM</Link> · <Link href={`/crm/cuentas/${o.cuenta_id}`} className="link">{o.cuenta}</Link> · {et(o.tipo_cuenta)} · #{o.numero}</>}
      />
      <Aviso sp={sp} />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        {etapas?.filter((e) => e.tipo !== 'perdida').map((e) => (
          <form key={e.id} action={moverOportunidad}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="etapa_id" value={e.id} />
            <button className={e.id === o.etapa_id ? 'btn' : e.tipo === 'ganada' ? 'btn-sec !border-success/30 !text-success' : 'btn-sec'} disabled={e.id === o.etapa_id}>
              {e.nombre}
            </button>
          </form>
        ))}
        {perdida && perdida.id !== o.etapa_id && (
          sp.perder ? (
            <form action={moverOportunidad} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="etapa_id" value={perdida.id} />
              <input name="motivo_perdida" required autoFocus className="input w-72" placeholder="¿Por qué se perdió? (precio, ya tiene proveedor…)" />
              <Enviar variante="peligro">Marcar perdida</Enviar>
              <Link href="?" className="text-xs text-muted-foreground">Cancelar</Link>
            </form>
          ) : <Link href="?perder=1" className="btn-peligro">{perdida.nombre}…</Link>
        )}
        {o.estado === 'perdida' && <Insignia tono={tonoEstado('perdida')}>Perdida: {o.motivo_perdida}</Insignia>}
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi etiqueta="Monto estimado" valor={pesos(o.monto_estimado)} detalle={o.unidades_estimadas ? `${o.unidades_estimadas} unidades` : undefined} />
        <Kpi etiqueta="Probabilidad" valor={`${o.probabilidad_efectiva}%`} detalle={`Ponderado ${pesos(o.monto_ponderado)}`} />
        <Kpi etiqueta={o.estado === 'abierta' ? 'Cierre estimado' : 'Cerrada'} valor={fecha(o.estado === 'abierta' ? o.fecha_cierre_estimada : o.cerrada_en)} />
        <Kpi etiqueta="En esta etapa" valor={`${o.dias_en_etapa} días`} detalle={`Responsable: ${o.responsable ?? '—'}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel titulo="Actividad">
            <FormActividad cuentaId={o.cuenta_id} oportunidadId={id} contactos={(contactos ?? []).map((c) => ({ id: c.id, nombre: c.nombre }))} responsables={responsables} volver={aqui} yo={user.id} />
            <div className="mt-4 border-t border-border pt-2"><Timeline actividades={actividades} volver={aqui} /></div>
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel titulo="Detalle">
            <form action={guardarOportunidad} className="space-y-3">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="cuenta_id" value={o.cuenta_id} />
              <Campo etiqueta="Título *"><input name="titulo" required defaultValue={o.titulo} className="input w-full" /></Campo>
              <Campo etiqueta="Contacto">
                <select name="contacto_id" defaultValue={o.contacto_id ?? ''} className="input w-full">
                  <option value="">—</option>
                  {contactos?.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.cargo ? ` (${c.cargo})` : ''}</option>)}
                </select>
              </Campo>
              <div className="grid grid-cols-2 gap-2">
                <Campo etiqueta="Monto estimado"><input name="monto_estimado" type="number" min={0} step="0.01" defaultValue={o.monto_estimado ?? ''} className="input w-full" /></Campo>
                <Campo etiqueta="Unidades"><input name="unidades_estimadas" type="number" min={0} defaultValue={o.unidades_estimadas ?? ''} className="input w-full" /></Campo>
                <Campo etiqueta="Cierre estimado"><input name="fecha_cierre_estimada" type="date" defaultValue={o.fecha_cierre_estimada ?? ''} className="input w-full" /></Campo>
                <Campo etiqueta="Probabilidad %" ayuda="Vacío = la de la etapa"><input name="probabilidad" type="number" min={0} max={100} defaultValue={o.probabilidad ?? ''} className="input w-full" /></Campo>
              </div>
              <Campo etiqueta="Responsable">
                <select name="responsable_id" defaultValue={o.responsable_id ?? ''} className="input w-full">{responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select>
              </Campo>
              <Campo etiqueta="Notas"><textarea name="notas" rows={3} defaultValue={o.notas ?? ''} className="input w-full" /></Campo>
              <Enviar variante="secundario">Guardar</Enviar>
            </form>
          </Panel>
          {!!contactos?.length && (
            <Panel titulo="Contactos de la cuenta">
              <ul className="space-y-1 text-sm">
                {contactos.map((c) => (
                  <li key={c.id}><b>{c.nombre}</b>{c.cargo && ` · ${c.cargo}`}<div className="text-xs text-muted-foreground">{[c.telefono, c.email].filter(Boolean).join(' · ')}</div></li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel titulo="Historial de etapas">
            <ul className="space-y-1 text-sm">
              {hist?.map((h: any, i: number) => (
                <li key={i} className="flex justify-between gap-2"><span>{h.crm_etapas?.nombre}</span><span className="text-xs text-muted-foreground">{fecha(h.created_at)}{h.perfiles?.nombre && ` · ${h.perfiles.nombre}`}</span></li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
