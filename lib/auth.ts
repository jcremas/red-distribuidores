import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from './supabase/server';

export type Rol = 'pendiente' | 'admin' | 'vendedor' | 'distribuidor';
export type Perfil = {
  id: string;
  nombre: string;
  email: string | null;
  rol: Rol;
  distribuidor_id: string | null;
  activo: boolean;
};

/**
 * Devuelve el cliente de Supabase y el perfil del usuario logueado.
 * `cache`: el layout y la página comparten una sola consulta por pedido.
 * `getClaims` valida el token sin ir al servidor de Auth cuando las claves de firma son asimétricas.
 */
export const sesion = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect('/login');
  const user = { id: claims.sub, email: (claims.email as string | undefined) ?? null };
  const { data: perfil } = await supabase.from('perfiles').select('*').eq('id', user.id).single<Perfil>();
  const p: Perfil = perfil ?? { id: user.id, nombre: user.email ?? '', email: user.email ?? null, rol: 'pendiente', distribuidor_id: null, activo: true };
  const interno = p.activo && (p.rol === 'admin' || p.rol === 'vendedor');
  const esDistribuidor = p.activo && p.rol === 'distribuidor';
  return { supabase, user, perfil: p, interno, esDistribuidor, admin: p.activo && p.rol === 'admin' };
});

/** Para páginas solo del equipo interno. */
export async function sesionInterna() {
  const s = await sesion();
  if (!s.interno) redirect('/');
  return s;
}
