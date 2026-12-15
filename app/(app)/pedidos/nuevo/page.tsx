import { sesion } from '@/lib/auth';
import { hoy } from '@/lib/format';
import { Aviso, Campo, Card, PageHeader } from '@/components/ui';
import { Enviar, ItemsEditor } from '@/components/client';
import { crearPedido } from '../../acciones';

export default async function NuevoPedido({ searchParams }: { searchParams: Promise<{ error?: string; d?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const [{ data: productos }, { data: ds }, { data: precios }, { data: campanas }] = await Promise.all([
    supabase.from('productos').select('id,sku,nombre').eq('activo', true).order('marca').order('nombre'),
    supabase.from('distribuidores').select('id,razon_social').eq('activo', true).order('razon_social'),
    interno ? Promise.resolve({ data: [] as { producto_id: string; precio_distribuidor: number }[] }) : supabase.from('lista_precio_items').select('producto_id,precio_distribuidor'),
    supabase.from('campanas').select('nombre,descripcion').eq('audiencia', 'distribuidores').eq('activa', true).lte('desde', hoy()).gte('hasta', hoy()),
  ]);
  const opciones = (productos ?? []).map((p) => ({ ...p, precio: precios?.find((x) => x.producto_id === p.id)?.precio_distribuidor ?? null }));

  return (
    <>
      <PageHeader
        titulo={interno ? 'Nuevo pedido' : 'Hacer un pedido'}
        sub={interno ? 'Los precios salen de la lista del distribuidor y las campañas vigentes se aplican solas. Podés ajustarlos después.' : 'Los precios son los de tu lista; las campañas vigentes se aplican automáticamente.'}
      />
      <Aviso sp={sp} />
      <form action={crearPedido} className="space-y-6">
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
          <Campo label="Observaciones" className="mt-3"><input name="observaciones" className="input w-full" placeholder="Entrega, transporte, condiciones…" /></Campo>
        </Card>
        {!!campanas?.length && (
          <div className="rounded-lg border border-vino/20 bg-vino-claro px-4 py-3 text-sm text-vino">
            <b>Campañas vigentes:</b> {campanas.map((c) => `${c.nombre}${c.descripcion ? ` (${c.descripcion})` : ''}`).join(' · ')}
          </div>
        )}
        <Card titulo="Productos">
          <ItemsEditor productos={opciones} conPrecio={interno} etiquetaPrecio="Precio (vacío = lista)" />
        </Card>
        <Enviar>{interno ? 'Crear pedido' : 'Enviar pedido'}</Enviar>
      </form>
    </>
  );
}
