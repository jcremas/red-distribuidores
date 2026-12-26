import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { Aviso, Card, PageHeader } from '@/components/ui';
import { FormMuestra } from '../form-muestra';

export default async function NuevaMuestra({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, interno } = await sesionBodega();
  const { data: provs } = await supabase.rpc('propietarios_bodega');
  return (
    <>
      <PageHeader sobre="Bodega · Vino" titulo="Nueva muestra de granel" sub={<><Link href="/bodega/muestras" className="link">← Volver</Link> · El número de muestra (M26-0001…) lo pone el sistema.</>} />
      <Aviso sp={sp} />
      <Card>
        {!(operaBodega || interno) ? (
          <p className="text-sm text-muted-foreground">Tu usuario puede ver las muestras pero no cargarlas.</p>
        ) : (
          <FormMuestra proveedores={(provs ?? []) as { id: string; nombre: string }[]} conPrecio={interno} />
        )}
      </Card>
    </>
  );
}
