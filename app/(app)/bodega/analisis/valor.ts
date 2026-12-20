export const valorAnalisis = (v: number | string | null | undefined, decimales = 2) =>
  v == null || v === '' ? '—' : Number(v).toLocaleString('es-AR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

/** Dirección de la alerta, para mostrarla con texto y no solo con color. */
export const sentidoAlerta = (v: number, p: { alerta_min: number | null; alerta_max: number | null }) =>
  p.alerta_max != null && v > Number(p.alerta_max) ? 'alto' : p.alerta_min != null && v < Number(p.alerta_min) ? 'bajo' : null;
