import { sesionCliente } from '@/lib/auth';

import { conEnlaces, type Recurso } from '@/lib/material';
import type { PrecioCliente } from '@/lib/portal';

import { ListaMaterial } from '@/components/material';
import { Encabezado } from '@/components/svi/pagina';

export default async function MaterialCliente() {
  const { supabase } = await sesionCliente();
  const [{ data }, { data: precios }] = await Promise.all([
    supabase.from('recursos').select('*').order('titulo'),
    supabase.rpc('precios_cliente'),
  ]);
  const recursos = await conEnlaces(supabase, (data ?? []) as Recurso[]);
  const productos = Object.fromEntries(((precios ?? []) as PrecioCliente[]).map((p) => [p.producto_id, p.nombre]));
  return (
    <>
      <Encabezado sobre="Portal de clientes" titulo="Material" bajada="Fichas técnicas, fotos, logos y presentaciones de la bodega para tu comercio" />
      <ListaMaterial recursos={recursos} productos={productos} />
    </>
  );
}
