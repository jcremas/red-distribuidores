'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useFormStatus } from 'react-dom';
import { ArrowLeft, Check, RotateCcw } from 'lucide-react';
import { pesos } from '@/lib/format';
import { botellas, enCajas, paraEnviar, total } from '@/lib/carrito';
import { FotoProducto } from './foto-producto';
import { SelectorCantidad, useCarrito } from './carrito';
import { AvisoSinStock } from '../svi/cartel';
import { guardarCarritoCuenta } from '@/app/(app)/carrito';

export const ENVIANDO = 'svi-carrito-enviando';
export const DATOS = 'svi-carrito-datos';
export const CAMPO = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-[15px] text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15';

export function Confirmar({ vacio }: { vacio: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || vacio} aria-disabled={pending || vacio}
      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary text-base font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60">
      <Check className="h-4 w-4" aria-hidden /> {pending ? 'Enviando el pedido…' : 'Confirmar pedido'}
    </button>
  );
}

/** «Revisá y confirmá»: arma el mismo formulario de siempre (items, fecha_deseada, observaciones) desde el carrito. */
export function FormConfirmar({ accion, hoy, distribuidor, huboError }: { accion: (f: FormData) => Promise<void>; hoy: string; distribuidor: string; huboError: boolean }) {
  const { carrito, productos, cambiar, listo, rutas } = useCarrito();
  const [fecha, setFecha] = useState('');
  const [obs, setObs] = useState('');
  // Si el envío falló, el carrito sigue en el dispositivo y se recupera lo escrito.
  useEffect(() => {
    sessionStorage.removeItem(ENVIANDO);
    if (huboError) {
      try { const d = JSON.parse(sessionStorage.getItem(DATOS) ?? '{}'); setFecha(d.fecha ?? ''); setObs(d.obs ?? ''); } catch { /* nada */ }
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

  return (
    <form action={accion} onSubmit={() => { sessionStorage.setItem(ENVIANDO, '1'); sessionStorage.setItem(DATOS, JSON.stringify({ fecha, obs })); }}
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <input type="hidden" name="items" value={paraEnviar(carrito)} />
      <div className="space-y-6">
        <section className="card-soft">
          <header className="border-b border-border px-5 py-4">
            <h2 className="text-[15px] font-semibold text-foreground">Tu pedido</h2>
            <p className="text-xs text-muted-foreground">Podés ajustar las cantidades antes de confirmar.</p>
          </header>
          <ul className="divide-y divide-border px-5">
            {carrito.map((r) => {
              const p = productos.get(r.producto_id)!;
              const nombre = `${p.marca} ${p.nombre}`;
              return (
                <li key={r.producto_id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                  <FotoProducto p={p} className="h-16" chica />
                  <div className="min-w-0 space-y-1.5">
                    <p className="truncate text-sm font-medium text-foreground">{nombre}</p>
                    <p className="text-xs text-muted-foreground">{p.precio == null ? 'Precio a confirmar' : `${pesos(p.precio)} la botella`} · {enCajas(r.unidades, p.por_caja)}</p>
                    <AvisoSinStock situacion={p.situacion} />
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
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-muted-foreground">Para cuándo lo necesitás (opcional)</span>
              <input type="date" name="fecha_deseada" min={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} className={CAMPO} />
              <span className="block text-xs text-muted-foreground">{distribuidor} confirma la fecha final.</span>
            </label>
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="block text-xs font-medium text-muted-foreground">Observaciones (opcional)</span>
              <textarea name="observaciones" rows={3} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Horario de recepción, dirección de entrega, contacto en el local…"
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
          <li>2. La bodega se lo pasa a {distribuidor}.</li>
          <li>3. {distribuidor} confirma el precio final y te lo entrega.</li>
        </ol>
        <p className="text-xs text-muted-foreground">No se paga en línea. El precio lo calcula el sistema al confirmar con tu lista.</p>
        <div className="hidden lg:block"><Confirmar vacio={!carrito.length} /></div>
        <Link href={rutas.catalogo} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium text-foreground hover:bg-accent"><ArrowLeft className="h-4 w-4" aria-hidden /> Seguir eligiendo</Link>
      </aside>
      {/* En el celular el total y Confirmar quedan fijos arriba de la barra inferior */}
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

/** En el pedido recién creado: vacía el carrito solo si el envío salió de esta pantalla y la base lo confirmó. */
export function VaciarSiConfirmado() {
  const { vaciar, listo } = useCarrito();
  useEffect(() => {
    if (!listo || sessionStorage.getItem(ENVIANDO) !== '1') return;
    sessionStorage.removeItem(ENVIANDO);
    sessionStorage.removeItem(DATOS);
    vaciar();
  }, [listo, vaciar]);
  return null;
}

/** «Volver a pedir»: suma al carrito las botellas de un pedido anterior, a precios de hoy; avisa lo que ya no está. */
export function VolverAPedir({ items, texto = 'Volver a pedir', clase }: { items: { producto_id: string; cantidad: number }[]; texto?: string; clase?: string }) {
  const { productos, agregar, abrir } = useCarrito();
  const [aviso, setAviso] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={() => {
        const faltan = items.filter((i) => !productos.has(i.producto_id)).length;
        for (const i of items) { const p = productos.get(i.producto_id); if (p) agregar(p, i.cantidad); }
        setAviso(faltan ? `${faltan} ${faltan === 1 ? 'producto ya no está' : 'productos ya no están'} en tu lista y no se sumaron.` : null);
        if (faltan < items.length) abrir(true);
      }} className={clase ?? 'inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-accent'}>
        <RotateCcw className="h-4 w-4" aria-hidden /> {texto}
      </button>
      {aviso && <span role="status" className="text-xs opacity-80">{aviso}</span>}
    </span>
  );
}

/** «Volver a pedir» que llega por la URL (`repetir=<pedido>`, tienda de la Red): suma una vez al carrito lo de ese pedido
 *  a precios y disponibilidad de hoy, avisa lo que ya no está en la lista y saca el parámetro (recargar no lo vuelve a sumar). */
export function RepetirAlAbrir({ items, numero }: { items: { producto_id: string; cantidad: number }[]; numero?: number }) {
  const { productos, agregar, abrir, listo } = useCarrito();
  const router = useRouter(); const ruta = usePathname(); const params = useSearchParams();
  const hecho = useRef(false);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    if (!listo || hecho.current || !params.get('repetir')) return;
    hecho.current = true;
    const faltan = items.filter((i) => !productos.has(i.producto_id)).length;
    for (const i of items) { const p = productos.get(i.producto_id); if (p) agregar(p, i.cantidad); }
    setAviso(!items.length ? 'Ese pedido no tiene productos para repetir.'
      : faltan === items.length ? 'Ningún producto de ese pedido está hoy en la lista.'
      : `Sumamos al carrito lo del pedido${numero ? ` #${numero}` : ''}, con los precios de hoy.${faltan ? ` ${faltan} ${faltan === 1 ? 'producto ya no está' : 'productos ya no están'} en la lista y no se sumaron.` : ''}`);
    if (faltan < items.length) abrir(true);
    const q = new URLSearchParams(params.toString()); q.delete('repetir');
    router.replace(q.size ? `${ruta}?${q}` : ruta, { scroll: false });
  }, [listo, items, numero, productos, agregar, abrir, params, router, ruta]);
  return aviso ? <p role="status" className="mb-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">{aviso}</p> : null;
}

/** Sin el carrito montado (detalle del pedido del distribuidor): borra el carrito guardado si el envío salió de la tienda. */
export function VaciarCarritoGuardado({ clave, enCuenta = false }: { clave: string; enCuenta?: boolean }) {
  useEffect(() => {
    if (sessionStorage.getItem(ENVIANDO) !== '1') return;
    sessionStorage.removeItem(ENVIANDO);
    sessionStorage.removeItem(DATOS);
    try { localStorage.removeItem(clave); } catch { /* nada */ }
    // también el de la cuenta (0062); si no hay señal, queda marcado y la tienda lo sube vacío al volver
    if (enCuenta) {
      try { localStorage.setItem(`${clave}:sin-subir`, '1'); } catch { /* nada */ }
      guardarCarritoCuenta([]).then((r) => { if (r.ok) localStorage.removeItem(`${clave}:sin-subir`); }).catch(() => { /* nada */ });
    }
  }, [clave, enCuenta]);
  return null;
}
