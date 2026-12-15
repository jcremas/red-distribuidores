import { notFound } from 'next/navigation';
import { sesionInterna } from '@/lib/auth';
import { fecha, pesos } from '@/lib/format';
import { Aviso, Campo, Card, PageHeader, Tabla } from '@/components/ui';
import { Enviar, ExportarCSV, Imprimir } from '@/components/client';
import { aumentarLista, guardarPrecios } from '../../acciones';

export default async function Lista({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const [{ data: l }, { data: productos }, { data: items }, { data: historial }, { data: costos }] = await Promise.all([
    supabase.from('listas_precio').select('*').eq('id', id).single(),
    supabase.from('productos').select('id,sku,nombre,marca,unidades_por_caja').eq('activo', true).order('marca').order('nombre'),
    supabase.from('lista_precio_items').select('*').eq('lista_id', id),
    supabase.from('historial_precios').select('*, productos(nombre)').eq('lista_id', id).order('fecha', { ascending: false }).limit(15),
    supabase.from('v_costos').select('producto_id,costo'),
  ]);
  const costoDe = (p: string) => costos?.find((c) => c.producto_id === p)?.costo as number | null | undefined;
  if (!l) notFound();
  const precio = (p: string) => items?.find((i) => i.producto_id === p);

  return (
    <>
      <PageHeader
        titulo={l.nombre}
        sub={`Vigente desde ${fecha(l.vigente_desde)}`}
        acciones={<><Imprimir /><ExportarCSV nombre={l.nombre} filas={(productos ?? []).map((p) => { const i = precio(p.id); return { SKU: p.sku, Producto: p.nombre, 'Precio distribuidor': i?.precio_distribuidor ?? '', 'Sugerido mayorista': i?.precio_sugerido_mayorista ?? '', 'Sugerido público': i?.precio_sugerido_publico ?? '' }; })} /></>}
      />
      <Aviso sp={sp} />
      <Card titulo="Aumento general" className="mb-6 print:hidden">
        <form action={aumentarLista} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="lista_id" value={id} />
          <Campo label="Aumento %"><input name="pct" type="number" step="0.1" required className="input w-28" placeholder="6.5" /></Campo>
          <Campo label="Redondear a múltiplos de $"><input name="redondeo" type="number" defaultValue={10} min={1} className="input w-28" /></Campo>
          <Enviar variante="secundario" confirmar="¿Aplicar el aumento a todos los precios de esta lista?">Aplicar a toda la lista</Enviar>
          <span className="pb-2 text-xs text-neutral-500">Queda registrado en el historial. Usá un % negativo para bajar.</span>
        </form>
      </Card>

      <form action={guardarPrecios}>
        <input type="hidden" name="lista_id" value={id} />
        <input type="hidden" name="productos" value={productos?.map((p) => p.id).join(',')} />
        <Card titulo="Precios (por unidad)" acciones={<Enviar>Guardar precios</Enviar>}>
          <p className="mb-3 text-sm text-neutral-600">Todos los precios se cargan <strong>por unidad</strong> (botella), netos de impuestos. El precio de la caja es el de la unidad × las unidades por caja del producto.</p>
          <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
            <Campo label="Nombre"><input name="nombre" defaultValue={l.nombre} className="input w-64" /></Campo>
            <Campo label="Vigente desde"><input type="date" name="vigente_desde" defaultValue={l.vigente_desde} className="input" /></Campo>
            <Campo label="Notas"><input name="notas" defaultValue={l.notas ?? ''} className="input w-64" /></Campo>
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="es_base" defaultChecked={l.es_base} /> Lista base</label>
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="activa" defaultChecked={l.activa} /> Activa</label>
          </div>
          <Tabla>
            <thead><tr><th>Producto</th><th className="num">Costo<br /><span className="font-normal">por unidad</span></th><th className="num">Precio distribuidor<br /><span className="font-normal">por unidad</span></th><th className="num">Caja<br /><span className="font-normal">guardado</span></th><th className="num">Margen</th><th className="num">Sugerido mayorista<br /><span className="font-normal">por unidad</span></th><th className="num">Sugerido público<br /><span className="font-normal">por unidad</span></th></tr></thead>
            <tbody>
              {productos?.map((p) => {
                const i = precio(p.id);
                const costo = costoDe(p.id);
                const margen = i && costo ? Math.round((1 - costo / i.precio_distribuidor) * 100) : null;
                return (
                  <tr key={p.id}>
                    <td>{p.nombre}<div className="font-mono text-xs text-neutral-400">{p.sku}</div></td>
                    <td className="num text-neutral-500">{pesos(costo)}</td>
                    <td className="num"><input name={`d_${p.id}`} type="number" step="any" min={0} defaultValue={i?.precio_distribuidor ?? ''} className="input w-32 text-right" /></td>
                    <td className="num text-neutral-500">{i ? <>{pesos(i.precio_distribuidor * p.unidades_por_caja)}<div className="text-xs text-neutral-400">{p.unidades_por_caja} u.</div></> : '—'}</td>
                    <td className={`num ${margen !== null && margen < 20 ? 'text-red-700' : 'text-neutral-500'}`}>{margen === null ? '—' : `${margen}%`}</td>
                    <td className="num"><input name={`m_${p.id}`} type="number" step="any" min={0} defaultValue={i?.precio_sugerido_mayorista ?? ''} className="input w-32 text-right" /></td>
                    <td className="num"><input name={`p_${p.id}`} type="number" step="any" min={0} defaultValue={i?.precio_sugerido_publico ?? ''} className="input w-32 text-right" /></td>
                  </tr>
                );
              })}
            </tbody>
          </Tabla>
        </Card>
      </form>

      {!!historial?.length && (
        <Card titulo="Historial de cambios" className="mt-6 print:hidden">
          <Tabla>
            <thead><tr><th>Fecha</th><th>Producto</th><th className="num">Antes</th><th className="num">Ahora</th><th className="num">Variación</th></tr></thead>
            <tbody>
              {historial.map((h) => (
                <tr key={h.id}>
                  <td>{fecha(h.fecha)}</td>
                  <td>{h.productos?.nombre}</td>
                  <td className="num">{pesos(h.precio_anterior)}</td>
                  <td className="num">{pesos(h.precio_nuevo)}</td>
                  <td className="num">{h.precio_anterior ? `${(((h.precio_nuevo / h.precio_anterior) - 1) * 100).toFixed(1)}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        </Card>
      )}
    </>
  );
}
