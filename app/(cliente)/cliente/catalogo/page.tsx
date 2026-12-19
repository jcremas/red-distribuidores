import { sesionCliente } from '@/lib/auth';
import { pesos } from '@/lib/format';
import type { PrecioCliente } from '@/lib/portal';
import { Card, PageHeader, Tabla, Vacio } from '@/components/ui';
import { ExportarCSV } from '@/components/client';

export default async function Catalogo() {
  const { supabase, cliente } = await sesionCliente();
  const { data } = await supabase.rpc('precios_cliente');
  const P = (data ?? []) as PrecioCliente[];
  const marcas = [...new Set(P.map((p) => p.marca))];
  const conLista = P.some((p) => p.precio_lista != null);
  // Con lista asignada, su precio (y el sugerido mayorista para lo que no esté en la lista), igual que en el pedido
  const precio = (p: PrecioCliente) => p.precio_lista ?? p.precio_sugerido_mayorista;
  const caja = (p: PrecioCliente) => (precio(p) == null ? null : Number(precio(p)) * p.unidades_por_caja);
  const etq = conLista ? 'Tu precio' : 'Mayorista';

  return (
    <>
      <PageHeader
        titulo="Catálogo y precios"
        sub={conLista
          ? `“Tu precio” es el de la lista que ${cliente.distribuidor} tiene para tu comercio. El precio final te lo confirma en cada pedido.`
          : `Precios sugeridos por la bodega para la red de ${cliente.distribuidor}. El precio final lo acordás con tu distribuidor.`}
        acciones={
          <ExportarCSV
            nombre="catalogo"
            filas={P.map((p) => ({
              Marca: p.marca,
              Producto: p.nombre,
              SKU: p.sku,
              'Unidades por caja': p.unidades_por_caja,
              [`${etq} por unidad`]: precio(p) ?? '',
              [`${etq} por caja`]: caja(p) ?? '',
              'Público por unidad': p.precio_sugerido_publico ?? '',
            }))}
          />
        }
      />
      {marcas.map((m) => (
        <Card key={m} titulo={m} className="mb-6">
          <Tabla>
            <thead>
              <tr><th>Producto</th><th>Presentación</th><th className="num">{etq} x unidad</th><th className="num">{etq} x caja</th><th className="num">Público sugerido x unidad</th></tr>
            </thead>
            <tbody>
              {P.filter((p) => p.marca === m).map((p) => (
                <tr key={p.producto_id}>
                  <td>{p.nombre}<div className="text-xs text-neutral-400">{[p.varietal, p.linea].filter(Boolean).join(' · ') || p.sku}</div></td>
                  <td>{p.formato_ml} ml · caja x {p.unidades_por_caja}</td>
                  <td className="num font-medium">{precio(p) == null ? <span className="text-neutral-400">Consultar</span> : pesos(precio(p))}</td>
                  <td className="num">{caja(p) == null ? '—' : pesos(caja(p))}</td>
                  <td className="num">{p.precio_sugerido_publico == null ? '—' : pesos(p.precio_sugerido_publico)}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        </Card>
      ))}
      {!P.length && <Card><Vacio>Tu distribuidor todavía no tiene una lista de precios asignada. Consultale directamente.</Vacio></Card>}
    </>
  );
}
