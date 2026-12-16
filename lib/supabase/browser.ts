import { createBrowserClient } from '@supabase/ssr';

/** Cliente de Supabase en el navegador, con la sesión del usuario (solo para subir archivos a Storage). */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
