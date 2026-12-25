import { sesionInterna } from '@/lib/auth';
import { VistaProductos, type SP } from './vista';

export default async function Productos({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const { data } = await supabase.from('productos').select('*').order('marca').order('nombre');
  return <VistaProductos ps={data ?? []} sp={sp} />;
}
