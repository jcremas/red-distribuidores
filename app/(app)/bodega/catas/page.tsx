import { sesionBodega } from '@/lib/auth';
import { Paginador } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import Link from 'next/link';
import { FlaskConical, Plus } from 'lucide-react';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Vacio, Panel } from '@/components/svi/pagina';
import { TablaCatas, type Cata } from './tabla-catas';

export default async function Catas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, enologo } = await sesionBodega();
  const pagina = numeroPagina(sp.pagina);
  const { data, count } = await supabase.from('v_catas').select('*', { count: 'exact' }).order('fecha', { ascending: false }).order('numero', { ascending: false }).order('id').range(...rangoPagina(pagina));
  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega · Calidad" titulo="Catas" bajada="Las fichas de cata de todos los lotes, de la más nueva a la más vieja. Cada lote muestra las suyas en su ficha."
        acciones={<>
          <Link href="/bodega/analisis" className={BOTON.borde}><FlaskConical className="h-4 w-4" aria-hidden /> Análisis</Link>
          {operaBodega && <Link href="/bodega/catas/nueva" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Nueva cata</Link>}
        </>} />
      <Aviso sp={sp} />
      <Panel>
        {!data?.length ? <Vacio titulo="Todavía no hay catas" /> : <TablaCatas catas={data as Cata[]} conLote enologo={enologo} volver="/bodega/catas" />}
      </Panel>
      <Paginador total={count ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => (n > 1 ? `/bodega/catas?pagina=${n}` : '/bodega/catas')} />
    </div>
  );
}
