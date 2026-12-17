import type { SupabaseClient } from '@supabase/supabase-js';

/** URLs firmadas (1 h) de los comprobantes de pago, por ruta. Storage solo firma lo que el usuario puede leer. */
export async function enlacesComprobantes(supabase: SupabaseClient, paths: (string | null | undefined)[]) {
  const lista = [...new Set(paths.filter((p): p is string => !!p))];
  const m = new Map<string, string>();
  if (!lista.length) return m;
  const { data } = await supabase.storage.from('comprobantes').createSignedUrls(lista, 3600);
  for (const d of data ?? []) if (d.path && d.signedUrl) m.set(d.path, d.signedUrl);
  return m;
}
