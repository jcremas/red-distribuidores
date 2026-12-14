import Link from 'next/link';
import { sesionInterna } from '@/lib/auth';
import { CATEGORIAS_INSUMO, UNIDADES, cant, et, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, PageHeader, Tabla, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { aplicarCostoReceta, guardarInsumo, guardarReceta, quitarReceta } from '../acciones';

/* eslint-disable @typescript-eslint/no-explicit-any */
function FormInsumo({ i, marcas }: { i?: any; marcas: string[] }) {
  return (
    <form action={guardarInsumo} className="grid gap-2 sm:grid-cols-4 lg:grid-cols-8">
      {i && <input type="hidden" name="id" value={i.insumo_id} />}
      {i && <input type="hidden" name="costo_anterior" value={i.costo ?? ''} />}
      <Campo label="Código *"><input name="codigo" required defaultValue={i?.codigo} className="input w-full" /></Campo>
      <Campo label="Nombre *" className="sm:col-span-2"><input name="nombre" required defaultValue={i?.nombre} className="input w-full" placeholder="Etiqueta Traje Negro Malbec" /></Campo>
      <Campo label="Categoría">
        <select name="categoria" defaultValue={i?.categoria ?? 'otro'} className="input w-full">{CATEGORIAS_INSUMO.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
      </Campo>
      <Campo label="Marca"><input name="marca" defaultValue={i?.marca ?? ''} className="input w-full" list="marcas-ins" placeholder="Genérico" /></Campo>
      <Campo label="Unidad">
        <select name="unidad" defaultValue={i?.unidad ?? 'u'} className="input w-full">{UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}</select>
      </Campo>
      <Campo label="Stock mínimo"><input name="stock_minimo" type="number" step="any" min={0} defaultValue={i?.stock_minimo ?? 0} className="input w-full" /></Campo>
      <Campo label="Costo por unidad" ayuda={i ? 'Si lo cambiás queda en el historial' : undefined}><input name="costo" type="number" step="any" min={0} defaultValue={i?.costo ?? ''} className="input w-full" /></Campo>
      {i && <Campo label="Costo vigente desde"><input name="costo_desde" type="date" defaultValue={hoy()} className="input w-full" /></Campo>}
      <div className="flex items-end gap-3">
        {i && <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="activo" defaultChecked={i.activo} /> Activo</label>}
        <Enviar variante={i ? 'secundario' : 'primario'}>{i ? 'Guardar' : 'Agregar'}</Enviar>
      </div>
      <datalist id="marcas-ins">{marcas.map((m) => <option key={m} value={m} />)}</datalist>
    </form>
  );
}

export default async function Insumos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tab?: string; p?: string; editar?: string; cat?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const recetasTab = sp.tab === 'recetas';
  const [{ data: insumos }, { data: productos }, { data: recetas }, { data: costos }] = await Promise.all([
    supabase.from('v_stock_insumos').select('*').order('categoria').order('nombre'),
    supabase.from('productos').select('id,sku,nombre,marca').eq('activo', true).order('marca').order('nombre'),
    supabase.from('v_costo_recetas').select('*').order('categoria').order('insumo'),
    supabase.from('v_costos').select('producto_id,costo'),
  ]);
  const { data: marcasProd } = await supabase.from('productos').select('marca');
  const marcas = [...new Set([...(marcasProd ?? []).map((m) => m.marca), ...(insumos ?? []).map((i) => i.marca).filter(Boolean)])] as string[];
  const lista = (insumos ?? []).filter((i) => !sp.cat || i.categoria === sp.cat);
  const bajos = (insumos ?? []).filter((i) => i.activo && i.bajo_minimo);
  const costoReceta = (p: string) => (recetas ?? []).filter((r) => r.producto_id === p).reduce((s, r) => s + Number(r.subtotal ?? 0), 0);
  const sel = productos?.find((p) => p.id === sp.p);
  const lineas = (recetas ?? []).filter((r) => r.producto_id === sp.p);
  const costoActual = costos?.find((c) => c.producto_id === sp.p)?.costo;
  const sinCosto = lineas.some((r) => r.costo_unitario == null);

  return (
    <>
      <PageHeader
        titulo="Insumos y recetas"
        sub="Vino, botellas, etiquetas, tapones… con su costo, y lo que lleva cada producto"
        acciones={!recetasTab && <ExportarCSV nombre="insumos" filas={lista.map((i) => ({ Codigo: i.codigo, Nombre: i.nombre, Categoria: et(i.categoria), Marca: i.marca ?? '', Unidad: i.unidad, Stock: i.stock, Minimo: i.stock_minimo, Costo: i.costo ?? '', Valor: i.valor ?? '' }))} />}
      />
      <Aviso sp={sp} />
      <div className="mb-6 flex gap-2">
        <Link href="/insumos" className={!recetasTab ? 'btn' : 'btn-sec'}>Insumos</Link>
        <Link href="/insumos?tab=recetas" className={recetasTab ? 'btn' : 'btn-sec'}>Recetas y costo por producto</Link>
      </div>

      {!recetasTab ? (
        <>
          {!!bajos.length && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <b>Bajo el mínimo:</b> {bajos.map((i) => `${i.nombre} (${cant(i.stock)} ${i.unidad})`).join(' · ')}
            </div>
          )}
          <Card titulo="Nuevo insumo" className="mb-6"><FormInsumo marcas={marcas} /></Card>
          <div className="mb-3 flex flex-wrap gap-3 text-xs">
            <Link href="/insumos" className={!sp.cat ? 'font-semibold' : 'link'}>Todas</Link>
            {CATEGORIAS_INSUMO.map((c) => <Link key={c} href={`?cat=${c}`} className={sp.cat === c ? 'font-semibold' : 'link'}>{et(c)}</Link>)}
          </div>
          <Card>
            <Tabla>
              <thead><tr><th>Código</th><th>Insumo</th><th>Categoría</th><th>Marca</th><th className="num">Stock total</th><th className="num">Mínimo</th><th className="num">Costo unit.</th><th className="num">Valor stock</th><th></th></tr></thead>
              <tbody>
                {lista.map((i) =>
                  sp.editar === i.insumo_id ? (
                    <tr key={i.insumo_id}><td colSpan={9}><FormInsumo i={i} marcas={marcas} /></td></tr>
                  ) : (
                    <tr key={i.insumo_id}>
                      <td className="font-mono text-xs">{i.codigo}</td>
                      <td>{i.nombre} {!i.activo && <Badge>Inactivo</Badge>}</td>
                      <td>{et(i.categoria)}</td>
                      <td>{i.marca ?? <span className="text-neutral-400">Genérico</span>}</td>
                      <td className={`num font-medium ${i.bajo_minimo ? 'text-red-700' : ''}`}>{cant(i.stock)} {i.unidad}</td>
                      <td className="num">{cant(i.stock_minimo)}</td>
                      <td className="num">{i.costo == null ? <span className="text-amber-700">Sin cargar</span> : pesos(i.costo)}</td>
                      <td className="num">{pesos(i.valor)}</td>
                      <td><Link href={`?${sp.cat ? `cat=${sp.cat}&` : ''}editar=${i.insumo_id}`} className="link text-xs">Editar</Link></td>
                    </tr>
                  ),
                )}
              </tbody>
            </Tabla>
            {!lista.length && <Vacio>Todavía no cargaste insumos.</Vacio>}
            <p className="mt-2 text-xs text-neutral-500">El stock por depósito (propio o en cada proveedor) se ve en <Link href="/depositos?clase=insumo" className="link">Depósitos</Link>.</p>
          </Card>
        </>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card titulo="Costo de receta por producto">
            <Tabla>
              <thead><tr><th>Producto</th><th className="num">Insumos</th><th className="num">Costo receta</th><th className="num">Costo cargado</th><th></th></tr></thead>
              <tbody>
                {productos?.map((p) => {
                  const n = (recetas ?? []).filter((r) => r.producto_id === p.id).length;
                  const actual = costos?.find((c) => c.producto_id === p.id)?.costo;
                  return (
                    <tr key={p.id} className={sp.p === p.id ? 'bg-vino-claro' : ''}>
                      <td>{p.nombre}<div className="font-mono text-xs text-neutral-400">{p.sku} · {p.marca}</div></td>
                      <td className="num">{n || '—'}</td>
                      <td className="num">{n ? pesos(costoReceta(p.id)) : '—'}</td>
                      <td className="num">{pesos(actual)}</td>
                      <td><Link href={`?tab=recetas&p=${p.id}`} className="link text-xs">{n ? 'Ver receta' : 'Cargar receta'}</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabla>
          </Card>

          <Card titulo={sel ? `Receta · ${sel.nombre}` : 'Receta'}>
            {sel ? (
              <>
                <p className="mb-3 text-sm text-neutral-600">Cantidad de cada insumo para <b>una unidad</b> (una botella) de producto.</p>
                <Tabla>
                  <thead><tr><th>Insumo</th><th className="num">Cantidad</th><th className="num">Costo unit.</th><th className="num">Subtotal</th><th></th></tr></thead>
                  <tbody>
                    {lineas.map((r) => (
                      <tr key={r.insumo_id}>
                        <td>{r.insumo}<div className="text-xs text-neutral-400">{et(r.categoria)} · {r.codigo}</div></td>
                        <td className="num">{cant(r.cantidad)} {r.unidad}</td>
                        <td className="num">{r.costo_unitario == null ? <span className="text-amber-700">Sin costo</span> : pesos(r.costo_unitario)}</td>
                        <td className="num">{pesos(r.subtotal)}</td>
                        <td>
                          <form action={quitarReceta}>
                            <input type="hidden" name="producto_id" value={sel.id} />
                            <input type="hidden" name="insumo_id" value={r.insumo_id} />
                            <button className="text-xs text-neutral-400 hover:text-red-600">Quitar</button>
                          </form>
                        </td>
                      </tr>
                    ))}
                    {!!lineas.length && (
                      <tr><td colSpan={3} className="font-medium">Costo de insumos por unidad</td><td className="num font-semibold">{pesos(costoReceta(sel.id))}</td><td></td></tr>
                    )}
                  </tbody>
                </Tabla>
                {!lineas.length && <Vacio>Sin insumos en la receta.</Vacio>}

                <form action={guardarReceta} className="mt-4 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="producto_id" value={sel.id} />
                  <Campo label="Insumo" className="min-w-56 flex-1">
                    <select name="insumo_id" required className="input w-full">
                      <option value="">Elegí…</option>
                      {(insumos ?? []).filter((i) => i.activo).map((i) => <option key={i.insumo_id} value={i.insumo_id}>{i.nombre} ({i.unidad})</option>)}
                    </select>
                  </Campo>
                  <Campo label="Cantidad por unidad"><input name="cantidad" type="number" step="any" min={0.0001} required className="input w-36" placeholder="0,75" /></Campo>
                  <Enviar variante="secundario">Agregar / actualizar</Enviar>
                </form>

                {!!lineas.length && (
                  <div className="mt-6 rounded-lg bg-neutral-50 p-4 text-sm">
                    <div className="mb-2">
                      Costo cargado hoy en <Link href={`/costos?p=${sel.id}`} className="link">Costos y gastos</Link>: <b>{pesos(costoActual)}</b>
                    </div>
                    <form action={aplicarCostoReceta}>
                      <input type="hidden" name="producto_id" value={sel.id} />
                      <Enviar variante="secundario" confirmar="Se reemplazan los componentes 'Receta · …' del costo del producto por los de esta receta. Los demás componentes (fasón, flete…) se conservan. ¿Continuar?">
                        Usar costo de receta en el producto
                      </Enviar>
                    </form>
                    <p className="mt-2 text-xs text-neutral-500">
                      Agrega un componente por insumo al costo del producto (y queda en su historial), así el margen y el ROI de Estadísticas usan el costo real.
                      Sumá en Costos y gastos lo que no es insumo (fasón, flete, impuestos) y quitá un “Costo total” viejo si ya incluía los insumos.
                      {sinCosto && <b className="text-amber-700"> Faltan costos de algunos insumos.</b>}
                    </p>
                  </div>
                )}
              </>
            ) : <Vacio>Elegí un producto para ver o cargar su receta.</Vacio>}
          </Card>
        </div>
      )}
    </>
  );
}
