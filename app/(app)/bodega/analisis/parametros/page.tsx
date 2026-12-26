import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { borrarLimiteColor, guardarLimiteColor, guardarParametro } from '../../acciones';
import { COLORES_VINO, et } from '@/lib/format';
import type { Parametro } from '../form-analisis';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

const n = (v: number | null) => (v == null ? '' : String(v));

export default async function Parametros({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  const [{ data }, { data: lims }] = await Promise.all([
    supabase.from('parametros_analisis').select('*').order('orden'),
    supabase.from('parametros_analisis_limites').select('parametro_id,color,alerta_min,alerta_max,fuente'),
  ]);
  const P = (data ?? []) as (Parametro & { orden: number; activo: boolean })[];
  const nombre = new Map(P.map((p) => [p.id, p]));
  const L = (lims ?? []).sort((a, b) => (nombre.get(a.parametro_id)?.orden ?? 0) - (nombre.get(b.parametro_id)?.orden ?? 0) || COLORES_VINO.indexOf(a.color) - COLORES_VINO.indexOf(b.color));
  const alerta = (a: { alerta_min: number | null; alerta_max: number | null }) =>
    a.alerta_min == null && a.alerta_max == null ? '—' : `${a.alerta_min ?? ''} – ${a.alerta_max ?? ''}`;
  const fila = 'grid items-end gap-2 grid-cols-2 md:grid-cols-[2fr_1fr_4rem_5rem_5rem_5rem_5rem_4rem_auto_auto]';
  return (
    <>
      <Encabezado sobre="Bodega · Calidad"
        titulo="Parámetros de análisis"
        bajada={<><Link href="/bodega/analisis" className="link">← Análisis</Link> · El rango posible frena errores de carga (un pH de 36 en vez de 3,6). Los límites de alerta marcan el valor en el tablero. Vienen cargados con los máximos del INV y la bibliografía técnica (ver la fuente de cada uno); el enólogo los confirma o ajusta a los criterios de la bodega. Los límites por color pisan al general.</>}
      />
      <Aviso sp={sp} />
      <Panel className="mb-6">
        {!enologo ? (
          <TablaApilada>
            <thead><tr><th>Parámetro</th><th>Unidad</th><th className="text-right">Rango posible</th><th className="text-right">Alerta</th><th>Fuente</th></tr></thead>
            <tbody>
              {P.filter((p) => p.activo).map((p) => (
                <tr key={p.id} className="align-top">
                  <td>{p.nombre}{p.calculado && <div className="text-xs text-muted-foreground">Lo calcula el sistema</div>}</td>
                  <td>{p.unidad ?? '—'}</td>
                  <td className="text-right">{p.calculado ? '—' : `${n(p.minimo)}–${n(p.maximo)}`}</td>
                  <td className="text-right whitespace-nowrap">{alerta(p)}</td>
                  <td className="text-xs text-muted-foreground">{p.fuente ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        ) : (
          <div className="space-y-3">
            <div className={`${fila} hidden text-xs font-medium text-muted-foreground md:grid`}>
              <span>Nombre</span><span>Unidad</span><span>Decim.</span><span>Mín. posible</span><span>Máx. posible</span><span>Alerta bajo</span><span>Alerta alto</span><span>Orden</span><span>Activo</span><span></span>
            </div>
            {P.map((p) => (
              <form key={p.id} action={guardarParametro} className={`${fila} border-b border-border pb-3 ${p.activo ? '' : 'opacity-60'}`}>
                <input type="hidden" name="id" value={p.id} />
                <input name="nombre" defaultValue={p.nombre} aria-label="Nombre" className="input w-full" />
                <input name="unidad" defaultValue={p.unidad ?? ''} aria-label="Unidad" className="input w-full" />
                <input name="decimales" defaultValue={p.decimales} aria-label="Decimales" inputMode="numeric" className="input w-full" />
                <input name="minimo" defaultValue={n(p.minimo)} aria-label="Mínimo posible" inputMode="decimal" className="input w-full" />
                <input name="maximo" defaultValue={n(p.maximo)} aria-label="Máximo posible" inputMode="decimal" className="input w-full" />
                <input name="alerta_min" defaultValue={n(p.alerta_min)} aria-label="Alerta si está por debajo de" inputMode="decimal" className="input w-full" />
                <input name="alerta_max" defaultValue={n(p.alerta_max)} aria-label="Alerta si está por encima de" inputMode="decimal" className="input w-full" />
                <input name="orden" defaultValue={p.orden} aria-label="Orden" inputMode="numeric" className="input w-full" />
                <label className="flex h-9 items-center gap-1 text-xs"><input type="checkbox" name="activo" defaultChecked={p.activo} /> Activo</label>
                <Enviar variante="secundario">Guardar</Enviar>
                <input name="fuente" defaultValue={p.fuente ?? ''} aria-label="Fuente del límite" placeholder={p.calculado ? 'Lo calcula el sistema (no se carga). Fuente del objetivo…' : 'Fuente del límite (norma, estudio, criterio de la bodega)'} className="input col-span-2 w-full text-xs md:col-span-full" />
                {!p.calculado && (
                  <label className="col-span-2 flex items-center gap-2 text-xs text-muted-foreground md:col-span-full">
                    Tolerancia al comparar la muestra de granel con el vino recibido: ±
                    <input name="tolerancia_contraste" defaultValue={n(p.tolerancia_contraste ?? null)} aria-label="Tolerancia muestra contra vino recibido" inputMode="decimal" className="input w-24 text-xs" />
                    {p.unidad ?? ''}
                  </label>
                )}
              </form>
            ))}
          </div>
        )}
      </Panel>
      <Panel titulo="Límites por color de vino" className="mb-6">
        <p className="mb-3 text-xs text-muted-foreground">Para un vino de ese color reemplazan el límite general del parámetro (por ejemplo, el INV permite más SO₂ total en blancos que en tintos).</p>
        {!L.length ? <p className="text-sm text-muted-foreground">No hay límites por color.</p> : (
          <div className="space-y-2">
            {L.map((x) => {
              const par = nombre.get(x.parametro_id);
              return enologo ? (
                <div key={`${x.parametro_id}:${x.color}`} className="grid items-end gap-2 border-b border-border pb-2 grid-cols-2 md:grid-cols-[2fr_1fr_5rem_5rem_3fr_auto_auto]">
                  <form id={`lim-${x.parametro_id}-${x.color}`} action={guardarLimiteColor} className="contents">
                    <input type="hidden" name="parametro_id" value={x.parametro_id} />
                    <input type="hidden" name="color" value={x.color} />
                    <span className="text-sm">{par?.nombre}</span>
                    <span className="text-sm">{et(x.color)}</span>
                    <input name="alerta_min" defaultValue={n(x.alerta_min)} aria-label="Alerta si está por debajo de" inputMode="decimal" className="input w-full" />
                    <input name="alerta_max" defaultValue={n(x.alerta_max)} aria-label="Alerta si está por encima de" inputMode="decimal" className="input w-full" />
                    <input name="fuente" defaultValue={x.fuente ?? ''} aria-label="Fuente" className="input col-span-2 w-full text-xs md:col-span-1" />
                    <Enviar variante="secundario">Guardar</Enviar>
                  </form>
                  <form action={borrarLimiteColor}>
                    <input type="hidden" name="parametro_id" value={x.parametro_id} />
                    <input type="hidden" name="color" value={x.color} />
                    <Enviar variante="peligro" confirmar="¿Quitar este límite? El vino de ese color vuelve al límite general.">Quitar</Enviar>
                  </form>
                </div>
              ) : (
                <div key={`${x.parametro_id}:${x.color}`} className="flex flex-wrap gap-x-4 border-b border-border pb-2 text-sm">
                  <span className="w-48">{par?.nombre}</span><span className="w-20">{et(x.color)}</span><span className="w-24">{alerta(x)}</span><span className="text-xs text-muted-foreground">{x.fuente}</span>
                </div>
              );
            })}
          </div>
        )}
        {enologo && (
          <form action={guardarLimiteColor} className="mt-4 grid gap-3 md:grid-cols-6">
            <Campo etiqueta="Parámetro" className="md:col-span-2">
              <select name="parametro_id" required className="input w-full">
                <option value="">Elegí…</option>
                {P.filter((p) => p.activo).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Color">
              <select name="color" required className="input w-full">{COLORES_VINO.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
            </Campo>
            <Campo etiqueta="Alerta bajo"><input name="alerta_min" inputMode="decimal" className="input w-full" /></Campo>
            <Campo etiqueta="Alerta alto"><input name="alerta_max" inputMode="decimal" className="input w-full" /></Campo>
            <div className="flex items-end"><Enviar>Agregar</Enviar></div>
            <Campo etiqueta="Fuente" className="md:col-span-6"><input name="fuente" className="input w-full" placeholder="Norma, estudio o criterio de la bodega" /></Campo>
          </form>
        )}
      </Panel>

      {enologo && (
        <Panel titulo="Agregar un parámetro">
          <form action={guardarParametro} className="grid gap-3 md:grid-cols-4 lg:grid-cols-8">
            <Campo etiqueta="Nombre" className="lg:col-span-2"><input name="nombre" required className="input w-full" placeholder="Ácido tartárico" /></Campo>
            <Campo etiqueta="Unidad"><input name="unidad" className="input w-full" placeholder="g/L" /></Campo>
            <Campo etiqueta="Decimales"><input name="decimales" defaultValue="2" inputMode="numeric" className="input w-full" /></Campo>
            <Campo etiqueta="Mín. posible"><input name="minimo" inputMode="decimal" className="input w-full" /></Campo>
            <Campo etiqueta="Máx. posible"><input name="maximo" inputMode="decimal" className="input w-full" /></Campo>
            <Campo etiqueta="Alerta bajo"><input name="alerta_min" inputMode="decimal" className="input w-full" /></Campo>
            <Campo etiqueta="Alerta alto"><input name="alerta_max" inputMode="decimal" className="input w-full" /></Campo>
            <div className="flex items-end"><Enviar>Agregar</Enviar></div>
            <Campo etiqueta="Fuente del límite" className="md:col-span-4 lg:col-span-8"><input name="fuente" className="input w-full" /></Campo>
          </form>
        </Panel>
      )}
    </>
  );
}
