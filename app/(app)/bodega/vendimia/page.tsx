import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, kg, litros } from '@/lib/format';
import { Aviso, BotonLink, Vacio } from '@/components/ui';
import { Barras, Columnas } from '@/components/bodega';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';

type Resumen = {
  kg: number; recepciones: number; kg_sin_encubar: number; recepciones_sin_encubar: number; brix_promedio: number | null;
  litros: number; kg_encubados: number; rendimiento: number | null; lotes: number;
  por_dia: { fecha: string; kg: number; recepciones: number }[];
  por_varietal: { varietal: string; kg: number; recepciones: number; brix: number | null }[];
  por_regimen: { regimen: string; kg: number }[];
  por_productor: { productor: string; regimen: string; kg: number; recepciones: number }[];
};

// Régimen de la uva: identidad (no rango). Propia = vino de la casa, comprada = neutro, terceros = azul.
const COLOR_REGIMEN: Record<string, string> = { propio: 'oklch(var(--primary))', compra: 'oklch(var(--gold))', terceros: 'oklch(var(--info))' };
const kgN = (n: number) => kg(n);

export default async function Vendimia({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; c?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, interno } = await sesionBodega();
  const actual = Number(hoy().slice(0, 4));
  const c = /^\d{4}$/.test(sp.c ?? '') ? Number(sp.c) : actual;
  const [{ data }, { data: pend }, { data: campanias }] = await Promise.all([
    supabase.rpc('resumen_vendimia', { p_campania: c }),
    supabase.from('v_recepciones').select('id,numero,fecha,regimen,productor,varietal,origen,neto_kg,brix,sanidad').eq('campania', c).eq('estado', 'recibida').order('fecha').order('numero'),
    // todas las campañas con pesadas (con más de 1000 pesadas las viejas quedaban afuera)
    traerTodo<{ campania: number }>(() => supabase.from('recepciones_uva').select('id,campania').order('campania', { ascending: false }).order('id')).then((data) => ({ data })),
  ]);
  const r = (data ?? {}) as Resumen;
  const anios = [...new Set([actual, ...(campanias ?? []).map((x) => x.campania as number)])].sort((a, b) => b - a);
  const pendientes = pend ?? [];

  return (
    <>
      <Encabezado sobre="Bodega · Elaboración"
        titulo={`Vendimia ${c}`}
        bajada="La uva que entra: pesadas en báscula, muestras de recepción y encubado. Lo de terceros queda a nombre del productor."
        acciones={
          <>
            {operaBodega && <BotonLink href="/bodega/vendimia/recepciones">Cargar pesada</BotonLink>}
            <BotonLink href="/bodega/fermentaciones" variante="secundario">Fermentaciones</BotonLink>
            <BotonLink href="/bodega/vendimia/acuerdos" variante="secundario">Acuerdos</BotonLink>
            {interno && <BotonLink href="/bodega/liquidaciones" variante="secundario">Liquidaciones</BotonLink>}
          </>
        }
      />
      <Aviso sp={sp} />
      {anios.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          {anios.map((a) => (
            <Link key={a} href={`/bodega/vendimia?c=${a}`} className={`rounded-full border px-3 py-1 ${a === c ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:border-primary/40'}`}>{a}</Link>
          ))}
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Kpi etiqueta="Uva recibida" valor={kg(r.kg ?? 0)} detalle={`${r.recepciones ?? 0} pesadas`} />
        <Kpi etiqueta="Sin encubar" valor={kg(r.kg_sin_encubar ?? 0)} detalle={`${r.recepciones_sin_encubar ?? 0} pesadas`} tono={Number(r.kg_sin_encubar) > 0 ? 'peligro' : 'neutro'} />
        <Kpi etiqueta="°Brix promedio" valor={r.brix_promedio ?? '—'} detalle="ponderado por kg" />
        <Kpi etiqueta="Mosto encubado" valor={litros(r.litros ?? 0)} detalle={`${r.lotes ?? 0} lotes`} />
        <Kpi etiqueta="Rendimiento" valor={r.rendimiento ? `${r.rendimiento} L` : '—'} detalle="cada 100 kg" />
        <Kpi etiqueta="Uva de terceros" valor={kg(r.por_regimen?.find((x) => x.regimen === 'terceros')?.kg ?? 0)} detalle="elaborada a su nombre" />
      </div>

      {!r.recepciones ? (
        <Panel className="mb-6">
          <Vacio>
            Todavía no entró uva en la campaña {c}.{' '}
            {operaBodega && <Link href="/bodega/vendimia/recepciones" className="link">Cargar la primera pesada</Link>}
          </Vacio>
        </Panel>
      ) : (
        <>
          <Panel titulo="Kilos recibidos por día" className="mb-6">
            <Columnas
              titulo="Kilos de uva recibidos por día"
              datos={(r.por_dia ?? []).map((d) => ({ etiqueta: fecha(d.fecha).slice(0, 5), valor: Number(d.kg), detalle: `${d.recepciones} pesadas` }))}
              formato={kgN}
            />
          </Panel>
          <div className="mb-6 grid gap-6 lg:grid-cols-3">
            <Panel titulo="Por varietal">
              <Barras filas={(r.por_varietal ?? []).map((v) => ({ etiqueta: v.varietal, valor: Number(v.kg) }))} formato={kgN} />
            </Panel>
            <Panel titulo="De quién es la uva">
              <Barras filas={(r.por_regimen ?? []).map((v) => ({ etiqueta: et(v.regimen), valor: Number(v.kg), color: COLOR_REGIMEN[v.regimen] }))} total={Number(r.kg)} formato={kgN} />
            </Panel>
            <Panel titulo="Por productor">
              <Barras filas={(r.por_productor ?? []).slice(0, 10).map((v) => ({ etiqueta: v.productor, valor: Number(v.kg), color: COLOR_REGIMEN[v.regimen] }))} formato={kgN} />
            </Panel>
          </div>
        </>
      )}

      <Panel titulo={`Uva sin encubar (${pendientes.length})`}>
        {!pendientes.length ? (
          <Vacio>No hay uva esperando: todo lo recibido ya está en vasija.</Vacio>
        ) : (
          <form action="/bodega/vendimia/encubar" method="get">
            <p className="mb-3 text-sm text-muted-foreground">Tildá las pesadas que van juntas a la misma pileta. La uva de un productor que elaboramos a su nombre va sola.</p>
            <TablaApilada>
              <thead><tr><th></th><th>Nº</th><th>Fecha</th><th>Uva</th><th>Varietal</th><th className="text-right">Neto</th><th className="text-right">°Brix</th><th>Sanidad</th></tr></thead>
              <tbody>
                {pendientes.map((p) => (
                  <tr key={p.id}>
                    <td><input type="checkbox" name="r" value={p.id} className="h-4 w-4" aria-label={`Pesada ${p.numero}`} /></td>
                    <td className="font-medium">{p.numero}</td>
                    <td>{fecha(p.fecha)}</td>
                    <td>{p.regimen === 'propio' ? 'Propia' : <>{p.productor} <Insignia tono={tonoDeColor(p.regimen === 'terceros' ? 'azul' : 'gris')}>{et(p.regimen)}</Insignia></>}</td>
                    <td>{p.varietal}{p.origen && <span className="text-xs text-muted-foreground"> · {p.origen}</span>}</td>
                    <td className="text-right tabular-nums">{kg(p.neto_kg)}</td>
                    <td className="text-right tabular-nums">{p.brix ?? '—'}</td>
                    <td>{p.sanidad ? et(p.sanidad) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
            {operaBodega && <div className="mt-4"><button className="btn">Encubar lo tildado</button></div>}
          </form>
        )}
      </Panel>
    </>
  );
}
