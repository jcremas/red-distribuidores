import { sesionInterna } from '@/lib/auth';
import { Aviso, Badge, Card, PageHeader, Tabla } from '@/components/ui';
import { FormProducto } from './form-producto';

export default async function Productos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; editar?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const { data: ps } = await supabase.from('productos').select('*').order('marca').order('nombre');
  const marcas = [...new Set(ps?.map((p) => p.marca))];
  const editando = sp.editar ? ps?.find((p) => p.id === sp.editar) : undefined;

  return (
    <>
      <PageHeader titulo="Productos" sub={<>Tu portfolio: lo que le vendés a la red. Los costos se cargan en <a href="/costos" className="link">Costos y gastos</a>.</>} />
      <Aviso sp={sp} />
      <datalist id="marcas">{marcas.map((m) => <option key={m} value={m} />)}</datalist>
      {editando ? (
        <Card titulo={`Editar ${editando.marca} ${editando.nombre}`} className="mb-6"><FormProducto p={editando} /></Card>
      ) : (
        <Card titulo="Nuevo producto" className="mb-6"><FormProducto /></Card>
      )}
      <Card>
        <Tabla>
          <thead><tr><th>SKU</th><th>Producto</th><th>Marca</th><th>Varietal</th><th className="num">Caja</th><th></th><th></th></tr></thead>
          <tbody>
            {ps?.map((p) =>
              sp.editar === p.id ? (
                <tr key={p.id} className="bg-accent/60"><td className="font-mono text-xs">{p.sku}</td><td colSpan={5} className="font-medium">{p.nombre} · editando arriba</td><td><a href="/productos" className="link text-xs">Cerrar</a></td></tr>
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
