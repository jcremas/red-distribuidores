import Link from 'next/link';
import { sesion } from '@/lib/auth';
import { hoy } from '@/lib/format';
import { Aviso, Campo, Card, PageHeader } from '@/components/ui';
import { Enviar, ItemsEditor } from '@/components/client';
import type { DepositoRed, FilaStockRed } from '@/components/stock-bodega';
import { enviarPedido } from '../../acciones';

export default async function NuevoPedido({ searchParams }: { searchParams: Promise<{ error?: string; d?: string; dep?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const [{ data: productos }, { data: ds }, { data: precios }, { data: campanas }, { data: depsData }] = await Promise.all([
    supabase.from('productos').select('id,sku,nombre').eq('activo', true).order('marca').order('nombre'),
    supabase.from('distribuidores').select('id,razon_social').eq('activo', true).order('razon_social'),
    interno ? Promise.resolve({ data: [] as { producto_id: string; precio_distribuidor: number }[] }) : supabase.from('lista_precio_items').select('producto_id,precio_distribuidor'),
    supabase.from('campanas').select('nombre,descripcion').eq('audiencia', 'distribuidores').eq('activa', true).lte('desde', hoy()).gte('hasta', hoy()),
    supabase.rpc('depositos_red'),
  ]);
  const deps = (depsData ?? []) as DepositoRed[];
  // Depósito elegido: el de la URL; si hay uno solo visible, ese. "ninguno" = sin control de stock (solo internos).
  const dep = sp.dep === 'ninguno' && interno ? null : deps.find((d) => d.id === sp.dep) ?? (deps.length === 1 || !interno ? deps[0] ?? null : null);
  const { data: stockData } = dep ? await supabase.rpc('stock_red', { p_dep: dep.id }) : { data: [] };
  const disp = Object.fromEntries(((stockData ?? []) as FilaStockRed[]).map((f) => [f.producto_id, Number(f.disponible)]));
  const opciones = (productos ?? []).map((p) => ({
    ...p,
    precio: precios?.find((x) => x.producto_id === p.id)?.precio_distribuidor ?? null,
    ...(dep ? { firme: disp[p.id] ?? 0 } : {}),
  }));
  const q = (d: string) => `/pedidos/nuevo?dep=${d}${sp.d ? `&d=${sp.d}` : ''}`;

  return (
    <>
      <PageHeader
        titulo={interno ? 'Nuevo pedido' : 'Hacer un pedido'}
        sub={interno ? 'Los precios salen de la lista del distribuidor y las campañas vigentes se aplican solas. Podés ajustarlos después.' : 'Los precios son los de tu lista; las campañas vigentes se aplican automáticamente.'}
        acciones={<Link href="/stock-bodega" className="btn-sec">Ver stock de la bodega</Link>}
      />
      <Aviso sp={sp} />
      {(deps.length > 1 || (interno && deps.length > 0)) && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-neutral-600">Depósito:</span>
          {deps.map((d) => <Link key={d.id} href={q(d.id)} className={dep?.id === d.id ? 'btn' : 'btn-sec'}>{d.nombre}</Link>)}
          {interno && <Link href={q('ninguno')} className={!dep ? 'btn' : 'btn-sec'}>Sin control de stock</Link>}
        </div>
      )}
      <form action={enviarPedido} className="space-y-6">
        {dep && <input type="hidden" name="deposito_id" value={dep.id} />}
        <Card>
          <div className="grid-form">
            {interno ? (
              <Campo label="Distribuidor *">
                <select name="distribuidor_id" required defaultValue={sp.d ?? ''} className="input w-full">
                  <option value="">Elegí…</option>
                  {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
                </select>
              </Campo>
            ) : (
              <input type="hidden" name="distribuidor_id" value={ds?.[0]?.id ?? ''} />
            )}
            {interno ? (
              <Campo label="Modalidad" ayuda="Firme = se factura al entregar. Consignación = queda en su depósito y se factura cuando lo vende (no aplica a revendedores directos).">
                <select name="modalidad" className="input w-full">
                  <option value="firme">Venta en firme</option>
                  <option value="consignacion">Consignación</option>
                </select>
              </Campo>
            ) : (
              <input type="hidden" name="modalidad" value="firme" />
            )}
            <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
          </div>
          {dep && (
            <div className="mt-3 grid-form">
              <Campo label="Entrega">
                <select name="entrega" className="input w-full" defaultValue="envio">
                  <option value="envio">Envío de la bodega</option>
                  <option value="retira">Lo retiro yo</option>
                </select>
              </Campo>
              <Campo label="Fecha probable de retiro" ayuda={`Obligatoria si lo retirás${dep.direccion ? ` (en ${dep.direccion})` : ''}.`}>
                <input type="date" name="fecha_retiro" min={hoy()} className="input w-full" />
              </Campo>
              <Campo label="Si falta stock, lo necesito para el" ayuda="Obligatoria si pedís más de lo disponible: la bodega te responde si llega o te propone otra fecha.">
                <input type="date" name="fecha_necesidad" min={hoy()} className="input w-full" />
              </Campo>
            </div>
          )}
          <Campo label="Observaciones" className="mt-3"><input name="observaciones" className="input w-full" placeholder="Entrega, transporte, condiciones…" /></Campo>
        </Card>
        {!!campanas?.length && (
          <div className="rounded-lg border border-vino/20 bg-vino-claro px-4 py-3 text-sm text-vino">
            <b>Campañas vigentes:</b> {campanas.map((c) => `${c.nombre}${c.descripcion ? ` (${c.descripcion})` : ''}`).join(' · ')}
          </div>
        )}
        <Card titulo={dep ? `Productos · disponible en ${dep.nombre}` : 'Productos'}>
          <ItemsEditor productos={opciones} conPrecio={interno} etiquetaPrecio="Precio (vacío = lista)" mostrarStock={!!dep} />
          {dep && (
            <p className="mt-3 text-xs text-neutral-500">
              Lo que esté dentro del disponible queda reservado para vos al enviar el pedido. Lo que lo supere (en rojo) se separa solo en un pedido sin stock, con la fecha en que lo necesitás.
            </p>
          )}
        </Card>
        <Enviar>{interno ? 'Crear pedido' : 'Enviar pedido'}</Enviar>
      </form>
    </>
  );
}
