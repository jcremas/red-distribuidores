// Carrito del portal de clientes. Vive en el dispositivo (localStorage) y guarda solo producto y botellas:
// el precio se toma de precios_cliente() al mostrar y lo fija la base al confirmar (crear_pedido_cliente).
// Sin dependencias: se prueba con node --test (lib/__pruebas__/carrito.test.ts).

export type Renglon = { producto_id: string; unidades: number };
export type Carrito = Renglon[];

export const MAX_UNIDADES = 9999;
const limpiar = (n: number) => Math.max(0, Math.min(MAX_UNIDADES, Math.floor(Number.isFinite(n) ? n : 0)));

/** Suma botellas a un producto (si no estaba, lo agrega al final). */
export function sumar(c: Carrito, producto_id: string, unidades: number): Carrito {
  const i = c.findIndex((r) => r.producto_id === producto_id);
  if (i < 0) return unidades > 0 ? [...c, { producto_id, unidades: limpiar(unidades) }] : c;
  return fijar(c, producto_id, c[i].unidades + unidades);
}

/** Fija las botellas de un producto; 0 lo quita. */
export function fijar(c: Carrito, producto_id: string, unidades: number): Carrito {
  const u = limpiar(unidades);
  if (!c.some((r) => r.producto_id === producto_id)) return u > 0 ? [...c, { producto_id, unidades: u }] : c;
  return u > 0 ? c.map((r) => (r.producto_id === producto_id ? { ...r, unidades: u } : r)) : c.filter((r) => r.producto_id !== producto_id);
}

/** Lee lo guardado descartando lo que no tenga forma de renglón (otra versión, edición a mano). */
export function leer(texto: string | null): Carrito {
  try {
    const v = JSON.parse(texto ?? '[]');
    if (!Array.isArray(v)) return [];
    const vistos = new Set<string>();
    return v
      .filter((r) => r && typeof r.producto_id === 'string' && Number(r.unidades) > 0)
      .map((r) => ({ producto_id: String(r.producto_id), unidades: limpiar(Number(r.unidades)) }))
      .filter((r) => r.unidades > 0 && !vistos.has(r.producto_id) && vistos.add(r.producto_id));
  } catch {
    return [];
  }
}

/** Solo los productos que el cliente puede pedir hoy (los que devuelve precios_cliente). */
export const disponibles = (c: Carrito, ids: Set<string>) => c.filter((r) => ids.has(r.producto_id));

export const botellas = (c: Carrito) => c.reduce((s, r) => s + r.unidades, 0);

/** Total de referencia: null si algún renglón no tiene precio (se muestra «a confirmar»). */
export function total(c: Carrito, precio: (id: string) => number | null) {
  let t = 0;
  for (const r of c) {
    const p = precio(r.producto_id);
    if (p == null) return null;
    t += p * r.unidades;
  }
  return t;
}

/** Lo que se manda a crearPedidoCliente: el mismo formato que el formulario anterior (botellas). */
export const paraEnviar = (c: Carrito) => JSON.stringify(c.map((r) => ({ producto_id: r.producto_id, cantidad: r.unidades })));

/** En la tienda se compra por caja cerrada: lleva las botellas a la caja completa de arriba (7 con caja x 6 → 12). */
export function aCajaCompleta(unidades: number, porCaja: number) {
  const u = limpiar(unidades);
  if (porCaja <= 1 || u === 0) return u;
  return Math.min(Math.ceil(u / porCaja) * porCaja, Math.floor(MAX_UNIDADES / porCaja) * porCaja);
}

/** Pasa todo el carrito a cajas completas (lo guardado antes de esta regla, o un «repetir pedido» con sueltas). */
export const ajustarACajas = (c: Carrito, porCaja: (id: string) => number) =>
  c.map((r) => ({ ...r, unidades: aCajaCompleta(r.unidades, porCaja(r.producto_id)) })).filter((r) => r.unidades > 0);

/** «2 cajas + 3 botellas» a partir de botellas y botellas por caja. */
export function enCajas(unidades: number, porCaja: number) {
  if (porCaja <= 1) return `${unidades} ${unidades === 1 ? 'botella' : 'botellas'}`;
  const cajas = Math.floor(unidades / porCaja);
  const sueltas = unidades % porCaja;
  const p: string[] = [];
  if (cajas) p.push(`${cajas} ${cajas === 1 ? 'caja' : 'cajas'}`);
  if (sueltas) p.push(`${sueltas} ${sueltas === 1 ? 'botella' : 'botellas'}`);
  if (cajas && !sueltas) return `${p[0]} (${unidades} botellas)`;
  return p.join(' + ') || '0 botellas';
}

export const claveCarrito = (clienteId: string) => `svi-carrito:${clienteId}`;
