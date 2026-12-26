'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { pesos } from '@/lib/format';
import { botellas, enCajas, total } from '@/lib/carrito';
import { FotoProducto } from './foto-producto';
import { SelectorCantidad, useCarrito } from './carrito';
import { CAMPO, Confirmar, DATOS, ENVIANDO } from './confirmar';

/**
 * «Revisá y confirmá» de la tienda del distribuidor: arma los mismos campos que el panel de Pedidos
 * (items, distribuidor_id, modalidad, fecha, deposito_id, entrega, fecha_retiro, fecha_necesidad, observaciones)
 * y los manda a enviarPedido → enviar_pedido(), que parte en con stock / sin stock y fija precios y campañas.
 */
export function FormConfirmarRed({ accion, hoy, distribuidorId, deposito, volver, huboError }: {
  accion: (f: FormData) => Promise<void>; hoy: string; distribuidorId: string;
  deposito: { id: string; nombre: string; direccion: string | null } | null; volver: string; huboError: boolean;
}) {
  const { carrito, productos, cambiar, listo, rutas } = useCarrito();
  const [entrega, setEntrega] = useState('envio');
  const [retiro, setRetiro] = useState('');
  const [necesidad, setNecesidad] = useState('');
  const [obs, setObs] = useState('');
  useEffect(() => {
    sessionStorage.removeItem(ENVIANDO);
    if (huboError) {
      try {
        const d = JSON.parse(sessionStorage.getItem(DATOS) ?? '{}');
        setEntrega(d.entrega ?? 'envio'); setRetiro(d.retiro ?? ''); setNecesidad(d.necesidad ?? ''); setObs(d.obs ?? '');
      } catch { /* nada */ }
    }
  }, [huboError]);

  if (!listo) return <div className="h-64 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" aria-label="Cargando tu pedido" />;
  if (!carrito.length) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-12 text-center">
        <p className="font-display text-2xl font-semibold text-foreground">No hay nada para confirmar</p>
        <p className="text-sm text-muted-foreground">Sumá vinos desde la tienda y volvé a esta pantalla.</p>
        <Link href={rutas.catalogo} className="mt-2 inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"><ArrowLeft className="h-4 w-4" aria-hidden /> Ir a la tienda</Link>
      </div>
    );
  }
  const t = total(carrito, (id) => productos.get(id)?.precio ?? null);
  const n = botellas(carrito);
  // Solo para avisar: el reparto real lo hace enviar_pedido() con el disponible del momento.
  const falta = (id: string, u: number) => {
    const d = productos.get(id)?.disponible;
    return d === undefined || d === null ? 0 : Math.max(0, u - d);
  };
  const conFaltante = !!deposito && carrito.some((r) => falta(r.producto_id, r.unidades) > 0);
  const items = JSON.stringify(carrito.map((r) => ({ producto_id: r.producto_id, cantidad: r.unidades, modalidad: 'firme', precio: null })));

  return (
    <form action={accion} onSubmit={() => { sessionStorage.setItem(ENVIANDO, '1'); sessionStorage.setItem(DATOS, JSON.stringify({ entrega, retiro, necesidad, obs })); }}
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <input type="hidden" name="items" value={items} />
      <input type="hidden" name="distribuidor_id" value={distribuidorId} />
      <input type="hidden" name="modalidad" value="firme" />
      <input type="hidden" name="fecha" value={hoy} />
      <input type="hidden" name="volver" value={volver} />
      {deposito && <input type="hidden" name="deposito_id" value={deposito.id} />}
      <div className="space-y-6">
        <section className="card-soft">
          <header className="border-b border-border px-5 py-4">
            <h2 className="text-[15px] font-semibold text-foreground">Tu pedido</h2>
            <p className="text-xs text-muted-foreground">{deposito ? `Sale de ${deposito.nombre}. ` : ''}Podés ajustar las cantidades antes de confirmar.</p>
          </header>
          <ul className="divide-y divide-border px-5">
            {carrito.map((r) => {
              const p = productos.get(r.producto_id)!;
              const nombre = `${p.marca} ${p.nombre}`;
              const f = falta(r.producto_id, r.unidades);
              return (
                <li key={r.producto_id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                  <FotoProducto p={p} className="h-16" chica />
                  <div className="min-w-0 space-y-1.5">
                    <p className="truncate text-sm font-medium text-foreground">{nombre}</p>
                    <p className="text-xs text-muted-foreground">{p.precio == null ? 'Precio a confirmar' : `${pesos(p.precio)} la botella`} · {enCajas(r.unidades, p.por_caja)}</p>
                    {deposito && (f > 0
                      ? <p className="text-xs text-warning-foreground">{r.unidades - f > 0 ? `${r.unidades - f} con stock y ` : ''}{f} sin stock: van en un pedido aparte con la fecha que lo necesitás</p>
                      : <p className="text-xs text-success">Hay stock: queda reservado al enviar</p>)}
                    <SelectorCantidad valor={r.unidades} porCaja={p.por_caja} alCambiar={(v) => cambiar(p, v)} etiqueta={nombre} />
                  </div>
                  <span className="col-start-2 text-sm font-semibold tabular-nums text-foreground sm:col-start-auto">{p.precio == null ? '—' : pesos(p.precio * r.unidades)}</span>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="card-soft space-y-4 p-5">
          <h2 className="text-[15px] font-semibold text-foreground">Entrega</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {deposito && (
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-muted-foreground">Cómo lo recibís</span>
                <select name="entrega" value={entrega} onChange={(e) => setEntrega(e.target.value)} className={CAMPO}>
                  <option value="envio">Envío de la bodega</option>
                  <option value="retira">Lo retiro yo</option>
                </select>
              </label>
            )}
            {deposito && entrega === 'retira' && (
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-muted-foreground">Fecha probable de retiro *</span>
                <input type="date" name="fecha_retiro" required min={hoy} value={retiro} onChange={(e) => setRetiro(e.target.value)} className={CAMPO} />
                {deposito.direccion && <span className="block text-xs text-muted-foreground">En {deposito.direccion}</span>}
              </label>
            )}
            {conFaltante && (
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-muted-foreground">Lo que falta, lo necesito para el *</span>
                <input type="date" name="fecha_necesidad" required min={hoy} value={necesidad} onChange={(e) => setNecesidad(e.target.value)} className={CAMPO} />
                <span className="block text-xs text-muted-foreground">La bodega te responde si llega o te propone otra fecha.</span>
              </label>
            )}
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="block text-xs font-medium text-muted-foreground">Observaciones (opcional)</span>
              <textarea name="observaciones" rows={3} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Transporte, horario de recepción, condiciones…"
                className="w-full rounded-lg border border-border bg-card px-3 py-2.5 text-[15px] text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" />
            </label>
          </div>
        </section>
      </div>

      <aside className="card-soft space-y-4 p-5 lg:sticky lg:top-24">
        <h2 className="text-[15px] font-semibold text-foreground">Resumen</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-muted-foreground">Vinos</dt><dd className="text-foreground">{carrito.length}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Botellas</dt><dd className="tabular-nums text-foreground">{n}</dd></div>
        </dl>
        <div className="flex items-end justify-between gap-3 border-t border-border pt-4">
          <span className="text-sm text-muted-foreground">Total de referencia</span>
          <span className="font-display text-3xl font-semibold tabular-nums text-foreground">{t == null ? 'A confirmar' : pesos(t)}</span>
        </div>
        <ol className="space-y-1.5 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
          <li>1. Confirmás y la bodega recibe tu pedido.</li>
          <li>2. La bodega lo confirma{conFaltante ? ' (lo sin stock, con fecha)' : ''}.</li>
          <li>3. Te lo entrega o lo retirás, y se factura.</li>
        </ol>
        <p className="text-xs text-muted-foreground">Precios de tu lista. Las campañas vigentes se aplican solas al enviar, así que el total final puede ser menor.</p>
        <div className="hidden lg:block"><Confirmar vacio={!carrito.length} /></div>
        <Link href={rutas.catalogo} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium text-foreground hover:bg-accent"><ArrowLeft className="h-4 w-4" aria-hidden /> Seguir eligiendo</Link>
      </aside>
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-3 border-t border-border bg-card/95 px-4 py-3 backdrop-blur md:bottom-0 lg:hidden">
        <div className="min-w-0">
          <p className="text-[11px] text-muted-foreground">Total de referencia</p>
          <p className="truncate font-display text-xl font-semibold tabular-nums text-foreground">{t == null ? 'A confirmar' : pesos(t)}</p>
        </div>
        <div className="ml-auto w-48 shrink-0"><Confirmar vacio={!carrito.length} /></div>
      </div>
    </form>
  );
}
