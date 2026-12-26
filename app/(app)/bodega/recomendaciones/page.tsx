import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionBodega } from '@/lib/auth';
import { Aviso, BotonLink, Vacio } from '@/components/ui';
import { ListaRecomendaciones, type Recomendacion } from './lista';
import { Encabezado, Panel } from '@/components/svi/pagina';

export default async function Recomendaciones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; ver?: string }> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  const [{ data }, { data: pars }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_recomendaciones').select('*').order('lote_id').order('regla_id')).then((data) => ({ data })),
    supabase.from('parametros_analisis').select('codigo,nombre'),
  ]);
  const nombres = Object.fromEntries((pars ?? []).map((p) => [p.codigo, p.nombre]));
  const todas = (data ?? []) as Recomendacion[];
  const ver = sp.ver === 'pospuestas' ? 'pospuestas' : 'vigentes';
  const recs = todas.filter((r) => (ver === 'pospuestas' ? !r.vigente : r.vigente));
  const lotes = [...new Set(recs.map((r) => r.lote_id))];
  return (
    <>
      <Encabezado sobre="Bodega · Calidad"
        titulo="Recomendaciones"
        bajada="Lo que sugieren las reglas de la bodega con los últimos análisis, la última cata y el estado de cada lote con vino. Son orientativas: decide el enólogo."
        acciones={<BotonLink href="/bodega/recomendaciones/reglas" variante="secundario">Reglas</BotonLink>}
      />
      <Aviso sp={sp} />
      <div className="mb-3 flex gap-3 text-sm">
        <Link href="/bodega/recomendaciones" className={ver === 'vigentes' ? 'font-semibold' : 'link'}>Vigentes ({todas.filter((r) => r.vigente).length})</Link>
        <Link href="/bodega/recomendaciones?ver=pospuestas" className={ver === 'pospuestas' ? 'font-semibold' : 'link'}>Pospuestas ({todas.filter((r) => !r.vigente).length})</Link>
      </div>
      {!recs.length ? (
        <Panel><Vacio>{ver === 'vigentes' ? 'No hay recomendaciones para los lotes con vino.' : 'No hay recomendaciones pospuestas.'}</Vacio></Panel>
      ) : (
        lotes.map((id) => {
          const r = recs.filter((x) => x.lote_id === id);
          return (
            <Panel key={id} titulo={`${r[0].lote_codigo}${r[0].lote_nombre ? ` · ${r[0].lote_nombre}` : ''}`} className="mb-4"
              accion={<BotonLink href={`/bodega/lotes/${id}`} variante="secundario">Ver lote</BotonLink>}>
              <ListaRecomendaciones recs={r} nombres={nombres} enologo={enologo} volver={`/bodega/recomendaciones${ver === 'pospuestas' ? '?ver=pospuestas' : ''}`} />
            </Panel>
          );
        })
      )}
    </>
  );
}
