import { createServerClient } from '@supabase/ssr';
import { createClient as createSbClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { fetchVigilado } from '@/lib/fallas-carga-pedido';

/** Cliente con la sesión del usuario: respeta los permisos (RLS). */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      // anota las lecturas que fallan por tiempo o servidor para avisarlo en la pantalla (AvisoFallaCarga)
      global: { fetch: fetchVigilado },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // llamado desde un Server Component: lo resuelve el middleware
          }
        },
      },
    },
  );
}

/** Cliente con permisos totales. SOLO en el servidor y SOLO para administrar usuarios. */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY en las variables de entorno');
  return createSbClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
