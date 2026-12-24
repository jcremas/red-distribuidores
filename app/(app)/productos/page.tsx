import { sesionInterna } from '@/lib/auth';
import { Aviso, Badge, Campo, Card, PageHeader, Tabla } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarProducto } from '../acciones';
import { SubirFotoProducto } from '@/components/subir-foto-producto';
import { urlFotoProducto } from '@/lib/portal';

/* eslint-disable @typescript-eslint/no-explicit-any */
function Form({ p }: { p?: any }) {
  return (
    <form action={guardarProducto} className="grid gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {p && <input type="hidden" name="id" value={p.id} />}
      <Campo label="SKU *"><input name="sku" required defaultValue={p?.sku} className="input w-full" /></Campo>
      <Campo label="Nombre *" className="sm:col-span-2"><input name="nombre" required defaultValue={p?.nombre} className="input w-full" /></Campo>
      <Campo label="Marca *"><input name="marca" required defaultValue={p?.marca} className="input w-full" list="marcas" /></Campo>
      <Campo label="Varietal"><input name="varietal" defaultValue={p?.varietal ?? ''} className="input w-full" /></Campo>
      <Campo label="Unid./caja" ayuda="Solo para mostrar cajas: precios y cantidades van por unidad."><input name="unidades_por_caja" type="number" min={1} defaultValue={p?.unidades_por_caja ?? 6} className="input w-full" /></Campo>
      <div className="flex items-end gap-3">
        {p && <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="activo" defaultChecked={p.activo} /> Activo</label>}
        <Enviar variante={p ? 'secundario' : 'primario'}>{p ? 'Guardar' : 'Agregar'}</Enviar>
      </div>
      <div className="grid gap-2 sm:col-span-4 sm:grid-cols-[10rem_1fr_auto] lg:col-span-7">
        <Campo label="Color del vino">
          <select name="color" defaultValue={p?.color ?? ''} className="input w-full">
            <option value="">Sin indicar</option>
            <option value="tinto">Tinto</option><option value="blanco">Blanco</option><option value="rosado">Rosado</option><option value="naranjo">Naranjo</option>
          </select>
        </Campo>
        <Campo label="Texto para la tienda" ayuda="Lo ve el cliente en la tienda del portal. Hasta 600 caracteres.">
          <input name="descripcion_tienda" maxLength={600} defaultValue={p?.descripcion_tienda ?? ''} className="input w-full" />
        </Campo>
        <Campo label="Foto original"><SubirFotoProducto actual={urlFotoProducto(p?.imagen)} /></Campo>
      </div>
      <input type="hidden" name="linea" defaultValue={p?.linea ?? ''} />
      <input type="hidden" name="formato_ml" defaultValue={p?.formato_ml ?? 750} />
    </form>
  );
}

export default async function Productos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; editar?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const { data: ps } = await supabase.from('productos').select('*').order('marca').order('nombre');
  const marcas = [...new Set(ps?.map((p) => p.marca))];

  return (
    <>
      <PageHeader titulo="Productos" sub={<>Tu portfolio: lo que le vendés a la red. Los costos se cargan en <a href="/costos" className="link">Costos y gastos</a>.</>} />
      <Aviso sp={sp} />
      <datalist id="marcas">{marcas.map((m) => <option key={m} value={m} />)}</datalist>
      <Card titulo="Nuevo producto" className="mb-6"><Form /></Card>
      <Card>
        <Tabla>
          <thead><tr><th>SKU</th><th>Producto</th><th>Marca</th><th>Varietal</th><th className="num">Caja</th><th></th><th></th></tr></thead>
          <tbody>
            {ps?.map((p) =>
              sp.editar === p.id ? (
                <tr key={p.id}><td colSpan={7}><Form p={p} /></td></tr>
              ) : (
                <tr key={p.id}>
                  <td className="font-mono text-xs">{p.sku}</td>
                  <td>{p.nombre}</td>
                  <td>{p.marca}</td>
                  <td>{p.varietal}</td>
                  <td className="num">{p.unidades_por_caja}</td>
                  <td>{!p.activo && <Badge>Inactivo</Badge>}</td>
                  <td><a href={`?editar=${p.id}`} className="link text-xs">Editar</a></td>
                </tr>
              ),
            )}
          </tbody>
        </Tabla>
      </Card>
    </>
  );
}
