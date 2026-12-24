import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ClipboardCheck, FileText, PackageCheck, Receipt, ShoppingCart, TriangleAlert, Settings } from 'lucide-react';
import { fecha } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Encabezado, Panel, Vacio, BOTON, Aparecer } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { sesionCompras, codigoSC, plata, plataCorta, cantidad, InsigniaSolicitud, InsigniaOC } from './comun';

// Tablero de compras (capítulo administrativo): bandejas de cada paso del circuito.
export default async function Compras({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, admin } = await sesionCompras();
  if (!interno) redirect('/compras/solicitudes');
  const [{ data: sols }, { data: ocs }, { data: nec }] = await Promise.all([
    supabase.from('v_solicitudes_compra').select('id,numero,estado,detalle,fecha_necesidad,urgente,atrasada,solicitado_por_nombre').in('estado', ['pendiente', 'aprobada', 'en_compras']).order('fecha_necesidad'),
    supabase.from('v_ordenes_compra').select('id,codigo,estado,proveedor,fecha_entrega,total,atrasada,a_facturar_neto,recibido_pct').not('estado', 'in', '(anulada,cerrada)').order('fecha_entrega'),
    supabase.from('v_necesidades_compra').select('insumo_id,nombre,unidad,faltante,fecha_pedir,estado').eq('estado', 'pedir_ya').order('fecha_pedir'),
  ]);
  const S = sols ?? [];
  const O = ocs ?? [];
  const abiertas = O.filter((o) => ['emitida', 'enviada', 'parcial'].includes(o.estado));
  const aFacturar = O.filter((o) => Number(o.a_facturar_neto) > 0);
  const borradores = O.filter((o) => o.estado === 'borrador');
  const fila = 'flex items-center gap-3 rounded-lg px-2 py-2.5 transition hover:bg-accent/60';
  return (
    <div className="font-svi">
      <Encabezado sobre="Administración" titulo="Tablero de compras" bajada="De la solicitud al pago: aprobación, presupuestos, orden de compra, recepción y factura."
        acciones={<>
          <Link href="/compras/solicitudes?nuevo=1" className={BOTON.borde}>Nueva solicitud</Link>
          <Link href="/compras/ordenes?nuevo=1" className={BOTON.primario}>Nueva orden</Link>
          {admin && <Link href="/compras/configuracion" className={BOTON.fantasma} aria-label="Configuración"><Settings className="h-4 w-4" /></Link>}
        </>} />
      <Aviso sp={sp} />
      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-5">
        <Kpi etiqueta="Por aprobar" valor={String(S.filter((s) => s.estado === 'pendiente').length)} icono={ClipboardCheck} href="/compras/solicitudes?estado=pendiente" tono={S.some((s) => s.estado === 'pendiente') ? 'alerta' : 'neutro'} orden={0} />
        <Kpi etiqueta="Para cotizar" valor={String(S.filter((s) => s.estado !== 'pendiente').length)} icono={FileText} href="/compras/solicitudes?estado=aprobada" orden={1} />
        <Kpi etiqueta="Órdenes por recibir" valor={String(abiertas.length)} detalle={plata(abiertas.reduce((s, o) => s + Number(o.total), 0))} icono={PackageCheck} href="/compras/ordenes?estado=abiertas" orden={2} />
        <Kpi etiqueta="A facturar" valor={plataCorta(aFacturar.reduce((s, o) => s + Number(o.a_facturar_neto), 0))} detalle={`${aFacturar.length} órdenes recibidas`} icono={Receipt} href="/compras/ordenes" orden={3} />
        <Kpi etiqueta="Insumos para pedir ya" valor={String((nec ?? []).length)} icono={TriangleAlert} href="/compras/necesidades" tono={(nec ?? []).length ? 'peligro' : 'neutro'} orden={4} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Aparecer orden={0}><Panel titulo="Solicitudes abiertas" bajada="Por fecha de necesidad" accion={<Link href="/compras/solicitudes" className="text-xs font-medium text-primary hover:underline">Ver todas</Link>}>
          {!S.length ? <Vacio titulo="Sin solicitudes abiertas" /> : <ul className="-mx-2">{S.slice(0, 8).map((s) => (
            <li key={s.id}><Link href={`/compras/solicitudes?ver=${s.id}`} className={fila}>
              <span className="w-16 text-sm font-semibold">{codigoSC(s.numero)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm">{s.detalle}</span><span className="block text-xs text-muted-foreground">{s.solicitado_por_nombre} · para el {fecha(s.fecha_necesidad)}</span></span>
              {(s.atrasada || s.urgente) && <Insignia tono="peligro" punto>{s.urgente ? 'Urgente' : 'Riesgo'}</Insignia>}
              <InsigniaSolicitud estado={s.estado} />
            </Link></li>))}</ul>}
        </Panel></Aparecer>
        <Aparecer orden={1}><Panel titulo="Órdenes en curso" bajada="Por fecha de entrega" accion={<Link href="/compras/ordenes" className="text-xs font-medium text-primary hover:underline">Ver todas</Link>}>
          {![...borradores, ...abiertas].length ? <Vacio titulo="Sin órdenes en curso" /> : <ul className="-mx-2">{[...borradores, ...abiertas].slice(0, 8).map((o) => (
            <li key={o.id}><Link href={`/compras/ordenes?ver=${o.id}`} className={fila}>
              <span className="w-20 text-sm font-semibold">{o.codigo}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm">{o.proveedor}</span><span className="block text-xs text-muted-foreground">entrega {fecha(o.fecha_entrega)}{o.recibido_pct ? ` · ${o.recibido_pct} % recibido` : ''}</span></span>
              {o.atrasada && <Insignia tono="peligro" punto>Atrasada</Insignia>}
              <InsigniaOC estado={o.estado} />
              <span className="w-24 text-right text-sm font-medium tabular-nums">{plata(o.total)}</span>
            </Link></li>))}</ul>}
        </Panel></Aparecer>
        {(nec ?? []).length > 0 && (
          <Aparecer orden={2}><Panel titulo="Insumos para pedir ya" bajada="Bajo el mínimo o con un embotellado planificado dentro del plazo de reposición" accion={<Link href="/compras/necesidades" className="text-xs font-medium text-primary hover:underline">Generar solicitud</Link>}>
            <ul className="-mx-2">{(nec ?? []).slice(0, 8).map((n) => (
              <li key={n.insumo_id} className={fila}><ShoppingCart className="h-4 w-4 text-muted-foreground" /><span className="min-w-0 flex-1 truncate text-sm">{n.nombre}</span><span className="text-sm tabular-nums">faltan {cantidad(n.faltante)} {n.unidad}</span></li>))}</ul>
          </Panel></Aparecer>
        )}
      </div>
    </div>
  );
}
