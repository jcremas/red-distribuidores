import { sesionInterna } from '@/lib/auth';
import { GuiaEstilos } from '@/components/svi/guia';

export default async function Guia({ searchParams }: { searchParams: Promise<{ hoja?: string; q?: string; estado?: string }> }) {
  await sesionInterna();
  return <GuiaEstilos ruta="/guia-estilos" sp={await searchParams} />;
}
