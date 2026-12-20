import { notFound, redirect } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';

// Destino del QR pegado en cada vasija: abre su ficha (y, si hay un inventario abierto, el formulario para medirla).
export default async function AbrirQR({ params }: { params: Promise<{ qr: string }> }) {
  const { qr } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(qr)) notFound();
  const { supabase } = await sesionBodega();
  const { data } = await supabase.from('vasijas').select('id').eq('qr', qr).maybeSingle();
  if (!data) notFound();
  redirect(`/bodega/vasijas/${data.id}`);
}
