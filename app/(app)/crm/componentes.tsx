import Link from 'next/link';
import { TIPOS_ACTIVIDAD, et, fecha, hoy } from '@/lib/format';
import { Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { completarActividad, registrarActividadCrm } from '../acciones';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { Campo } from '@/components/svi/hoja';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Opcion = { id: string; nombre: string };

/** Registrar algo que se hizo o agendar una tarea */
export function FormActividad({
  cuentaId, oportunidadId, contactos = [], responsables, volver, yo,
}: { cuentaId: string; oportunidadId?: string; contactos?: Opcion[]; responsables: Opcion[]; volver: string; yo: string }) {
  return (
    <form action={registrarActividadCrm} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="cuenta_id" value={cuentaId} />
      {oportunidadId && <input type="hidden" name="oportunidad_id" value={oportunidadId} />}
      <input type="hidden" name="volver" value={volver} />
      <Campo etiqueta="¿Qué es?">
        <select name="pendiente" className="input w-full">
          <option value="no">Algo que ya se hizo</option>
          <option value="si">Tarea para hacer</option>
        </select>
      </Campo>
      <Campo etiqueta="Tipo">
        <select name="tipo" className="input w-full">{TIPOS_ACTIVIDAD.map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
      </Campo>
      <Campo etiqueta="Fecha" ayuda="Para una tarea: cuándo hay que hacerla"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
      {contactos.length ? (
        <Campo etiqueta="Con quién">
          <select name="contacto_id" className="input w-full">
            <option value="">—</option>
            {contactos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </Campo>
      ) : <div />}
      <Campo etiqueta="Descripción *" className="sm:col-span-2"><textarea name="descripcion" required rows={2} className="input w-full" placeholder="Qué se habló, qué se acordó, próximo paso…" /></Campo>
      <Campo etiqueta="Responsable">
        <select name="responsable_id" defaultValue={yo} className="input w-full">{responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select>
      </Campo>
      <div className="flex items-end"><Enviar>Guardar</Enviar></div>
    </form>
  );
}

/** Historial de actividades y tareas (las pendientes arriba) */
export function Timeline({ actividades, volver, mostrarCuenta = false }: { actividades: any[]; volver: string; mostrarCuenta?: boolean }) {
  if (!actividades.length) return <Vacio>Sin actividades registradas.</Vacio>;
  const hoyStr = hoy();
  const orden = [...actividades].sort((a, b) =>
    a.pendiente !== b.pendiente ? (a.pendiente ? -1 : 1) : a.pendiente ? a.fecha.localeCompare(b.fecha) : b.fecha.localeCompare(a.fecha) || b.created_at.localeCompare(a.created_at),
  );
  return (
    <ul className="divide-y divide-border text-sm">
      {orden.map((a) => (
        <li key={a.id} className="flex gap-3 py-2">
          <div className="w-20 shrink-0 text-xs text-muted-foreground">
            <div className={a.pendiente && a.fecha < hoyStr ? 'font-medium text-destructive' : ''}>{fecha(a.fecha)}</div>
            <div>{et(a.tipo)}</div>
          </div>
          <div className="min-w-0 flex-1">
            {a.pendiente && <Insignia tono={tonoDeColor(a.fecha < hoyStr ? 'rojo' : 'ambar')}>{a.fecha < hoyStr ? 'Tarea vencida' : 'Tarea'}</Insignia>}{' '}
            <span className="whitespace-pre-line">{a.descripcion}</span>
            <div className="text-xs text-muted-foreground">
              {[mostrarCuenta && a.cuenta, a.oportunidad, a.contacto && `con ${a.contacto}`, a.responsable].filter(Boolean).join(' · ')}
            </div>
          </div>
          {a.pendiente && (
            <form action={completarActividad}>
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="volver" value={volver} />
              <button className="btn-sec !px-2 !py-1 text-xs">Hecha</button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}

export function TareaFila({ t, volver }: { t: any; volver: string }) {
  return (
    <li className="flex items-start justify-between gap-2 py-2 text-sm">
      <div className="min-w-0">
        <span className={t.vencida ? 'font-medium text-destructive' : 'text-muted-foreground'}>{fecha(t.fecha)}</span> · {et(t.tipo)} ·{' '}
        <Link href={t.oportunidad_id ? `/crm/oportunidades/${t.oportunidad_id}` : `/crm/cuentas/${t.cuenta_id}`} className="link">{t.cuenta}</Link>
        <div className="truncate text-foreground/80">{t.descripcion}</div>
        <div className="text-xs text-muted-foreground">{[t.oportunidad, t.contacto && `con ${t.contacto}`, t.responsable].filter(Boolean).join(' · ')}</div>
      </div>
      <form action={completarActividad}>
        <input type="hidden" name="id" value={t.id} />
        <input type="hidden" name="volver" value={volver} />
        <button className="btn-sec !px-2 !py-1 text-xs">Hecha</button>
      </form>
    </li>
  );
}

/** Responsables posibles: equipo interno */
export async function responsablesInternos(supabase: any): Promise<Opcion[]> {
  const { data } = await supabase.from('perfiles').select('id,nombre,email').in('rol', ['admin', 'vendedor']).eq('activo', true).order('nombre');
  return (data ?? []).map((p: any) => ({ id: p.id, nombre: p.nombre || p.email }));
}
