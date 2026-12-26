import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesion } from '@/lib/auth';
import { fecha, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV, Imprimir } from '@/components/client';
import { crearLista } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Listas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();

  if (!interno) {
    // Portal: la lista asignada al distribuidor
    const { data: lista } = await supabase.from('listas_precio').select('*').maybeSingle();
    const { data: items } = await supabase
      .from('lista_precio_items')
      .select('*, productos(sku,nombre,marca,unidades_por_caja)')
      .order('producto_id');
    const filas = (items ?? []).sort((a, b) => a.productos.marca.localeCompare(b.productos.marca) || a.productos.nombre.localeCompare(b.productos.nombre));
    return (
      <>
        <Encabezado sobre={interno ? 'Administración · Configuración' : 'Comercial'}
          titulo="Lista de precios"
          bajada={lista ? `${lista.nombre} · vigente desde ${fecha(lista.vigente_desde)} · precios en ${lista.moneda}` : 'Sin lista asignada'}
          acciones={<><Imprimir /><ExportarCSV nombre="lista-precios" filas={filas.map((i) => ({ SKU: i.productos.sku, Producto: i.productos.nombre, 'Precio distribuidor por unidad': i.precio_distribuidor, 'Unidades por caja': i.productos.unidades_por_caja, 'Precio por caja': i.precio_distribuidor * i.productos.unidades_por_caja, 'Sugerido mayorista por unidad': i.precio_sugerido_mayorista, 'Sugerido público por unidad': i.precio_sugerido_publico }))} /></>}
        />
        <Panel>
          <TablaApilada>
            <thead><tr><th>SKU</th><th>Producto</th><th>Marca</th><th className="num">Unid./caja</th><th className="num">Tu precio por unidad</th><th className="num">Precio por caja</th><th className="num">Sugerido mayorista por unidad</th><th className="num">Sugerido público por unidad</th></tr></thead>
            <tbody>
              {filas.map((i) => (
                <tr key={i.producto_id}>
                  <td className="font-mono text-xs">{i.productos.sku}</td>
                  <td>{i.productos.nombre}</td>
                  <td>{i.productos.marca}</td>
                  <td className="num">{i.productos.unidades_por_caja}</td>
                  <td className="num font-medium">{pesos(i.precio_distribuidor)}</td>
                  <td className="num">{pesos(i.precio_distribuidor * i.productos.unidades_por_caja)}</td>
                  <td className="num">{pesos(i.precio_sugerido_mayorista)}</td>
                  <td className="num">{pesos(i.precio_sugerido_publico)}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
          {!filas.length && <Vacio>Todavía no tenés una lista asignada.</Vacio>}
        </Panel>
      </>
    );
  }

  const [{ data: listas }, { data: ds }, { data: cant }] = await Promise.all([
    supabase.from('listas_precio').select('*').order('vigente_desde', { ascending: false }),
    supabase.from('distribuidores').select('id,razon_social,lista_precio_id'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('lista_precio_items').select('lista_id').order('lista_id').order('producto_id')).then((data) => ({ data })),
  ]);

  return (
    <>
      <Encabezado sobre="Listas de precios" titulo="Listas de precios" bajada="Cada distribuidor tiene una lista asignada. La lista base se usa para comparar contra la competencia." />
      <Aviso sp={sp} />
      <Panel>
        <TablaApilada>
          <thead><tr><th>Lista</th><th>Vigente desde</th><th className="num">Productos</th><th>Distribuidores</th><th></th></tr></thead>
          <tbody>
            {listas?.map((l) => (
              <tr key={l.id}>
                <td><Link className="link" href={`/listas/${l.id}`}>{l.nombre}</Link> {l.es_base && <Insignia tono="vino">Base</Insignia>} {!l.activa && <Insignia>Inactiva</Insignia>}</td>
                <td>{fecha(l.vigente_desde)}</td>
                <td className="num">{cant?.filter((c) => c.lista_id === l.id).length}</td>
                <td className="whitespace-normal text-xs text-muted-foreground">{ds?.filter((d) => d.lista_precio_id === l.id).map((d) => d.razon_social).join(', ') || '—'}</td>
                <td><Link className="link text-xs" href={`/listas/${l.id}`}>Editar precios</Link></td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
      </Panel>
      <Panel titulo="Nueva lista" className="mt-6">
        <form action={crearLista} className="flex flex-wrap items-end gap-3">
          <Campo etiqueta="Nombre *"><input name="nombre" required className="input w-64" placeholder="Lista Distribuidores Marzo 2027" /></Campo>
          <Campo etiqueta="Vigente desde"><input type="date" name="vigente_desde" className="input" /></Campo>
          <Campo etiqueta="Copiar precios de">
            <select name="copiar_de" className="input"><option value="">— Vacía —</option>{listas?.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}</select>
          </Campo>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="es_base" /> Es la lista base</label>
          <Enviar>Crear lista</Enviar>
        </form>
      </Panel>
    </>
  );
}
