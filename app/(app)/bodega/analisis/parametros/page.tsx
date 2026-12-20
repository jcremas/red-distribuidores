import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { Aviso, Campo, Card, PageHeader, Tabla } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarParametro } from '../../acciones';
import type { Parametro } from '../form-analisis';

const n = (v: number | null) => (v == null ? '' : String(v));

export default async function Parametros({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  const { data } = await supabase.from('parametros_analisis').select('*').order('orden');
  const P = (data ?? []) as (Parametro & { orden: number; activo: boolean })[];
  const fila = 'grid items-end gap-2 grid-cols-2 md:grid-cols-[2fr_1fr_4rem_5rem_5rem_5rem_5rem_4rem_auto_auto]';
  return (
    <>
      <PageHeader
        titulo="Parámetros de análisis"
        sub={<><Link href="/bodega/analisis" className="link">← Análisis</Link> · El rango posible frena errores de carga (un pH de 36 en vez de 3,6). Los límites de alerta marcan el valor en el tablero; son una propuesta inicial: ajustalos a los criterios de la bodega.</>}
      />
      <Aviso sp={sp} />
      <Card className="mb-6">
        {!enologo ? (
          <Tabla>
            <thead><tr><th>Parámetro</th><th>Unidad</th><th className="text-right">Rango posible</th><th className="text-right">Alerta</th></tr></thead>
            <tbody>
              {P.filter((p) => p.activo).map((p) => (
                <tr key={p.id}><td>{p.nombre}</td><td>{p.unidad ?? '—'}</td><td className="text-right">{n(p.minimo)}–{n(p.maximo)}</td><td className="text-right">{p.alerta_min ?? ''}{p.alerta_min != null || p.alerta_max != null ? ' – ' : '—'}{p.alerta_max ?? ''}</td></tr>
              ))}
            </tbody>
          </Tabla>
        ) : (
          <div className="space-y-3">
            <div className={`${fila} hidden text-xs font-medium text-neutral-500 md:grid`}>
              <span>Nombre</span><span>Unidad</span><span>Decim.</span><span>Mín. posible</span><span>Máx. posible</span><span>Alerta bajo</span><span>Alerta alto</span><span>Orden</span><span>Activo</span><span></span>
            </div>
            {P.map((p) => (
              <form key={p.id} action={guardarParametro} className={`${fila} border-b border-neutral-100 pb-3 ${p.activo ? '' : 'opacity-60'}`}>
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
              </form>
            ))}
          </div>
        )}
      </Card>
      {enologo && (
        <Card titulo="Agregar un parámetro">
          <form action={guardarParametro} className="grid gap-3 md:grid-cols-4 lg:grid-cols-8">
            <Campo label="Nombre" className="lg:col-span-2"><input name="nombre" required className="input w-full" placeholder="Ácido tartárico" /></Campo>
            <Campo label="Unidad"><input name="unidad" className="input w-full" placeholder="g/L" /></Campo>
            <Campo label="Decimales"><input name="decimales" defaultValue="2" inputMode="numeric" className="input w-full" /></Campo>
            <Campo label="Mín. posible"><input name="minimo" inputMode="decimal" className="input w-full" /></Campo>
            <Campo label="Máx. posible"><input name="maximo" inputMode="decimal" className="input w-full" /></Campo>
            <Campo label="Alerta bajo"><input name="alerta_min" inputMode="decimal" className="input w-full" /></Campo>
            <Campo label="Alerta alto"><input name="alerta_max" inputMode="decimal" className="input w-full" /></Campo>
            <div className="flex items-end"><Enviar>Agregar</Enviar></div>
          </form>
        </Card>
      )}
    </>
  );
}
