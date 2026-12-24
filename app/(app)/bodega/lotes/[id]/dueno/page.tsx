import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { randomUUID } from 'crypto';
import { sesionBodega } from '@/lib/auth';
import { hoy, litros } from '@/lib/format';
import { Aviso, Campo, Card, PageHeader, Tabla, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { cambiarDuenoVino } from '../../../acciones';

export default async function CambioDueno({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  if (!enologo) redirect(`/bodega/lotes/${id}?error=` + encodeURIComponent('El cambio de dueño lo registra el enólogo'));
  const [{ data: l }, { data: ex }, { data: vs }, { data: duenos }] = await Promise.all([
    supabase.from('v_lotes').select('id,codigo,nombre,propietario_id,propietario,litros').eq('id', id).maybeSingle(),
    supabase.from('v_existencias').select('vasija_id,saldo,disponible').eq('lote_id', id).gt('saldo', 0),
    supabase.from('v_vasijas').select('id,codigo,capacidad_l,litros,estado,lote_codigo,propietario').eq('activo', true).order('codigo'),
    supabase.rpc('propietarios_bodega'),
  ]);
  if (!l) notFound();
  const vasija = new Map((vs ?? []).map((v) => [v.id, v]));
  const D = ((duenos ?? []) as { id: string; nombre: string }[]).filter((d) => d.id !== l.propietario_id);
  const destinos = (vs ?? []).filter((v) => v.estado === 'operativa');

  return (
    <>
      <PageHeader
        titulo={`Cambio de dueño · ${l.codigo}`}
        sub={<><Link href={`/bodega/lotes/${l.id}`} className="link">← Lote</Link> · hoy es de <b>{l.propietario}</b>. El vino que cambia de dueño pasa a un sublote nuevo; nunca quedan dos dueños en una vasija.</>}
      />
      <Aviso sp={sp} />
      {!ex?.length ? <Card><Vacio>El lote no tiene vino.</Vacio></Card> : (
        <form action={cambiarDuenoVino} className="space-y-6">
          <input type="hidden" name="lote_id" value={l.id} />
          <input type="hidden" name="id_cliente" value={randomUUID()} />
          <Card titulo="A quién pasa">
            <div className="grid gap-3 md:grid-cols-4">
              <Campo label="Nuevo dueño">
                <select name="nuevo_dueno" required className="input w-full">
                  {l.propietario_id && <option value="bodega">La bodega</option>}
                  {D.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                </select>
              </Campo>
              <Campo label="Motivo">
                <input name="motivo" required list="motivos-dueno" className="input w-full" placeholder="Pago del servicio en vino" />
                <datalist id="motivos-dueno">
                  <option value="Pago del servicio en vino" /><option value="Compra de vino al productor" /><option value="Venta de vino a granel" /><option value="Devolución al productor" />
                </datalist>
              </Campo>
              <Campo label="Nombre del lote nuevo"><input name="nombre" defaultValue={l.nombre ?? ''} className="input w-full" /></Campo>
              <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
              <Campo label="Notas" className="md:col-span-4"><input name="notas" className="input w-full" /></Campo>
            </div>
          </Card>
          <Card titulo="Qué vino">
            <Tabla>
              <thead><tr><th>Vasija</th><th className="text-right">Disponible</th><th>Litros que cambian de dueño</th><th>Va a</th></tr></thead>
              <tbody>
                {ex.map((e) => (
                  <tr key={e.vasija_id}>
                    <td className="font-medium">{vasija.get(e.vasija_id)?.codigo}<input type="hidden" name="vasija" value={e.vasija_id} /></td>
                    <td className="text-right tabular-nums">{litros(e.disponible)}</td>
                    <td><input name={`litros_${e.vasija_id}`} type="number" step="0.01" min="0" max={Number(e.disponible)} className="input w-36 py-1" placeholder="0" /></td>
                    <td>
                      <select name={`destino_${e.vasija_id}`} className="input w-72 py-1">
                        <option value="">Se queda en {vasija.get(e.vasija_id)?.codigo} (si pasa todo)</option>
                        {destinos.filter((v) => v.id !== e.vasija_id).map((v) => (
                          <option key={v.id} value={v.id}>{v.codigo} · {Number(v.litros) ? `${v.lote_codigo} (${v.propietario}), libre ${(Number(v.capacidad_l) - Number(v.litros)).toLocaleString('es-AR')} L` : `vacía, ${Number(v.capacidad_l).toLocaleString('es-AR')} L`}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
            <p className="mt-3 text-xs text-muted-foreground">Si pasa una parte, va a otra vasija (vacía o con vino del nuevo dueño). Si pasa todo lo de la vasija, puede quedarse donde está.</p>
          </Card>
          <Enviar confirmar="¿Registrar el cambio de dueño? Queda confirmado en el acto.">Registrar cambio de dueño</Enviar>
        </form>
      )}
    </>
  );
}
