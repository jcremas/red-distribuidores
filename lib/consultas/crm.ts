import type { SupabaseClient } from '@supabase/supabase-js';
import { et, hoy } from '@/lib/format';

// Consultas del CRM compartidas por la pantalla (con tope) y la exportación completa.
/* eslint-disable @typescript-eslint/no-explicit-any */

export function hace30Dias() {
  const d = new Date(hoy() + 'T12:00:00');
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

/** Oportunidades abiertas y las cerradas en los últimos 30 días. responsable null = todos. */
export function consultaOportunidades(supabase: SupabaseClient, f: { responsable: string | null; tipo?: string }) {
  let q = supabase.from('v_crm_oportunidades').select('*').or(`estado.eq.abierta,cerrada_en.gte.${hace30Dias()}`).order('updated_at', { ascending: false }).order('id');
  if (f.responsable) q = q.eq('responsable_id', f.responsable);
  if (f.tipo) q = q.eq('tipo_cuenta', f.tipo);
  return q;
}
export const csvOportunidad = (o: any) => ({ Numero: o.numero, Cuenta: o.cuenta, Tipo: et(o.tipo_cuenta), Oportunidad: o.titulo, Etapa: o.etapa, Monto: o.monto_estimado ?? '', Probabilidad: o.probabilidad_efectiva, 'Cierre estimado': o.fecha_cierre_estimada ?? '', Responsable: o.responsable ?? '', 'Ultima actividad': o.ultima_actividad ?? '' });

export function consultaCuentasCrm(supabase: SupabaseClient, f: { tipo?: string; r?: string; inactivas?: string; q?: string }) {
  let q = supabase.from('v_crm_cuentas').select('*').order('nombre').order('id');
  if (f.tipo) q = q.eq('tipo', f.tipo);
  if (f.r) q = q.eq('responsable_id', f.r);
  if (!f.inactivas) q = q.eq('activo', true);
  // Solo letras, números, espacios y signos sueltos: nada que pueda cortar el filtro de PostgREST
  const busca = f.q?.replace(/[^\p{L}\p{N} .'-]/gu, ' ').trim().slice(0, 60);
  if (busca) q = q.or(`nombre.ilike.%${busca}%,localidad.ilike.%${busca}%`);
  return q;
}
export const csvCuentaCrm = (c: any) => ({ Cuenta: c.nombre, Tipo: et(c.tipo), Canal: et(c.canal), Localidad: c.localidad ?? '', Provincia: c.provincia ?? '', Contacto: c.contacto_principal ?? '', Telefono: c.telefono ?? '', Email: c.email ?? '', Responsable: c.responsable ?? '', 'Oportunidades abiertas': c.oportunidades_abiertas, 'Ultima actividad': c.ultima_actividad ?? '' });
