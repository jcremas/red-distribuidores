import { CANALES, TIPOS_CUENTA, et } from '@/lib/format';
import { Campo } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarCuenta } from '../../acciones';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function FormCuenta({ c, responsables, yo }: { c?: any; responsables: { id: string; nombre: string }[]; yo: string }) {
  return (
    <form action={guardarCuenta} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Campo label="Nombre *" className="sm:col-span-2"><input name="nombre" required defaultValue={c?.nombre} className="input w-full" /></Campo>
      <Campo label="Tipo">
        <select name="tipo" defaultValue={c?.tipo ?? 'cliente_directo'} className="input w-full">{TIPOS_CUENTA.map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
      </Campo>
      <Campo label="Canal">
        <select name="canal" defaultValue={c?.canal ?? ''} className="input w-full">
          <option value="">—</option>
          {CANALES.map((x) => <option key={x} value={x}>{et(x)}</option>)}
        </select>
      </Campo>
      <Campo label="Provincia"><input name="provincia" defaultValue={c?.provincia ?? ''} className="input w-full" /></Campo>
      <Campo label="Localidad"><input name="localidad" defaultValue={c?.localidad ?? ''} className="input w-full" /></Campo>
      <Campo label="Teléfono"><input name="telefono" defaultValue={c?.telefono ?? ''} className="input w-full" /></Campo>
      <Campo label="Email"><input name="email" type="email" defaultValue={c?.email ?? ''} className="input w-full" /></Campo>
      <Campo label="CUIT"><input name="cuit" defaultValue={c?.cuit ?? ''} className="input w-full" /></Campo>
      <Campo label="Web / Instagram"><input name="web" defaultValue={c?.web ?? ''} className="input w-full" /></Campo>
      <Campo label="Origen" ayuda="Cómo llegó: feria, recomendación…"><input name="origen" defaultValue={c?.origen ?? ''} className="input w-full" /></Campo>
      <Campo label="Responsable">
        <select name="responsable_id" defaultValue={c?.responsable_id ?? yo} className="input w-full">{responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select>
      </Campo>
      <Campo label="Dirección" className="sm:col-span-2"><input name="direccion" defaultValue={c?.direccion ?? ''} className="input w-full" /></Campo>
      <Campo label="Notas" className="sm:col-span-2"><input name="notas" defaultValue={c?.notas ?? ''} className="input w-full" /></Campo>
      {!c && (
        <>
          <Campo label="Contacto principal"><input name="contacto_nombre" className="input w-full" placeholder="Nombre" /></Campo>
          <Campo label="Cargo"><input name="contacto_cargo" className="input w-full" /></Campo>
          <Campo label="Teléfono del contacto"><input name="contacto_telefono" className="input w-full" /></Campo>
          <Campo label="Email del contacto"><input name="contacto_email" type="email" className="input w-full" /></Campo>
        </>
      )}
      <div className="flex items-end gap-3">
        {c && <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="activo" defaultChecked={c.activo} /> Activa</label>}
        <Enviar variante={c ? 'secundario' : 'primario'}>{c ? 'Guardar cambios' : 'Crear cuenta'}</Enviar>
      </div>
    </form>
  );
}
