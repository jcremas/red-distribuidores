import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { Insignia } from '@/components/svi/insignias';
import type { Tono } from '@/components/svi/tonos';

// Compras: lo usan la administración (internos) y la bodega (enólogo y operario piden y reciben, sin ver precios).
export async function sesionCompras() {
  const s = await sesion();
  if (!s.interno && !s.operaBodega) redirect('/');
  return s;
}

const SOL: Record<string, [string, Tono]> = {
  pendiente: ['Por aprobar', 'alerta'], aprobada: ['Aprobada', 'info'], en_compras: ['Cotizando', 'info'],
  ordenada: ['Con OC', 'ok'], rechazada: ['Rechazada', 'peligro'], cancelada: ['Cancelada', 'neutro'],
};
export const ESTADOS_SOLICITUD = Object.keys(SOL);
export const textoSolicitud = (e: string) => SOL[e]?.[0] ?? e;
export function InsigniaSolicitud({ estado }: { estado: string }) {
  const [t, tono] = SOL[estado] ?? [estado, 'neutro'];
  return <Insignia tono={tono}>{t}</Insignia>;
}

const OC: Record<string, [string, Tono]> = {
  borrador: ['Por aprobar', 'alerta'], emitida: ['Emitida', 'vino'], enviada: ['Enviada', 'info'], parcial: ['Recibida en parte', 'alerta'],
  recibida: ['Recibida', 'ok'], cerrada: ['Cerrada', 'ok'], anulada: ['Anulada', 'neutro'],
};
export const ESTADOS_OC = Object.keys(OC);
export const textoOC = (e: string) => OC[e]?.[0] ?? e;
export function InsigniaOC({ estado }: { estado: string }) {
  const [t, tono] = OC[estado] ?? [estado, 'neutro'];
  return <Insignia tono={tono} className={estado === 'anulada' ? 'line-through' : ''}>{t}</Insignia>;
}

export const codigoSC = (n: number) => `SC-${String(n).padStart(4, '0')}`;
export const cantidad = (n: number | string) => Number(n).toLocaleString('es-AR', { maximumFractionDigits: 3 });
export const plata = (n: number | string | null | undefined) =>
  n == null ? '—' : Number(n).toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
export const plataCorta = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e6) return `$ ${(n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e3) return `$ ${(n / 1e3).toLocaleString('es-AR', { maximumFractionDigits: 0 })} mil`;
  return plata(n);
};
export const IVAS = ['21', '10.5', '27', '0'];
export const FORMAS_PAGO = ['Transferencia', 'eCheq', 'Cheque', 'Efectivo', 'Cuenta corriente', 'Anticipado'];
