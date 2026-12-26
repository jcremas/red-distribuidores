import Link from 'next/link';
import { PackageCheck } from 'lucide-react';
import { fecha } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { sesionCompras, cantidad } from '../comun';
import { PanelRecibir } from '../recibir';

// Recepción de mercadería contra órdenes de compra. La usan la bodega (enólogo y operario, sin precios) y la administración.
type Fila = { orden_id: string; numero: number; proveedor: string; fecha_entrega: string; deposito: string; estado: string; orden_item_id: string; descripcion: string; unidad: string; pedido: number; recibido: number };

export default async function Recepciones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; ver?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesionCompras();
  const { data } = await supabase.rpc('ordenes_compra_a_recibir');
  const filas = (data ?? []) as Fila[];
  const ordenes = [...new Map(filas.map((f) => [f.orden_id, f])).values()];
  const hoyIso = new Date().toISOString().slice(0, 10);
  const sel = sp.ver ? ordenes.find((o) => o.orden_id === sp.ver) : null;
  return (
    <div className="font-svi">
      <Encabezado sobre={interno ? 'Administración · Compras' : 'Gestión'} titulo="Recibir mercadería" bajada={`${ordenes.length} ${ordenes.length === 1 ? 'orden de compra' : 'órdenes de compra'} esperando entrega`} />
      <Aviso sp={sp} />
      {!ordenes.length ? <Vacio titulo="Nada por recibir" texto="Cuando compras emita una orden, aparece acá para registrar lo que llega con el remito." /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {ordenes.map((o) => {
            const its = filas.filter((f) => f.orden_id === o.orden_id);
            const atrasada = o.fecha_entrega < hoyIso;
            return (
              <Link key={o.orden_id} href={`/compras/recepciones?ver=${o.orden_id}`} scroll={false} className="card-soft block p-5 transition-shadow hover:shadow-lift">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="truncate font-semibold">{o.proveedor}</p><p className="text-xs text-muted-foreground">OC-{String(o.numero).padStart(5, '0')} · {o.deposito}</p></div>
                  {atrasada ? <Insignia tono="peligro" punto>Atrasada</Insignia> : o.estado === 'parcial' ? <Insignia tono="alerta">En parte</Insignia> : <Insignia tono="info">Esperando</Insignia>}
                </div>
                <ul className="mt-3 space-y-1 text-sm">
                  {its.slice(0, 4).map((i) => <li key={i.orden_item_id} className="flex justify-between gap-2"><span className="truncate text-muted-foreground">{i.descripcion}</span><span className="tabular-nums">{cantidad(Math.max(i.pedido - i.recibido, 0))} {i.unidad}</span></li>)}
                  {its.length > 4 && <li className="text-xs text-muted-foreground">y {its.length - 4} más</li>}
                </ul>
                <p className="mt-3 flex items-center justify-between text-xs text-muted-foreground">Entrega {fecha(o.fecha_entrega)}<span className="inline-flex items-center gap-1 font-medium text-primary"><PackageCheck className="h-3.5 w-3.5" /> Recibir</span></p>
              </Link>
            );
          })}
        </div>
      )}
      {sel && <PanelRecibir o={{ id: sel.orden_id, numero: sel.numero, proveedor: sel.proveedor }} cerrar="/compras/recepciones" volver="/compras/recepciones" />}
    </div>
  );
}
