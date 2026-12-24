import Link from 'next/link';
import { Boxes, HandCoins, Package, Receipt, Target, TrendingUp, TriangleAlert, Wallet } from 'lucide-react';
import { pesos, numero, fecha, nf } from '@/lib/format';
import { Kpi } from '@/components/svi/kpi';
import { AlarmaTarjeta, type Alarma } from '@/components/svi/alarma';
import { Insignia, type Prioridad } from '@/components/svi/insignias';
import { Aparecer, BOTON, Encabezado, Panel as Caja, Vacio } from '@/components/svi/pagina';
import { FilaTarjeta, ListaAdaptable } from '@/components/svi/lista';

// Vista del Inicio de la Red (la página solo trae los datos) (estilo 3.0): KPIs en dos columnas en el celular, «Para resolver hoy» con tope,
// distribuidores en tabla (PC) o tarjetas (celular). Mismos datos que antes.
type Saldo = { distribuidor_id: string; distribuidor: string; zona: string | null; saldo: number; vencido: number; limite_credito: number; credito_disponible: number; pagos_por_confirmar: number; ultimo_pago: string | null };
type StockRow = { distribuidor_id: string; total: number; consignacion: number; valor_total: number; valor_consignacion: number; vendidas_30d: number };
type AlertaRed = { tipo: string; severidad: string; distribuidor_id: string | null; distribuidor: string | null; mensaje: string; enlace?: string | null };
type Mensual = { distribuidor_id: string; mes: string; sell_in: number; sell_out: number; objetivo: number | null };

const SEV: Record<string, Prioridad> = { alta: 'Alta', media: 'Media', baja: 'Baja' };
const ORDEN: Record<Prioridad, number> = { Alta: 0, Media: 1, Baja: 2 };
const TOPE = 6;
const enlace = 'text-xs font-medium text-primary hover:underline';
// Importe corto para los indicadores: entra en la tarjeta del celular ($ 26,3 M).
const corto = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e6) return `$ ${nf((n / 1e6), { maximumFractionDigits: 1 })} M`;
  if (a >= 1e4) return `$ ${nf((n / 1e3), { maximumFractionDigits: 0 })} mil`;
  return pesos(n);
};
// Área legible de cada alerta de la red (en vez del código interno) y adónde lleva.
function areaRed(tipo: string) {
  if (/deuda|vencid|credito|limite/.test(tipo)) return 'Cobranza';
  if (/pago|cheque/.test(tipo)) return 'Pagos';
  if (/stock|rotacion|consign|conteo/.test(tipo)) return 'Stock';
  if (/pedido/.test(tipo)) return 'Pedidos';
  if (/crm/.test(tipo)) return 'CRM';
  if (/apoyo|registro|acceso/.test(tipo)) return 'Solicitudes';
  return 'Red';
}
const DESTINO_PORTAL: Record<string, string> = { Cobranza: '/cuenta-corriente', Pagos: '/cuenta-corriente', Stock: '/stock', Pedidos: '/pedidos', Solicitudes: '/apoyo' };

function alarmas(A: AlertaRed[], interno: boolean): Alarma[] {
  return A.map((a, i) => ({
    id: `red:${i}`, prioridad: SEV[a.severidad] ?? 'Media', area: areaRed(a.tipo),
    titulo: a.distribuidor ?? (a.tipo === 'crm_tarea' ? 'Tarea del CRM' : 'General'), porque: a.mensaje,
    enlaces: [{ href: a.enlace ?? (a.tipo.startsWith('pedido_cliente') ? (interno && a.distribuidor_id ? `/pedidos-clientes?d=${a.distribuidor_id}` : '/pedidos-clientes') : interno && a.distribuidor_id ? `/distribuidores/${a.distribuidor_id}` : interno ? '/alarmas' : DESTINO_PORTAL[areaRed(a.tipo)] ?? '/'), texto: 'Ver', icono: 'ver' as const, principal: true }],
  })).sort((x, y) => ORDEN[x.prioridad] - ORDEN[y.prioridad]);
}

function ParaResolver({ lista, interno, ancha = false }: { lista: Alarma[]; interno: boolean; ancha?: boolean }) {
  const ver = lista.slice(0, TOPE);
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[1.6rem] font-semibold tracking-[-0.01em] sm:text-[1.75rem]">{interno ? 'Para resolver hoy' : 'Avisos'}</h2>
        {interno && <Link href="/alarmas" className={enlace}>Ver todas</Link>}
      </div>
      {!ver.length ? <Vacio titulo="Todo en orden" texto={interno ? 'Sin deuda vencida, pagos por confirmar ni alertas de stock.' : undefined} /> : (
        <div className={ancha ? 'grid gap-3 lg:grid-cols-2 2xl:grid-cols-3' : 'space-y-3'}>
          {ver.map((a, i) => <Aparecer key={a.id} orden={i + 4}><AlarmaTarjeta alarma={a} puedeActuar={false} volver="/" /></Aparecer>)}
          {lista.length > ver.length && <p className="text-sm lg:col-span-full text-muted-foreground">Y {lista.length - ver.length} más en <Link href="/alarmas" className="font-medium text-primary hover:underline">Alarmas</Link>.</p>}
        </div>
      )}
    </section>
  );
}

export type DatosInicioRed = {
  interno: boolean; nombre: string; esDirecto: boolean;
  saldos: unknown[] | null; stock: unknown[] | null; alertas: unknown[] | null; mensual: unknown[] | null;
  campanas: { id: string; nombre: string; descripcion: string | null; hasta: string }[] | null;
};

export function InicioRed({ interno, nombre, esDirecto, saldos, stock, alertas, mensual, campanas }: DatosInicioRed) {
  const S = (saldos ?? []) as Saldo[];
  const St = (stock ?? []) as StockRow[];
  const A = alarmas((alertas ?? []) as AlertaRed[], interno);
  const M = (mensual ?? []) as Mensual[];
  const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + Number(f(x) || 0), 0);
  const porDist = (id: string) => St.filter((s) => s.distribuidor_id === id);
  const mesDe = (id: string) => M.find((m) => m.distribuidor_id === id);

  // ----- Portal del distribuidor -----
  if (!interno) {
    const s = S[0];
    const m = M[0];
    const avance = m?.objetivo ? Math.round((100 * (m.sell_in ?? 0)) / m.objetivo) : null;
    return (
      <div className="font-svi">
        <Encabezado sobre={s?.distribuidor} titulo={`Hola, ${nombre.split(' ')[0]}`}
          acciones={<>
            {esDirecto ? <Link href="/pedidos?nuevo=1" className={BOTON.primario}>Hacer pedido</Link> : <>
              <Link href="/ventas/nueva" className={BOTON.primario}>Registrar venta</Link>
              <Link href="/pedidos?nuevo=1" className={BOTON.borde}>Hacer pedido</Link>
            </>}
            <Link href="/cuenta-corriente" className={BOTON.borde}>Informar pago</Link>
          </>} />
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi orden={0} etiqueta="Saldo" icono={Wallet} valor={corto(Number(s?.saldo))} href="/cuenta-corriente"
            detalle={s?.pagos_por_confirmar ? `${pesos(s.pagos_por_confirmar)} por confirmar` : undefined} />
          <Kpi orden={1} etiqueta="Vencido" icono={TriangleAlert} valor={corto(Number(s?.vencido))} href="/cuenta-corriente" tono={Number(s?.vencido) > 0 ? 'peligro' : 'neutro'} />
          {esDirecto
            ? <Kpi orden={2} etiqueta="Compras del mes" icono={Package} valor={numero(m?.sell_in ?? 0)} unidad="u." href="/pedidos" />
            : <Kpi orden={2} etiqueta="Stock" icono={Boxes} valor={numero(sum(St, (x) => x.total))} unidad="u." href="/stock" detalle={`${numero(sum(St, (x) => x.consignacion))} u. en consignación`} />}
          <Kpi orden={3} etiqueta="Objetivo del mes" icono={Target} valor={avance === null ? '—' : `${avance} %`}
            detalle={m?.objetivo ? `${numero(m.sell_in)} de ${numero(m.objetivo)} u.` : 'Sin objetivo cargado'} tono={avance !== null && avance >= 100 ? 'ok' : 'neutro'} />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <ParaResolver lista={A} interno={false} />
          <Aparecer orden={5}><Caja titulo="Campañas vigentes" accion={<Link href="/campanas" className={enlace}>Ver todas</Link>}>
            {!campanas?.length ? <Vacio titulo="No hay campañas vigentes" /> : (
              <ul className="space-y-3 text-sm">{campanas.map((c) => (
                <li key={c.id}><span className="block font-medium">{c.nombre}</span><span className="block text-muted-foreground">{c.descripcion} · hasta {fecha(c.hasta)}</span></li>
              ))}</ul>
            )}
          </Caja></Aparecer>
        </div>
      </div>
    );
  }

  // ----- Bodega (internos) -----
  const vencido = sum(S, (s) => s.vencido);
  const filas = S.map((s) => {
    const st = porDist(s.distribuidor_id);
    const m = mesDe(s.distribuidor_id);
    return { s, stock: sum(st, (x) => x.total), consig: sum(st, (x) => x.valor_consignacion), sellout: sum(st, (x) => x.vendidas_30d), avance: m?.objetivo ? Math.round((100 * m.sell_in) / m.objetivo) : null };
  });
  const colorAvance = (a: number | null) => (a === null ? '' : a >= 100 ? 'text-success' : a < 50 ? 'text-warning-foreground' : '');
  return (
    <div className="font-svi">
      <Encabezado sobre="Red de Distribuidores" titulo="Inicio" bajada="Deuda, stock y actividad de tus distribuidores"
        acciones={<Link href="/pedidos?nuevo=1" className={BOTON.primario}>Nuevo pedido</Link>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi orden={0} etiqueta="Te deben" icono={Wallet} valor={corto(Number(sum(S, (s) => s.saldo)))} detalle={pesos(sum(S, (s) => s.saldo))} href="/cuenta-corriente" />
        <Kpi orden={1} etiqueta="Vencido" icono={TriangleAlert} valor={corto(Number(vencido))} href="/cuenta-corriente?f=vencido" tono={vencido > 0 ? 'peligro' : 'neutro'} />
        <Kpi orden={2} etiqueta="Pagos por confirmar" icono={Receipt} valor={corto(Number(sum(S, (s) => s.pagos_por_confirmar)))} href="/cuenta-corriente" />
        <Kpi orden={3} etiqueta="Stock en la red" icono={Boxes} valor={numero(sum(St, (s) => s.total))} unidad="u." href="/stock" detalle={`${pesos(sum(St, (s) => s.valor_total))} a precio distribuidor`} />
        <Kpi orden={4} etiqueta="Consignación" icono={HandCoins} valor={corto(Number(sum(St, (s) => s.valor_consignacion)))} href="/stock?modalidad=consignacion" detalle={`${numero(sum(St, (s) => s.consignacion))} u. en terceros`} />
        <Kpi orden={5} etiqueta="Sell-out 30 días" icono={TrendingUp} valor={numero(sum(St, (s) => s.vendidas_30d))} unidad="u." href="/ventas" />
      </div>

      <div className="mb-8"><ParaResolver lista={A} interno ancha /></div>
      <div>
        <section className="min-w-0">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-display text-[1.6rem] font-semibold tracking-[-0.01em] sm:text-[1.75rem]">Distribuidores</h2>
            <Link href="/distribuidores" className={enlace}>Ver todos</Link>
          </div>
          <ListaAdaptable
            vacio={!filas.length ? <Vacio titulo="Todavía no cargaste distribuidores" /> : undefined}
            tabla={
              <table className="w-full text-sm">
                <thead><tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                  <th className="px-4 py-3 font-medium">Distribuidor</th><th className="px-4 py-3 text-right font-medium">Saldo</th><th className="px-4 py-3 text-right font-medium">Vencido</th>
                  <th className="px-4 py-3 text-right font-medium">Stock</th><th className="px-4 py-3 text-right font-medium">Consignación</th><th className="px-4 py-3 text-right font-medium">Sell-out 30 d</th><th className="px-4 py-3 text-right font-medium">Objetivo</th>
                </tr></thead>
                <tbody className="divide-y divide-border">
                  {filas.map(({ s, stock: stk, consig, sellout, avance }) => (
                    <tr key={s.distribuidor_id} className="transition hover:bg-accent/40">
                      <td className="px-4 py-2.5"><Link href={`/distribuidores?ver=${s.distribuidor_id}`} className="font-semibold text-primary hover:underline">{s.distribuidor}</Link><span className="block text-xs text-muted-foreground">{s.zona}</span></td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{pesos(s.saldo)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums ${Number(s.vencido) > 0 ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>{pesos(s.vencido)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{numero(stk)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{pesos(consig)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{numero(sellout)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums ${colorAvance(avance)}`}>{avance === null ? '—' : `${avance} %`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
            tarjetas={filas.map(({ s, stock: stk, sellout, avance }) => (
              <li key={s.distribuidor_id}><FilaTarjeta href={`/distribuidores?ver=${s.distribuidor_id}`}
                titulo={s.distribuidor} detalle={`${numero(stk)} u. en stock · ${numero(sellout)} vendidas en 30 d${avance !== null ? ` · objetivo ${avance} %` : ''}`}
                estado={Number(s.vencido) > 0 ? <Insignia tono="peligro" punto>{pesos(s.vencido)} vencido</Insignia> : undefined}
                cifra={pesos(s.saldo)} subcifra="saldo" /></li>
            ))} />
        </section>
      </div>
      {!!campanas?.length && (
        <Aparecer orden={8} className="mt-6"><Caja titulo="Campañas vigentes" accion={<Link href="/campanas" className={enlace}>Ver todas</Link>}>
          <ul className="grid gap-3 text-sm sm:grid-cols-2">{campanas.map((c) => (
            <li key={c.id}><span className="block font-medium">{c.nombre}</span><span className="block text-muted-foreground">{c.descripcion} · hasta {fecha(c.hasta)}</span></li>
          ))}</ul>
        </Caja></Aparecer>
      )}
    </div>
  );
}
