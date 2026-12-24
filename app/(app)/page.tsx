import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { pesos, numero, fecha } from '@/lib/format';
import { Badge, BotonLink, Card, PageHeader, Stat, Tabla, Vacio } from '@/components/ui';

type Saldo = { distribuidor_id: string; distribuidor: string; zona: string | null; saldo: number; vencido: number; limite_credito: number; credito_disponible: number; pagos_por_confirmar: number; ultimo_pago: string | null };
type StockRow = { distribuidor_id: string; total: number; consignacion: number; valor_total: number; valor_consignacion: number; vendidas_30d: number };
type Alerta = { tipo: string; severidad: string; distribuidor_id: string | null; distribuidor: string | null; mensaje: string; enlace?: string | null };
type Mensual = { distribuidor_id: string; mes: string; sell_in: number; sell_out: number; objetivo: number | null };

const ORDEN: Record<string, number> = { alta: 0, media: 1, baja: 2 };

export default async function Panel() {
  const { supabase, interno, perfil, esDirecto, soloBodega } = await sesion();
  if (soloBodega) redirect('/bodega/inicio');
  const mes = new Date().toISOString().slice(0, 7) + '-01';

  const [{ data: saldos }, { data: stock }, { data: alertas }, { data: mensual }, { data: campanas }] = await Promise.all([
    supabase.from('v_saldos').select('*').order('saldo', { ascending: false }),
    supabase.from('v_stock_detalle').select('distribuidor_id,total,consignacion,valor_total,valor_consignacion,vendidas_30d'),
    supabase.from('v_alertas').select('*'),
    supabase.from('v_mensual').select('*').eq('mes', mes),
    supabase.from('campanas').select('id,nombre,descripcion,hasta').eq('audiencia', 'distribuidores').eq('activa', true).gte('hasta', new Date().toISOString().slice(0, 10)).order('hasta'),
  ]);

  const S = (saldos ?? []) as Saldo[];
  const St = (stock ?? []) as StockRow[];
  const A = ((alertas ?? []) as Alerta[]).sort((a, b) => ORDEN[a.severidad] - ORDEN[b.severidad]);
  const M = (mensual ?? []) as Mensual[];
  const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + Number(f(x) || 0), 0);

  const porDist = (id: string) => St.filter((s) => s.distribuidor_id === id);
  const mesDe = (id: string) => M.find((m) => m.distribuidor_id === id);

  if (!interno) {
    const s = S[0];
    const m = M[0];
    return (
      <>
        <PageHeader
          titulo={`Hola, ${perfil.nombre.split(' ')[0]}`}
          sub={s?.distribuidor}
          acciones={
            <>
              {esDirecto ? (
                <BotonLink href="/pedidos/nuevo">Hacer pedido</BotonLink>
              ) : (
                <>
                  <BotonLink href="/ventas/nueva">Registrar venta</BotonLink>
                  <BotonLink href="/pedidos/nuevo" variante="secundario">Hacer pedido</BotonLink>
                </>
              )}
              <BotonLink href="/cuenta-corriente" variante="secundario">Informar pago</BotonLink>
            </>
          }
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Saldo de cuenta" valor={pesos(s?.saldo)} detalle={s?.pagos_por_confirmar ? `${pesos(s.pagos_por_confirmar)} en pagos por confirmar` : undefined} href="/cuenta-corriente" />
          <Stat label="Vencido" valor={pesos(s?.vencido)} tono={Number(s?.vencido) > 0 ? 'alerta' : 'ok'} href="/cuenta-corriente" />
          {esDirecto ? (
            <Stat label="Compras del mes" valor={`${numero(m?.sell_in ?? 0)} u.`} detalle="Unidades entregadas este mes" href="/pedidos" />
          ) : (
            <Stat label="Stock total" valor={`${numero(sum(St, (x) => x.total))} u.`} detalle={`${numero(sum(St, (x) => x.consignacion))} u. en consignación`} href="/stock" />
          )}
          <Stat
            label="Objetivo del mes"
            valor={m?.objetivo ? `${Math.round((100 * (m.sell_in ?? 0)) / m.objetivo)}%` : '—'}
            detalle={m?.objetivo ? `${numero(m.sell_in)} de ${numero(m.objetivo)} u. compradas` : 'Sin objetivo cargado'}
          />
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Card titulo="Avisos">
            {A.length ? (
              <ul className="space-y-2 text-sm">
                {A.map((a, i) => (
                  <li key={i} className="flex gap-2">
                    <Badge estado={a.severidad}>{a.severidad}</Badge>
                    {a.mensaje}
                  </li>
                ))}
              </ul>
            ) : (
              <Vacio>Todo en orden 👌</Vacio>
            )}
          </Card>
          <Card titulo="Campañas vigentes" acciones={<Link href="/campanas" className="link text-xs">Ver todas</Link>}>
            {campanas?.length ? (
              <ul className="space-y-3 text-sm">
                {campanas.map((c) => (
                  <li key={c.id}>
                    <div className="font-medium">{c.nombre}</div>
                    <div className="text-neutral-500">{c.descripcion} · hasta {fecha(c.hasta)}</div>
                  </li>
                ))}
              </ul>
            ) : (
              <Vacio>No hay campañas vigentes.</Vacio>
            )}
          </Card>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader titulo="Panel de la red" sub="Estado en tiempo real de stock, deuda y actividad de tus distribuidores" acciones={<BotonLink href="/pedidos/nuevo">Nuevo pedido</BotonLink>} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Stat label="Te deben" valor={pesos(sum(S, (s) => s.saldo))} href="/cuenta-corriente" />
        <Stat label="Vencido" valor={pesos(sum(S, (s) => s.vencido))} tono={sum(S, (s) => s.vencido) > 0 ? 'alerta' : 'ok'} href="/cuenta-corriente" />
        <Stat label="Pagos por confirmar" valor={pesos(sum(S, (s) => s.pagos_por_confirmar))} href="/cuenta-corriente" />
        <Stat label="Stock en la red" valor={`${numero(sum(St, (s) => s.total))} u.`} detalle={pesos(sum(St, (s) => s.valor_total)) + ' a precio distribuidor'} href="/stock" />
        <Stat label="Consignación" valor={pesos(sum(St, (s) => s.valor_consignacion))} detalle={`${numero(sum(St, (s) => s.consignacion))} u. tuyas en depósitos de terceros`} href="/stock?modalidad=consignacion" />
        <Stat label="Sell-out 30 días" valor={`${numero(sum(St, (s) => s.vendidas_30d))} u.`} href="/ventas" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card titulo="Distribuidores" className="xl:col-span-2">
          <Tabla>
            <thead>
              <tr>
                <th>Distribuidor</th>
                <th className="num">Saldo</th>
                <th className="num">Vencido</th>
                <th className="num">Stock</th>
                <th className="num">Consignación</th>
                <th className="num">Sell-out 30d</th>
                <th className="num">Objetivo mes</th>
              </tr>
            </thead>
            <tbody>
              {S.map((s) => {
                const st = porDist(s.distribuidor_id);
                const m = mesDe(s.distribuidor_id);
                const avance = m?.objetivo ? Math.round((100 * m.sell_in) / m.objetivo) : null;
                return (
                  <tr key={s.distribuidor_id}>
                    <td>
                      <Link className="link" href={`/distribuidores/${s.distribuidor_id}`}>{s.distribuidor}</Link>
                      <div className="text-xs text-neutral-400">{s.zona}</div>
                    </td>
                    <td className="num">{pesos(s.saldo)}</td>
                    <td className={`num ${Number(s.vencido) > 0 ? 'font-medium text-red-700' : ''}`}>{pesos(s.vencido)}</td>
                    <td className="num">{numero(sum(st, (x) => x.total))}</td>
                    <td className="num">{pesos(sum(st, (x) => x.valor_consignacion))}</td>
                    <td className="num">{numero(sum(st, (x) => x.vendidas_30d))}</td>
                    <td className="num">
                      {avance === null ? '—' : (
                        <span className={avance >= 100 ? 'text-emerald-700' : avance < 50 ? 'text-amber-700' : ''}>{avance}%</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabla>
          {!S.length && <Vacio>Todavía no cargaste distribuidores.</Vacio>}
        </Card>

        <Card titulo={`Alertas (${A.length})`}>
          {A.length ? (
            <ul className="space-y-3 text-sm">
              {A.map((a, i) => (
                <li key={i}>
                  <div className="flex items-center gap-2">
                    <Badge estado={a.severidad}>{a.severidad}</Badge>
                    {a.distribuidor_id ? (
                      <Link href={`/distribuidores/${a.distribuidor_id}`} className="font-medium hover:underline">{a.distribuidor}</Link>
                    ) : a.tipo === 'crm_tarea' && a.enlace ? (
                      <Link href={a.enlace} className="font-medium hover:underline">Tarea del CRM</Link>
                    ) : (
                      <span className="font-medium">General</span>
                    )}
                  </div>
                  <div className="mt-0.5 text-neutral-600">{a.mensaje}</div>
                </li>
              ))}
            </ul>
          ) : (
            <Vacio>Sin alertas.</Vacio>
          )}
        </Card>
      </div>
    </>
  );
}
