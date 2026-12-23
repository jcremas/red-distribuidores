import { sesionCliente } from '@/lib/auth';
import { PageHeader } from '@/components/ui';
import { StockBodega, type DepositoRed, type FilaStockRed } from '@/components/stock-bodega';

export default async function StockBodegaCliente() {
  const { supabase, cliente } = await sesionCliente();
  const [{ data: filas }, { data: deps }] = await Promise.all([supabase.rpc('stock_red'), supabase.rpc('depositos_red')]);
  return (
    <>
      <PageHeader titulo="Stock de la bodega" sub={`Botellas disponibles en los depósitos de la bodega. Tus pedidos los gestiona ${cliente.distribuidor}.`} />
      <StockBodega filas={(filas ?? []) as FilaStockRed[]} depositos={(deps ?? []) as DepositoRed[]} interno={false} pedirHref="/cliente/pedidos/nuevo" />
    </>
  );
}
