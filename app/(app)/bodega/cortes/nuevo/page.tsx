import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { Aviso, Campo, Card, PageHeader } from '@/components/ui';
import { Enviar } from '@/components/client';
import { crearCorte } from '../../acciones';

export default async function NuevoCorte({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; lote?: string }> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  if (!enologo) redirect('/bodega/cortes');
  const { data: lote } = sp.lote ? await supabase.from('v_lotes').select('id,codigo,nombre').eq('id', sp.lote).maybeSingle() : { data: null };

  return (
    <>
      <PageHeader sobre="Bodega · Vino" titulo="Planificar corte" sub={<Link href="/bodega/cortes" className="link">← Cortes</Link>} />
      <Aviso sp={sp} />
      <Card className="max-w-2xl">
        <form action={crearCorte} className="space-y-4">
          {lote && <input type="hidden" name="lote_id" value={lote.id} />}
          <Campo label="Nombre del corte" ayuda="Para reconocerlo (p. ej. «Blend reserva 2024»). El lote que nace puede llevar otro nombre.">
            <input name="nombre" className="input w-full" required />
          </Campo>
          <Campo label="Fecha prevista"><input type="date" name="fecha_plan" className="input" /></Campo>
          {lote && <p className="text-sm text-muted-foreground">Arranca con el lote <b>{lote.codigo}</b>{lote.nombre ? ` (${lote.nombre})` : ''}. Después sumás los demás.</p>}
          <Enviar>Crear borrador</Enviar>
        </form>
      </Card>
    </>
  );
}
