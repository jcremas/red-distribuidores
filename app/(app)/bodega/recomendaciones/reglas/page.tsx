import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { COLORES_VINO, DEFECTOS_CATA, DICTAMENES, ESTADOS_LOTE, et, PRIORIDADES, TIPOS_ORDEN } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { escribirCondiciones, type Condicion } from '@/lib/reglas-bodega';
import { borrarRegla, guardarRegla } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { Campo } from '@/components/svi/hoja';

type Regla = {
  id: string; codigo: string; nombre: string; recomendacion: string; condiciones: Condicion[]; color: string | null;
  prioridad: string; tipo_orden: string; titulo_orden: string | null; fuente: string | null; orden: number; activo: boolean;
};

function Campos({ r }: { r?: Regla }) {
  return (
    <div className="grid gap-3 md:grid-cols-4">
      <Campo etiqueta="Nombre" className="md:col-span-2"><input name="nombre" required defaultValue={r?.nombre} className="input w-full" /></Campo>
      <Campo etiqueta="Prioridad">
        <select name="prioridad" defaultValue={r?.prioridad ?? 'normal'} className="input w-full">{PRIORIDADES.map((p) => <option key={p} value={p}>{et(p)}</option>)}</select>
      </Campo>
      <Campo etiqueta="Solo para vinos">
        <select name="color" defaultValue={r?.color ?? ''} className="input w-full">
          <option value="">De cualquier color</option>
          {COLORES_VINO.map((c) => <option key={c} value={c}>{et(c)}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Condiciones (todas deben cumplirse; una por renglón)" className="md:col-span-2">
        <textarea name="condiciones" required rows={4} defaultValue={r ? escribirCondiciones(r.condiciones) : ''} className="input w-full font-mono text-xs" placeholder={'acidez_volatil alto\nso2_molecular bajo'} />
      </Campo>
      <Campo etiqueta="Recomendación" className="md:col-span-2">
        <textarea name="recomendacion" required rows={4} defaultValue={r?.recomendacion} className="input w-full text-sm" />
      </Campo>
      <Campo etiqueta="Tipo de orden de trabajo">
        <select name="tipo_orden" defaultValue={r?.tipo_orden ?? 'otro'} className="input w-full">{TIPOS_ORDEN.map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
      </Campo>
      <Campo etiqueta="Título de la orden"><input name="titulo_orden" defaultValue={r?.titulo_orden ?? ''} className="input w-full" placeholder="Igual que el nombre" /></Campo>
      <Campo etiqueta="Fuente o criterio" className="md:col-span-2"><input name="fuente" defaultValue={r?.fuente ?? ''} className="input w-full" /></Campo>
      <Campo etiqueta="Orden"><input name="orden" defaultValue={r?.orden ?? 100} inputMode="numeric" className="input w-full" /></Campo>
      {r && <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="activo" defaultChecked={r.activo} /> Activa</label>}
    </div>
  );
}

export default async function Reglas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; editar?: string }> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  const [{ data }, { data: pars }] = await Promise.all([
    supabase.from('reglas_bodega').select('*').order('orden').order('nombre'),
    supabase.from('parametros_analisis').select('codigo,nombre,unidad').eq('activo', true).order('orden'),
  ]);
  const R = (data ?? []) as Regla[];
  return (
    <>
      <Encabezado sobre="Bodega · Calidad"
        titulo="Reglas de recomendación"
        bajada={<><Link href="/bodega/recomendaciones" className="link">← Recomendaciones</Link> · Cada regla mira los últimos análisis, la última cata y el estado del lote; si se cumplen todas sus condiciones, recomienda una acción. Las reglas iniciales siguen criterios técnicos habituales (INV, OIV, AWRI, UC Davis): ajustalas a la bodega.</>}
      />
      <Aviso sp={sp} />
      {enologo && (
        <Panel titulo="Cómo se escriben las condiciones" className="mb-6">
          <div className="grid gap-4 text-xs text-muted-foreground md:grid-cols-2">
            <ul className="space-y-1 font-mono">
              <li>acidez_volatil alto <span className="font-sans text-muted-foreground">— fuera del límite de alerta (alto o bajo)</span></li>
              <li>azucar &gt; 2 <span className="font-sans text-muted-foreground">— compara con un número (&gt; &gt;= &lt; &lt;=)</span></li>
              <li>sin malico <span className="font-sans text-muted-foreground">— no hay valor cargado</span></li>
              <li>defecto brett <span className="font-sans text-muted-foreground">— en la última cata</span></li>
              <li>dictamen corregir <span className="font-sans text-muted-foreground">— de la última cata</span></li>
              <li>estado vino_nuevo, en_crianza</li>
            </ul>
            <div>
              <p><b>Parámetros:</b> {(pars ?? []).map((p) => p.codigo).join(', ')}.</p>
              <p className="mt-1"><b>Defectos:</b> {DEFECTOS_CATA.join(', ')}. <b>Dictámenes:</b> {DICTAMENES.join(', ')}.</p>
              <p className="mt-1"><b>Estados:</b> {ESTADOS_LOTE.filter((e) => e !== 'agotado').join(', ')}.</p>
            </div>
          </div>
        </Panel>
      )}
      <Panel className="mb-6">
        <ul className="divide-y divide-border">
          {R.map((r) => (
            <li key={r.id} className={`py-3 ${r.activo ? '' : 'opacity-60'}`}>
              {enologo && sp.editar === r.id ? (
                <form action={guardarRegla} className="space-y-3">
                  <input type="hidden" name="id" value={r.id} />
                  <Campos r={r} />
                  <div className="flex gap-2"><Enviar>Guardar</Enviar><Link href="/bodega/recomendaciones/reglas" className="btn-sec">Cancelar</Link></div>
                </form>
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{r.nombre}</span>
                      <Insignia tono={tonoDeColor(r.prioridad === 'alta' ? 'rojo' : r.prioridad === 'normal' ? 'ambar' : 'gris')}>{et(r.prioridad)}</Insignia>
                      {r.color && <Insignia>{et(r.color)}</Insignia>}
                      {!r.activo && <Insignia>Inactiva</Insignia>}
                    </div>
                    <pre className="mt-1 whitespace-pre-wrap font-mono text-xs text-muted-foreground">{escribirCondiciones(r.condiciones)}</pre>
                    <p className="mt-1 text-sm text-foreground/80">{r.recomendacion}</p>
                    {r.fuente && <p className="mt-1 text-xs italic text-muted-foreground">{r.fuente}</p>}
                  </div>
                  {enologo && (
                    <div className="flex gap-2">
                      <Link href={`/bodega/recomendaciones/reglas?editar=${r.id}`} className="btn-sec">Editar</Link>
                      <form action={borrarRegla}>
                        <input type="hidden" name="id" value={r.id} />
                        <Enviar variante="peligro" confirmar="¿Borrar esta regla? Las órdenes que creó quedan, sin el enlace. Para dejar de usarla también podés desactivarla.">Borrar</Enviar>
                      </form>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      {enologo && (
        <Panel titulo="Nueva regla">
          <form action={guardarRegla} className="space-y-3">
            <Campos />
            <Enviar>Crear regla</Enviar>
          </form>
        </Panel>
      )}
    </>
  );
}
