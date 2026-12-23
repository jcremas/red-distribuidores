import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from './supabase/server';

export type Rol = 'pendiente' | 'admin' | 'vendedor' | 'distribuidor' | 'cliente' | 'enologo' | 'operario_bodega';
export type TipoDistribuidor = 'distribuidor' | 'revendedor_directo';
export type Perfil = {
  id: string;
  nombre: string;
  email: string | null;
  rol: Rol;
  distribuidor_id: string | null;
  cliente_id?: string | null;
  activo: boolean;
  recibe_avisos?: boolean;
  jefe_enologia?: boolean;
};

export type PortalCliente = {
  cliente_id: string;
  razon_social: string;
  nombre_fantasia: string | null;
  localidad: string | null;
  distribuidor: string;
  distribuidor_contacto: string | null;
  distribuidor_telefono: string | null;
  distribuidor_email: string | null;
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
  // Cliente de la red (vinoteca que le compra a un distribuidor): portal propio en /cliente
  let cliente: PortalCliente | null = null;
  if (p.activo && p.rol === 'cliente') {
    const { data } = await supabase.rpc('portal_cliente');
    cliente = ((data ?? []) as PortalCliente[])[0] ?? null;
  }
  const esCliente = !!cliente;
  // Bodega (0027): enólogo y operario solo usan el módulo de bodega; admin y vendedor también lo ven
  const soloBodega = p.activo && (p.rol === 'enologo' || p.rol === 'operario_bodega');
  const veBodega = interno || soloBodega;
  const operaBodega = p.activo && (p.rol === 'admin' || p.rol === 'enologo' || p.rol === 'operario_bodega');
  const enologo = p.activo && (p.rol === 'admin' || p.rol === 'enologo');
  // Cortes (0042): los aprueba el jefe de enología (enólogo marcado por el admin) o el admin
  const jefeEnologia = p.activo && (p.rol === 'admin' || (p.rol === 'enologo' && !!p.jefe_enologia));
  return {
    supabase, user, perfil: p, interno, esDistribuidor, esDirecto, distribuidor, esCliente, cliente, admin: p.activo && p.rol === 'admin',
    soloBodega, veBodega, operaBodega, enologo, jefeEnologia,
  };
});

/** Para páginas solo del equipo interno. */
export async function sesionInterna() {
  const s = await sesion();
  if (!s.interno) redirect('/');
  return s;
}

/** Para las páginas de bodega (internos, enólogo y operario). */
export async function sesionBodega() {
  const s = await sesion();
  if (!s.veBodega) redirect('/');
  return s;
}

/** Para las páginas del portal de clientes. */
export async function sesionCliente() {
  const s = await sesion();
  if (!s.esCliente || !s.cliente) redirect('/');
  return { ...s, cliente: s.cliente };
}
