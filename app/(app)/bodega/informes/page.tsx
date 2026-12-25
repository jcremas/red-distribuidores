import { sesionBodega } from '@/lib/auth';
import { CatalogoInformes } from '@/components/svi/informes';

export default async function Informes({ searchParams }: { searchParams: Promise<{ q?: string; tab?: string; vista?: string }> }) {
  const sp = await searchParams;
  const { interno } = await sesionBodega();
  return <CatalogoInformes espacio="bodega" sp={sp} verPlata={interno} />;
}
