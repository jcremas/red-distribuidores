import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesion } from '@/lib/auth';
import { hoy } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar, ItemsEditor } from '@/components/client';
import { registrarVenta } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Campo } from '@/components/svi/hoja';

export default async function NuevaVenta({ searchParams }: { searchParams: Promise<{ error?: string; d?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const [{ data: productos }, { data: ds }, { data: clientes }, { data: stock }, { data: precios }] = await Promise.all([
    supabase.from('productos').select('id,sku,nombre').eq('activo', true).order('marca').order('nombre'),
    supabase.from('distribuidores').select('id,razon_social').eq('activo', true).order('razon_social'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('clientes').select('id,razon_social,distribuidor_id').eq('activo', true).order('razon_social').order('id')).then((data) => ({ data })),
    interno ? Promise.resolve({ data: [] }) : supabase.from('v_stock').select('producto_id,firme,consignacion'),
    interno ? Promise.resolve({ data: [] }) : supabase.from('lista_precio_items').select('producto_id,precio_sugerido_mayorista'),
  ]);
  const opciones = (productos ?? [])
    .map((p) => {
      const s = stock?.find((x) => x.producto_id === p.id);
      return { ...p, firme: s?.firme ?? 0, consignacion: s?.consignacion ?? 0, precio: precios?.find((x) => x.producto_id === p.id)?.precio_sugerido_mayorista ?? null };
    })
    .filter((p) => interno || p.firme > 0 || p.consignacion > 0);

  return (
    <>
      <Link href="/ventas" className="mb-3 inline-flex min-h-[44px] items-center text-sm font-medium text-primary hover:underline md:min-h-0">← Ventas</Link>
      <Encabezado sobre={interno ? 'Red · Ventas' : 'Mi negocio'} titulo="Registrar venta" bajada="Cargá cada venta a un cliente. Si vendés mercadería en consignación, se factura automáticamente a tu cuenta." />
      <Aviso sp={sp} />
      <form action={registrarVenta} className="space-y-6">
        <Panel>
          <div className="grid-form">
            {interno ? (
              <Campo etiqueta="Distribuidor *">
                <select name="distribuidor_id" required defaultValue={sp.d ?? ''} className="input w-full">
                  <option value="">Elegí…</option>
                  {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
                </select>
              </Campo>
            ) : (
              <input type="hidden" name="distribuidor_id" value={ds?.[0]?.id ?? ''} />
            )}
            <Campo etiqueta="Cliente" ayuda="Vacío = consumidor final / mostrador">
              <select name="cliente_id" className="input w-full">
                <option value="">—</option>
                {clientes?.map((c) => <option key={c.id} value={c.id}>{c.razon_social}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
            <Campo etiqueta="Comprobante"><input name="comprobante" className="input w-full" placeholder="Factura / remito" /></Campo>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">¿Cliente nuevo? <Link href="/clientes" className="link">Cargalo acá</Link> y volvé.</p>
        </Panel>
        <Panel titulo="Productos vendidos">
          <ItemsEditor productos={opciones} conModalidad conPrecio etiquetaPrecio="Precio de venta" mostrarStock={!interno} />
        </Panel>
        <Enviar>Registrar venta</Enviar>
      </form>
    </>
  );
}
