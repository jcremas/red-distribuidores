import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sesionInterna } from '@/lib/auth';
import { et } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarEtapa } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Campo } from '@/components/svi/hoja';

export default async function Etapas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, admin } = await sesionInterna();
  if (!admin) redirect('/crm');
  const [{ data: etapas }, { data: uso }] = await Promise.all([
    supabase.from('crm_etapas').select('*').order('orden'),
    supabase.from('crm_oportunidades').select('etapa_id'),
  ]);
  const cuenta = (id: string) => (uso ?? []).filter((u) => u.etapa_id === id).length;

  return (
    <>
      <Encabezado sobre="Administración · Configuración" titulo="Etapas del CRM" bajada={<><Link href="/crm" className="link">← Tablero</Link> · definen las columnas del tablero y el embudo</>} />
      <Aviso sp={sp} />
      <Panel className="mb-6">
        <ul className="space-y-1 text-sm text-muted-foreground">
          <li><b>Orden:</b> posición en el tablero y el embudo (de menor a mayor).</li>
          <li><b>Tipo:</b> <i>Abierta</i> = una columna del tablero; <i>Ganada</i> / <i>Perdida</i> cierran la oportunidad (perder pide motivo).</li>
          <li><b>Probabilidad:</b> chance de cerrar desde esa etapa; con ella se calcula el pronóstico ponderado (monto × probabilidad). Cada oportunidad puede tener la suya.</li>
          <li><b>Activa:</b> desmarcala para ocultar una etapa que ya no usás (no se puede borrar si tiene oportunidades).</li>
        </ul>
      </Panel>
      <Panel titulo="Etapas">
        <div className="space-y-2">
          {[...(etapas ?? []), null].map((e, i) => (
            <form key={e?.id ?? `n${i}`} action={guardarEtapa} className={`flex flex-wrap items-end gap-2 ${e ? '' : 'mt-4 border-t border-border pt-4'}`}>
              {e && <input type="hidden" name="id" value={e.id} />}
              <Campo etiqueta={e ? 'Nombre' : 'Nueva etapa'}><input name="nombre" required defaultValue={e?.nombre} className="input w-56" /></Campo>
              <Campo etiqueta="Orden"><input name="orden" type="number" defaultValue={e?.orden ?? 60} className="input w-20" /></Campo>
              <Campo etiqueta="Tipo">
                <select name="tipo" defaultValue={e?.tipo ?? 'abierta'} className="input w-32">{['abierta', 'ganada', 'perdida'].map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
              </Campo>
              <Campo etiqueta="Probabilidad %"><input name="probabilidad" type="number" min={0} max={100} defaultValue={e?.probabilidad ?? 50} className="input w-24" /></Campo>
              {e && <label className="mb-2 flex items-center gap-1 text-xs"><input type="checkbox" name="activa" defaultChecked={e.activa} /> Activa</label>}
              <Enviar variante="secundario">{e ? 'Guardar' : 'Agregar'}</Enviar>
              {e && <span className="mb-2 text-xs text-muted-foreground">{cuenta(e.id)} oportunidades</span>}
            </form>
          ))}
        </div>
      </Panel>
    </>
  );
}
