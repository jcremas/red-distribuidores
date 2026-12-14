import { Campo } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarProveedor } from '../acciones';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function FormProveedor({ p }: { p?: any }) {
  return (
    <form action={guardarProveedor} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {p && <input type="hidden" name="id" value={p.id} />}
      <Campo label="Razón social *" className="sm:col-span-2"><input name="razon_social" required defaultValue={p?.razon_social} className="input w-full" /></Campo>
      <Campo label="CUIT"><input name="cuit" defaultValue={p?.cuit ?? ''} className="input w-full" placeholder="30-12345678-9" /></Campo>
      <Campo label="Rubro"><input name="rubro" defaultValue={p?.rubro ?? ''} className="input w-full" list="rubros" placeholder="Fasón, vidrio, imprenta…" /></Campo>
      <Campo label="Contacto"><input name="contacto" defaultValue={p?.contacto ?? ''} className="input w-full" /></Campo>
      <Campo label="Teléfono"><input name="telefono" defaultValue={p?.telefono ?? ''} className="input w-full" /></Campo>
      <Campo label="Email"><input name="email" type="email" defaultValue={p?.email ?? ''} className="input w-full" /></Campo>
      <Campo label="Plazo de pago (días)"><input name="dias_pago" type="number" min={0} defaultValue={p?.dias_pago ?? 30} className="input w-full" /></Campo>
      <Campo label="Dirección" className="sm:col-span-2"><input name="direccion" defaultValue={p?.direccion ?? ''} className="input w-full" /></Campo>
      <Campo label="Notas" className="sm:col-span-2"><input name="notas" defaultValue={p?.notas ?? ''} className="input w-full" /></Campo>
      <datalist id="rubros">{['Fasón', 'Vino a granel', 'Vidrio', 'Imprenta / etiquetas', 'Corchos y tapas', 'Cajas', 'Flete'].map((r) => <option key={r} value={r} />)}</datalist>
      <div className="flex items-end gap-3">
        {p && <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="activo" defaultChecked={p.activo} /> Activo</label>}
        <Enviar variante={p ? 'secundario' : 'primario'}>{p ? 'Guardar cambios' : 'Crear proveedor'}</Enviar>
      </div>
    </form>
  );
}
