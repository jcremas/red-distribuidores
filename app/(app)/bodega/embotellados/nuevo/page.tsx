import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, hoy, litros } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { planificarEmbotellado } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function NuevoEmbotellado({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; lote?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesionBodega();
  const volverLink = <Link href="/bodega/embotellados" className="link">← Embotellado</Link>;
  if (!interno) {
    return (
      <>
        <Encabezado sobre="Bodega · Vino" titulo="Planificar embotellado" bajada={volverLink} />
        <Panel><p className="text-sm text-muted-foreground">El embotellado lo planifica un administrador (elige producto y depósito). Después el enólogo lo registra cuando se hizo.</p></Panel>
      </>
    );
  }
  const { data: lotes } = await supabase.from('v_lotes').select('id,codigo,nombre,composicion,litros,estado,color')
    .is('propietario_id', null).gt('litros', 0).order('codigo');
  const lote = (lotes ?? []).find((l) => l.id === sp.lote);
  const [{ data: ex }, { data: prods }, { data: deps }] = lote
    ? await Promise.all([
        supabase.from('v_existencias').select('vasija_id,saldo,disponible').eq('lote_id', lote.id).gt('saldo', 0),
        supabase.from('productos').select('id,sku,nombre,formato_ml').eq('activo', true).order('marca').order('nombre'),
        supabase.from('depositos').select('id,nombre').eq('activo', true).order('nombre'),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const vasIds = (ex ?? []).map((e) => e.vasija_id);
  const { data: vas } = vasIds.length ? await supabase.from('vasijas').select('id,codigo').in('id', vasIds) : { data: [] as { id: string; codigo: string }[] };
  const cod = new Map((vas ?? []).map((v) => [v.id, v.codigo]));

  return (
    <>
      <Encabezado sobre="Bodega · Vino" titulo="Planificar embotellado" bajada={<>{volverLink} · Elegí el lote, el producto y de qué vasijas sale el vino. No mueve nada hasta que el enólogo lo registra.</>} />
      <Aviso sp={sp} />
      <Panel titulo="1. Lote de vino" className="mb-6">
        <form className="flex flex-wrap items-end gap-3 text-sm">
          <Campo etiqueta="Lote (solo vino propio, con litros)" className="min-w-80 flex-1">
            <select name="lote" defaultValue={lote?.id ?? ''} className="input w-full" required>
              <option value="">— Elegí —</option>
              {(lotes ?? []).map((l) => (
                <option key={l.id} value={l.id}>{l.codigo}{l.nombre ? ` · ${l.nombre}` : ''} · {l.composicion ?? ''} · {litros(l.litros)} · {et(l.estado)}</option>
              ))}
            </select>
          </Campo>
          <button className="btn-sec">Elegir</button>
        </form>
      </Panel>

      {lote && (
        <Panel titulo={`2. Embotellado del lote ${lote.codigo}`}>
          <form action={planificarEmbotellado} className="space-y-4">
            <input type="hidden" name="lote_id" value={lote.id} />
            <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
              <Campo etiqueta="Producto" className="lg:col-span-2">
                <select name="producto_id" required className="input w-full">
                  <option value="">— Elegí —</option>
                  {(prods ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre} ({p.sku}, {p.formato_ml} ml)</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Depósito donde entran las botellas" className="lg:col-span-2" ayuda="De este depósito también salen botellas, tapones y etiquetas de la receta.">
                <select name="deposito_id" required className="input w-full">
                  <option value="">— Elegí —</option>
                  {(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Botellas previstas"><input name="botellas_plan" inputMode="numeric" required className="input w-full tabular-nums" /></Campo>
              <Campo etiqueta="Fecha prevista"><input type="date" name="fecha_plan" defaultValue={hoy()} className="input w-full" /></Campo>
              <Campo etiqueta="Lote impreso en la etiqueta" className="lg:col-span-2" ayuda="Opcional. Si no, se usa el código del sistema (E26-0001…)."><input name="lote_etiqueta" className="input w-full" /></Campo>
              <Campo etiqueta="Notas" className="lg:col-span-4"><input name="notas" className="input w-full" placeholder="Fasonero, línea, filtración prevista…" /></Campo>
            </div>
            <fieldset className="rounded-lg border border-border p-3">
              <legend className="px-1 text-xs font-medium text-muted-foreground">Vasijas de donde sale el vino (litros previstos, contando la merma)</legend>
              {!ex?.length ? <Vacio>El lote no tiene vino en vasijas.</Vacio> : (
                <TablaApilada>
                  <thead><tr><th>Vasija</th><th className="text-right">Saldo</th><th className="text-right">Disponible</th><th className="text-right">Litros a usar</th></tr></thead>
                  <tbody>
                    {ex.map((e) => (
                      <tr key={e.vasija_id}>
                        <td className="font-medium">{cod.get(e.vasija_id)}<input type="hidden" name="vasija_id" value={e.vasija_id} /></td>
                        <td className="text-right tabular-nums">{litros(e.saldo)}</td>
                        <td className="text-right tabular-nums">{litros(e.disponible)}</td>
                        <td className="text-right"><input name="litros" inputMode="decimal" defaultValue={Number(e.disponible) > 0 ? String(e.disponible).replace('.', ',') : ''} className="input w-32 text-right tabular-nums" /></td>
                      </tr>
                    ))}
                  </tbody>
                </TablaApilada>
              )}
            </fieldset>
            <Enviar>Planificar</Enviar>
          </form>
        </Panel>
      )}
    </>
  );
}
