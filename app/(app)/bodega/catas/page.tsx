import { sesionBodega } from '@/lib/auth';
import { Aviso, BotonLink, Card, PageHeader, Vacio } from '@/components/ui';
import { TablaCatas, type Cata } from './tabla-catas';

export default async function Catas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, enologo } = await sesionBodega();
  const { data } = await supabase.from('v_catas').select('*').order('fecha', { ascending: false }).order('numero', { ascending: false }).limit(200);
  return (
    <>
      <PageHeader
        titulo="Catas"
        sub="Las fichas de cata de todos los lotes, de la más nueva a la más vieja. Cada lote muestra las suyas en su ficha."
        acciones={
          <>
            {operaBodega && <BotonLink href="/bodega/catas/nueva">Nueva cata</BotonLink>}
            <BotonLink href="/bodega/analisis" variante="secundario">Análisis</BotonLink>
          </>
        }
      />
      <Aviso sp={sp} />
      <Card>
        {!data?.length ? <Vacio>Todavía no se cargó ninguna cata.</Vacio> : <TablaCatas catas={data as Cata[]} conLote enologo={enologo} volver="/bodega/catas" />}
      </Card>
    </>
  );
}
