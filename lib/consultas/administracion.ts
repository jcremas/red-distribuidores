import type { SupabaseClient } from '@supabase/supabase-js';
import { et } from '@/lib/format';

// Consultas de Pagos y Cheques compartidas por la pantalla (con tope) y la exportación completa.
/* eslint-disable @typescript-eslint/no-explicit-any */

export const VISTAS_CHEQUES: Record<string, { titulo: string; tipo: string; estados?: string[] }> = {
  cartera: { titulo: 'De terceros en cartera', tipo: 'tercero', estados: ['en_cartera', 'depositado'] },
  emitidos: { titulo: 'Propios a debitar', tipo: 'propio', estados: ['emitido'] },
  terceros: { titulo: 'Historial de terceros', tipo: 'tercero' },
  propios: { titulo: 'Historial de propios', tipo: 'propio' },
};
export const vistaCheques = (v?: string) => (v && Object.hasOwn(VISTAS_CHEQUES, v) ? v : 'cartera');

export function consultaCheques(supabase: SupabaseClient, vista: string, opciones?: { count?: 'exact' }) {
  const cfg = VISTAS_CHEQUES[vistaCheques(vista)];
  let q = supabase.from('v_cheques').select('*', opciones).eq('tipo', cfg.tipo).order('fecha_pago', { ascending: !!cfg.estados }).order('id');
  if (cfg.estados) q = q.in('estado', cfg.estados);
  return q;
}
export const csvCheque = (c: any) => ({ Cobro: c.fecha_pago, Numero: c.numero, eCheq: c.echeq ? 'Sí' : '', Banco: c.banco ?? '', Origen: c.distribuidor ?? c.librador ?? '', 'Entregado a': c.entregado_a ?? '', Importe: c.importe, Estado: et(c.estado) });

export function consultaPendientes(supabase: SupabaseClient, todos: boolean, opciones?: { count?: 'exact' }) {
  const q = supabase.from('v_pendientes_pago').select('*', opciones).order('vencimiento').order('cuota').order('id');
  return todos ? q : q.gt('saldo', 0);
}
export const csvPendiente = (p: any) => ({ Vence: p.vencimiento, Concepto: p.concepto, Cuota: p.cuota ? `${p.cuota}/${p.cuotas}` : '', Categoria: et(p.categoria), Beneficiario: p.beneficiario ?? '', Importe: p.importe, Pagado: p.pagado, Saldo: p.saldo, Estado: et(p.estado) });

export const consultaPagosEmitidos = (supabase: SupabaseClient, opciones?: { count?: 'exact' }) =>
  supabase.from('v_pagos_emitidos').select('*', opciones).order('fecha', { ascending: false }).order('created_at', { ascending: false }).order('id');
export const csvPagoEmitido = (p: any) => ({ Fecha: p.fecha, A: p.destinatario, Medio: et(p.medio), Numero: p.numero ?? '', Vence: p.fecha_acreditacion ?? '', Importe: p.importe, Aplicado: p.aplicado, 'Sin aplicar': p.sin_aplicar });
