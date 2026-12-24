// Etapas del seguimiento gráfico. Solo traduce estados y fechas que ya existen: no agrega etapas ni avanza solo.
export type Etapa = { id: string; texto: string; detalle?: string; en: string | null };
export type Seguimiento = { etapas: Etapa[]; actual: number; corte: null | { estado: string; texto: string } };

type PedidoClienteMin = {
  estado: string; enviado_en: string | null; derivado_en: string | null; confirmado_en: string | null; entregado_en: string | null;
  cancelado_en?: string | null; rechazado_en?: string | null; rechazado_por?: string | null; motivo_rechazo?: string | null;
};

const ORDEN_CLIENTE = ['enviado', 'derivado', 'confirmado', 'entregado'] as const;

/** Circuito del pedido de un cliente del portal (0013): enviado → derivado → confirmado → entregado. */
export function seguimientoCliente(p: PedidoClienteMin, distribuidor?: string | null): Seguimiento {
  const etapas: Etapa[] = [
    { id: 'enviado', texto: 'Recibido', detalle: 'La bodega recibe tu pedido', en: p.enviado_en },
    { id: 'derivado', texto: 'Asignado', detalle: distribuidor ? `La bodega se lo pasa a ${distribuidor}` : 'La bodega se lo pasa a tu distribuidor', en: p.derivado_en },
    { id: 'confirmado', texto: 'Confirmado', detalle: 'Tu distribuidor confirma precio y entrega', en: p.confirmado_en },
    { id: 'entregado', texto: 'Entregado', en: p.entregado_en },
  ];
  if (p.estado === 'cancelado' || p.estado === 'rechazado') {
    // Lo último que llegó a pasar, según las fechas registradas
    let actual = -1;
    etapas.forEach((e, i) => { if (e.en) actual = i; });
    const texto = p.estado === 'cancelado'
      ? 'Cancelaste el pedido.'
      : `Rechazado por ${p.rechazado_por === 'distribuidor' ? 'el distribuidor' : 'la bodega'}${p.motivo_rechazo ? `: ${p.motivo_rechazo}` : '.'}`;
    return { etapas, actual, corte: { estado: p.estado, texto } };
  }
  const actual = ORDEN_CLIENTE.indexOf(p.estado as (typeof ORDEN_CLIENTE)[number]);
  if (actual < 0) return { etapas, actual: -1, corte: { estado: p.estado, texto: `Estado: ${p.estado}` } };
  return { etapas, actual, corte: null };
}

/** Qué sigue y quién lo hace, en palabras del cliente. */
export function siguientePaso(s: Seguimiento, distribuidor: string) {
  if (s.corte) return null;
  return ['La bodega lo revisa y se lo pasa a tu distribuidor.', `${distribuidor} te confirma el precio final y la entrega.`, `${distribuidor} te lo entrega.`, null][s.actual] ?? null;
}
