import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from './supabase/server';

export type Rol = 'pendiente' | 'admin' | 'vendedor' | 'distribuidor';
export type TipoDistribuidor = 'distribuidor' | 'revendedor_directo';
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
 */
export const sesion = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: perfil } = await supabase.from('perfiles').select('*').eq('id', user.id).single<Perfil>();
  const p: Perfil = perfil ?? { id: user.id, nombre: user.email ?? '', email: user.email ?? null, rol: 'pendiente', distribuidor_id: null, activo: true };
  const interno = p.activo && (p.rol === 'admin' || p.rol === 'vendedor');
  const esDistribuidor = p.activo && p.rol === 'distribuidor';
  // Portal: a qué distribuidor pertenece y de qué tipo es (el revendedor directo ve un portal reducido)
  let distribuidor: { razon_social: string; tipo: TipoDistribuidor } | null = null;
  if (esDistribuidor && p.distribuidor_id) {
    const { data } = await supabase.from('distribuidores').select('razon_social,tipo').eq('id', p.distribuidor_id).single();
    distribuidor = data ? { razon_social: data.razon_social, tipo: (data.tipo ?? 'distribuidor') as TipoDistribuidor } : null;
  }
  const esDirecto = distribuidor?.tipo === 'revendedor_directo';
  return { supabase, user, perfil: p, interno, esDistribuidor, esDirecto, distribuidor, admin: p.activo && p.rol === 'admin' };
});

/** Para páginas solo del equipo interno. */
export async function sesionInterna() {
  const s = await sesion();
  if (!s.interno) redirect('/');
  return s;
}
