import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { fecha, pesos } from '@/lib/format';
import { Insignia } from '@/components/svi/insignias';
import { RecorridoPedido } from '@/components/svi/seguimiento';
import { siguientePasoInterno, type Seguimiento } from '@/lib/seguimiento';

export type Fila = {
  key: string; href: string; origen: 'distribuidor' | 'cliente'; numero: number; fecha: string;
  quien: string; distribuidor: string; distribuidor_id: string; estado: string; situacion: 'abierto' | 'entregado' | 'cerrado';
  detalle: string; unidades: number; importe: number; sugerido: boolean;
  seg: Seguimiento; productos: string; para: string | null; hora: string;
  /** Qué tiene que hacer quien mira la lista, si le toca a él (null = le toca a otro o nada). */
  toca: string | null;
};

export function TarjetaPedido({ f, interno }: { f: Fila; interno: boolean }) {
  const paso = siguientePasoInterno(f.seg, f.origen, f.distribuidor || 'El distribuidor', interno);
  return (
    <article className="h-full rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-2xl">Pedido #{f.numero}</h2>
            <Insignia tono={f.origen === 'cliente' ? 'oro' : 'vino'}>{f.origen === 'cliente' ? 'Cliente' : 'Distribuidor'}</Insignia>
          </div>
          <p className="text-sm text-foreground">{f.quien}{f.origen === 'cliente' && f.distribuidor ? <span className="text-muted-foreground"> → {f.distribuidor}</span> : null}</p>
          <p className="text-xs text-muted-foreground">Enviado {f.hora}{f.para ? ` · para el ${fecha(f.para)}` : ''}{f.origen === 'distribuidor' && f.detalle ? ` · ${f.detalle}` : ''}</p>
        </div>
        <div className="text-right">
          <div className="text-lg font-semibold tabular-nums">{pesos(f.importe)}</div>
          <div className="text-xs text-muted-foreground">{f.unidades} botellas{f.sugerido ? ' · estimado' : ''}</div>
        </div>
      </div>
      <div className="mt-4"><RecorridoPedido s={f.seg} compacto /></div>
      {f.toca
        ? <p className="mt-3 rounded-lg border-l-4 border-l-warning bg-warning/10 px-3 py-2 text-sm"><b>Te toca a vos:</b> {f.toca}</p>
        : paso && <p className="mt-3 text-sm"><b>Qué sigue:</b> {paso}</p>}
      {f.productos && <p className="mt-2 text-xs text-muted-foreground">{f.productos}</p>}
      <Link href={f.href} className="btn mt-4 gap-2">Ver detalle <ArrowRight className="h-4 w-4" aria-hidden /></Link>
    </article>
  );
}
