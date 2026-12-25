'use client';

import { useMemo, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { exportarCompleto } from '@/app/(app)/exportar';

export function Enviar({ children, confirmar, variante = 'primario' }: { children: React.ReactNode; confirmar?: string; variante?: 'primario' | 'secundario' | 'peligro' }) {
  const { pending } = useFormStatus();
  const cls = variante === 'primario' ? 'btn' : variante === 'peligro' ? 'btn-peligro' : 'btn-sec';
  return (
    <button
      type="submit"
      className={cls}
      disabled={pending}
      onClick={(e) => {
        if (confirmar && !window.confirm(confirmar)) e.preventDefault();
      }}
    >
      {pending ? 'Guardando…' : children}
    </button>
  );
}

export type ProductoOpcion = {
  id: string;
  nombre: string;
  sku: string;
  precio?: number | null;
  firme?: number;
  consignacion?: number;
};

type Linea = { producto_id: string; cantidad: string; modalidad: 'firme' | 'consignacion'; precio: string };

/**
 * Editor de renglones de productos. Serializa en un input oculto "items" (JSON).
 * - conModalidad: permite elegir firme / consignación (ventas, devoluciones)
 * - conPrecio: permite cargar precio por renglón
 * - mostrarStock: muestra stock disponible por modalidad
 */
export function ItemsEditor({
  productos,
  conModalidad = false,
  conPrecio = false,
  etiquetaPrecio = 'Precio',
  mostrarStock = false,
}: {
  productos: ProductoOpcion[];
  conModalidad?: boolean;
  conPrecio?: boolean;
  etiquetaPrecio?: string;
  mostrarStock?: boolean;
}) {
  const [lineas, setLineas] = useState<Linea[]>([{ producto_id: '', cantidad: '', modalidad: 'firme', precio: '' }]);
  const porId = useMemo(() => Object.fromEntries(productos.map((p) => [p.id, p])), [productos]);
  const set = (i: number, patch: Partial<Linea>) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const validas = lineas.filter((l) => l.producto_id && Number(l.cantidad) > 0);
  const total = validas.reduce((s, l) => s + Number(l.cantidad) * Number(l.precio || porId[l.producto_id]?.precio || 0), 0);

  return (
    <div className="space-y-2">
      <input
        type="hidden"
        name="items"
        value={JSON.stringify(
          validas.map((l) => ({
            producto_id: l.producto_id,
            cantidad: Number(l.cantidad),
            modalidad: l.modalidad,
            precio: l.precio === '' ? null : Number(l.precio),
          })),
        )}
      />
      {lineas.map((l, i) => {
        const p = porId[l.producto_id];
        const disp = p ? (l.modalidad === 'firme' ? p.firme : p.consignacion) : undefined;
        const excede = mostrarStock && disp !== undefined && Number(l.cantidad) > disp;
        return (
          <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 p-2">
            <select className="input min-w-56 flex-1" value={l.producto_id} onChange={(e) => set(i, { producto_id: e.target.value })}>
              <option value="">Producto…</option>
              {productos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre} ({p.sku})
                </option>
              ))}
            </select>
            {conModalidad && (
              <select className="input w-40" value={l.modalidad} onChange={(e) => set(i, { modalidad: e.target.value as Linea['modalidad'] })}>
                <option value="firme">Firme</option>
                <option value="consignacion">Consignación</option>
              </select>
            )}
            <input
              className={`input w-28 ${excede ? 'border-destructive' : ''}`}
              type="number"
              min={1}
              placeholder="Unidades"
              value={l.cantidad}
              onChange={(e) => set(i, { cantidad: e.target.value })}
            />
            {conPrecio && (
              <input
                className="input w-36"
                type="number"
                min={0}
                step="0.01"
                placeholder={p?.precio ? `${etiquetaPrecio}: ${p.precio}` : etiquetaPrecio}
                value={l.precio}
                onChange={(e) => set(i, { precio: e.target.value })}
              />
            )}
            {mostrarStock && p && (
              <span className={`text-xs ${excede ? 'text-destructive' : 'text-muted-foreground'}`}>
                Disponible: {disp ?? 0}
              </span>
            )}
            <button type="button" className="ml-auto inline-flex min-h-[44px] items-center px-2 text-xs text-muted-foreground hover:text-destructive" onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}>
              Quitar
            </button>
          </div>
        );
      })}
      <div className="flex items-center justify-between">
        <button type="button" className="btn-sec" onClick={() => setLineas((ls) => [...ls, { producto_id: '', cantidad: '', modalidad: 'firme', precio: '' }])}>
          + Agregar producto
        </button>
        <span className="text-sm text-muted-foreground">
          {validas.reduce((s, l) => s + Number(l.cantidad), 0)} unidades
          {total > 0 && <> · {new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(total)} (estimado)</>}
        </span>
      </div>
    </div>
  );
}

export function Imprimir() {
  return (
    <button type="button" className="btn-sec print:hidden" onClick={() => window.print()}>
      Imprimir / PDF
    </button>
  );
}

/** Descarga una tabla como CSV (se abre en Excel) */
function descargarCSV(nombre: string, filas: Record<string, unknown>[]) {
  const cols = Object.keys(filas[0]);
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '\ufeff' + [cols.join(';'), ...filas.map((f) => cols.map((c) => esc(f[c])).join(';'))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${nombre}.csv`;
  a.click();
}

/**
 * Botón «Exportar a Excel» (CSV con ;).
 * - `filas`: exporta esas filas (solo para conjuntos que la pantalla ya trae completos).
 * - `exportar`: pide al servidor TODOS los registros que cumplen los filtros (en tandas de 1000),
 *   aunque la pantalla muestre solo los últimos. Usar en toda lista con tope.
 */
export function ExportarCSV({ nombre, filas, exportar }: { nombre: string; filas?: Record<string, unknown>[]; exportar?: { clave: string; filtros?: Record<string, string | undefined> } }) {
  const [estado, setEstado] = useState<{ cargando?: boolean; aviso?: string; error?: boolean }>({});
  return (
    <span className="inline-flex flex-wrap items-center gap-2 print:hidden">
      <button
        type="button"
        className="btn-sec"
        disabled={estado.cargando}
        aria-busy={estado.cargando || undefined}
        onClick={async () => {
          if (!exportar) {
            if (filas?.length) descargarCSV(nombre, filas);
            return;
          }
          setEstado({ cargando: true });
          const r = await exportarCompleto(exportar.clave, exportar.filtros ?? {}).catch(() => ({ ok: false as const, error: 'No se pudo exportar. Probá de nuevo.' }));
          if (!r.ok) return setEstado({ aviso: r.error, error: true });
          if (!r.filas.length) return setEstado({ aviso: 'No hay registros para exportar con estos filtros.' });
          descargarCSV(nombre, r.filas);
          setEstado({ aviso: `${r.filas.length.toLocaleString('es-AR')} renglones exportados` });
        }}
      >
        {estado.cargando ? 'Preparando…' : 'Exportar a Excel'}
      </button>
      {estado.aviso && <span role="status" className={`text-xs ${estado.error ? 'text-destructive' : 'text-muted-foreground'}`}>{estado.aviso}</span>}
    </span>
  );
}

export type OpcionDeposito = { valor: string; etiqueta: string; unidad: string; disponible?: number };
type LineaDep = { valor: string; cantidad: string };

/**
 * Renglones de productos e insumos para depósitos (ingresos, ajustes, traslados).
 * valor = "p:<producto_id>" o "i:<insumo_id>". Serializa en el input oculto "items".
 * permitirNegativo: para ajustes (una cantidad negativa descuenta).
 */
export function ItemsDeposito({ opciones, permitirNegativo = false }: { opciones: OpcionDeposito[]; permitirNegativo?: boolean }) {
  const [lineas, setLineas] = useState<LineaDep[]>([{ valor: '', cantidad: '' }]);
  const porValor = useMemo(() => Object.fromEntries(opciones.map((o) => [o.valor, o])), [opciones]);
  const set = (i: number, patch: Partial<LineaDep>) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const validas = lineas.filter((l) => l.valor && Number(l.cantidad) !== 0 && l.cantidad !== '');
  const productos = opciones.filter((o) => o.valor.startsWith('p:'));
  const insumos = opciones.filter((o) => o.valor.startsWith('i:'));

  return (
    <div className="space-y-2">
      <input
        type="hidden"
        name="items"
        value={JSON.stringify(
          validas.map((l) => ({
            [l.valor.startsWith('p:') ? 'producto_id' : 'insumo_id']: l.valor.slice(2),
            cantidad: Number(l.cantidad.replace(',', '.')),
          })),
        )}
      />
      {lineas.map((l, i) => {
        const o = porValor[l.valor];
        const excede = !permitirNegativo && o?.disponible !== undefined && Number(l.cantidad) > o.disponible;
        return (
          <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 p-2">
            <select className="input min-w-56 flex-1" value={l.valor} onChange={(e) => set(i, { valor: e.target.value })}>
              <option value="">Producto o insumo…</option>
              {!!productos.length && (
                <optgroup label="Productos terminados">
                  {productos.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
                </optgroup>
              )}
              {!!insumos.length && (
                <optgroup label="Insumos">
                  {insumos.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
                </optgroup>
              )}
            </select>
            <input
              className={`input w-32 ${excede ? 'border-destructive/50' : ''}`}
              type="number"
              step="any"
              min={permitirNegativo ? undefined : 0}
              placeholder={permitirNegativo ? '+ / − cantidad' : 'Cantidad'}
              value={l.cantidad}
              onChange={(e) => set(i, { cantidad: e.target.value })}
            />
            <span className="w-8 text-xs text-muted-foreground">{o?.unidad}</span>
            {o?.disponible !== undefined && (
              <span className={`text-xs ${excede ? 'text-destructive' : 'text-muted-foreground'}`}>Hay: {o.disponible}</span>
            )}
            <button type="button" className="ml-auto text-xs text-muted-foreground hover:text-destructive" onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}>
              Quitar
            </button>
          </div>
        );
      })}
      <button type="button" className="btn-sec" onClick={() => setLineas((ls) => [...ls, { valor: '', cantidad: '' }])}>
        + Agregar renglón
      </button>
    </div>
  );
}

