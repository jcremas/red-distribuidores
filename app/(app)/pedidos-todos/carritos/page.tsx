import Link from 'next/link';
import { sesionInterna } from '@/lib/auth';
import { nf, pesos } from '@/lib/format';
import { fechaHora } from '@/lib/portal';
import { traerTodo } from '@/lib/traer-todo';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { FilaTarjeta, ListaAdaptable } from '@/components/svi/lista';

// Carritos guardados en la cuenta que todavía no se confirmaron (0062, v_carritos_sin_confirmar, solo internos).
// Solo lectura: sirve para llamar al cliente o al distribuidor. Un carrito sin tocar por 90 días ya no figura.
type Carrito = {
  carrito_id: string; tipo: 'cliente' | 'distribuidor'; cliente_id: string | null; cliente: string | null;
  distribuidor_id: string; distribuidor: string; productos: number; botellas: number; total_referencia: number | null; actualizado_en: string;
};

const hace = (iso: string) => {
  const h = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 36e5));
  return h < 1 ? 'hace menos de una hora' : h < 48 ? `hace ${h} h` : `hace ${Math.round(h / 24)} días`;
};

export default async function CarritosSinConfirmar() {
  const { supabase } = await sesionInterna();
  const C = await traerTodo<Carrito>(() => supabase.from('v_carritos_sin_confirmar')
    .select('carrito_id,tipo,cliente_id,cliente,distribuidor_id,distribuidor,productos,botellas,total_referencia,actualizado_en')
    .order('actualizado_en', { ascending: false }).order('carrito_id'));
  const quien = (c: Carrito) => c.tipo === 'cliente' ? c.cliente ?? 'Cliente' : c.distribuidor;
  const ficha = (c: Carrito) => c.tipo === 'cliente' && c.cliente_id ? `/clientes/${c.cliente_id}` : `/distribuidores/${c.distribuidor_id}`;

  return (
    <div className="font-svi">
      <Encabezado sobre="Red · Ventas" titulo="Carritos sin confirmar"
        bajada="Lo que clientes y distribuidores dejaron armado en la tienda y todavía no enviaron. El total es de referencia, con los precios de hoy."
        acciones={<Link href="/pedidos-todos" className={BOTON.borde}>← Pedidos</Link>} />
      {!C.length ? (
        <Vacio titulo="No hay carritos sin confirmar" texto="Cuando alguien deje vinos en el carrito sin enviar el pedido, aparece acá." />
      ) : (
        <ListaAdaptable
          tabla={
            <table className="tabla w-full text-sm">
              <thead><tr><th>Quién</th><th>Distribuidor</th><th className="text-right">Productos</th><th className="text-right">Botellas</th><th className="text-right">Total de referencia</th><th>Último cambio</th></tr></thead>
              <tbody>
                {C.map((c) => (
                  <tr key={c.carrito_id}>
                    <td><Link href={ficha(c)} className="font-medium text-foreground hover:underline">{quien(c)}</Link> <Insignia tono={c.tipo === 'cliente' ? 'info' : 'neutro'}>{c.tipo === 'cliente' ? 'Cliente' : 'Distribuidor'}</Insignia></td>
                    <td className="text-muted-foreground">{c.distribuidor}</td>
                    <td className="text-right tabular-nums">{nf(c.productos)}</td>
                    <td className="text-right tabular-nums">{nf(c.botellas)}</td>
                    <td className="text-right tabular-nums">{c.total_referencia == null ? '—' : pesos(c.total_referencia)}</td>
                    <td className="text-muted-foreground" title={fechaHora(c.actualizado_en)}>{hace(c.actualizado_en)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={C.map((c) => (
            <FilaTarjeta key={c.carrito_id} href={ficha(c)} titulo={quien(c)}
              detalle={`${c.tipo === 'cliente' ? `Cliente de ${c.distribuidor}` : 'Distribuidor'} · ${nf(c.botellas)} botellas · ${hace(c.actualizado_en)}`}
              cifra={c.total_referencia == null ? undefined : pesos(c.total_referencia)} />
          ))} />
      )}
    </div>
  );
}
