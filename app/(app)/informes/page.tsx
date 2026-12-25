import { sesionInterna } from '@/lib/auth';
import { CatalogoInformes } from '@/components/svi/informes';

export default async function Informes({ searchParams }: { searchParams: Promise<{ q?: string; tab?: string; vista?: string }> }) {
  const sp = await searchParams;
  await sesionInterna();
  return <CatalogoInformes espacio="red" sp={sp} verPlata={true} />;
}
