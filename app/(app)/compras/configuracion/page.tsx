import { redirect } from 'next/navigation';
import { Aviso } from '@/components/ui';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { CAMPO, Campo } from '@/components/svi/hoja';
import { sesionCompras } from '../comun';
import { guardarConfigCompras } from '../acciones';

export default async function ConfigCompras({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, admin } = await sesionCompras();
  if (!admin) redirect('/compras');
  const [{ data: c }, { data: deps }] = await Promise.all([
    supabase.from('config_compras').select('*').maybeSingle(),
    supabase.from('depositos').select('id,nombre').eq('activo', true).eq('tipo', 'propio').order('nombre'),
  ]);
  return (
    <div className="mx-auto max-w-2xl font-svi">
      <Encabezado sobre="Administración · Compras" titulo="Configuración de compras" bajada="Reglas del circuito: quién emite, cuánto se tolera y con cuánta anticipación se pide." />
      <Aviso sp={sp} />
      <Panel>
        <form action={guardarConfigCompras} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Tolerancia factura vs. recibido" unidad="%" ayuda="Más que esto exige aceptar la diferencia con un motivo."><input name="tolerancia_factura_pct" defaultValue={c?.tolerancia_factura_pct} inputMode="decimal" className={`${CAMPO} pr-10`} /></Campo>
            <Campo etiqueta="Tolerancia de recepción de más" unidad="%"><input name="tolerancia_recepcion_pct" defaultValue={c?.tolerancia_recepcion_pct} inputMode="decimal" className={`${CAMPO} pr-10`} /></Campo>
            <Campo etiqueta="Monto que un no-admin puede emitir" ayuda="0 = toda orden la emite un administrador."><input name="monto_emision_sin_admin" defaultValue={c?.monto_emision_sin_admin} inputMode="decimal" className={CAMPO} /></Campo>
            <Campo etiqueta="Días de margen al pedir" unidad="días" ayuda="Se suman al plazo de reposición de cada insumo."><input name="dias_margen" defaultValue={c?.dias_margen} inputMode="numeric" className={`${CAMPO} pr-14`} /></Campo>
          </div>
          <Campo etiqueta="Depósito de recepción por defecto"><select name="deposito_recepcion_id" defaultValue={c?.deposito_recepcion_id ?? ''} className={CAMPO}><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></Campo>
          <Campo etiqueta="Condiciones generales (van en cada orden de compra)"><textarea name="condiciones_generales" rows={4} defaultValue={c?.condiciones_generales ?? ''} className={`${CAMPO} h-auto py-2`} /></Campo>
          <button className="h-11 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90">Guardar</button>
        </form>
      </Panel>
    </div>
  );
}
