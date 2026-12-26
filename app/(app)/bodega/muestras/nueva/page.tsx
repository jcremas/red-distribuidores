import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { Aviso } from '@/components/ui';
import { FormMuestra } from '../form-muestra';
import { Encabezado, Panel } from '@/components/svi/pagina';

export default async function NuevaMuestra({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, interno } = await sesionBodega();
  const { data: provs } = await supabase.rpc('propietarios_bodega');
  return (
    <>
      <Encabezado sobre="Bodega · Vino" titulo="Nueva muestra de granel" bajada={<><Link href="/bodega/muestras" className="link">← Volver</Link> · El número de muestra (M26-0001…) lo pone el sistema.</>} />
      <Aviso sp={sp} />
      <Panel>
        {!(operaBodega || interno) ? (
          <p className="text-sm text-muted-foreground">Tu usuario puede ver las muestras pero no cargarlas.</p>
        ) : (
          <FormMuestra proveedores={(provs ?? []) as { id: string; nombre: string }[]} conPrecio={interno} />
        )}
      </Panel>
    </>
  );
}
