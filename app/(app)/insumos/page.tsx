import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionInterna } from '@/lib/auth';
import { UNIDADES, cant, fecha, hoy, pesos } from '@/lib/format';
import { categoriasInsumo, nombreCategoria, type CategoriaInsumo } from '@/lib/categorias-insumo';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { aplicarCostoReceta, guardarCategoriaInsumo, guardarInsumo, guardarReceta, quitarReceta } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

/* eslint-disable @typescript-eslint/no-explicit-any */
function FormInsumo({ i, marcas, cats, ambito }: { i?: any; marcas: string[]; cats: CategoriaInsumo[]; ambito?: string }) {
  const otro = (ambito === 'bodega' ? cats.find((c) => c.ambito === 'bodega' && c.activa) : cats.find((c) => c.clave === 'otro'))?.id;
  return (
    <form action={guardarInsumo} className="grid gap-2 sm:grid-cols-4 lg:grid-cols-8">
      {i && <input type="hidden" name="id" value={i.insumo_id} />}
      {ambito && <input type="hidden" name="ambito" value={ambito} />}
      {i && <input type="hidden" name="costo_anterior" value={i.costo ?? ''} />}
      <Campo etiqueta="Código *"><input name="codigo" required defaultValue={i?.codigo} className="input w-full" /></Campo>
      <Campo etiqueta="Nombre *" className="sm:col-span-2"><input name="nombre" required defaultValue={i?.nombre} className="input w-full" placeholder="Etiqueta Traje Negro Malbec" /></Campo>
      <Campo etiqueta="Categoría" ayuda={i ? undefined : 'Nuevas en la pestaña Categorías'}>
        <select name="categoria_id" defaultValue={i?.categoria_id ?? otro ?? ''} className="input w-full">
          {cats.filter((c) => c.activa || c.id === i?.categoria_id).map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.ambito === 'bodega' ? ' (bodega)' : ''}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Marca"><input name="marca" defaultValue={i?.marca ?? ''} className="input w-full" list="marcas-ins" placeholder="Genérico" /></Campo>
      <Campo etiqueta="Unidad">
        <select name="unidad" defaultValue={i?.unidad ?? 'u'} className="input w-full">{UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}</select>
      </Campo>
      <Campo etiqueta="Stock mínimo"><input name="stock_minimo" type="number" step="any" min={0} defaultValue={i?.stock_minimo ?? 0} className="input w-full" /></Campo>
      <Campo etiqueta="Costo por unidad" ayuda={i ? 'Si lo cambiás queda en el historial' : undefined}><input name="costo" type="number" step="any" min={0} defaultValue={i?.costo ?? ''} className="input w-full" /></Campo>
      {i && <Campo etiqueta="Costo vigente desde"><input name="costo_desde" type="date" defaultValue={hoy()} className="input w-full" /></Campo>}
      <div className="flex items-end gap-3">
        {i && <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="activo" defaultChecked={i.activo} /> Activo</label>}
        <Enviar variante={i ? 'secundario' : 'primario'}>{i ? 'Guardar' : 'Agregar'}</Enviar>
      </div>
      <datalist id="marcas-ins">{marcas.map((m) => <option key={m} value={m} />)}</datalist>
    </form>
  );
}

export default async function Insumos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tab?: string; p?: string; editar?: string; cat?: string; ambito?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const recetasTab = sp.tab === 'recetas';
  const catsTab = sp.tab === 'categorias';
  const cats = await categoriasInsumo(supabase);
  const ordenCat = (id: string | null) => cats.findIndex((c) => c.id === id);
  const [{ data: insumos }, { data: productos }, { data: recetas }, { data: costos }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_stock_insumos').select('*').order('nombre').order('insumo_id')).then((data) => ({ data })),
    supabase.from('productos').select('id,sku,nombre,marca').eq('activo', true).order('marca').order('nombre'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_costo_recetas').select('*').order('insumo').order('producto_id').order('insumo_id')).then((data) => ({ data })),
    supabase.from('v_costos').select('producto_id,costo'),
  ]);
  const { data: marcasProd } = await supabase.from('productos').select('marca');
  const { data: cambiosCosto } = sp.editar
    ? await supabase.from('cambios_costos_insumos').select('*').eq('insumo_id', sp.editar).order('fecha', { ascending: false }).limit(20)
    : { data: [] };
  const marcas = [...new Set([...(marcasProd ?? []).map((m) => m.marca), ...(insumos ?? []).map((i) => i.marca).filter(Boolean)])] as string[];
  (insumos ?? []).sort((a, b) => ordenCat(a.categoria_id) - ordenCat(b.categoria_id) || a.nombre.localeCompare(b.nombre, 'es'));
  (recetas ?? []).sort((a, b) => ordenCat(a.categoria_id) - ordenCat(b.categoria_id) || a.insumo.localeCompare(b.insumo, 'es'));
  const ambito = sp.ambito === 'bodega' || sp.ambito === 'todos' ? sp.ambito : 'red';
  const ambitoDe = (id: string | null) => cats.find((c) => c.id === id)?.ambito ?? 'red';
  const lista = (insumos ?? []).filter((i) => (sp.cat ? i.categoria_id === sp.cat : ambito === 'todos' || ambitoDe(i.categoria_id) === ambito));
  const qa = `ambito=${ambito}&`;
  const usados = (id: string) => (insumos ?? []).filter((i) => i.categoria_id === id).length;
  const bajos = (insumos ?? []).filter((i) => i.activo && i.bajo_minimo);
  const costoReceta = (p: string) => (recetas ?? []).filter((r) => r.producto_id === p).reduce((s, r) => s + Number(r.subtotal ?? 0), 0);
  const sel = productos?.find((p) => p.id === sp.p);
  const lineas = (recetas ?? []).filter((r) => r.producto_id === sp.p);
  const costoActual = costos?.find((c) => c.producto_id === sp.p)?.costo;
  const sinCosto = lineas.some((r) => r.costo_unitario == null);

  return (
    <>
      <Encabezado sobre="Administración · Abastecimiento"
        titulo="Insumos y recetas"
        bajada="Vino, botellas, etiquetas, tapones… con su costo, y lo que lleva cada producto"
        acciones={!recetasTab && !catsTab && <ExportarCSV nombre="insumos" filas={lista.map((i) => ({ Codigo: i.codigo, Nombre: i.nombre, Categoria: nombreCategoria(cats, i.categoria_id), Marca: i.marca ?? '', Unidad: i.unidad, Stock: i.stock, Minimo: i.stock_minimo, Costo: i.costo ?? '', Valor: i.valor ?? '' }))} />}
      />
      <Aviso sp={sp} />
      <div className="mb-6 flex gap-2">
        <Link href="/insumos" className={!recetasTab && !catsTab ? 'btn' : 'btn-sec'}>Insumos</Link>
        <Link href="/insumos?tab=recetas" className={recetasTab ? 'btn' : 'btn-sec'}>Recetas y costo por producto</Link>
        <Link href="/insumos?tab=categorias" className={catsTab ? 'btn' : 'btn-sec'}>Categorías</Link>
      </div>

      {catsTab ? (
        <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
          <Panel titulo="Categorías de insumos">
            <p className="mb-3 text-sm text-muted-foreground">
              Cambiá el nombre o el orden en que aparecen. Una categoría que ya no usás se desactiva (no se borra): deja de ofrecerse al cargar insumos,
              pero los que ya la tienen la conservan.
            </p>
            <TablaApilada>
              <thead><tr><th>Nombre</th><th className="num">Orden</th><th>Ámbito</th><th>Activa</th><th className="num">Insumos</th><th></th></tr></thead>
              <tbody>
                {cats.map((c) => (
                  <tr key={c.id}>
                    <td colSpan={6}>
                      <form action={guardarCategoriaInsumo} className="flex flex-wrap items-center gap-3">
                        <input type="hidden" name="id" value={c.id} />
                        <input name="nombre" required defaultValue={c.nombre} className="input min-w-48 flex-1 py-1" />
                        <input name="orden" type="number" step={1} defaultValue={c.orden} className="input w-20 py-1 text-right" />
                        <select name="ambito" defaultValue={c.ambito} className="input w-32 py-1"><option value="red">Red (secos)</option><option value="bodega">Bodega</option></select>
                        <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="activa" defaultChecked={c.activa} /> Activa</label>
                        <span className="w-16 text-right text-xs text-muted-foreground">{usados(c.id)} insumos</span>
                        <Enviar variante="secundario">Guardar</Enviar>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          </Panel>
          <Panel titulo="Nueva categoría">
            <form action={guardarCategoriaInsumo} className="space-y-3">
              <Campo etiqueta="Nombre *"><input name="nombre" required className="input w-full" placeholder="Estuche" /></Campo>
              <Campo etiqueta="Orden" ayuda="Número más chico aparece primero"><input name="orden" type="number" step={1} defaultValue={100} className="input w-28" /></Campo>
              <Campo etiqueta="Ámbito" ayuda="Bodega = insumos enológicos (se usan en los lotes de vino); Red = insumos secos de las recetas">
                <select name="ambito" defaultValue="red" className="input w-48"><option value="red">Red (secos)</option><option value="bodega">Bodega (enológicos)</option></select>
              </Campo>
              <Enviar>Agregar categoría</Enviar>
            </form>
          </Panel>
        </div>
      ) : !recetasTab ? (
        <>
          {!!bajos.length && (
            <div className="mb-4 rounded-lg border border-warning/40 bg-warning/15 px-4 py-3 text-sm text-warning-foreground">
              <b>Bajo el mínimo:</b> {bajos.map((i) => `${i.nombre} (${cant(i.stock)} ${i.unidad})`).join(' · ')}
            </div>
          )}
          <Panel titulo="Nuevo insumo" className="mb-6"><FormInsumo marcas={marcas} cats={cats} ambito={ambito} /></Panel>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Ámbito:</span>
            <Link href="/insumos?ambito=red" className={ambito === 'red' ? 'btn' : 'btn-sec'}>Red (secos)</Link>
            <Link href="/insumos?ambito=bodega" className={ambito === 'bodega' ? 'btn' : 'btn-sec'}>Bodega (enológicos)</Link>
            <Link href="/insumos?ambito=todos" className={ambito === 'todos' ? 'btn' : 'btn-sec'}>Todos</Link>
          </div>
          <div className="mb-3 flex flex-wrap gap-3 text-xs">
            <Link href={`/insumos?ambito=${ambito}`} className={!sp.cat ? 'font-semibold' : 'link'}>Todas</Link>
            {cats.filter((c) => (c.activa || usados(c.id)) && (ambito === 'todos' || c.ambito === ambito)).map((c) => <Link key={c.id} href={`?${qa}cat=${c.id}`} className={sp.cat === c.id ? 'font-semibold' : 'link'}>{c.nombre}</Link>)}
            <Link href="/insumos?tab=categorias" className="link text-muted-foreground">Editar categorías</Link>
          </div>
          <Panel>
            <TablaApilada>
              <thead><tr><th>Código</th><th>Insumo</th><th>Categoría</th><th>Marca</th><th className="num">Stock total</th><th className="num">Mínimo</th><th className="num">Costo unit.</th><th className="num">Valor stock</th><th></th></tr></thead>
              <tbody>
                {lista.map((i) =>
                  sp.editar === i.insumo_id ? (
                    <tr key={i.insumo_id}>
                      <td colSpan={9}>
                        <FormInsumo i={i} marcas={marcas} cats={cats} ambito={ambito} />
                        <div className="mt-3 rounded bg-muted/50 p-3 text-xs">
                          <div className="mb-1 font-medium uppercase text-muted-foreground">Historial de costos</div>
                          {cambiosCosto?.length ? (
                            <table className="w-full">
                              <thead><tr className="text-left text-muted-foreground"><th className="font-normal">Cargado el</th><th className="font-normal">Vigente desde</th><th className="text-right font-normal">Antes</th><th className="text-right font-normal">Ahora</th><th className="text-right font-normal">Var.</th></tr></thead>
                              <tbody>
                                {cambiosCosto.map((c) => (
                                  <tr key={c.id}>
                                    <td>{fecha(c.fecha)}</td>
                                    <td>{fecha(c.vigente_desde)}{c.accion === 'baja' && ' (borrado)'}</td>
                                    <td className="text-right tabular-nums">{c.costo_anterior == null ? '—' : pesos(c.costo_anterior)}</td>
                                    <td className="text-right tabular-nums">{c.costo_nuevo == null ? '—' : pesos(c.costo_nuevo)}</td>
                                    <td className="text-right tabular-nums">{c.costo_anterior && c.costo_nuevo ? `${((Number(c.costo_nuevo) / Number(c.costo_anterior) - 1) * 100).toFixed(1)}%` : '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          ) : <span className="text-muted-foreground">Sin cambios registrados desde la versión 1.25.</span>}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr key={i.insumo_id}>
                      <td className="font-mono text-xs">{i.codigo}</td>
                      <td>{i.nombre} {!i.activo && <Insignia>Inactivo</Insignia>}</td>
                      <td>{nombreCategoria(cats, i.categoria_id)}</td>
                      <td>{i.marca ?? <span className="text-muted-foreground">Genérico</span>}</td>
                      <td className={`num font-medium ${i.bajo_minimo ? 'text-destructive' : ''}`}>{cant(i.stock)} {i.unidad}</td>
                      <td className="num">{cant(i.stock_minimo)}</td>
                      <td className="num">{i.costo == null ? <span className="text-warning-foreground">Sin cargar</span> : pesos(i.costo)}</td>
                      <td className="num">{pesos(i.valor)}</td>
                      <td><Link href={`?${qa}${sp.cat ? `cat=${sp.cat}&` : ''}editar=${i.insumo_id}`} className="link text-xs">Editar</Link></td>
                    </tr>
                  ),
                )}
              </tbody>
            </TablaApilada>
            {!lista.length && <Vacio>Todavía no cargaste insumos.</Vacio>}
            <p className="mt-2 text-xs text-muted-foreground">El stock por depósito (propio o en cada proveedor) se ve en <Link href="/depositos?clase=insumo" className="link">Depósitos</Link>.</p>
          </Panel>
        </>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel titulo="Costo de receta por producto">
            <TablaApilada>
              <thead><tr><th>Producto</th><th className="num">Insumos</th><th className="num">Costo receta</th><th className="num">Costo cargado</th><th></th></tr></thead>
              <tbody>
                {productos?.map((p) => {
                  const n = (recetas ?? []).filter((r) => r.producto_id === p.id).length;
                  const actual = costos?.find((c) => c.producto_id === p.id)?.costo;
                  return (
                    <tr key={p.id} className={sp.p === p.id ? 'bg-accent' : ''}>
                      <td>{p.nombre}<div className="font-mono text-xs text-muted-foreground">{p.sku} · {p.marca}</div></td>
                      <td className="num">{n || '—'}</td>
                      <td className="num">{n ? pesos(costoReceta(p.id)) : '—'}</td>
                      <td className="num">{pesos(actual)}</td>
                      <td><Link href={`?tab=recetas&p=${p.id}`} className="link text-xs">{n ? 'Ver receta' : 'Cargar receta'}</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </TablaApilada>
          </Panel>

          <Panel titulo={sel ? `Receta · ${sel.nombre}` : 'Receta'}>
            {sel ? (
              <>
                <p className="mb-3 text-sm text-muted-foreground">Cantidad de cada insumo para <b>una unidad</b> (una botella) de producto.</p>
                <TablaApilada>
                  <thead><tr><th>Insumo</th><th className="num">Cantidad</th><th className="num">Costo unit.</th><th className="num">Subtotal</th><th></th></tr></thead>
                  <tbody>
                    {lineas.map((r) => (
                      <tr key={r.insumo_id}>
                        <td>{r.insumo}<div className="text-xs text-muted-foreground">{nombreCategoria(cats, r.categoria_id)} · {r.codigo}</div></td>
                        <td className="num">{cant(r.cantidad)} {r.unidad}</td>
                        <td className="num">{r.costo_unitario == null ? <span className="text-warning-foreground">Sin costo</span> : pesos(r.costo_unitario)}</td>
                        <td className="num">{pesos(r.subtotal)}</td>
                        <td>
                          <form action={quitarReceta}>
                            <input type="hidden" name="producto_id" value={sel.id} />
                            <input type="hidden" name="insumo_id" value={r.insumo_id} />
                            <button className="text-xs text-muted-foreground hover:text-destructive">Quitar</button>
                          </form>
                        </td>
                      </tr>
                    ))}
                    {!!lineas.length && (
                      <tr><td colSpan={3} className="font-medium">Costo de insumos por unidad</td><td className="num font-semibold">{pesos(costoReceta(sel.id))}</td><td></td></tr>
                    )}
                  </tbody>
                </TablaApilada>
                {!lineas.length && <Vacio>Sin insumos en la receta.</Vacio>}

                <form action={guardarReceta} className="mt-4 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="producto_id" value={sel.id} />
                  <Campo etiqueta="Insumo" className="min-w-56 flex-1">
                    <select name="insumo_id" required className="input w-full">
                      <option value="">Elegí…</option>
                      {(insumos ?? []).filter((i) => i.activo).map((i) => <option key={i.insumo_id} value={i.insumo_id}>{i.nombre} ({i.unidad})</option>)}
                    </select>
                  </Campo>
                  <Campo etiqueta="Cantidad por unidad"><input name="cantidad" type="number" step="any" min={0.0001} required className="input w-36" placeholder="0,75" /></Campo>
                  <Enviar variante="secundario">Agregar / actualizar</Enviar>
                </form>

                {!!lineas.length && (
                  <div className="mt-6 rounded-lg bg-muted/50 p-4 text-sm">
                    <div className="mb-2">
                      Costo cargado hoy en <Link href={`/costos?p=${sel.id}`} className="link">Costos y gastos</Link>: <b>{pesos(costoActual)}</b>
                    </div>
                    <form action={aplicarCostoReceta}>
                      <input type="hidden" name="producto_id" value={sel.id} />
                      <Enviar variante="secundario" confirmar="Se reemplazan los componentes 'Receta · …' del costo del producto por los de esta receta. Los demás componentes (fasón, flete…) se conservan. ¿Continuar?">
                        Usar costo de receta en el producto
                      </Enviar>
                    </form>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Agrega un componente por insumo al costo del producto (y queda en su historial), así el margen y el ROI de Estadísticas usan el costo real.
                      Sumá en Costos y gastos lo que no es insumo (fasón, flete, impuestos) y quitá un “Costo total” viejo si ya incluía los insumos.
                      {sinCosto && <b className="text-warning-foreground"> Faltan costos de algunos insumos.</b>}
                    </p>
                  </div>
                )}
              </>
            ) : <Vacio>Elegí un producto para ver o cargar su receta.</Vacio>}
          </Panel>
        </div>
      )}
    </>
  );
}
