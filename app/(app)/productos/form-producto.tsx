import { Campo } from '@/components/ui';
import { Enviar } from '@/components/client';
import { SubirFotoProducto } from '@/components/subir-foto-producto';
import { urlFotoProducto } from '@/lib/portal';
import { guardarProducto } from '../acciones';

/* eslint-disable @typescript-eslint/no-explicit-any */
// Alta y edición de un producto: datos, tienda (color, texto, foto) y, abajo, Activo + Cancelar + Guardar.
export function FormProducto({ p }: { p?: any }) {
  return (
    <form action={guardarProducto} className="space-y-4 whitespace-normal">
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Campo label="SKU *"><input name="sku" required defaultValue={p?.sku} className="input w-full" /></Campo>
        <Campo label="Nombre *" className="lg:col-span-2"><input name="nombre" required defaultValue={p?.nombre} className="input w-full" /></Campo>
        <Campo label="Marca *"><input name="marca" required defaultValue={p?.marca} className="input w-full" list="marcas" /></Campo>
        <Campo label="Varietal"><input name="varietal" defaultValue={p?.varietal ?? ''} className="input w-full" /></Campo>
        <Campo label="Botellas por caja" ayuda="La tienda vende por caja cerrada de esta cantidad.">
          <input name="unidades_por_caja" type="number" min={1} defaultValue={p?.unidades_por_caja ?? 6} className="input w-full" />
        </Campo>
      </div>
      <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-[12rem_minmax(0,1fr)_minmax(0,18rem)]">
        <Campo label="Color del vino">
          <select name="color" defaultValue={p?.color ?? ''} className="input w-full">
            <option value="">Sin indicar</option>
            <option value="tinto">Tinto</option><option value="blanco">Blanco</option><option value="rosado">Rosado</option><option value="naranjo">Naranjo</option>
          </select>
        </Campo>
        <Campo label="Texto para la tienda" ayuda="Lo ve el cliente en la tienda del portal. Hasta 600 caracteres.">
          <textarea name="descripcion_tienda" maxLength={600} rows={2} defaultValue={p?.descripcion_tienda ?? ''} className="input min-h-[44px] w-full py-2" />
        </Campo>
        <div className="sm:col-span-2 lg:col-span-1 lg:row-span-2">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Foto original</span>
          <SubirFotoProducto actual={urlFotoProducto(p?.imagen)} />
        </div>
        <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
          <Campo label="Cartel en la tienda" ayuda="Arriba de la foto. Hasta 18 letras. Si hay una campaña vigente para el cliente, se ve la campaña.">
            <input name="cartel_tienda" maxLength={18} defaultValue={p?.cartel_tienda ?? ''} placeholder="Destacado, Nuevo…" className="input w-full" />
          </Campo>
          <Campo label="Stock mínimo (botellas)" ayuda="Por debajo, la tienda dice «Últimas cajas». Valor general: cada distribuidor puede tener el suyo.">
            <input name="stock_minimo" type="number" min={1} step={1} defaultValue={p?.stock_minimo ?? ''} className="input w-full" />
          </Campo>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
        {p && <label className="mr-auto inline-flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" name="activo" defaultChecked={p.activo} className="h-4 w-4" /> Activo</label>}
        {p && <a href="/productos" className="btn-sec">Cancelar</a>}
        <Enviar variante="primario">{p ? 'Guardar' : 'Agregar producto'}</Enviar>
      </div>
      <input type="hidden" name="linea" defaultValue={p?.linea ?? ''} />
      <input type="hidden" name="formato_ml" defaultValue={p?.formato_ml ?? 750} />
    </form>
  );
}
