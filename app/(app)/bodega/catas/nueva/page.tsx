import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { Aviso, Card, PageHeader } from '@/components/ui';
import { FormCata } from '../form-cata';
import { datosFormulario } from '../../analisis/datos';

export default async function NuevaCata({ searchParams }: { searchParams: Promise<{ lote?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega } = await sesionBodega();
  const d = await datosFormulario(supabase, sp.lote);
  const lote = sp.lote ? d.lotes.find((l) => l.id === sp.lote) : undefined;
  return (
    <>
      <PageHeader sobre="Bodega · Calidad"
        titulo={lote ? `Cata de ${lote.codigo}` : 'Nueva cata'}
        sub={<><Link href={lote ? `/bodega/lotes/${lote.id}` : '/bodega/catas'} className="link">← Volver</Link> · Las escalas van de 1 (poco) a 5 (mucho). Nada es obligatorio salvo algún dato de la cata.</>}
      />
      <Aviso sp={sp} />
      <Card>
        {!operaBodega ? (
          <p className="text-sm text-muted-foreground">Tu usuario puede ver la bodega pero no cargar catas.</p>
        ) : (
          <FormCata loteId={lote?.id} lotes={d.lotes} vasijas={d.vasijas} volver={lote ? `/bodega/lotes/${lote.id}` : '/bodega/catas'} />
        )}
      </Card>
    </>
  );
}
