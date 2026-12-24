import Link from 'next/link';
import { sesion } from '@/lib/auth';
import { et } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { alarmasBodega, ORDEN_PRIO } from '@/lib/alarmas-bodega';
import { alarmasCompras } from '@/lib/alarmas-compras';
import { AlarmaTarjeta, type Alarma } from '@/components/svi/alarma';
import { Aparecer, Encabezado, Vacio } from '@/components/svi/pagina';
import type { Prioridad } from '@/components/svi/insignias';

// Centro de alarmas (estilo 3.0): todo lo que pide una decisión, de la bodega y de la red, agrupado por prioridad.

type AlertaRed = { tipo: string; severidad: string; distribuidor_id: string | null; distribuidor: string | null; mensaje: string; enlace?: string | null };
const SEV: Record<string, Prioridad> = { alta: 'Alta', media: 'Media', baja: 'Baja' };
function areaRed(tipo: string) {
  if (/deuda|vencid|pago|cheque|credito|cobr/.test(tipo)) return 'Cobranza';
  if (/stock|rotacion|consign|conteo/.test(tipo)) return 'Stock';
  if (/pedido/.test(tipo)) return 'Pedidos';
  if (/crm/.test(tipo)) return 'CRM';
  if (/apoyo|registro|acceso/.test(tipo)) return 'Solicitudes';
  return 'Red';
}

export default async function Alarmas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; area?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, esDistribuidor, veBodega, enologo, admin, user } = await sesion();
  const [bodega, { data: red }, compras] = await Promise.all([
    veBodega ? alarmasBodega(supabase) : Promise.resolve(null),
    interno || esDistribuidor ? supabase.from('v_alertas').select('*') : Promise.resolve({ data: [] as AlertaRed[] }),
    alarmasCompras(supabase, { interno, admin, enologo, uid: user.id }),
  ]);
  const deRed: Alarma[] = ((red ?? []) as AlertaRed[]).map((a, i) => ({
    id: `red:${i}`, prioridad: SEV[a.severidad] ?? 'Media', area: areaRed(a.tipo),
    titulo: a.distribuidor ? `${a.distribuidor}: ${et(a.tipo)}` : et(a.tipo),
    porque: a.mensaje,
    enlaces: [{ href: a.enlace ?? (a.tipo.startsWith('pedido_cliente') ? (interno && a.distribuidor_id ? `/pedidos-clientes?d=${a.distribuidor_id}` : '/pedidos-clientes') : a.distribuidor_id && interno ? `/distribuidores/${a.distribuidor_id}` : '/'), texto: 'Ver', icono: 'ver' as const, principal: true }],
  }));
  const todas = [...(bodega?.alarmas ?? []), ...compras, ...deRed].sort((a, b) => ORDEN_PRIO[a.prioridad] - ORDEN_PRIO[b.prioridad]);
  const areas = [...new Set(todas.map((a) => a.area))].sort();
  const area = sp.area && areas.includes(sp.area) ? sp.area : null;
  const vista = area ? todas.filter((a) => a.area === area) : todas;
  const grupos = (['Alta', 'Media', 'Baja'] as Prioridad[]).map((p) => ({ p, items: vista.filter((a) => a.prioridad === p) })).filter((g) => g.items.length);
  const chip = (activo: boolean) => `rounded-full border px-3 py-1 text-xs transition ${activo ? 'border-primary/30 bg-primary/10 font-medium text-primary' : 'border-border text-muted-foreground hover:bg-accent'}`;

  return (
    <div className="mx-auto max-w-4xl font-svi">
      <Encabezado sobre="Centro de alarmas" titulo="Lo que pide una decisión"
        bajada={todas.length ? `${todas.length} ${todas.length === 1 ? 'alarma abierta' : 'alarmas abiertas'}. Resolvelas desde acá o posponelas con un motivo.` : 'No hay alarmas abiertas.'} />
      <Aviso sp={sp} />
      {areas.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-1.5">
          <Link href="/alarmas" className={chip(!area)}>Todas ({todas.length})</Link>
          {areas.map((a) => <Link key={a} href={`/alarmas?area=${encodeURIComponent(a)}`} className={chip(area === a)}>{a} ({todas.filter((x) => x.area === a).length})</Link>)}
        </div>
      )}
      {!grupos.length ? (
        <Vacio titulo="Todo en orden" texto="Cuando algo necesite una decisión (una fermentación frenada, un análisis fuera de límite, una deuda vencida) va a aparecer acá." />
      ) : (
        grupos.map((g) => (
          <section key={g.p} className="mb-8">
            <h2 className="mb-3 font-display text-[1.6rem] font-semibold">Prioridad {g.p.toLowerCase()} <span className="font-svi text-sm font-normal text-muted-foreground">· {g.items.length}</span></h2>
            <div className="space-y-3">
              {g.items.map((a, i) => <Aparecer key={a.id} orden={i}><AlarmaTarjeta alarma={a} puedeActuar={enologo} volver={`/alarmas${area ? `?area=${encodeURIComponent(area)}` : ''}`} /></Aparecer>)}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
