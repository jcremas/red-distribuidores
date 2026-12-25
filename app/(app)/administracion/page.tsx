import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { redirect } from 'next/navigation';
import { Banknote, ClipboardCheck, HandCoins, Landmark, Receipt, Wallet } from 'lucide-react';
import { sesion } from '@/lib/auth';
import { et, fecha, hoy } from '@/lib/format';
import { alarmasCompras } from '@/lib/alarmas-compras';
import { ORDEN_PRIO } from '@/lib/alarmas-bodega';
import { Aviso } from '@/components/ui';
import { Kpi } from '@/components/svi/kpi';
import { AlarmaTarjeta, type Alarma } from '@/components/svi/alarma';
import { Insignia, type Prioridad } from '@/components/svi/insignias';
import { Aparecer, BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { plata, plataCorta } from '../compras/comun';

// Inicio de Administración: lo que hay que resolver hoy en finanzas, compras, cuentas corrientes, pagos y cobranzas.
const VOLVER = '/administracion';
const DIAS = 7;
type Pend = { id: string; concepto: string; beneficiario: string | null; saldo: number; vencimiento: string; estado: string };
type FacProv = { id: string; proveedor: string; comprobante: string | null; pendiente: number; vencimiento: string | null; dias_vencida: number | null };
type Cheque = { id: string; tipo: string; numero: string | null; banco: string | null; importe: number; fecha_pago: string; estado: string; distribuidor: string | null; entregado_a: string | null };
type Saldo = { distribuidor_id: string; distribuidor: string; saldo: number; vencido: number; pagos_por_confirmar: number };
type PagoInf = { id: string; fecha: string; importe: number; medio: string; distribuidores: { razon_social: string } | null };
type AlertaRed = { tipo: string; severidad: string; distribuidor_id: string | null; distribuidor: string | null; mensaje: string; enlace?: string | null };
const SEV: Record<string, Prioridad> = { alta: 'Alta', media: 'Media', baja: 'Baja' };
const FINANZAS = /deuda|vencid|pago|cheque|credito|cobr|limite/;

export default async function InicioAdministracion({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, admin, enologo, user } = await sesion();
  if (!interno) redirect('/');
  const h = hoy();
  const limite = new Date(Date.parse(`${h}T12:00:00Z`) + DIAS * 864e5).toISOString().slice(0, 10);
  const [pend, facs, cheq, saldos, pagosInf, fondos, red, compras, ocs, avisosErr] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_pendientes_pago').select('id,concepto,beneficiario,saldo,vencimiento,estado').in('estado', ['pendiente', 'parcial', 'vencido']).lte('vencimiento', limite).order('vencimiento').order('id')).then((data) => ({ data })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_facturas_proveedores').select('id,proveedor,comprobante,pendiente,vencimiento,dias_vencida').gt('pendiente', 0).lte('vencimiento', limite).order('vencimiento').order('id')).then((data) => ({ data })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_cheques').select('id,tipo,numero,banco,importe,fecha_pago,estado,distribuidor,entregado_a').in('estado', ['emitido', 'en_cartera']).lte('fecha_pago', limite).order('fecha_pago').order('id')).then((data) => ({ data })),
    supabase.from('v_saldos').select('distribuidor_id,distribuidor,saldo,vencido,pagos_por_confirmar').order('vencido', { ascending: false }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('pagos').select('id,fecha,importe,medio,distribuidores(razon_social)').eq('estado', 'informado').order('fecha').order('id')).then((data) => ({ data })),
    supabase.from('v_saldos_fondos').select('cuenta_id,saldo,activa'),
    supabase.from('v_alertas').select('*'),
    alarmasCompras(supabase, { interno, admin, enologo, uid: user.id }),
    supabase.from('v_ordenes_compra').select('id,estado,a_facturar_neto').not('estado', 'in', '(anulada,cerrada)'),
    admin ? supabase.from('avisos').select('id', { count: 'exact', head: true }).eq('estado', 'error') : Promise.resolve({ count: 0 }),
  ]);

  const P = (pend.data ?? []) as Pend[];
  const F = (facs.data ?? []) as FacProv[];
  const C = (cheq.data ?? []) as Cheque[];
  const S = ((saldos.data ?? []) as Saldo[]);
  const PI = ((pagosInf.data ?? []) as unknown as PagoInf[]);
  const suma = (xs: number[]) => xs.reduce((a, b) => a + Number(b || 0), 0);

  // A pagar: pendientes y facturas de proveedores vencidas o que vencen en 7 días, y cheques propios a debitar.
  const aPagar = [
    ...F.map((f) => ({ id: `f:${f.id}`, texto: f.proveedor, detalle: f.comprobante ? `Factura ${f.comprobante}` : 'Factura', importe: Number(f.pendiente), vence: f.vencimiento ?? h, href: '/pagos' })),
    ...P.map((p) => ({ id: `p:${p.id}`, texto: p.beneficiario ?? p.concepto, detalle: p.beneficiario ? p.concepto : 'Pendiente de pago', importe: Number(p.saldo), vence: p.vencimiento, href: `/pagos?editar=${p.id}` })),
  ].sort((a, b) => a.vence.localeCompare(b.vence));
  const vencidoPagar = suma(aPagar.filter((x) => x.vence < h).map((x) => x.importe));
  const propios = C.filter((c) => c.tipo === 'propio');
  const terceros = C.filter((c) => c.tipo === 'tercero');
  const totalPagar = suma(aPagar.map((x) => x.importe)) + suma(propios.map((c) => c.importe));

  // A cobrar
  const deudores = S.filter((s) => Number(s.vencido) > 0);
  const vencidoCobrar = suma(deudores.map((s) => s.vencido));
  const disponible = suma(((fondos.data ?? []) as { saldo: number; activa: boolean }[]).filter((f) => f.activa !== false).map((f) => f.saldo));

  // Compras
  const O = (ocs.data ?? []) as { estado: string; a_facturar_neto: number }[];
  const ocPorAprobar = O.filter((o) => o.estado === 'borrador').length;

  // Avisos importantes: compras + alertas de cobranza de la red
  const deRed: Alarma[] = ((red.data ?? []) as AlertaRed[]).filter((a) => FINANZAS.test(a.tipo)).map((a, i) => ({
    id: `red:${i}`, prioridad: SEV[a.severidad] ?? 'Media', area: 'Cobranza',
    titulo: a.distribuidor ? `${a.distribuidor}: ${et(a.tipo)}` : et(a.tipo), porque: a.mensaje,
    enlaces: [{ href: a.enlace ?? (a.tipo.startsWith('pedido_cliente') ? (interno && a.distribuidor_id ? `/pedidos-clientes?d=${a.distribuidor_id}` : '/pedidos-clientes') : a.distribuidor_id ? `/distribuidores/${a.distribuidor_id}` : '/cuenta-corriente'), texto: 'Ver', icono: 'ver' as const, principal: true }],
  }));
  const extra: Alarma[] = [];
  if ((avisosErr.count ?? 0) > 0) extra.push({ id: 'avisos', prioridad: 'Media', area: 'Avisos', titulo: `${avisosErr.count} emails sin enviar`, porque: 'Hay avisos por email que fallaron. Revisá la configuración y reintentá.', enlaces: [{ href: '/avisos', texto: 'Revisar', icono: 'ver', principal: true }] });
  if (PI.length) extra.push({ id: 'pagos-inf', prioridad: PI.some((p) => p.fecha < h) ? 'Alta' : 'Media', area: 'Cobranza', titulo: `Confirmar ${PI.length} ${PI.length === 1 ? 'pago informado' : 'pagos informados'}`, porque: `Los distribuidores informaron ${plata(suma(PI.map((p) => p.importe)))} que todavía no impactan en su cuenta.`, enlaces: [{ href: '/cuenta-corriente', texto: 'Confirmar', icono: 'ver', principal: true }] });
  const alarmas = [...extra, ...compras, ...deRed].sort((a, b) => ORDEN_PRIO[a.prioridad] - ORDEN_PRIO[b.prioridad]);
  const mostradas = alarmas.slice(0, 6);
  const fila = 'flex min-h-[44px] items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-accent/60';
  const enlace = 'text-xs font-medium text-primary hover:underline';

  return (
    <div className="font-svi">
      <Encabezado sobre="Administración" titulo="Inicio" bajada={`Lo pendiente de pagos, cobranzas, cuentas corrientes y compras · próximos ${DIAS} días`}
        acciones={<>
          <Link href="/pagos/nuevo" className={BOTON.borde}>Registrar pago</Link>
          <Link href="/compras/ordenes?nuevo=1" className={BOTON.primario}>Nueva orden de compra</Link>
        </>} />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-5">
        <Kpi orden={0} etiqueta="A pagar" icono={Wallet} valor={plataCorta(totalPagar)} href="/pagos"
          detalle={vencidoPagar ? `${plataCorta(vencidoPagar)} vencido` : `en ${DIAS} días`} tonoDetalle={vencidoPagar ? 'peligro' : undefined} />
        <Kpi orden={1} etiqueta="Vencido a cobrar" icono={HandCoins} valor={plataCorta(vencidoCobrar)} href="/cuenta-corriente" tono={vencidoCobrar ? 'alerta' : 'neutro'}
          detalle={`${deudores.length} ${deudores.length === 1 ? 'distribuidor' : 'distribuidores'}`} />
        <Kpi orden={2} etiqueta="Pagos por confirmar" icono={Receipt} valor={String(PI.length)} href="/cuenta-corriente" tono={PI.length ? 'alerta' : 'neutro'}
          detalle={PI.length ? plata(suma(PI.map((p) => p.importe))) : 'Nada pendiente'} />
        <Kpi orden={3} etiqueta="Compras por aprobar" icono={ClipboardCheck} valor={String(compras.filter((a) => a.id.startsWith('sc:')).length + ocPorAprobar)} href="/compras"
          detalle={`${ocPorAprobar} ${ocPorAprobar === 1 ? 'orden' : 'órdenes'} · ${compras.filter((a) => a.id.startsWith('sc:')).length} solicitudes`} />
        <Kpi orden={4} etiqueta="Disponible" icono={Landmark} valor={plataCorta(disponible)} href="/cashflow" detalle="Saldos de cuentas cargados" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-display text-[1.75rem] font-semibold tracking-[-0.01em]">Para resolver hoy</h2>
            <Link href="/alarmas" className={enlace}>Ver todas las alarmas</Link>
          </div>
          {!mostradas.length ? (
            <Vacio titulo="Todo en orden" texto="No hay pagos por confirmar, compras por aprobar ni alertas de cobranza." />
          ) : (
            <div className="space-y-3">
              {mostradas.map((a, i) => <Aparecer key={a.id} orden={i + 5}><AlarmaTarjeta alarma={a} puedeActuar={false} volver={VOLVER} /></Aparecer>)}
              {alarmas.length > mostradas.length && <p className="text-sm text-muted-foreground">Y {alarmas.length - mostradas.length} más en <Link href="/alarmas" className="font-medium text-primary hover:underline">Alarmas</Link>.</p>}
            </div>
          )}
        </section>

        <div className="space-y-4">
          <Aparecer orden={5}><Panel titulo="Pagos a hacer" bajada={`Vencidos y que vencen en ${DIAS} días`} accion={<Link href="/pagos" className={enlace}>Ver todos</Link>}>
            {!aPagar.length ? <Vacio titulo="Nada para pagar esta semana" /> : <ul className="-mx-2">{aPagar.slice(0, 7).map((x) => (
              <li key={x.id}><Link href={x.href} className={fila}>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{x.texto}</span><span className="block truncate text-xs text-muted-foreground">{x.detalle} · vence {fecha(x.vence)}</span></span>
                {x.vence < h && <Insignia tono="peligro" punto>Vencido</Insignia>}
                <span className="text-right text-sm font-medium tabular-nums">{plata(x.importe)}</span>
              </Link></li>))}</ul>}
          </Panel></Aparecer>

          <Aparecer orden={6}><Panel titulo="Cobranzas" bajada="Distribuidores con deuda vencida" accion={<Link href="/cuenta-corriente" className={enlace}>Cuenta corriente</Link>}>
            {!deudores.length ? <Vacio titulo="Nadie con deuda vencida" /> : <ul className="-mx-2">{deudores.slice(0, 6).map((d) => (
              <li key={d.distribuidor_id}><Link href={`/distribuidores/${d.distribuidor_id}`} className={fila}>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{d.distribuidor}</span><span className="block text-xs text-muted-foreground">Saldo {plata(d.saldo)}{Number(d.pagos_por_confirmar) ? ` · ${plata(d.pagos_por_confirmar)} informado` : ''}</span></span>
                <span className="text-right text-sm font-medium tabular-nums text-destructive">{plata(d.vencido)}</span>
              </Link></li>))}</ul>}
          </Panel></Aparecer>

          {(propios.length > 0 || terceros.length > 0) && (
            <Aparecer orden={7}><Panel titulo="Cheques de la semana" bajada="Propios a debitar y de terceros para depositar" accion={<Link href="/cheques" className={enlace}>Ver cheques</Link>}>
              <ul className="-mx-2">{[...propios, ...terceros].slice(0, 6).map((c) => (
                <li key={c.id}><Link href={`/cheques?v=${c.tipo === 'propio' ? 'emitidos' : 'cartera'}`} className={fila}>
                  <Banknote className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.tipo === 'propio' ? `Se debita · ${c.entregado_a ?? 'propio'}` : `Depositar · ${c.distribuidor ?? 'tercero'}`}</span><span className="block text-xs text-muted-foreground">{c.banco ?? ''} {c.numero ? `N.º ${c.numero}` : ''} · {fecha(c.fecha_pago)}</span></span>
                  <span className="text-right text-sm font-medium tabular-nums">{plata(c.importe)}</span>
                </Link></li>))}</ul>
            </Panel></Aparecer>
          )}
        </div>
      </div>
    </div>
  );
}
