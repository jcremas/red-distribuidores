import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionInterna } from '@/lib/auth';
import { et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { FormProveedor } from './FormProveedor';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';

const masDias = (n: number) => {
  const d = new Date(hoy() + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export default async function Proveedores({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const [{ data: saldos }, { data: vencimientos }, { data: cheques }] = await Promise.all([
    supabase.from('v_saldos_proveedores').select('*').order('proveedor'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_facturas_proveedores').select('*').gt('pendiente', 0).lte('vencimiento', masDias(15)).order('vencimiento').order('id')).then((data) => ({ data })),
    supabase.from('v_cheques').select('*').eq('tipo', 'propio').eq('estado', 'emitido').order('fecha_pago'),
  ]);
  const tot = (k: string) => (saldos ?? []).reduce((s, r) => s + Number(r[k] ?? 0), 0);

  return (
    <>
      <Encabezado sobre="Administración · Compras"
        titulo="Proveedores"
        bajada="Fasoneros y proveedores de insumos: lo que les debemos y el stock nuestro que tienen"
        acciones={<ExportarCSV nombre="proveedores" filas={(saldos ?? []).map((s) => ({ Proveedor: s.proveedor, Rubro: s.rubro ?? '', Saldo: s.saldo, Vencido: s.vencido, 'Ultimo pago': s.ultimo_pago ?? '' }))} />}
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Kpi etiqueta="Les debemos" valor={pesos(tot('saldo'))} />
        <Kpi etiqueta="Vencido" valor={pesos(tot('vencido'))} tono={tot('vencido') > 0 ? 'peligro' : 'ok'} />
        <Kpi href="/cheques?v=emitidos" etiqueta="Cheques propios a debitar" valor={pesos((cheques ?? []).reduce((s, c) => s + Number(c.importe), 0))} detalle={`${cheques?.length ?? 0} cheques / eCheqs`} />
      </div>
      <Panel titulo="Proveedores">
        <TablaApilada>
          <thead><tr><th>Proveedor</th><th>Rubro</th><th className="num">Saldo</th><th className="num">Vencido</th><th className="num">Plazo</th><th>Último pago</th><th></th></tr></thead>
          <tbody>
            {saldos?.map((s) => (
              <tr key={s.proveedor_id}>
                <td><Link href={`/proveedores/${s.proveedor_id}`} className="link">{s.proveedor}</Link></td>
                <td>{s.rubro}</td>
                <td className="num font-medium">{pesos(s.saldo)}</td>
                <td className={`num ${s.vencido > 0 ? 'font-medium text-destructive' : ''}`}>{pesos(s.vencido)}</td>
                <td className="num">{s.dias_pago} días</td>
                <td>{fecha(s.ultimo_pago)}</td>
                <td>{!s.activo && <Insignia>Inactivo</Insignia>}</td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!saldos?.length && <Vacio>Todavía no cargaste proveedores.</Vacio>}
      </Panel>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel titulo="Facturas vencidas y por vencer en los próximos 15 días">
          {vencimientos?.length ? (
            <TablaApilada>
              <thead><tr><th>Vence</th><th>Proveedor</th><th>Comprobante</th><th className="num">Pendiente</th><th>Estado</th></tr></thead>
              <tbody>
                {vencimientos.map((f) => (
                  <tr key={f.id}>
                    <td className={f.estado === 'vencida' ? 'text-destructive' : ''}>{fecha(f.vencimiento)}</td>
                    <td><Link href={`/proveedores/${f.proveedor_id}`} className="link">{f.proveedor}</Link></td>
                    <td className="text-xs">{et(f.tipo)} {f.comprobante}</td>
                    <td className="num font-medium">{pesos(f.pendiente)}</td>
                    <td><Insignia tono={tonoEstado(f.estado)}>{et(f.estado)}</Insignia></td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          ) : <Vacio>Nada vence en los próximos 15 días.</Vacio>}
        </Panel>
        <Panel titulo="Cheques / eCheqs propios a debitar" accion={<Link href="/cheques?v=emitidos" className="link text-xs">Ver cheques →</Link>}>
          {cheques?.length ? (
            <TablaApilada>
              <thead><tr><th>Vence</th><th>A quién</th><th>Banco / N°</th><th className="num">Importe</th></tr></thead>
              <tbody>
                {cheques.map((c) => (
                  <tr key={c.id}><td>{fecha(c.fecha_pago)}</td><td>{c.entregado_a}</td><td className="text-xs">{c.banco} {c.numero}</td><td className="num">{pesos(c.importe)}</td></tr>
                ))}
              </tbody>
            </TablaApilada>
          ) : <Vacio>Sin cheques propios pendientes de débito.</Vacio>}
        </Panel>
      </div>
      <Panel titulo="Nuevo proveedor" className="mt-6">
        <FormProveedor />
        <p className="mt-2 text-xs text-muted-foreground">Al crearlo se crea también su depósito, para registrar el stock nuestro (productos e insumos) que tiene.</p>
      </Panel>
    </>
  );
}
