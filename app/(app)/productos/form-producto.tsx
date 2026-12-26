import { Campo } from '@/components/ui';
import { Enviar } from '@/components/client';
import { SubirFotoProducto } from '@/components/subir-foto-producto';
import { VistaPreviaProducto } from '@/components/tienda/vista-previa-producto';
import { urlFotoProducto } from '@/lib/portal';
import { guardarProducto } from '../acciones';

/* eslint-disable @typescript-eslint/no-explicit-any */
// Alta y edición de un producto (va en el panel de /productos). Mismos campos y misma acción de siempre;
// al costado (debajo en el celular) la tarjeta tal como la ve el cliente en la tienda, que cambia al escribir.
export function FormProducto({ p, cerrar, original }: { p?: any; cerrar: string; original?: string | null }) {
  return (
    <form action={guardarProducto} className="grid gap-6 whitespace-normal md:grid-cols-[minmax(0,1fr)_14rem]">
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="min-w-0 space-y-5">
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Identidad</legend>
          <Campo label="Nombre *" className="sm:col-span-2"><input name="nombre" required defaultValue={p?.nombre} className="input w-full" /></Campo>
          <Campo label="Marca *"><input name="marca" required defaultValue={p?.marca} className="input w-full" list="marcas" /></Campo>
          <Campo label="SKU *" ayuda="Código interno, único."><input name="sku" required defaultValue={p?.sku} className="input w-full" /></Campo>
          <Campo label="Varietal"><input name="varietal" defaultValue={p?.varietal ?? ''} className="input w-full" /></Campo>
          <Campo label="Color del vino">
            <select name="color" defaultValue={p?.color ?? ''} className="input w-full">
              <option value="">Sin indicar</option>
              <option value="tinto">Tinto</option><option value="blanco">Blanco</option><option value="rosado">Rosado</option><option value="naranjo">Naranjo</option>
            </select>
          </Campo>
        </fieldset>
        <fieldset className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
          <legend className="sr-only">Presentación y stock</legend>
          <Campo label="Botellas por caja" ayuda="La tienda vende por caja cerrada de esta cantidad.">
            <input name="unidades_por_caja" type="number" min={1} defaultValue={p?.unidades_por_caja ?? 6} className="input w-full" />
          </Campo>
          <Campo label="Stock mínimo (botellas)" ayuda="Por debajo, la tienda dice «Últimas cajas». Cada distribuidor puede tener el suyo.">
            <input name="stock_minimo" type="number" min={1} step={1} defaultValue={p?.stock_minimo ?? ''} className="input w-full" />
          </Campo>
        </fieldset>
        <fieldset className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
          <legend className="mb-2 pt-4 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Ficha del vino</legend>
          <p className="text-xs text-muted-foreground sm:col-span-2">Todo opcional: lo que quede vacío no aparece en la tienda. Cargá solo datos reales.</p>
          <Campo label="Cosecha" ayuda="Año de la añada que se vende hoy."><input name="cosecha" type="number" min={1950} max={2100} step={1} defaultValue={p?.cosecha ?? ''} className="input w-full" /></Campo>
          <Campo label="Graduación (% vol.)"><input name="graduacion" type="number" min={5} max={20} step={0.1} defaultValue={p?.graduacion ?? ''} className="input w-full" /></Campo>
          <Campo label="Crianza" className="sm:col-span-2" ayuda="Hasta 120 caracteres."><input name="crianza" maxLength={120} defaultValue={p?.crianza ?? ''} placeholder="12 meses en roble francés" className="input w-full" /></Campo>
          <Campo label="Notas de cata" className="sm:col-span-2" ayuda="Hasta 600 caracteres.">
            <textarea name="notas_cata" maxLength={600} rows={3} defaultValue={p?.notas_cata ?? ''} className="input min-h-[44px] w-full py-2" />
          </Campo>
          <Campo label="Maridaje" className="sm:col-span-2" ayuda="Hasta 300 caracteres.">
            <textarea name="maridaje" maxLength={300} rows={2} defaultValue={p?.maridaje ?? ''} className="input min-h-[44px] w-full py-2" />
          </Campo>
          <label className="inline-flex min-h-[44px] items-start gap-2 text-sm">
            <input type="checkbox" name="destacado" defaultChecked={!!p?.destacado} className="mt-0.5 h-4 w-4" />
            <span>Destacado<span className="block text-xs text-muted-foreground">Va primero en la tienda y en el chip «Destacados».</span></span>
          </label>
          <Campo label="«Nuevo» hasta" ayuda="La tienda muestra «Nuevo» hasta esa fecha y después se apaga sola."><input name="novedad_hasta" type="date" defaultValue={p?.novedad_hasta ?? ''} className="input w-full" /></Campo>
        </fieldset>
        <fieldset className="grid gap-3 border-t border-border pt-4">
          <legend className="mb-2 pt-4 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Tienda</legend>
          <Campo label="Texto para la tienda" ayuda="Lo ve el cliente. Hasta 600 caracteres. Sin notas de cata ni premios inventados.">
            <textarea name="descripcion_tienda" maxLength={600} rows={3} defaultValue={p?.descripcion_tienda ?? ''} className="input min-h-[44px] w-full py-2" />
          </Campo>
          <Campo label="Cartel en la tienda" ayuda="Arriba de la foto. Hasta 18 letras. Si hay una campaña vigente para el cliente, se ve la campaña.">
            <input name="cartel_tienda" maxLength={18} defaultValue={p?.cartel_tienda ?? ''} placeholder="Destacado, Nuevo…" className="input w-full" />
          </Campo>
          <div>
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Foto del producto</span>
            <SubirFotoProducto actual={urlFotoProducto(p?.imagen)} original={original} />
          </div>
          <Campo label="Texto alternativo de la foto" ayuda="Lo leen los lectores de pantalla. Si lo dejás vacío se usa «marca + nombre».">
            <input name="imagen_alt" maxLength={200} defaultValue={p?.imagen_alt ?? ''} placeholder="Botella de Traje Negro Malbec 750 ml" className="input w-full" />
          </Campo>
          <label className="inline-flex min-h-[44px] items-start gap-2 text-sm">
            <input type="checkbox" name="en_tienda" defaultChecked={p ? p.en_tienda !== false : true} className="mt-0.5 h-4 w-4" />
            <span>Publicado en la tienda<span className="block text-xs text-muted-foreground">Destildado queda como borrador: no lo ven los clientes ni aparece en «Hacer un pedido». Sigue disponible para la carga interna.</span></span>
          </label>
        </fieldset>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
          {p && <label className="mr-auto inline-flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" name="activo" defaultChecked={p.activo} className="h-4 w-4" /> Activo (si no, no se vende ni se ve en la tienda)</label>}
          <a href={cerrar} className="btn-sec">Cancelar</a>
          <Enviar variante="primario">{p ? 'Guardar' : 'Agregar producto'}</Enviar>
        </div>
      </div>
      <div className="md:sticky md:top-0 md:self-start">
        <VistaPreviaProducto inicial={{ marca: p?.marca ?? '', nombre: p?.nombre ?? '', varietal: p?.varietal ?? '', color: p?.color ?? '', descripcion: p?.descripcion_tienda ?? '', cartel: p?.cartel_tienda ?? '', formato: p?.formato_ml ?? 750, porCaja: p?.unidades_por_caja ?? 6, foto: urlFotoProducto(p?.imagen) ?? null, alt: p?.imagen_alt ?? '', borrador: p ? p.en_tienda === false : false }} />
      </div>
      <input type="hidden" name="linea" defaultValue={p?.linea ?? ''} />
      <input type="hidden" name="formato_ml" defaultValue={p?.formato_ml ?? 750} />
    </form>
  );
}
