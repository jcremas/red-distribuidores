import { sesionCliente } from '@/lib/auth';
import { Aviso, PageHeader } from '@/components/ui';
import { ListaSolicitudes, NuevaSolicitud, type Solicitud } from '@/components/apoyo';

export default async function ApoyoCliente({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionCliente();
  const { data } = await supabase.from('solicitudes_apoyo').select('*').order('numero', { ascending: false }).limit(200);
  return (
    <>
      <PageHeader titulo="Apoyo comercial" sub="Pedile a la bodega degustaciones, material POP, capacitación, fichas técnicas o muestras" />
      <Aviso sp={sp} />
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="xl:col-span-2"><NuevaSolicitud /></div>
        <div className="xl:col-span-3"><ListaSolicitudes solicitudes={(data ?? []) as Solicitud[]} base="/cliente/apoyo" /></div>
      </div>
    </>
  );
}
