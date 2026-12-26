import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { Aviso } from '@/components/ui';
import { FormCata } from '../form-cata';
import { datosFormulario } from '../../analisis/datos';
import { Encabezado, Panel } from '@/components/svi/pagina';

export default async function NuevaCata({ searchParams }: { searchParams: Promise<{ lote?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega } = await sesionBodega();
  const d = await datosFormulario(supabase, sp.lote);
  const lote = sp.lote ? d.lotes.find((l) => l.id === sp.lote) : undefined;
  return (
    <>
      <Encabezado sobre="Bodega · Calidad"
        titulo={lote ? `Cata de ${lote.codigo}` : 'Nueva cata'}
        bajada={<><Link href={lote ? `/bodega/lotes/${lote.id}` : '/bodega/catas'} className="link">← Volver</Link> · Las escalas van de 1 (poco) a 5 (mucho). Nada es obligatorio salvo algún dato de la cata.</>}
      />
      <Aviso sp={sp} />
      <Panel>
        {!operaBodega ? (
          <p className="text-sm text-muted-foreground">Tu usuario puede ver la bodega pero no cargar catas.</p>
        ) : (
          <FormCata loteId={lote?.id} lotes={d.lotes} vasijas={d.vasijas} volver={lote ? `/bodega/lotes/${lote.id}` : '/bodega/catas'} />
        )}
      </Panel>
    </>
  );
}
