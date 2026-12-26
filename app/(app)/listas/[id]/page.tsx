import Link from 'next/link';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { notFound } from 'next/navigation';
import { sesionInterna } from '@/lib/auth';
import { fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV, Imprimir } from '@/components/client';
import { AvisarCambios, type CambioLista } from '@/components/avisar-cambios';
import { aumentarLista, avisarCambiosLista, guardarPrecios } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Lista({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; fecha?: string; hist_pagina?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const [{ data: l }, { data: productos }, { data: items }, { data: historial, count: nHist }, { data: costos }, { data: aFecha }, { data: autores }] = await Promise.all([
    supabase.from('listas_precio').select('*').eq('id', id).single(),
    supabase.from('productos').select('id,sku,nombre,marca,unidades_por_caja').eq('activo', true).order('marca').order('nombre'),
    supabase.from('lista_precio_items').select('*').eq('lista_id', id),
    supabase.from('historial_precios').select('*, productos(nombre)', { count: 'exact' }).eq('lista_id', id).order('fecha', { ascending: false }).order('id').range(...rangoPagina(numeroPagina(sp.hist_pagina))),
    supabase.from('v_costos').select('producto_id,costo'),
    sp.fecha ? supabase.rpc('precios_lista_a_fecha', { p_lista: id, p_fecha: sp.fecha }) : Promise.resolve({ data: null }),
    supabase.from('perfiles').select('id,nombre'),
  ]);
  type AF = { producto_id: string; precio_distribuidor: number | null; precio_sugerido_mayorista: number | null; precio_sugerido_publico: number | null };
  const historica = (aFecha ?? null) as AF[] | null;
  const autor = (u: string | null) => (autores ?? []).find((a) => a.id === u)?.nombre ?? '';
  const variacion = (a: number | null, b: number | null) => (a && b ? `${((Number(b) / Number(a) - 1) * 100).toFixed(1)}%` : '—');
  const par = (a: number | null, b: number | null) => (a == null && b == null ? '—' : a === b || a == null ? pesos(b) : `${pesos(a)} → ${pesos(b)}`);
  const costoDe = (p: string) => costos?.find((c) => c.producto_id === p)?.costo as number | null | undefined;
  if (!l) notFound();
  const [{ data: cambios }, { count: nDist }] = await Promise.all([
    supabase.rpc('cambios_sin_avisar_lista', { p_lista: id }),
    supabase.from('distribuidores').select('id', { count: 'exact', head: true }).eq('lista_precio_id', id).eq('activo', true),
  ]);
  const precio = (p: string) => items?.find((i) => i.producto_id === p);

  return (
    <>
      <Encabezado sobre="Administración · Configuración"
        titulo={l.nombre}
        bajada={`Vigente desde ${fecha(l.vigente_desde)}`}
        acciones={<><Imprimir /><ExportarCSV nombre={l.nombre} filas={(productos ?? []).map((p) => { const i = precio(p.id); return { SKU: p.sku, Producto: p.nombre, 'Precio distribuidor': i?.precio_distribuidor ?? '', 'Sugerido mayorista': i?.precio_sugerido_mayorista ?? '', 'Sugerido público': i?.precio_sugerido_publico ?? '' }; })} /></>}
      />
      <Aviso sp={sp} />
      <Panel titulo="Ver la lista en una fecha" className="mb-6 print:hidden">
        <form className="flex flex-wrap items-end gap-3">
          <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={sp.fecha ?? ''} max={hoy()} required className="input" /></Campo>
          <Enviar variante="secundario">Ver</Enviar>
          {sp.fecha && <Link href={`/listas/${id}`} className="link pb-2 text-sm">Volver a hoy</Link>}
        </form>
        {historica && (
          <div className="mt-4">
            <p className="mb-2 text-sm text-muted-foreground">Así estaba la lista al cierre del <b>{fecha(sp.fecha!)}</b>, comparada con hoy.</p>
            <TablaApilada>
              <thead><tr><th>Producto</th><th className="num">Distribuidor el {fecha(sp.fecha!)}</th><th className="num">Hoy</th><th className="num">Var.</th><th className="num">Mayorista el {fecha(sp.fecha!)}</th><th className="num">Hoy</th><th className="num">Público el {fecha(sp.fecha!)}</th><th className="num">Hoy</th></tr></thead>
              <tbody>
                {(productos ?? []).filter((p) => historica.some((h) => h.producto_id === p.id) || precio(p.id)).map((p) => {
                  const h = historica.find((x) => x.producto_id === p.id);
                  const a = precio(p.id);
                  return (
                    <tr key={p.id}>
                      <td>{p.nombre}</td>
                      <td className="num">{h ? pesos(h.precio_distribuidor) : <span className="text-muted-foreground">No estaba</span>}</td>
                      <td className="num">{a ? pesos(a.precio_distribuidor) : <span className="text-muted-foreground">Ya no está</span>}</td>
                      <td className="num">{h && a ? variacion(h.precio_distribuidor, a.precio_distribuidor) : '—'}</td>
                      <td className="num">{h ? pesos(h.precio_sugerido_mayorista) : '—'}</td>
                      <td className="num">{a ? pesos(a.precio_sugerido_mayorista) : '—'}</td>
                      <td className="num">{h ? pesos(h.precio_sugerido_publico) : '—'}</td>
                      <td className="num">{a ? pesos(a.precio_sugerido_publico) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </TablaApilada>
            {!historica.length && <Vacio>La lista no tenía precios en esa fecha.</Vacio>}
          </div>
        )}
      </Panel>

      <Panel titulo="Aumento general" className="mb-6 print:hidden">
        <form action={aumentarLista} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="lista_id" value={id} />
          <Campo etiqueta="Aumento %"><input name="pct" type="number" step="0.1" required className="input w-28" placeholder="6.5" /></Campo>
          <Campo etiqueta="Redondear a múltiplos de $"><input name="redondeo" type="number" defaultValue={10} min={1} className="input w-28" /></Campo>
          <Enviar variante="secundario" confirmar="¿Aplicar el aumento a todos los precios de esta lista?">Aplicar a toda la lista</Enviar>
          <span className="pb-2 text-xs text-muted-foreground">Queda registrado en el historial. Usá un % negativo para bajar.</span>
        </form>
      </Panel>

      <form action={guardarPrecios}>
        <input type="hidden" name="lista_id" value={id} />
        <input type="hidden" name="productos" value={productos?.map((p) => p.id).join(',')} />
        <Panel titulo="Precios (por unidad)" accion={<Enviar>Guardar precios</Enviar>}>
          <p className="mb-3 text-sm text-muted-foreground">Todos los precios se cargan <strong>por unidad</strong> (botella), netos de impuestos. El precio de la caja es el de la unidad × las unidades por caja del producto.</p>
          <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
            <Campo etiqueta="Nombre"><input name="nombre" defaultValue={l.nombre} className="input w-64" /></Campo>
            <Campo etiqueta="Vigente desde"><input type="date" name="vigente_desde" defaultValue={l.vigente_desde} className="input" /></Campo>
            <Campo etiqueta="Notas"><input name="notas" defaultValue={l.notas ?? ''} className="input w-64" /></Campo>
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="es_base" defaultChecked={l.es_base} /> Lista base</label>
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="activa" defaultChecked={l.activa} /> Activa</label>
          </div>
          <TablaApilada>
            <thead><tr><th>Producto</th><th className="num">Costo<br /><span className="font-normal">por unidad</span></th><th className="num">Precio distribuidor<br /><span className="font-normal">por unidad</span></th><th className="num">Caja<br /><span className="font-normal">guardado</span></th><th className="num">Margen</th><th className="num">Sugerido mayorista<br /><span className="font-normal">por unidad</span></th><th className="num">Sugerido público<br /><span className="font-normal">por unidad</span></th></tr></thead>
            <tbody>
              {productos?.map((p) => {
                const i = precio(p.id);
                const costo = costoDe(p.id);
                const margen = i && costo ? Math.round((1 - costo / i.precio_distribuidor) * 100) : null;
                return (
                  <tr key={p.id}>
                    <td>{p.nombre}<div className="font-mono text-xs text-muted-foreground">{p.sku}</div></td>
                    <td className="num text-muted-foreground">{pesos(costo)}</td>
                    <td className="num"><input name={`d_${p.id}`} type="number" step="any" min={0} defaultValue={i?.precio_distribuidor ?? ''} className="input w-32 text-right" /></td>
                    <td className="num text-muted-foreground">{i ? <>{pesos(i.precio_distribuidor * p.unidades_por_caja)}<div className="text-xs text-muted-foreground">{p.unidades_por_caja} u.</div></> : '—'}</td>
                    <td className={`num ${margen !== null && margen < 20 ? 'text-destructive' : 'text-muted-foreground'}`}>{margen === null ? '—' : `${margen}%`}</td>
                    <td className="num"><input name={`m_${p.id}`} type="number" step="any" min={0} defaultValue={i?.precio_sugerido_mayorista ?? ''} className="input w-32 text-right" /></td>
                    <td className="num"><input name={`p_${p.id}`} type="number" step="any" min={0} defaultValue={i?.precio_sugerido_publico ?? ''} className="input w-32 text-right" /></td>
                  </tr>
                );
              })}
            </tbody>
          </TablaApilada>
        </Panel>
      </form>

      <AvisarCambios accion={avisarCambiosLista} listaId={id} cambios={(cambios ?? []) as CambioLista[]} avisadoHasta={l.avisado_hasta ?? null}
        destinatarios={nDist === 1 ? 'los usuarios del distribuidor que tiene esta lista' : `los usuarios de los ${nDist ?? 0} distribuidores que tienen esta lista`} />

      <Panel titulo="Historial de cambios" className="mt-6 print:hidden">
        {historial?.length ? (
          <TablaApilada>
            <thead><tr><th>Fecha</th><th>Producto</th><th>Qué pasó</th><th className="num">Distribuidor</th><th className="num">Var.</th><th className="num">Sugerido mayorista</th><th className="num">Sugerido público</th><th>Quién</th></tr></thead>
            <tbody>
              {historial.map((h) => (
                <tr key={h.id}>
                  <td>{fecha(h.fecha)}</td>
                  <td>{h.productos?.nombre}</td>
                  <td>{h.accion === 'alta' ? <Insignia tono="ok">Alta</Insignia> : h.accion === 'baja' ? <Insignia tono="neutro">Baja</Insignia> : 'Cambio'}</td>
                  <td className="num">{h.accion === 'baja' ? pesos(h.precio_anterior) : par(h.precio_anterior, h.precio_nuevo)}</td>
                  <td className="num">{h.accion === 'cambio' ? variacion(h.precio_anterior, h.precio_nuevo) : '—'}</td>
                  <td className="num">{h.accion === 'baja' ? pesos(h.mayorista_anterior) : par(h.mayorista_anterior, h.mayorista_nuevo)}</td>
                  <td className="num">{h.accion === 'baja' ? pesos(h.publico_anterior) : par(h.publico_anterior, h.publico_nuevo)}</td>
                  <td className="text-xs text-muted-foreground">{autor(h.cambiado_por)}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        ) : <Vacio>Sin cambios registrados.</Vacio>}
        <p className="mt-2 text-xs text-muted-foreground">Últimos 60 cambios. Los anteriores a la versión 1.25 solo guardaban el precio al distribuidor.</p>
        <Paginador total={nHist ?? 0} pagina={numeroPagina(sp.hist_pagina)} porPagina={POR_PAGINA} href={(n) => armarUrl(`/listas/${id}`, { fecha: sp.fecha })({ hist_pagina: n > 1 ? String(n) : undefined })} />
      </Panel>
    </>
  );
}
