import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionInterna } from '@/lib/auth';
import { TIPOS_CUENTA, et, hoy, numero, pesos } from '@/lib/format';

import { Barras, BarrasH } from '@/components/Barras';
import { responsablesInternos } from '../componentes';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { FormFiltros } from '@/components/svi/lista';
import { Campo } from '@/components/svi/hoja';

const METRICAS = { cantidad: 'Cantidad', monto: 'Monto estimado', ponderado: 'Pronóstico ponderado' } as const;
type Metrica = keyof typeof METRICAS;

const restarDias = (n: number) => {
  const d = new Date(hoy() + 'T12:00:00');
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
};
const mesCorto = (clave: string) => {
  const [y, m] = clave.split('-');
  return `${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(m) - 1]} ${y.slice(2)}`;
};

export default async function Graficos({ searchParams }: { searchParams: Promise<{ r?: string; tipo?: string; m?: string; dias?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const metrica: Metrica = sp.m && sp.m in METRICAS ? (sp.m as Metrica) : 'cantidad';
  const dias = [30, 90, 180, 365].includes(Number(sp.dias)) ? Number(sp.dias) : 90;
  const desde = restarDias(dias);
  const desde6m = `${restarDias(180).slice(0, 7)}-01`;

  // Todas en tandas (el pedido de 5000 lo cortaba la API en 1000): los gráficos suman montos.
  const armar = () => {
    let q = supabase
      .from('v_crm_oportunidades')
      .select('id,etapa_id,etapa,etapa_orden,estado,monto_estimado,monto_ponderado,probabilidad_efectiva,cerrada_en,created_at,motivo_perdida,responsable_id,tipo_cuenta')
      .or(`estado.eq.abierta,cerrada_en.gte.${desde < desde6m ? desde : desde6m}`)
      .order('id');
    if (sp.r) q = q.eq('responsable_id', sp.r);
    if (sp.tipo) q = q.eq('tipo_cuenta', sp.tipo);
    return q;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const q = traerTodo<any>(armar).then((data) => ({ data }));
  const [{ data: opos }, { data: etapas }, responsables] = await Promise.all([
    q,
    supabase.from('crm_etapas').select('*').eq('activa', true).order('orden'),
    responsablesInternos(supabase),
  ]);
  const todas = opos ?? [];
  const abiertas = todas.filter((o) => o.estado === 'abierta');
  const cerradas = todas.filter((o) => o.estado !== 'abierta' && o.cerrada_en >= desde);
  const ganadas = cerradas.filter((o) => o.estado === 'ganada');
  const perdidas = cerradas.filter((o) => o.estado === 'perdida');
  const sum = (xs: typeof todas, k: 'monto_estimado' | 'monto_ponderado') => xs.reduce((s, o) => s + Number(o[k] ?? 0), 0);

  // Embudo: oportunidades abiertas por etapa (en el orden del embudo)
  const embudo = (etapas ?? []).filter((e) => e.tipo === 'abierta').map((e) => {
    const xs = abiertas.filter((o) => o.etapa_id === e.id);
    return { etapa: e.nombre, probabilidad: e.probabilidad, cantidad: xs.length, monto: sum(xs, 'monto_estimado'), ponderado: sum(xs, 'monto_ponderado') };
  });
  const fmt = metrica === 'cantidad' ? (n: number) => numero(n) : (n: number) => pesos(n);
  const totalAbiertas = abiertas.length;

  // Resultados del período
  const tasa = ganadas.length + perdidas.length ? (100 * ganadas.length) / (ganadas.length + perdidas.length) : null;
  const ciclo = ganadas.length
    ? ganadas.reduce((s, o) => s + (new Date(o.cerrada_en + 'T12:00:00').getTime() - new Date(o.created_at).getTime()) / 86400000, 0) / ganadas.length
    : null;

  // Motivos de pérdida
  const motivos = new Map<string, number>();
  for (const o of perdidas) {
    const k = (o.motivo_perdida ?? 'Sin motivo').trim();
    const clave = [...motivos.keys()].find((x) => x.toLowerCase() === k.toLowerCase()) ?? k;
    motivos.set(clave, (motivos.get(clave) ?? 0) + 1);
  }
  const topMotivos = [...motivos.entries()].sort((a, b) => b[1] - a[1]);
  const motivosVis = topMotivos.length > 7 ? [...topMotivos.slice(0, 6), ['Otros', topMotivos.slice(6).reduce((s, x) => s + x[1], 0)] as [string, number]] : topMotivos;

  // Ganadas por mes (últimos 6 meses)
  const meses: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(hoy().slice(0, 7) + '-15T12:00:00');
    d.setMonth(d.getMonth() - i);
    meses.push(d.toISOString().slice(0, 7));
  }
  const ganadasMes = meses.map((m) => {
    const xs = todas.filter((o) => o.estado === 'ganada' && o.cerrada_en?.startsWith(m));
    return { etiqueta: mesCorto(m), valor: sum(xs, 'monto_estimado'), detalle: `${xs.length} ganadas` };
  });

  const filtro = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ r: sp.r, tipo: sp.tipo, m: sp.m, dias: sp.dias, ...extra })) if (v) u.set(k, v);
    return `?${u}`;
  };

  return (
    <>
      <Encabezado sobre="Red · Ventas" titulo="Gráficos del CRM" bajada={<><Link href="/crm" className="link">← Tablero</Link> · embudo de oportunidades abiertas y resultados</>} />
      <FormFiltros>
        <Campo etiqueta="Responsable">
          <select name="r" defaultValue={sp.r ?? ''} className="input">
            <option value="">Todo el equipo</option>
            {responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Tipo de cuenta">
          <select name="tipo" defaultValue={sp.tipo ?? ''} className="input">
            <option value="">Todos</option>
            {TIPOS_CUENTA.map((t) => <option key={t} value={t}>{et(t)}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Resultados de los últimos">
          <select name="dias" defaultValue={String(dias)} className="input">
            {[30, 90, 180, 365].map((d) => <option key={d} value={d}>{d} días</option>)}
          </select>
        </Campo>
        {sp.m && <input type="hidden" name="m" value={sp.m} />}
        <button className="btn-sec">Aplicar</button>
      </FormFiltros>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi etiqueta="Abiertas" valor={numero(totalAbiertas)} detalle={pesos(sum(abiertas, 'monto_estimado'))} />
        <Kpi etiqueta="Pronóstico ponderado" valor={pesos(sum(abiertas, 'monto_ponderado'))} detalle="Monto × probabilidad de la etapa" />
        <Kpi etiqueta={`Tasa de éxito (${dias} días)`} valor={tasa === null ? '—' : `${tasa.toFixed(0)}%`} detalle={`${ganadas.length} ganadas · ${perdidas.length} perdidas`} />
        <Kpi etiqueta={`Ganado (${dias} días)`} valor={pesos(sum(ganadas, 'monto_estimado'))} detalle={ciclo === null ? undefined : `Ciclo promedio: ${Math.round(ciclo)} días`} />
      </div>

      <Panel
        titulo="Embudo de oportunidades abiertas"
        accion={
          <div className="flex gap-1 text-xs">
            {(Object.keys(METRICAS) as Metrica[]).map((k) => (
              <Link key={k} href={filtro({ m: k === 'cantidad' ? undefined : k })} className={metrica === k ? 'btn !px-2 !py-1 !text-xs' : 'btn-sec !px-2 !py-1 !text-xs'}>{METRICAS[k]}</Link>
            ))}
          </div>
        }
      >
        <BarrasH
          formato={fmt}
          datos={embudo.map((e) => ({
            etiqueta: e.etapa,
            valor: e[metrica],
            detalle: [
              `${numero(e.cantidad)} oportunidades${totalAbiertas ? ` (${((100 * e.cantidad) / totalAbiertas).toFixed(0)}% de las abiertas)` : ''}`,
              `Monto: ${pesos(e.monto)}`,
              `Ponderado: ${pesos(e.ponderado)} (prob. ${e.probabilidad}%)`,
            ],
          }))}
        />
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs text-muted-foreground">Ver como tabla</summary>
          <TablaApilada>
            <thead><tr><th>Etapa</th><th className="num">Oportunidades</th><th className="num">% de abiertas</th><th className="num">Monto</th><th className="num">Prob.</th><th className="num">Ponderado</th></tr></thead>
            <tbody>
              {embudo.map((e) => (
                <tr key={e.etapa}>
                  <td>{e.etapa}</td><td className="num">{e.cantidad}</td>
                  <td className="num">{totalAbiertas ? `${((100 * e.cantidad) / totalAbiertas).toFixed(0)}%` : '—'}</td>
                  <td className="num">{pesos(e.monto)}</td><td className="num">{e.probabilidad}%</td><td className="num">{pesos(e.ponderado)}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        </details>
        <p className="mt-2 text-xs text-muted-foreground">Foto de hoy: cuántas oportunidades hay en cada etapa. Pasá el mouse por una barra para ver el detalle.</p>
      </Panel>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel titulo="Ganado por mes (monto estimado)">
          <Barras datos={ganadasMes} formato={(n) => pesos(n)} alto={180} />
        </Panel>
        <Panel titulo={`Motivos de pérdida (${dias} días)`}>
          <BarrasH formato={(n) => `${numero(n)}`} datos={motivosVis.map(([m, n]) => ({ etiqueta: m, valor: n, detalle: [`${n} oportunidades perdidas`] }))} />
        </Panel>
      </div>
    </>
  );
}
