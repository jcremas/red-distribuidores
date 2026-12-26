import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { Aviso } from '@/components/ui';
import { FormAnalisis, type Parametro } from '../form-analisis';
import { datosFormulario } from '../datos';
import { Encabezado, Panel } from '@/components/svi/pagina';

export default async function NuevoAnalisis({ searchParams }: { searchParams: Promise<{ lote?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega } = await sesionBodega();
  const [{ data: pars }, d] = await Promise.all([
    supabase.from('parametros_analisis').select('*').eq('activo', true).eq('calculado', false).order('orden'),
    datosFormulario(supabase, sp.lote),
  ]);
  const lote = sp.lote ? d.lotes.find((l) => l.id === sp.lote) : undefined;
  return (
    <>
      <Encabezado sobre="Bodega · Calidad"
        titulo={lote ? `Análisis de ${lote.codigo}` : 'Cargar análisis'}
        bajada={<><Link href={lote ? `/bodega/lotes/${lote.id}` : '/bodega/analisis'} className="link">← Volver</Link> · Completá solo los parámetros que midió el laboratorio.</>}
      />
      <Aviso sp={sp} />
      <Panel>
        {!operaBodega ? (
          <p className="text-sm text-muted-foreground">Tu usuario puede ver la bodega pero no cargar análisis.</p>
        ) : (
          <FormAnalisis
            loteId={lote?.id}
            lotes={d.lotes}
            vasijas={d.vasijas}
            parametros={(pars ?? []) as Parametro[]}
            laboratorios={d.laboratorios}
            volver={lote ? `/bodega/lotes/${lote.id}` : '/bodega/analisis/nuevo'}
          />
        )}
      </Panel>
    </>
  );
}
