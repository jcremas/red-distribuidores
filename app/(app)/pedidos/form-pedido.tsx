import type { ComponentProps } from 'react';
import Link from 'next/link';
import { sesion } from '@/lib/auth';
import { hoy } from '@/lib/format';
import { ItemsEditor } from '@/components/client';
import { Campo, CAMPO, Hoja, PieRegistrar } from '@/components/svi/hoja';
import type { DepositoRed, FilaStockRed } from '@/components/stock-bodega';
import { enviarPedido } from '../acciones';

/** Pedido nuevo en panel lateral (`/pedidos?nuevo=1`). Mismos campos y acción que la página anterior. */
export async function HojaNuevoPedido({ sp, cerrar }: { sp: { d?: string; dep?: string }; cerrar: string }) {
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
  return <HojaNuevoPedidoVista sp={sp} cerrar={cerrar} interno={interno} deps={deps} dep={dep} ds={ds ?? []} opciones={opciones} campanas={campanas ?? []} />;
}

type Opcion = ComponentProps<typeof ItemsEditor>['productos'][number];

/** Presentación del panel (sin consultas): la usa la página y la prueba visual. */
export function HojaNuevoPedidoVista({ sp, cerrar, interno, deps, dep, ds, opciones, campanas }: {
  sp: { d?: string }; cerrar: string; interno: boolean; deps: DepositoRed[]; dep: DepositoRed | null;
  ds: { id: string; razon_social: string }[]; opciones: Opcion[]; campanas: { nombre: string; descripcion: string | null }[];
}) {
  const q = (d: string) => `/pedidos?nuevo=1&dep=${d}${sp.d ? `&d=${sp.d}` : ''}`;
  const chip = (activo: boolean) => `inline-flex h-9 items-center rounded-full border px-3 text-sm transition ${activo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-accent'}`;

  return (
    <Hoja cerrar={cerrar} ancho="xl" sobre={interno ? 'Pedidos' : 'Mis pedidos'} titulo={interno ? 'Nuevo pedido' : 'Hacer un pedido'}
      bajada={interno ? 'Los precios salen de la lista del distribuidor y las campañas vigentes se aplican solas. Podés ajustarlos después.' : 'Los precios son los de tu lista; las campañas vigentes se aplican automáticamente.'}
      pie={<PieRegistrar cerrar={cerrar} form="form-nuevo-pedido" guardar={interno ? 'Crear pedido' : 'Enviar pedido'} />}>
      {(deps.length > 1 || (interno && deps.length > 0)) && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Depósito">
          <span className="text-xs font-medium text-muted-foreground">Depósito</span>
          {deps.map((d) => <Link key={d.id} href={q(d.id)} scroll={false} replace className={chip(dep?.id === d.id)} aria-current={dep?.id === d.id ? 'true' : undefined}>{d.nombre}</Link>)}
          {interno && <Link href={q('ninguno')} scroll={false} replace className={chip(!dep)} aria-current={!dep ? 'true' : undefined}>Sin control de stock</Link>}
        </div>
      )}
      <form id="form-nuevo-pedido" action={enviarPedido} className="space-y-5">
        {dep && <input type="hidden" name="deposito_id" value={dep.id} />}
        <div className="grid gap-4 sm:grid-cols-3">
          {interno ? (
            <Campo etiqueta="Distribuidor *">
              <select name="distribuidor_id" required defaultValue={sp.d ?? ''} className={CAMPO}>
                <option value="">Elegí…</option>
                {ds.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
              </select>
            </Campo>
          ) : (
            <input type="hidden" name="distribuidor_id" value={ds[0]?.id ?? ''} />
          )}
          {interno ? (
            <Campo etiqueta="Modalidad" ayuda="Firme = se factura al entregar. Consignación = se factura cuando lo vende (no aplica a revendedores directos).">
              <select name="modalidad" className={CAMPO}>
                <option value="firme">Venta en firme</option>
                <option value="consignacion">Consignación</option>
              </select>
            </Campo>
          ) : (
            <input type="hidden" name="modalidad" value="firme" />
          )}
          <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className={CAMPO} /></Campo>
        </div>
        {dep && (
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo etiqueta="Entrega">
              <select name="entrega" className={CAMPO} defaultValue="envio">
                <option value="envio">Envío de la bodega</option>
                <option value="retira">Lo retiro yo</option>
              </select>
            </Campo>
            <Campo etiqueta="Fecha probable de retiro" ayuda={`Obligatoria si lo retirás${dep.direccion ? ` (en ${dep.direccion})` : ''}.`}>
              <input type="date" name="fecha_retiro" min={hoy()} className={CAMPO} />
            </Campo>
            <Campo etiqueta="Si falta stock, lo necesito para el" ayuda="Obligatoria si pedís más de lo disponible: la bodega te responde si llega o te propone otra fecha.">
              <input type="date" name="fecha_necesidad" min={hoy()} className={CAMPO} />
            </Campo>
          </div>
        )}
        <Campo etiqueta="Observaciones"><input name="observaciones" className={CAMPO} placeholder="Entrega, transporte, condiciones…" /></Campo>
        {!!campanas.length && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-foreground">
            <b>Campañas vigentes:</b> {campanas.map((c) => `${c.nombre}${c.descripcion ? ` (${c.descripcion})` : ''}`).join(' · ')}
          </div>
        )}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">{dep ? `Productos · disponible en ${dep.nombre}` : 'Productos'}</h3>
          <ItemsEditor productos={opciones} conPrecio={interno} etiquetaPrecio="Precio (vacío = lista)" mostrarStock={!!dep} />
          {dep && (
            <p className="text-xs text-muted-foreground">
              Lo que esté dentro del disponible queda reservado para vos al enviar el pedido. Lo que lo supere (en rojo) se separa solo en un pedido sin stock, con la fecha en que lo necesitás.
            </p>
          )}
        </section>
      </form>
    </Hoja>
  );
}
