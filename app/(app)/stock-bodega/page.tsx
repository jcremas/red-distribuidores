import { sesion } from '@/lib/auth';


import { StockBodega, type DepositoRed, type FilaStockRed } from '@/components/stock-bodega';
import { Encabezado } from '@/components/svi/pagina';

export default async function StockBodegaPage() {
  const { supabase, interno } = await sesion();
  const [{ data: filas }, { data: deps }] = await Promise.all([supabase.rpc('stock_red'), supabase.rpc('depositos_red')]);
  return (
    <>
      <Encabezado sobre={interno ? 'Red · Ventas' : 'Mi negocio'}
        titulo="Stock de la bodega"
        bajada={interno ? 'Lo que ve la red de los depósitos marcados como visibles (en Depósitos → Datos del depósito)' : 'Botellas disponibles en los depósitos de la bodega para tus pedidos'}
      />
      <StockBodega filas={(filas ?? []) as FilaStockRed[]} depositos={(deps ?? []) as DepositoRed[]} interno={interno} pedirHref="/pedidos/nuevo" />
    </>
  );
}
