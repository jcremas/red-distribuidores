import { guardarDistribuidor } from '../acciones';
import { Campo } from '@/components/ui';
import { Enviar } from '@/components/client';

type Opcion = { id: string; nombre: string };

/* eslint-disable @typescript-eslint/no-explicit-any */
export function FormDistribuidor({ d, listas, vendedores }: { d?: any; listas: Opcion[]; vendedores: Opcion[] }) {
  return (
    <form action={guardarDistribuidor} className="space-y-4">
      {d && <input type="hidden" name="id" value={d.id} />}
      <div className="grid-form">
        <Campo label="Tipo" ayuda="Revendedor directo: vinoteca o comercio que compra en firme para vender en su local. Su stock no cuenta en la red.">
          <select name="tipo" defaultValue={d?.tipo ?? 'distribuidor'} className="input w-full">
            <option value="distribuidor">Distribuidor</option>
            <option value="revendedor_directo">Revendedor directo</option>
          </select>
        </Campo>
        <Campo label="Razón social *"><input name="razon_social" required defaultValue={d?.razon_social} className="input w-full" /></Campo>
        <Campo label="Nombre de fantasía"><input name="nombre_fantasia" defaultValue={d?.nombre_fantasia ?? ''} className="input w-full" /></Campo>
        <Campo label="CUIT"><input name="cuit" defaultValue={d?.cuit ?? ''} className="input w-full" placeholder="30-12345678-9" /></Campo>
        <Campo label="Zona"><input name="zona" defaultValue={d?.zona ?? ''} className="input w-full" placeholder="AMBA, Centro, NOA…" /></Campo>
        <Campo label="Provincia"><input name="provincia" defaultValue={d?.provincia ?? ''} className="input w-full" /></Campo>
        <Campo label="Localidad"><input name="localidad" defaultValue={d?.localidad ?? ''} className="input w-full" /></Campo>
        <Campo label="Dirección"><input name="direccion" defaultValue={d?.direccion ?? ''} className="input w-full" /></Campo>
        <Campo label="Contacto"><input name="contacto" defaultValue={d?.contacto ?? ''} className="input w-full" /></Campo>
        <Campo label="Teléfono"><input name="telefono" defaultValue={d?.telefono ?? ''} className="input w-full" /></Campo>
        <Campo label="Email"><input name="email" type="email" defaultValue={d?.email ?? ''} className="input w-full" /></Campo>
        <Campo label="Lista de precios">
          <select name="lista_precio_id" defaultValue={d?.lista_precio_id ?? ''} className="input w-full">
            <option value="">— Sin lista —</option>
            {listas.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
          </select>
        </Campo>
        <Campo label="Vendedor responsable">
          <select name="vendedor_id" defaultValue={d?.vendedor_id ?? ''} className="input w-full">
            <option value="">—</option>
            {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
          </select>
        </Campo>
        <Campo label="Plazo de pago (días)"><input name="dias_pago" type="number" min={0} defaultValue={d?.dias_pago ?? 30} className="input w-full" /></Campo>
        <Campo label="Límite de crédito ($)"><input name="limite_credito" type="number" min={0} step="any" defaultValue={d?.limite_credito ?? 0} className="input w-full" /></Campo>
        <Campo label="Cobertura de stock objetivo (días)" ayuda="Alerta cuando el stock cubre menos de la mitad">
          <input name="cobertura_objetivo_dias" type="number" min={1} defaultValue={d?.cobertura_objetivo_dias ?? 30} className="input w-full" />
        </Campo>
      </div>
      <Campo label="Notas"><textarea name="notas" defaultValue={d?.notas ?? ''} className="input w-full" rows={2} /></Campo>
      {d && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="activo" defaultChecked={d.activo} /> Activo
        </label>
      )}
      {d && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="muestra_stock" defaultChecked={d.muestra_stock} className="mt-0.5" />
          <span>Sus clientes ven los carteles «Últimas cajas» y «Sin stock»<span className="block text-xs text-muted-foreground">Prendelo cuando su stock esté al día: si no carga ventas o conteos, los carteles serían falsos. Nunca ven cantidades.</span></span>
        </label>
      )}
      <Enviar>{d ? 'Guardar cambios' : 'Crear distribuidor'}</Enviar>
    </form>
  );
}
