import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionInterna } from '@/lib/auth';
import { cant, et, fecha, hoy } from '@/lib/format';
import { Aviso, Badge, Campo, Card, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Enviar, ExportarCSV, ItemsDeposito, type OpcionDeposito } from '@/components/client';
import { categoriasInsumo, nombreCategoria } from '@/lib/categorias-insumo';
import { guardarDeposito, moverDeposito, trasladarDeposito } from '../acciones';

export default async function Depositos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; clase?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const cats = await categoriasInsumo(supabase);
  const [{ data: deps }, { data: productos }, { data: insumos }, { data: proveedores }] = await Promise.all([
    supabase.from('depositos').select('*, proveedores(razon_social)').order('tipo').order('nombre'),
    supabase.from('productos').select('id,sku,nombre').eq('activo', true).order('nombre'),
    supabase.from('insumos').select('id,codigo,nombre,unidad').eq('activo', true).order('nombre'),
    supabase.from('proveedores').select('id,razon_social').eq('activo', true).order('razon_social'),
  ]);
  const d = deps?.find((x) => x.id === sp.d) ?? null;

  // Todo el stock en tandas: con más de 1000 renglones la lista y el CSV quedarían cortados.
  const [stock, { data: movs }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => {
      const q = supabase.from('v_stock_depositos').select('*');
      return (d ? q.eq('deposito_id', d.id) : q.order('deposito'))
        .order('clase', { ascending: false }).order('nombre').order('deposito_id').order('producto_id').order('insumo_id');
    }),
    d
      ? supabase.from('movimientos_deposito').select('*, productos(nombre), insumos(nombre,unidad), proveedores(razon_social)').eq('deposito_id', d.id).order('created_at', { ascending: false }).limit(50)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const filtrado = (stock ?? []).filter((x) => !sp.clase || x.clase === sp.clase);
  const disp = Object.fromEntries((stock ?? []).filter((x) => x.deposito_id === d?.id).map((x) => [x.producto_id ? `p:${x.producto_id}` : `i:${x.insumo_id}`, Number(x.cantidad)]));
  const opciones = (conDisp: boolean): OpcionDeposito[] => [
    ...(productos ?? []).map((p) => ({ valor: `p:${p.id}`, etiqueta: `${p.nombre} (${p.sku})`, unidad: 'u', ...(conDisp ? { disponible: disp[`p:${p.id}`] ?? 0 } : {}) })),
    ...(insumos ?? []).map((i) => ({ valor: `i:${i.id}`, etiqueta: `${i.nombre} (${i.codigo})`, unidad: i.unidad, ...(conDisp ? { disponible: disp[`i:${i.id}`] ?? 0 } : {}) })),
  ];
  const q = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ d: sp.d, clase: sp.clase, ...extra })) if (v) u.set(k, v);
    return `?${u}`;
  };

  return (
    <>
      <PageHeader sobre="Administración · Abastecimiento"
        titulo={d ? `Depósito · ${d.nombre}` : 'Depósitos'}
        sub={d ? <><Link href="/depositos" className="link">← Todos los depósitos</Link> · {d.tipo === 'proveedor' ? <>en el proveedor <Link href={`/proveedores/${d.proveedor_id}`} className="link">{d.proveedores?.razon_social}</Link></> : 'propio'}</> : 'Stock propio de productos terminados e insumos, en depósitos propios y en proveedores'}
        acciones={<ExportarCSV nombre="stock-depositos" filas={filtrado.map((x) => ({ Deposito: x.deposito, Tipo: x.clase, Codigo: x.codigo, Nombre: x.nombre, Marca: x.marca ?? '', Cantidad: x.cantidad, Unidad: x.unidad }))} />}
      />
      <Aviso sp={sp} />

      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href={q({ d: undefined })} className={!d ? 'btn' : 'btn-sec'}>Todos</Link>
        {deps?.filter((x) => x.activo).map((x) => (
          <Link key={x.id} href={q({ d: x.id })} className={d?.id === x.id ? 'btn' : 'btn-sec'}>{x.nombre}{x.visible_red ? ' · red' : ''}</Link>
        ))}
      </div>
      <div className="mb-4 flex gap-3 text-xs">
        <Link href={q({ clase: undefined })} className={!sp.clase ? 'font-semibold' : 'link'}>Todo</Link>
        <Link href={q({ clase: 'producto' })} className={sp.clase === 'producto' ? 'font-semibold' : 'link'}>Productos terminados</Link>
        <Link href={q({ clase: 'insumo' })} className={sp.clase === 'insumo' ? 'font-semibold' : 'link'}>Insumos</Link>
      </div>

      <Card titulo="Stock">
        <Tabla>
          <thead><tr>{!d && <th>Depósito</th>}<th>Tipo</th><th>Código</th><th>Nombre</th><th>Marca</th><th className="num">Cantidad</th><th>Último mov.</th></tr></thead>
          <tbody>
            {filtrado.map((x) => (
              <tr key={`${x.deposito_id}-${x.producto_id ?? x.insumo_id}`}>
                {!d && <td><Link href={q({ d: x.deposito_id })} className="link">{x.deposito}</Link></td>}
                <td>{x.clase === 'producto' ? <Badge tono="vino">Producto</Badge> : <Badge>{nombreCategoria(cats, x.categoria_id)}</Badge>}</td>
                <td className="font-mono text-xs">{x.codigo}</td>
                <td>{x.nombre}</td>
                <td>{x.marca}</td>
                <td className={`num font-medium ${x.cantidad < 0 ? 'text-destructive' : ''}`}>{cant(x.cantidad)} {x.unidad}</td>
                <td>{fecha(x.ultimo_movimiento)}</td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!filtrado.length && <Vacio>Sin stock{d ? ' en este depósito' : ''}.</Vacio>}
      </Card>

      {d ? (
        <>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card titulo="Ingreso (compra / recepción)">
              <form action={moverDeposito} className="space-y-3">
                <input type="hidden" name="deposito_id" value={d.id} />
                <input type="hidden" name="tipo" value="ingreso" />
                <div className="grid gap-3 sm:grid-cols-3">
                  <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
                  <Campo label="Proveedor">
                    <select name="proveedor_id" className="input w-full" defaultValue={d.proveedor_id ?? ''}>
                      <option value="">—</option>
                      {proveedores?.map((p) => <option key={p.id} value={p.id}>{p.razon_social}</option>)}
                    </select>
                  </Campo>
                  <Campo label="Remito / comprobante"><input name="comprobante" className="input w-full" /></Campo>
                </div>
                <ItemsDeposito opciones={opciones(false)} />
                <Campo label="Nota"><input name="nota" className="input w-full" /></Campo>
                <Enviar>Registrar ingreso</Enviar>
              </form>
              <p className="mt-2 text-xs text-muted-foreground">El ingreso suma stock; la factura del proveedor se carga en su cuenta corriente.</p>
            </Card>
            <Card titulo="Traslado a otro depósito">
              <form action={trasladarDeposito} className="space-y-3">
                <input type="hidden" name="origen_id" value={d.id} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo label="Destino *">
                    <select name="destino_id" required className="input w-full">
                      <option value="">Elegí…</option>
                      {deps?.filter((x) => x.id !== d.id && x.activo).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                    </select>
                  </Campo>
                  <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
                </div>
                <ItemsDeposito opciones={opciones(true)} />
                <Campo label="Nota"><input name="nota" className="input w-full" placeholder="Remito, transporte…" /></Campo>
                <Enviar>Registrar traslado</Enviar>
              </form>
            </Card>
            <Card titulo="Ajuste de stock">
              <form action={moverDeposito} className="space-y-3">
                <input type="hidden" name="deposito_id" value={d.id} />
                <input type="hidden" name="tipo" value="ajuste" />
                <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-48" /></Campo>
                <ItemsDeposito opciones={opciones(true)} permitirNegativo />
                <Campo label="Motivo *"><input name="nota" required className="input w-full" placeholder="Carga inicial, rotura, diferencia de inventario…" /></Campo>
                <Enviar variante="secundario">Registrar ajuste</Enviar>
              </form>
              <p className="mt-2 text-xs text-muted-foreground">Cantidad positiva suma, negativa descuenta. Para el stock que ya existe hoy usá “Carga inicial”.</p>
            </Card>
            <Card titulo="Datos del depósito">
              <form action={guardarDeposito} className="grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="id" value={d.id} />
                <Campo label="Nombre *"><input name="nombre" required defaultValue={d.nombre} className="input w-full" /></Campo>
                <Campo label="Dirección"><input name="direccion" defaultValue={d.direccion ?? ''} className="input w-full" /></Campo>
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="activo" defaultChecked={d.activo} /> Activo</label>
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="visible_red" defaultChecked={d.visible_red} /> Visible para la red (distribuidores y clientes ven su stock disponible y piden de acá)</label>
                <div><Enviar variante="secundario">Guardar</Enviar></div>
              </form>
            </Card>
          </div>
          <Card titulo="Últimos movimientos" className="mt-6">
            <Tabla>
              <thead><tr><th>Fecha</th><th>Movimiento</th><th>Producto / insumo</th><th className="num">Cantidad</th><th>Detalle</th></tr></thead>
              <tbody>
                {movs?.map((m) => (
                  <tr key={m.id}>
                    <td>{fecha(m.fecha)}</td>
                    <td>{et(m.tipo)}</td>
                    <td>{m.productos?.nombre ?? m.insumos?.nombre}</td>
                    <td className={`num ${m.cantidad < 0 ? 'text-destructive' : 'text-success'}`}>{m.cantidad > 0 ? '+' : ''}{cant(m.cantidad)} {m.insumos?.unidad ?? 'u'}</td>
                    <td className="text-xs text-muted-foreground">{[m.proveedores?.razon_social, m.comprobante, m.nota].filter(Boolean).join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
            {!movs?.length && <Vacio>Sin movimientos.</Vacio>}
          </Card>
        </>
      ) : (
        <Card titulo="Nuevo depósito propio" className="mt-6">
          <form action={guardarDeposito} className="grid gap-3 sm:grid-cols-3">
            <Campo label="Nombre *"><input name="nombre" required className="input w-full" placeholder="Depósito central" /></Campo>
            <Campo label="Dirección"><input name="direccion" className="input w-full" /></Campo>
            <div className="flex items-end"><Enviar>Crear depósito</Enviar></div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Los depósitos de proveedores se crean solos al dar de alta el proveedor.</p>
        </Card>
      )}
    </>
  );
}
