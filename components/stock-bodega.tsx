import Link from 'next/link';
import { Vacio } from '@/components/ui';
import { cajas, cant } from '@/lib/format';
import { Insignia } from '@/components/svi/insignias';
import { Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';

export type FilaStockRed = {
  deposito_id: string;
  deposito: string;
  producto_id: string;
  sku: string;
  nombre: string;
  marca: string | null;
  unidades_por_caja: number;
  stock: number | null;
  reservado: number | null;
  disponible: number;
};
export type DepositoRed = { id: string; nombre: string; direccion: string | null };

/** Stock de los depósitos de la bodega visibles para la red (stock_red()). Los internos ven además stock y reservado. */
export function StockBodega({ filas, depositos, interno, pedirHref }: { filas: FilaStockRed[]; depositos: DepositoRed[]; interno: boolean; pedirHref?: string }) {
  if (!depositos.length) return <Panel><Vacio>La bodega todavía no publicó el stock de sus depósitos.</Vacio></Panel>;
  return (
    <div className="space-y-6">
      {depositos.map((d) => {
        const fs = filas.filter((f) => f.deposito_id === d.id);
        return (
          <Panel
            key={d.id}
            titulo={d.nombre}
            accion={pedirHref ? <Link href={`${pedirHref}?dep=${d.id}`} className="btn-sec text-xs">Pedir de este depósito</Link> : undefined}
          >
            {d.direccion && <p className="mb-2 text-xs text-muted-foreground">Retiro en: {d.direccion}</p>}
            <TablaApilada>
              <thead>
                <tr>
                  <th>Marca</th><th>Producto</th><th>SKU</th>
                  {interno && <><th className="num">Stock</th><th className="num">Reservado</th></>}
                  <th className="num">Disponible</th>
                </tr>
              </thead>
              <tbody>
                {fs.map((f) => (
                  <tr key={f.producto_id}>
                    <td>{f.marca}</td>
                    <td>{f.nombre}</td>
                    <td className="font-mono text-xs">{f.sku}</td>
                    {interno && <><td className="num">{cant(f.stock)}</td><td className="num">{cant(f.reservado)}</td></>}
                    <td className="num font-medium">
                      {f.disponible > 0 ? <>{cant(f.disponible)} u.<div className="text-xs font-normal text-muted-foreground">{cajas(f.disponible, f.unidades_por_caja)}</div></> : <Insignia tono="neutro">Sin stock</Insignia>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
            {!fs.length && <Vacio>Sin stock en este depósito.</Vacio>}
          </Panel>
        );
      })}
      <p className="text-xs text-muted-foreground">
        Disponible = stock menos lo reservado por pedidos ya hechos. Si necesitás más de lo disponible igual podés pedirlo: la parte que falta va a un pedido sin stock con la fecha en que lo necesitás y la bodega te responde.
      </p>
    </div>
  );
}
