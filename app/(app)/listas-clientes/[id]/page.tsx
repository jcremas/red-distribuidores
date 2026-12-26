import Link from 'next/link';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { notFound } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV, Imprimir } from '@/components/client';
import { AvisarCambios, type CambioLista } from '@/components/avisar-cambios';
import { aplicarModeloLista, asignarListaCliente, aumentarListaCliente, avisarCambiosListaCliente, guardarListaCliente } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

const ACCION: Record<string, string> = { alta: 'Alta', cambio: 'Cambio', baja: 'Baja' };
const variacion = (a: number | null, b: number | null) => (a && b ? `${((b / a - 1) * 100).toFixed(1)}%` : '—');

export default async function ListaCliente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; fecha?: string; hist_pagina?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  // RLS: el distribuidor solo encuentra sus listas; los internos, todas
  const { data: l } = await supabase.from('listas_cliente').select('*, distribuidores(razon_social, lista_precio_id)').eq('id', id).maybeSingle();
  if (!l) notFound();
  const listaDist = l.distribuidores?.lista_precio_id as string | null;
  const [{ data: productos }, { data: items }, { data: base }, { data: historial, count: nHist }, { data: clientes }, { data: aFecha }] = await Promise.all([
    supabase.from('productos').select('id,sku,nombre,marca,unidades_por_caja').eq('activo', true).order('marca').order('nombre'),
    supabase.from('lista_cliente_items').select('*').eq('lista_id', id),
    listaDist ? supabase.from('lista_precio_items').select('producto_id,precio_distribuidor,precio_sugerido_mayorista,precio_sugerido_publico').eq('lista_id', listaDist) : Promise.resolve({ data: [] }),
    supabase.from('historial_lista_cliente_items').select('*, productos(nombre)', { count: 'exact' }).eq('lista_id', id).order('fecha', { ascending: false }).order('id').range(...rangoPagina(numeroPagina(sp.hist_pagina))),
    supabase.from('clientes').select('id,razon_social,lista_cliente_id,activo').eq('distribuidor_id', l.distribuidor_id).order('razon_social'),
    sp.fecha ? supabase.rpc('precios_lista_cliente_a_fecha', { p_lista: id, p_fecha: sp.fecha }) : Promise.resolve({ data: null }),
  ]);
  const [{ data: cambios }, { data: modelos }] = await Promise.all([
    supabase.rpc('cambios_sin_avisar_lista_cliente', { p_lista: id }),
    supabase.from('modelos_lista_cliente').select('id,nombre,base,pct,redondeo,activo').eq('activo', true).order('nombre'),
  ]);
  const modeloActual = (modelos ?? []).find((m) => m.id === l.modelo_id);
  const { data: autores } = interno ? await supabase.from('perfiles').select('id,nombre') : { data: [] };
  const autor = (u: string | null) => (autores ?? []).find((a) => a.id === u)?.nombre ?? '';
  const item = (p: string) => (items ?? []).find((i) => i.producto_id === p);
  const ref = (p: string) => (base ?? []).find((i) => i.producto_id === p);
  // Se ofrecen los productos de la lista del distribuidor (lo que puede vender) y los que ya están en esta lista
  const P = (productos ?? []).filter((p) => ref(p.id) || item(p.id));
  const asignados = (clientes ?? []).filter((c) => c.lista_cliente_id === id);
  const sinEsta = (clientes ?? []).filter((c) => c.activo && c.lista_cliente_id !== id);
  type AF = { producto_id: string; precio: number; precio_publico: number | null };
  const historica = (aFecha ?? null) as AF[] | null;

  return (
    <>
      <Encabezado sobre={interno ? 'Administración · Configuración' : 'Comercial'}
        titulo={l.nombre}
        bajada={`Lista para clientes de ${l.distribuidores?.razon_social ?? '—'} · precios por unidad, netos`}
        acciones={
          <>
            <Link href="/listas-clientes" className="btn-sec print:hidden">Volver</Link>
            <Imprimir />
            <ExportarCSV nombre={l.nombre} filas={P.filter((p) => item(p.id)).map((p) => ({ SKU: p.sku, Producto: p.nombre, Marca: p.marca, 'Precio por unidad': item(p.id)!.precio, 'Precio por caja': Number(item(p.id)!.precio) * p.unidades_por_caja, 'Público sugerido': item(p.id)!.precio_publico ?? '' }))} />
          </>
        }
      />
      <Aviso sp={sp} />

      <Panel titulo="Ver la lista en una fecha" className="mb-6 print:hidden">
        <form className="flex flex-wrap items-end gap-3">
          <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={sp.fecha ?? ''} max={hoy()} required className="input" /></Campo>
          <Enviar variante="secundario">Ver</Enviar>
          {sp.fecha && <Link href={`/listas-clientes/${id}`} className="link pb-2 text-sm">Volver a hoy</Link>}
        </form>
        {historica && (
          <div className="mt-4">
            <p className="mb-2 text-sm text-muted-foreground">Así estaba la lista al cierre del <b>{fecha(sp.fecha!)}</b>, comparada con hoy.</p>
            <TablaApilada>
              <thead><tr><th>Producto</th><th className="num">Precio el {fecha(sp.fecha!)}</th><th className="num">Precio hoy</th><th className="num">Variación</th></tr></thead>
              <tbody>
                {(productos ?? []).filter((p) => historica.some((h) => h.producto_id === p.id) || item(p.id)).map((p) => {
                  const h = historica.find((x) => x.producto_id === p.id);
                  const actual = item(p.id);
                  return (
                    <tr key={p.id}>
                      <td>{p.nombre}</td>
                      <td className="num">{h ? pesos(h.precio) : <span className="text-muted-foreground">No estaba</span>}</td>
                      <td className="num">{actual ? pesos(actual.precio) : <span className="text-muted-foreground">Ya no está</span>}</td>
                      <td className="num">{h && actual ? variacion(Number(h.precio), Number(actual.precio)) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </TablaApilada>
            {!historica.length && <Vacio>La lista no tenía precios en esa fecha.</Vacio>}
          </div>
        )}
      </Panel>

      {!!modelos?.length && (
        <Panel titulo="Aplicar un modelo de la bodega" className="mb-6 print:hidden">
          <form action={aplicarModeloLista} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="lista_id" value={id} />
            <Campo etiqueta="Modelo">
              <select name="modelo_id" required defaultValue={l.modelo_id ?? ''} className="input w-80">
                <option value="">— Elegí —</option>
                {modelos.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre} ({m.base === 'publico' ? 'sugerido público' : 'sugerido mayorista'} {Number(m.pct) >= 0 ? '+' : ''}{Number(m.pct)}%, redondeo ${Number(m.redondeo)})
                  </option>
                ))}
              </select>
            </Campo>
            <Enviar variante="secundario" confirmar="¿Recalcular los precios de esta lista con el modelo? Los cambios quedan en el historial.">Aplicar modelo</Enviar>
            <span className="pb-2 text-xs text-muted-foreground">
              {modeloActual ? `Basada en el modelo ${modeloActual.nombre}. ` : ''}Recalcula desde la lista de la bodega del distribuidor; usalo cuando la bodega cambie sus precios.
            </span>
          </form>
        </Panel>
      )}

      <Panel titulo="Aumento general" className="mb-6 print:hidden">
        <form action={aumentarListaCliente} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="lista_id" value={id} />
          <Campo etiqueta="Aumento %"><input name="pct" type="number" step="0.1" required className="input w-28" placeholder="6.5" /></Campo>
          <Campo etiqueta="Redondear a múltiplos de $"><input name="redondeo" type="number" defaultValue={10} min={1} className="input w-28" /></Campo>
          <Enviar variante="secundario" confirmar="¿Aplicar el aumento a todos los precios de esta lista?">Aplicar a toda la lista</Enviar>
          <span className="pb-2 text-xs text-muted-foreground">Queda en el historial. Usá un % negativo para bajar.</span>
        </form>
      </Panel>

      <form action={guardarListaCliente}>
        <input type="hidden" name="lista_id" value={id} />
        <input type="hidden" name="productos" value={P.map((p) => p.id).join(',')} />
        <Panel titulo="Precios (por unidad)" accion={<Enviar>Guardar</Enviar>}>
          <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
            <Campo etiqueta="Nombre"><input name="nombre" defaultValue={l.nombre} className="input w-56" /></Campo>
            <Campo etiqueta="Notas"><input name="notas" defaultValue={l.notas ?? ''} className="input w-72" /></Campo>
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="activa" defaultChecked={l.activa} /> Activa</label>
          </div>
          <p className="mb-3 text-sm text-muted-foreground">
            Dejá el precio vacío para sacar un producto de la lista. El margen es sobre el precio al que el distribuidor le compra a la bodega.
          </p>
          <TablaApilada>
            <thead><tr><th>Producto</th><th className="num">Costo distribuidor</th><th className="num">Sugerido mayorista</th><th className="num">Precio de esta lista</th><th className="num">Margen</th><th className="num">Público sugerido</th></tr></thead>
            <tbody>
              {P.map((p) => {
                const i = item(p.id);
                const r = ref(p.id);
                const margen = i && r?.precio_distribuidor ? Math.round((1 - Number(r.precio_distribuidor) / Number(i.precio)) * 100) : null;
                return (
                  <tr key={p.id}>
                    <td>{p.nombre}<div className="font-mono text-xs text-muted-foreground">{p.sku}</div></td>
                    <td className="num text-muted-foreground">{pesos(r?.precio_distribuidor)}</td>
                    <td className="num text-muted-foreground">{pesos(r?.precio_sugerido_mayorista)}</td>
                    <td className="num"><input name={`c_${p.id}`} type="number" step="any" min={0} defaultValue={i?.precio ?? ''} className="input w-32 text-right" /></td>
                    <td className={`num ${margen !== null && margen < 10 ? 'text-destructive' : 'text-muted-foreground'}`}>{margen === null ? '—' : `${margen}%`}</td>
                    <td className="num"><input name={`p_${p.id}`} type="number" step="any" min={0} defaultValue={i?.precio_publico ?? ''} placeholder={r?.precio_sugerido_publico ? String(r.precio_sugerido_publico) : ''} className="input w-32 text-right" /></td>
                  </tr>
                );
              })}
            </tbody>
          </TablaApilada>
          {!P.length && <Vacio>El distribuidor todavía no tiene una lista de la bodega asignada.</Vacio>}
        </Panel>
      </form>

      <Panel titulo={`Clientes con esta lista (${asignados.length})`} className="mt-6 print:hidden">
        {asignados.length ? (
          <ul className="mb-4 flex flex-wrap gap-2 text-sm">
            {asignados.map((c) => <li key={c.id}><Link href={`/clientes/${c.id}`} className="link">{c.razon_social}</Link></li>)}
          </ul>
        ) : <p className="mb-4 text-sm text-muted-foreground">Ningún cliente tiene esta lista todavía.</p>}
        {sinEsta.length ? (
          <form action={asignarListaCliente}>
            <input type="hidden" name="lista_id" value={id} />
            <p className="mb-2 text-sm font-medium text-foreground/80">Asignar a otros clientes (tildá todos los que quieras)</p>
            <div className="mb-3 grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {sinEsta.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <input type="checkbox" name="cliente_id" value={c.id} />
                  <span>{c.razon_social}{c.lista_cliente_id && <span className="text-xs text-muted-foreground"> (tiene otra lista)</span>}</span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Enviar variante="secundario">Asignar a los tildados</Enviar>
              <span className="text-xs text-muted-foreground">El cambio de lista queda en el historial de cada cliente y les llega el aviso por email.</span>
            </div>
          </form>
        ) : <p className="text-sm text-muted-foreground">Todos los clientes activos del distribuidor ya tienen esta lista.</p>}
      </Panel>

      <AvisarCambios accion={avisarCambiosListaCliente} listaId={id} cambios={(cambios ?? []) as CambioLista[]} avisadoHasta={l.avisado_hasta ?? null}
        destinatarios={`los usuarios de ${asignados.filter((c) => c.activo).length === 1 ? 'el cliente' : `los ${asignados.filter((c) => c.activo).length} clientes`} con esta lista (sin el nombre de la lista ni tu costo)`} />

      <Panel titulo="Historial de cambios" className="mt-6 print:hidden">
        {historial?.length ? (
          <TablaApilada>
            <thead><tr><th>Fecha</th><th>Producto</th><th>Qué pasó</th><th className="num">Antes</th><th className="num">Ahora</th><th className="num">Variación</th>{interno && <th>Quién</th>}</tr></thead>
            <tbody>
              {historial.map((h) => (
                <tr key={h.id}>
                  <td>{fecha(h.fecha)}</td>
                  <td>{h.productos?.nombre}</td>
                  <td>{h.accion === 'baja' ? <Insignia tono="neutro">Baja</Insignia> : h.accion === 'alta' ? <Insignia tono="ok">Alta</Insignia> : ACCION[h.accion]}</td>
                  <td className="num">{pesos(h.precio_anterior)}</td>
                  <td className="num">{pesos(h.precio_nuevo)}</td>
                  <td className="num">{h.accion === 'cambio' ? variacion(Number(h.precio_anterior), Number(h.precio_nuevo)) : '—'}</td>
                  {interno && <td className="text-xs text-muted-foreground">{autor(h.cambiado_por)}</td>}
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        ) : <Vacio>Sin cambios registrados.</Vacio>}
        <p className="mt-2 text-xs text-muted-foreground">Se muestran los últimos 60. Para ver la lista completa de un día, usá “Ver la lista en una fecha”.</p>
        <Paginador total={nHist ?? 0} pagina={numeroPagina(sp.hist_pagina)} porPagina={POR_PAGINA} href={(n) => armarUrl(`/listas-clientes/${id}`, { fecha: sp.fecha })({ hist_pagina: n > 1 ? String(n) : undefined })} />
      </Panel>
    </>
  );
}
