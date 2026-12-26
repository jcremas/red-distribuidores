import Link from 'next/link';
import { Paginador } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { traerTodo } from '@/lib/traer-todo';
import { redirect } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, kg, litros, pesos, nf } from '@/lib/format';
import { Aviso, BotonLink, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { anularLiquidacionUva } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoDeColor, tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';

export default async function Liquidaciones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesionBodega();
  if (!interno) redirect('/bodega');
  const pagina = numeroPagina(sp.pagina);
  const [pend, { data: liqs, count }, totales, { data: vino }, { data: terceros }] = await Promise.all([
    // Todo lo pendiente en tandas: los totales por productor no pueden quedar cortados en 1000 pesadas.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_uva_a_liquidar').select('id,proveedor_id,productor,regimen,neto_kg,litros,estado,campania').order('fecha').order('id')),
    supabase.from('v_liquidaciones_uva').select('*', { count: 'exact' }).order('numero', { ascending: false }).order('id').range(...rangoPagina(pagina)),
    // los totales sobre todas las liquidaciones vigentes, no solo las de la página
    traerTodo<{ tipo: string; importe: number; saldo: number; vino_importe: number | null }>(() => supabase.from('v_liquidaciones_uva').select('tipo,importe,saldo,vino_importe').eq('anulada', false).order('id')),
    supabase.from('v_vino_recibido_sin_liquidar').select('*').order('numero'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_lotes').select('propietario_id,propietario,litros').eq('regimen', 'terceros').gt('litros', 0).order('id')).then((data) => ({ data })),
  ]);

  // a liquidar, agrupado por productor y tipo
  const grupos = new Map<string, { prov: string; productor: string; tipo: 'compra' | 'elaboracion'; pesadas: number; kg: number; sinEncubar: number }>();
  for (const r of pend ?? []) {
    const tipo = r.regimen === 'compra' ? 'compra' : 'elaboracion';
    const k = `${r.proveedor_id}|${tipo}`;
    const g = grupos.get(k) ?? { prov: r.proveedor_id, productor: r.productor, tipo, pesadas: 0, kg: 0, sinEncubar: 0 };
    g.pesadas += 1;
    g.kg += Number(r.neto_kg);
    if (r.estado !== 'encubada') g.sinEncubar += 1;
    grupos.set(k, g);
  }
  const G = [...grupos.values()].sort((a, b) => a.productor.localeCompare(b.productor));
  const vigentes = totales;
  const aPagar = vigentes.filter((l) => l.tipo === 'compra').reduce((s, l) => s + Number(l.importe), 0);
  const aCobrar = vigentes.filter((l) => l.tipo === 'elaboracion').reduce((s, l) => s + Number(l.saldo), 0);
  const enVino = vigentes.reduce((s, l) => s + Number(l.vino_importe ?? 0), 0);
  const porDueno = new Map<string, { nombre: string; litros: number }>();
  for (const t of terceros ?? []) {
    const x = porDueno.get(t.propietario_id) ?? { nombre: t.propietario, litros: 0 };
    x.litros += Number(t.litros);
    porDueno.set(t.propietario_id, x);
  }

  return (
    <>
      <Encabezado sobre="Bodega · Gestión"
        titulo="Liquidaciones de uva"
        bajada="Compra de uva (le debemos al productor) y servicio de elaboración (nos debe), con pago en vino. Todo queda en la cuenta corriente del proveedor."
        acciones={
          <ExportarCSV
            nombre="liquidaciones-uva"
            exportar={{ clave: 'liquidaciones-uva' }}
          />
        }
      />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="Pesadas sin liquidar" valor={(pend ?? []).length} detalle={kg((pend ?? []).reduce((s, r) => s + Number(r.neto_kg), 0))} tono={(pend ?? []).length ? 'peligro' : 'neutro'} />
        <Kpi etiqueta="Compras liquidadas" valor={pesos(aPagar)} detalle="facturas en la cuenta de los productores" />
        <Kpi etiqueta="Servicio a cobrar" valor={pesos(aCobrar)} detalle="después del pago en vino" />
        <Kpi etiqueta="Cobrado en vino" valor={pesos(enVino)} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Panel titulo="Para liquidar" className="lg:col-span-2">
          {!G.length ? <Vacio>No hay uva comprada ni elaborada para terceros sin liquidar.</Vacio> : (
            <TablaApilada>
              <thead><tr><th>Productor</th><th>Qué</th><th className="text-right">Pesadas</th><th className="text-right">Kg</th><th></th></tr></thead>
              <tbody>
                {G.map((g) => (
                  <tr key={`${g.prov}|${g.tipo}`}>
                    <td className="font-medium">{g.productor}</td>
                    <td><Insignia tono={tonoDeColor(g.tipo === 'compra' ? 'vino' : 'azul')}>{g.tipo === 'compra' ? 'Compra de uva' : 'Elaboración'}</Insignia>{g.sinEncubar > 0 && <span className="ml-2 text-xs text-muted-foreground">{g.sinEncubar} sin encubar</span>}</td>
                    <td className="text-right tabular-nums">{g.pesadas}</td>
                    <td className="text-right tabular-nums">{kg(g.kg)}</td>
                    <td className="text-right"><BotonLink href={`/bodega/liquidaciones/nueva?prov=${g.prov}&tipo=${g.tipo}`} variante="secundario">Liquidar</BotonLink></td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          )}
        </Panel>
        <Panel titulo="Vino de terceros en la bodega">
          {!porDueno.size ? <Vacio>No hay vino de terceros.</Vacio> : (
            <ul className="space-y-1 text-sm">
              {[...porDueno.values()].sort((a, b) => b.litros - a.litros).map((x) => (
                <li key={x.nombre} className="flex justify-between gap-3"><span>{x.nombre}</span><span className="tabular-nums">{litros(x.litros)}</span></li>
              ))}
            </ul>
          )}
          {!!vino?.length && (
            <div className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
              <div className="mb-1 font-medium text-foreground/80">Vino recibido sin usar como pago</div>
              {vino.map((v) => <div key={v.id}>Mov. Nº {v.numero} · {fecha(v.fecha_efecto)} · {litros(v.litros)} · {v.lote}</div>)}
            </div>
          )}
          <p className="mt-4 text-xs text-muted-foreground">El cambio de dueño del vino (p. ej. cobro del servicio en vino) lo registra el enólogo desde el lote.</p>
        </Panel>
      </div>

      <Panel titulo="Liquidaciones">
        {!liqs?.length ? <Vacio>Todavía no hay liquidaciones.</Vacio> : (
          <TablaApilada>
            <thead><tr><th>Nº</th><th>Fecha</th><th>Productor</th><th>Tipo</th><th>Pesadas</th><th className="text-right">Cantidad</th><th className="text-right">Precio</th><th className="text-right">Importe</th><th className="text-right">En vino</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {liqs.map((l) => (
                <tr key={l.id} className={l.anulada ? 'text-muted-foreground' : ''}>
                  <td className="font-medium">{l.numero}</td>
                  <td>{fecha(l.fecha)}</td>
                  <td><Link href={`/proveedores/${l.proveedor_id}`} className="link">{l.productor}</Link></td>
                  <td>{l.tipo === 'compra' ? 'Compra de uva' : 'Elaboración'}</td>
                  <td className="text-xs">{l.recepciones}</td>
                  <td className="text-right tabular-nums">{nf(Number(l.cantidad))} {l.unidad === 'kg' ? 'kg' : 'L'}</td>
                  <td className="text-right tabular-nums">{pesos(l.precio)}</td>
                  <td className="text-right tabular-nums">{pesos(l.importe)}</td>
                  <td className="text-right tabular-nums text-xs">{l.vino_litros ? <>{litros(l.vino_litros)}<div>{pesos(l.vino_importe)}</div></> : '—'}</td>
                  <td><Insignia tono={tonoEstado(l.anulada ? 'anulado' : 'confirmado')}>{l.anulada ? 'Anulada' : 'Vigente'}</Insignia>{l.anulada && l.motivo_anulacion && <div className="text-xs">{l.motivo_anulacion}</div>}</td>
                  <td>
                    {!l.anulada && (
                      <details>
                        <summary className="cursor-pointer text-xs text-destructive">Anular</summary>
                        <form action={anularLiquidacionUva} className="mt-2 flex items-end gap-2">
                          <input type="hidden" name="id" value={l.id} />
                          <input name="motivo" required placeholder="Motivo" className="input w-36 py-1" />
                          <Enviar variante="peligro" confirmar={`¿Anular la liquidación Nº ${l.numero}? Se borran sus movimientos de la cuenta del productor.`}>Anular</Enviar>
                        </form>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        )}
      </Panel>
      <Paginador total={count ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => (n > 1 ? `/bodega/liquidaciones?pagina=${n}` : '/bodega/liquidaciones')} />
    </>
  );
}
