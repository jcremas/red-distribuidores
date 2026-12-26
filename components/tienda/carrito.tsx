'use client';
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { pesos } from '@/lib/format';
import { aCajaCompleta, ajustarACajas, botellas, claveCarrito, disponibles, enCajas, fijar, leer, sumar, total, type Carrito } from '@/lib/carrito';
import { FotoProducto } from './foto-producto';
import { AvisoSinStock, type SituacionStock } from '../svi/cartel';
import { guardarCarritoCuenta, leerCarritoCuenta } from '@/app/(app)/carrito';

/** Lo que la tienda muestra de un producto: sale de precios_cliente() (nunca el precio del distribuidor). */
export type ProductoTienda = {
  id: string; sku: string; nombre: string; marca: string; linea: string | null; varietal: string | null;
  formato_ml: number; por_caja: number; precio: number | null; publico: number | null;
  color?: string | null; foto?: string | null; alt?: string | null; descripcion?: string | null;
  cartel?: string | null; es_promo?: boolean; situacion?: SituacionStock | null;
  /** Condiciones de la promoción en la tienda del distribuidor; sin ella se muestra la nota del portal de clientes. */
  promo_nota?: string | null;
  /** Disponible en el depósito elegido (tienda del distribuidor); undefined = no se muestra. */
  disponible?: number | null;
  /** Ficha del vino (0063); vacío = no se muestra. `miniatura` = copia de 480 px para tarjetas y renglones. */
  miniatura?: string | null; cosecha?: number | null; graduacion?: number | null; crianza?: string | null;
  notas_cata?: string | null; maridaje?: string | null; destacado?: boolean; nuevo?: boolean;
};

/** Adónde llevan los enlaces del carrito y qué aclara su pie: cambia entre el portal de clientes y la tienda del distribuidor. */
export type RutasCarrito = { catalogo: string; confirmar: string; nota: string };
const RUTAS_CLIENTE: RutasCarrito = { catalogo: '/cliente', confirmar: '/cliente/pedidos/nuevo', nota: 'No se paga en línea: tu distribuidor confirma el precio final y la entrega.' };

type Aviso = { clave: number; texto: string; antes?: Carrito };
type Ctx = {
  carrito: Carrito; productos: Map<string, ProductoTienda>; listo: boolean;
  agregar: (p: ProductoTienda, unidades: number, origen?: HTMLElement | null) => void;
  cambiar: (p: ProductoTienda, unidades: number) => void;
  vaciar: () => void;
  abierto: boolean; abrir: (v: boolean) => void;
  rutas: RutasCarrito; enCuenta: boolean;
};
const C = createContext<Ctx | null>(null);
export const useCarrito = () => {
  const c = useContext(C);
  if (!c) throw new Error('useCarrito fuera de CarritoProvider');
  return c;
};

const quieto = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function CarritoProvider({ clienteId, clave: claveDada, rutas = RUTAS_CLIENTE, productos, enCuenta = false, children }: {
  clienteId?: string; clave?: string; rutas?: RutasCarrito; productos: ProductoTienda[];
  /** Guardarlo también en la cuenta (0062): el cliente del portal y el distribuidor en su propia tienda. Los internos no. */
  enCuenta?: boolean; children: ReactNode;
}) {
  const clave = claveDada ?? claveCarrito(clienteId ?? '');
  // Marca de «cambió acá y todavía no se subió»: si está, al abrir gana lo del dispositivo y se sube.
  const sinSubir = `${clave}:sin-subir`;
  const tocado = useRef(false);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subir = useCallback(async (c: Carrito) => {
    try {
      const r = await guardarCarritoCuenta(c);
      if (r.ok) localStorage.removeItem(sinSubir);
    } catch { /* sin señal: queda marcado y se sube al volver */ }
  }, [sinSubir]);
  const mapa = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos]);
  const ids = useMemo(() => new Set(mapa.keys()), [mapa]);
  const porCaja = useCallback((id: string) => mapa.get(id)?.por_caja ?? 1, [mapa]);
  const [carrito, setCarrito] = useState<Carrito>([]);
  const ref = useRef<Carrito>([]); // lo último guardado, para encadenar varias sumas seguidas
  const [listo, setListo] = useState(false);
  const [abierto, abrir] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [vuelo, setVuelo] = useState<{ clave: number; x: number; y: number; dx: number; dy: number } | null>(null);

  // Se lee del dispositivo al montar y se sigue lo que cambie en otra pestaña.
  useEffect(() => {
    const guardado = leer(localStorage.getItem(clave));
    ref.current = ajustarACajas(disponibles(guardado, ids), porCaja);
    setCarrito(ref.current);
    setListo(true);
    // Lo que estaba guardado y ya no está en la lista se quita, pero se avisa (no en silencio).
    const quitados = guardado.filter((r) => !ids.has(r.producto_id)).length;
    if (quitados) {
      try { localStorage.setItem(clave, JSON.stringify(ref.current)); } catch { /* nada */ }
      setAviso({ clave: Date.now(), texto: quitados === 1 ? 'Un vino de tu carrito ya no está en la lista y se quitó.' : `${quitados} vinos de tu carrito ya no están en la lista y se quitaron.` });
    }
    const otra = (e: StorageEvent) => { if (e.key === clave) { ref.current = ajustarACajas(disponibles(leer(e.newValue), ids), porCaja); setCarrito(ref.current); } };
    window.addEventListener('storage', otra);
    // En la cuenta: lo guardado ahí gana, salvo que acá haya algo sin subir. Si la cuenta está vacía, se sube lo de acá.
    let vigente = true;
    const alVolver = () => { if (localStorage.getItem(sinSubir) === '1') subir(ref.current); };
    if (enCuenta) {
      window.addEventListener('online', alVolver);
      if (localStorage.getItem(sinSubir) === '1') subir(ref.current);
      else {
        leerCarritoCuenta().then((r) => {
          if (!vigente || !r.ok || tocado.current) return;
          if (r.renglones.length) {
            ref.current = ajustarACajas(disponibles(r.renglones, ids), porCaja);
            setCarrito(ref.current);
            try { localStorage.setItem(clave, JSON.stringify(ref.current)); } catch { /* nada */ }
          } else if (ref.current.length) subir(ref.current);
        }).catch(() => { /* sin señal: sigue lo del dispositivo */ });
      }
    }
    return () => { vigente = false; window.removeEventListener('storage', otra); window.removeEventListener('online', alVolver); };
  }, [clave, ids, porCaja, enCuenta, sinSubir, subir]);

  const guardar = useCallback((c: Carrito) => {
    ref.current = c;
    tocado.current = true;
    setCarrito(c);
    try { localStorage.setItem(clave, JSON.stringify(c)); } catch { /* sin espacio: queda en memoria */ }
    if (!enCuenta) return;
    try { localStorage.setItem(sinSubir, '1'); } catch { /* nada */ }
    if (espera.current) clearTimeout(espera.current);
    // vaciar se sube enseguida (puede venir justo antes de cambiar de pantalla); el resto, un momento después del último toque
    if (!c.length) subir(c);
    else espera.current = setTimeout(() => subir(ref.current), 800);
  }, [clave, enCuenta, sinSubir, subir]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  const agregar = useCallback((p: ProductoTienda, unidades: number, origen?: HTMLElement | null) => {
    const antes = ref.current;
    unidades = aCajaCompleta(unidades, p.por_caja); // siempre cajas cerradas
    guardar(sumar(antes, p.id, unidades));
    setAviso({ clave: Date.now(), texto: `Sumaste ${enCajas(unidades, p.por_caja)} de ${p.marca} ${p.nombre}`, antes });
    const destino = [...document.querySelectorAll('[data-carrito-destino]')].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0);
    if (origen && destino && !quieto()) {
      const r = origen.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      setVuelo({ clave: Date.now(), x, y, dx: destino.left + destino.width / 2 - x, dy: destino.top + destino.height / 2 - y });
    }
  }, [guardar]);

  const cambiar = useCallback((p: ProductoTienda, unidades: number) => {
    const antes = ref.current;
    guardar(fijar(antes, p.id, aCajaCompleta(unidades, p.por_caja)));
    if (unidades <= 0) setAviso({ clave: Date.now(), texto: `Quitaste ${p.marca} ${p.nombre}`, antes });
  }, [guardar]);

  useEffect(() => {
    if (!vuelo) return;
    const t = setTimeout(() => setVuelo(null), 900); // por si el navegador no avisa el fin de la animación
    return () => clearTimeout(t);
  }, [vuelo]);

  const vaciar = useCallback(() => guardar([]), [guardar]);

  const valor = useMemo(() => ({ carrito, productos: mapa, listo, agregar, cambiar, vaciar, abierto, abrir, rutas, enCuenta }), [carrito, mapa, listo, agregar, cambiar, vaciar, abierto, rutas, enCuenta]);

  return (
    <C.Provider value={valor}>
      {children}
      {abierto && <PanelCarrito />}
      {vuelo && (
        <span key={vuelo.clave} aria-hidden onAnimationEnd={() => setVuelo(null)}
          className="svi-vuelo pointer-events-none fixed z-[70] h-5 w-5 rounded-full bg-primary ring-2 ring-card"
          style={{ left: vuelo.x - 10, top: vuelo.y - 10, ['--dx' as string]: `${vuelo.dx}px`, ['--dy' as string]: `${vuelo.dy}px` }} />
      )}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[65] flex justify-center px-4 md:bottom-6">
        {aviso && (
          <div key={aviso.clave} role="status" className="svi-aviso pointer-events-auto flex max-w-md items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-sm text-foreground shadow-lift">
            <span className="min-w-0 flex-1">{aviso.texto}</span>
            {aviso.antes && (
              <button type="button" onClick={() => { guardar(aviso.antes!); setAviso(null); }}
                className="inline-flex min-h-[44px] items-center rounded-md px-2 font-semibold text-primary hover:underline">Deshacer</button>
            )}
            <button type="button" aria-label="Cerrar aviso" onClick={() => setAviso(null)} className="inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"><X className="h-4 w-4" /></button>
          </div>
        )}
      </div>
    </C.Provider>
  );
}

/** Botón del carrito con contador de botellas, siempre visible en el encabezado (celular y PC). */
export function BotonCarrito() {
  const { carrito, abrir, listo } = useCarrito();
  const n = botellas(carrito);
  return (
    <button type="button" onClick={() => abrir(true)} aria-label={`Tu pedido: ${n} ${n === 1 ? 'botella' : 'botellas'}`}
      className="relative inline-flex h-11 lg:h-10 items-center gap-2 rounded-lg border border-border bg-card px-2.5 text-sm font-medium text-foreground transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3">
      <ShoppingBag className="h-[18px] w-[18px]" aria-hidden data-carrito-destino="" />
      <span className="hidden sm:inline">Tu pedido</span>
      {listo && n > 0 && (
        <span key={n} className="svi-pop absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold tabular-nums text-primary-foreground">{n > 999 ? '999+' : n}</span>
      )}
    </button>
  );
}

/** − cajas +: en la tienda se compra por caja cerrada. Recibe y devuelve botellas (cajas × botellas por caja). */
export function SelectorCantidad({ valor, porCaja = 1, alCambiar, etiqueta, max = 9999 }: { valor: number; porCaja?: number; alCambiar: (v: number) => void; etiqueta: string; max?: number }) {
  const paso = Math.max(1, porCaja);
  const n = Math.round(valor / paso);
  const tope = Math.floor(max / paso);
  const que = paso > 1 ? 'cajas' : 'botellas';
  const una = paso > 1 ? 'Una caja' : 'Una botella';
  const b = 'grid h-11 w-11 place-items-center text-foreground transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-40';
  return (
    <div role="group" aria-label={`${que[0].toUpperCase() + que.slice(1)} de ${etiqueta}`} className="inline-flex items-center overflow-hidden rounded-lg border border-border bg-card">
      <button type="button" className={b} aria-label={`${una} menos de ${etiqueta}`} onClick={() => alCambiar((n - 1) * paso)}><Minus className="h-4 w-4" /></button>
      <label className="flex h-11 items-center gap-1 border-x border-border px-1.5 focus-within:bg-accent/50">
        <input type="number" inputMode="numeric" min={0} max={tope} step={1} value={n} aria-label={`${que[0].toUpperCase() + que.slice(1)} de ${etiqueta}`}
          onChange={(e) => alCambiar(Math.max(0, Math.floor(Number(e.target.value) || 0)) * paso)}
          className="h-full w-9 bg-transparent text-center text-sm font-semibold tabular-nums text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
        {paso > 1 && <span className="text-xs text-muted-foreground" aria-hidden>{n === 1 ? 'caja' : 'cajas'}</span>}
      </label>
      <button type="button" className={b} aria-label={`${una} más de ${etiqueta}`} disabled={n >= tope} onClick={() => alCambiar((n + 1) * paso)}><Plus className="h-4 w-4" /></button>
    </div>
  );
}

/** Controles de la tarjeta: «Agregar una caja» y, ya en el pedido, la cantidad editable. */
export function ControlProducto({ id }: { id: string }) {
  const { carrito, productos, agregar, cambiar, listo } = useCarrito();
  const p = productos.get(id);
  const boton = useRef<HTMLButtonElement>(null);
  if (!p) return null;
  const u = carrito.find((r) => r.producto_id === id)?.unidades ?? 0;
  const nombre = `${p.marca} ${p.nombre}`;
  if (!listo || u === 0) {
    return (
      <button ref={boton} type="button" onClick={() => agregar(p, p.por_caja, boton.current)} aria-label={`Agregar una caja de ${nombre}`}
        className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-card px-3 text-sm font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Plus className="h-4 w-4" aria-hidden /> {p.por_caja > 1 ? `Agregar caja x ${p.por_caja}` : 'Agregar'}
      </button>
    );
  }
  return (
    <div className="space-y-1.5">
      <SelectorCantidad valor={u} porCaja={p.por_caja} alCambiar={(v) => cambiar(p, v)} etiqueta={nombre} />
      <p className="text-xs text-muted-foreground">En tu pedido: {enCajas(u, p.por_caja)}</p>
    </div>
  );
}

/** Panel lateral «Tu pedido» (pantalla completa en el celular). */
function PanelCarrito() {
  const { carrito, productos, cambiar, abrir, rutas, enCuenta } = useCarrito();
  const cerrarRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cerrarRef.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') abrir(false); };
    document.addEventListener('keydown', esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev; };
  }, [abrir]);
  const precio = (id: string) => productos.get(id)?.precio ?? null;
  const t = total(carrito, precio);
  const n = botellas(carrito);
  return (
    <div className="fixed inset-0 z-[60] font-svi">
      <button type="button" aria-label="Cerrar" tabIndex={-1} onClick={() => abrir(false)} className="absolute inset-0 bg-[rgb(20_10_14/0.45)] backdrop-blur-[2px]" />
      <aside role="dialog" aria-modal="true" aria-label="Tu pedido" className="svi-panel absolute inset-y-0 right-0 flex w-full flex-col border-l border-border bg-background shadow-lift sm:max-w-md">
        <header className="flex items-start gap-3 border-b border-border px-6 py-5">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-3xl font-semibold text-foreground">Tu pedido</h2>
            <p className="mt-1 text-sm text-muted-foreground">{n === 0 ? 'Todavía no sumaste vinos.' : `${n} ${n === 1 ? 'botella' : 'botellas'} · cambiá las cantidades acá mismo.`}</p>
          </div>
          <button ref={cerrarRef} type="button" onClick={() => abrir(false)} aria-label="Cerrar tu pedido" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><X className="h-4 w-4" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-2">
          {carrito.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 py-12 text-center">
              <ShoppingBag className="h-10 w-10 text-muted-foreground" aria-hidden />
              <p className="font-display text-2xl text-foreground">Tu pedido está vacío</p>
              <p className="max-w-xs text-sm text-muted-foreground">Elegí vinos del catálogo y sumá las cajas que necesites.</p>
              <Link href={rutas.catalogo} onClick={() => abrir(false)} className="mt-2 inline-flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">Ir al catálogo</Link>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {carrito.map((r) => {
                const p = productos.get(r.producto_id)!;
                const nombre = `${p.marca} ${p.nombre}`;
                return (
                  <li key={r.producto_id} className="svi-aparecer grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 py-4">
                    <FotoProducto p={p} className="row-span-2 h-20" chica />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{nombre}</p>
                      <p className="text-xs text-muted-foreground">{p.precio == null ? 'Precio a confirmar' : `${pesos(p.precio)} la botella`} · {enCajas(r.unidades, p.por_caja)}</p>
                      <AvisoSinStock situacion={p.situacion} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1">
                        <SelectorCantidad valor={r.unidades} porCaja={p.por_caja} alCambiar={(v) => cambiar(p, v)} etiqueta={nombre} />
                        <button type="button" onClick={() => cambiar(p, 0)} aria-label={`Quitar ${nombre}`} className="inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-foreground">{p.precio == null ? '—' : pesos(p.precio * r.unidades)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {carrito.length > 0 && (
          <footer className="space-y-3 border-t border-border px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="flex items-end justify-between gap-3">
              <span className="text-sm text-muted-foreground">Total de referencia</span>
              <span className="font-display text-3xl font-semibold tabular-nums text-foreground">{t == null ? 'A confirmar' : pesos(t)}</span>
            </div>
            <p className="text-xs text-muted-foreground">{rutas.nota}{enCuenta ? ' Tu carrito queda guardado en tu cuenta: lo ves igual desde otro dispositivo.' : ''}</p>
            <Link href={rutas.confirmar} onClick={() => abrir(false)} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary text-base font-medium text-primary-foreground hover:bg-primary/90">
              Revisar y confirmar <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </footer>
        )}
      </aside>
    </div>
  );
}
