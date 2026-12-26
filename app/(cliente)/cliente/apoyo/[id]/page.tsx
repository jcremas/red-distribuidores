import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesionCliente } from '@/lib/auth';
import { Aviso } from '@/components/ui';
import { DetalleSolicitud, type Solicitud } from '@/components/apoyo';
import { Encabezado } from '@/components/svi/pagina';

export default async function SolicitudCliente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await sesionCliente();
  const { data } = await supabase.from('solicitudes_apoyo').select('*').eq('id', id).maybeSingle();
  if (!data) notFound();
  const s = data as Solicitud;
  return (
    <>
      <Encabezado sobre="Portal de clientes" titulo={`Solicitud de apoyo #${s.numero}`} acciones={<Link href="/cliente/apoyo" className="btn-sec">Volver</Link>} />
      <Aviso sp={sp} />
      <div className="max-w-3xl"><DetalleSolicitud s={s} /></div>
    </>
  );
}
