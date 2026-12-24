import { hoy } from '@/lib/format';
import { CAMPO, Campo, Hoja, PieRegistrar } from '@/components/svi/hoja';
import { sesionCompras, cantidad } from './comun';
import { recibirOrden } from './acciones';

export async function PanelRecibir({ o, cerrar, volver }: { o: { id: string; codigo?: string; numero: number; proveedor: string; deposito_id?: string }; cerrar: string; volver: string }) {
  const { supabase } = await sesionCompras();
  const [{ data: items }, { data: deps }] = await Promise.all([
    supabase.rpc('ordenes_compra_a_recibir'),
    supabase.from('depositos').select('id,nombre').eq('activo', true).eq('tipo', 'propio').order('nombre'),
  ]);
  const mias = ((items ?? []) as { orden_id: string; orden_item_id: string; descripcion: string; unidad: string; pedido: number; recibido: number; deposito: string }[]).filter((i) => i.orden_id === o.id);
  return (
    <Hoja cerrar={cerrar} sobre={`Recibir · OC-${String(o.numero).padStart(5, '0')}`} titulo="Recepción de mercadería" bajada={<>{o.proveedor}. Cargá lo que llegó según el remito: entra al depósito.</>}
      pie={<PieRegistrar cerrar={cerrar} form="form-recibir" guardar="Registrar recepción" />}>
      <form id="form-recibir" action={recibirOrden} className="space-y-4">
        <input type="hidden" name="id" value={o.id} /><input type="hidden" name="volver" value={volver} />
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Remito del proveedor"><input name="remito" className={CAMPO} placeholder="R-0001-…" /></Campo>
          <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} max={hoy()} className={CAMPO} /></Campo>
        </div>
        <Campo etiqueta="Depósito"><select name="deposito_id" defaultValue={o.deposito_id ?? ''} className={CAMPO}><option value="">El de la orden ({mias[0]?.deposito ?? '—'})</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></Campo>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-muted-foreground">Cantidad recibida</legend>
          {mias.map((it, i) => {
            const pend = Math.max(Number(it.pedido) - Number(it.recibido), 0);
            return (
              <div key={it.orden_item_id} className="grid grid-cols-[1fr_8rem] items-center gap-3 rounded-xl border border-border bg-card p-3">
                <input type="hidden" name={`item_${i}_orden_item_id`} value={it.orden_item_id} />
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{it.descripcion}</span><span className="text-xs text-muted-foreground">Pedido {cantidad(it.pedido)} · recibido {cantidad(it.recibido)} · faltan {cantidad(pend)}</span></span>
                <span className="relative"><input name={`item_${i}_cantidad`} inputMode="decimal" defaultValue={pend || ''} className={`${CAMPO} pr-10`} aria-label={`Recibido de ${it.descripcion}`} /><span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{it.unidad}</span></span>
              </div>
            );
          })}
          {!mias.length && <p className="text-sm text-muted-foreground">No queda nada por recibir de esta orden.</p>}
        </fieldset>
        <Campo etiqueta="Observaciones"><textarea name="notas" rows={2} className={`${CAMPO} h-auto py-2`} placeholder="Ej.: 2 bolsas rotas, se reclamó" /></Campo>
      </form>
    </Hoja>
  );
}

