import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { notFound } from 'next/navigation';
import { sesionInterna } from '@/lib/auth';
import { et, fecha, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarContacto, guardarOportunidad } from '../../../acciones';
import { FormActividad, Timeline, responsablesInternos } from '../../componentes';
import { FormCuenta } from '../FormCuenta';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { Campo } from '@/components/svi/hoja';

/* eslint-disable @typescript-eslint/no-explicit-any */
function FormContacto({ cuentaId, c }: { cuentaId: string; c?: any }) {
  return (
    <form action={guardarContacto} className="grid gap-2 sm:grid-cols-3">
      <input type="hidden" name="cuenta_id" value={cuentaId} />
      {c && <input type="hidden" name="id" value={c.id} />}
      <Campo etiqueta="Nombre *"><input name="nombre" required defaultValue={c?.nombre} className="input w-full" /></Campo>
      <Campo etiqueta="Cargo"><input name="cargo" defaultValue={c?.cargo ?? ''} className="input w-full" placeholder="Sommelier, compras, dueño…" /></Campo>
      <Campo etiqueta="Teléfono"><input name="telefono" defaultValue={c?.telefono ?? ''} className="input w-full" /></Campo>
      <Campo etiqueta="Email"><input name="email" type="email" defaultValue={c?.email ?? ''} className="input w-full" /></Campo>
      <Campo etiqueta="Notas"><input name="notas" defaultValue={c?.notas ?? ''} className="input w-full" /></Campo>
      <div className="flex items-end gap-3">
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="principal" defaultChecked={c?.principal} /> Principal</label>
        {c && <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="activo" defaultChecked={c.activo} /> Activo</label>}
        <Enviar variante="secundario">{c ? 'Guardar' : 'Agregar'}</Enviar>
      </div>
    </form>
  );
}

export default async function Cuenta({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; contacto?: string; editar?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, user } = await sesionInterna();
  const [{ data: c }, { data: contactos }, { data: opos }, { data: acts }, { data: etapas }, responsables] = await Promise.all([
    supabase.from('v_crm_cuentas').select('*').eq('id', id).single(),
    supabase.from('crm_contactos').select('*').eq('cuenta_id', id).order('principal', { ascending: false }).order('nombre'),
    supabase.from('v_crm_oportunidades').select('*').eq('cuenta_id', id).order('created_at', { ascending: false }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('crm_actividades').select('*, crm_contactos(nombre), crm_oportunidades(titulo), perfiles!crm_actividades_responsable_id_fkey(nombre)').eq('cuenta_id', id).order('fecha', { ascending: false }).order('id')).then((data) => ({ data })),
    supabase.from('crm_etapas').select('id,nombre').eq('tipo', 'abierta').eq('activa', true).order('orden'),
    responsablesInternos(supabase),
  ]);
  if (!c) notFound();
  const actividades = (acts ?? []).map((a: any) => ({ ...a, contacto: a.crm_contactos?.nombre, oportunidad: a.crm_oportunidades?.titulo, responsable: a.perfiles?.nombre }));
  const activos = (contactos ?? []).filter((x) => x.activo);
  const aqui = `/crm/cuentas/${id}`;

  return (
    <>
      <Encabezado sobre="Red · Ventas"
        titulo={c.nombre}
        bajada={<><Link href="/crm/cuentas" className="link">← Cuentas</Link> · {et(c.tipo)}{c.canal && ` · ${et(c.canal)}`}{c.localidad && ` · ${[c.localidad, c.provincia].filter(Boolean).join(', ')}`} · Responsable: {c.responsable ?? '—'}</>}
      />
      <Aviso sp={sp} />
      {(c.cliente_id || c.distribuidor_id) && (
        <p className="mb-4 text-sm text-muted-foreground">
          {c.distribuidor_id && <>Distribuidor oficial: <Link href={`/distribuidores/${c.distribuidor_id}`} className="link">ver ficha, stock y cuenta corriente →</Link></>}
          {c.cliente_id && <>Cliente de la red ({c.origen}). <Link href="/clientes" className="link">Ver clientes →</Link></>}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel titulo="Actividad">
            <FormActividad cuentaId={id} contactos={activos.map((x) => ({ id: x.id, nombre: x.nombre }))} responsables={responsables} volver={aqui} yo={user.id} />
            <div className="mt-4 border-t border-border pt-2"><Timeline actividades={actividades} volver={aqui} /></div>
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel titulo="Datos">
            <dl className="space-y-1 text-sm">
              {c.telefono && <div><dt className="inline text-muted-foreground">Tel.: </dt><dd className="inline">{c.telefono}</dd></div>}
              {c.email && <div><dt className="inline text-muted-foreground">Email: </dt><dd className="inline"><a href={`mailto:${c.email}`} className="link">{c.email}</a></dd></div>}
              {c.web && <div><dt className="inline text-muted-foreground">Web: </dt><dd className="inline">{c.web}</dd></div>}
              {c.direccion && <div><dt className="inline text-muted-foreground">Dirección: </dt><dd className="inline">{c.direccion}</dd></div>}
              {c.cuit && <div><dt className="inline text-muted-foreground">CUIT: </dt><dd className="inline">{c.cuit}</dd></div>}
              {c.origen && <div><dt className="inline text-muted-foreground">Origen: </dt><dd className="inline">{c.origen}</dd></div>}
              {c.notas && <div className="whitespace-pre-line text-muted-foreground">{c.notas}</div>}
            </dl>
            <Link href={sp.editar ? '?' : '?editar=1'} className="link mt-2 inline-block text-xs">{sp.editar ? 'Cerrar edición' : 'Editar datos'}</Link>
          </Panel>
          <Panel titulo={`Contactos (${activos.length})`}>
            <ul className="divide-y divide-border text-sm">
              {contactos?.map((x) => (
                <li key={x.id} className={`py-2 ${x.activo ? '' : 'opacity-50'}`}>
                  {sp.contacto === x.id ? <FormContacto cuentaId={id} c={x} /> : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{x.nombre} {x.principal && <Insignia tono="vino">Principal</Insignia>}</span>
                        <Link href={`?contacto=${x.id}`} className="link text-xs">Editar</Link>
                      </div>
                      <div className="text-xs text-muted-foreground">{[x.cargo, x.telefono, x.email].filter(Boolean).join(' · ')}</div>
                      {x.notas && <div className="text-xs text-muted-foreground">{x.notas}</div>}
                    </>
                  )}
                </li>
              ))}
            </ul>
            {!contactos?.length && <Vacio>Sin contactos.</Vacio>}
            {sp.contacto !== 'nuevo' ? <Link href="?contacto=nuevo" className="link mt-2 inline-block text-xs">+ Agregar contacto</Link> : <div className="mt-3"><FormContacto cuentaId={id} /></div>}
          </Panel>
          <Panel titulo="Oportunidades">
            <ul className="divide-y divide-border text-sm">
              {opos?.map((o) => (
                <li key={o.id} className="py-2">
                  <Link href={`/crm/oportunidades/${o.id}`} className="link">{o.titulo}</Link> <Insignia tono={tonoEstado(o.estado)}>{o.etapa}</Insignia>
                  <div className="text-xs text-muted-foreground">{pesos(o.monto_estimado)}{o.fecha_cierre_estimada && ` · cierre ${fecha(o.fecha_cierre_estimada)}`} · {o.responsable}</div>
                </li>
              ))}
            </ul>
            {!opos?.length && <Vacio>Sin oportunidades.</Vacio>}
            <form action={guardarOportunidad} className="mt-3 space-y-2 border-t border-border pt-3">
              <input type="hidden" name="cuenta_id" value={id} />
              <input type="hidden" name="volver" value={aqui} />
              <Campo etiqueta="Nueva oportunidad *"><input name="titulo" required className="input w-full" placeholder="Qué se quiere lograr" /></Campo>
              <div className="flex gap-2">
                <select name="etapa_id" className="input flex-1">{etapas?.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
                <input name="monto_estimado" type="number" min={0} step="0.01" placeholder="Monto" className="input w-32" />
              </div>
              <Enviar variante="secundario">Crear</Enviar>
            </form>
          </Panel>
        </div>
      </div>
      {sp.editar && <Panel titulo="Editar cuenta" className="mt-6"><FormCuenta c={c} responsables={responsables} yo={user.id} /></Panel>}
    </>
  );
}
