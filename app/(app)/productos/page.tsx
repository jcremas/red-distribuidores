import { sesionInterna } from '@/lib/auth';
import { VistaProductos, type SP } from './vista';

export default async function Productos({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const { data } = await supabase.from('productos').select('*').order('marca').order('nombre');
  // 0057: enlace firmado (1 h) a la foto original del producto que se edita; el bucket es privado
  const ed = sp.editar ? (data ?? []).find((p) => p.id === sp.editar) : null;
  const { data: firmada } = ed?.imagen_original
    ? await supabase.storage.from('productos-originales').createSignedUrl(ed.imagen_original, 3600, { download: true })
    : { data: null };
  return <VistaProductos ps={data ?? []} sp={sp} original={firmada?.signedUrl ?? null} />;
}
