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

type PedidoDistMin = { estado: string; created_at?: string | null; fecha: string; fecha_entrega?: string | null; sin_stock?: boolean | null; estado_stock?: string | null };

/** Circuito del pedido de un distribuidor a la bodega: solicitado → confirmado → entregado (o anulado). */
export function seguimientoDistribuidor(p: PedidoDistMin): Seguimiento {
  const etapas: Etapa[] = [
    { id: 'enviado', texto: 'Solicitado', detalle: 'El distribuidor pide a la bodega', en: p.created_at ?? p.fecha },
    { id: 'confirmado', texto: 'Confirmado', detalle: 'La bodega lo confirma', en: null },
    { id: 'entregado', texto: 'Entregado', en: p.fecha_entrega ?? null },
  ];
  if (p.estado === 'anulado') return { etapas, actual: 0, corte: { estado: 'anulado', texto: 'Pedido anulado.' } };
  const actual = p.estado === 'entregado' ? 2 : p.estado === 'confirmado' ? 1 : 0;
  return { etapas, actual, corte: null };
}

/** Qué sigue, visto desde la bodega o el distribuidor (no desde el cliente). */
export function siguientePasoInterno(s: Seguimiento, origen: 'cliente' | 'distribuidor', distribuidor: string, interno: boolean) {
  if (s.corte) return null;
  if (origen === 'cliente') {
    return [interno ? 'La bodega lo revisa y lo deriva a un distribuidor.' : 'La bodega lo revisa.', `${interno ? distribuidor : 'Vos'}: confirmar el precio final y la entrega.`, `${interno ? distribuidor : 'Vos'}: entregarlo.`, null][s.actual] ?? null;
  }
  return [interno ? 'La bodega lo confirma.' : 'La bodega te lo confirma.', interno ? 'Entregarlo al distribuidor.' : 'La bodega te lo entrega.', null][s.actual] ?? null;
}
