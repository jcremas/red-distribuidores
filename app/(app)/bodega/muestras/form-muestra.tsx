import { COLORES_VINO, et, hoy } from '@/lib/format';
import { Campo } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarMuestra } from '../acciones';
import type { Muestra } from './tipos';

/** Alta o edición de una muestra. El precio solo aparece en el alta y para internos (después se edita aparte). */
export function FormMuestra({ m, proveedores, conPrecio }: { m?: Muestra; proveedores: { id: string; nombre: string }[]; conPrecio: boolean }) {
  return (
    <form action={guardarMuestra} className="space-y-4">
      {m && <input type="hidden" name="id" value={m.id} />}
      <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Campo label="Proveedor" className="lg:col-span-2" ayuda="Si no está dado de alta, escribí el nombre al lado.">
          <select name="proveedor_id" defaultValue={m?.proveedor_id ?? ''} className="input w-full">
            <option value="">— Sin alta —</option>
            {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </Campo>
        <Campo label="Nombre del proveedor" className="lg:col-span-2"><input name="proveedor_nombre" defaultValue={m?.proveedor_nombre ?? ''} className="input w-full" placeholder="Bodega, cooperativa, corredor…" /></Campo>
        <Campo label="Recibida"><input type="date" name="fecha_recepcion" defaultValue={m?.fecha_recepcion ?? hoy()} required className="input w-full" /></Campo>
        <Campo label="La oferta vence"><input type="date" name="oferta_vence" defaultValue={m?.oferta_vence ?? ''} className="input w-full" /></Campo>
        <Campo label="Color">
          <select name="color" defaultValue={m?.color ?? ''} className="input w-full"><option value="">—</option>{COLORES_VINO.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
        </Campo>
        <Campo label="Varietal / corte"><input name="varietal" defaultValue={m?.varietal ?? ''} className="input w-full" placeholder="Malbec, Bonarda…" /></Campo>
        <Campo label="Añada"><input name="anada" inputMode="numeric" defaultValue={m?.anada ?? ''} className="input w-full tabular-nums" /></Campo>
        <Campo label="Origen" className="lg:col-span-2"><input name="origen" defaultValue={m?.origen ?? ''} className="input w-full" placeholder="Zona, departamento, finca…" /></Campo>
        <Campo label="Litros ofrecidos"><input name="litros_ofrecidos" inputMode="decimal" required defaultValue={m?.litros_ofrecidos ?? ''} className="input w-full tabular-nums" /></Campo>
        <Campo label="Descripción" className="lg:col-span-3"><input name="descripcion" defaultValue={m?.descripcion ?? ''} className="input w-full" placeholder="Con roble, sin filtrar, en piletas de epoxi…" /></Campo>
        <Campo label="Contramuestra en" className="lg:col-span-1"><input name="ubicacion" defaultValue={m?.ubicacion ?? ''} className="input w-full" placeholder="Heladera lab, estante 2" /></Campo>
        <Campo label="Notas" className="lg:col-span-2"><input name="notas" defaultValue={m?.notas ?? ''} className="input w-full" /></Campo>
      </div>
      {conPrecio && (
        <fieldset className="rounded-lg border border-neutral-200 p-3">
          <legend className="px-1 text-xs font-medium text-neutral-600">Precio ofrecido (lo ven solo los administradores, no el enólogo)</legend>
          <div className="grid gap-3 md:grid-cols-[10rem_7rem_1fr]">
            <Campo label="Precio por litro"><input name="precio_litro" inputMode="decimal" className="input w-full tabular-nums" /></Campo>
            <Campo label="Moneda"><select name="moneda" className="input w-full"><option value="ARS">$ (ARS)</option><option value="USD">US$</option></select></Campo>
            <Campo label="Condiciones"><input name="condiciones" className="input w-full" placeholder="Plazo de pago, flete, IVA incluido…" /></Campo>
          </div>
        </fieldset>
      )}
      <Enviar>{m ? 'Guardar cambios' : 'Registrar muestra'}</Enviar>
    </form>
  );
}
