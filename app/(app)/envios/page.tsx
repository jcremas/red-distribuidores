import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionInterna } from '@/lib/auth';
import { et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { BarraLista, Chip, ListaAdaptable, FilaTarjeta } from '@/components/svi/lista';
import { BotonValor } from '@/components/boton-valor';
import { avanzarEnvio, facturarEnvios, guardarConfigVentaDirecta, marcarTransportista } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { Campo } from '@/components/svi/hoja';

type Envio = {
  id: string; numero: number; pedido_id: string; pedido_numero: number; destinatario: string; transportista: string; transportista_id: string;
  deposito: string | null; fecha: string; estado: string; remito: string | null; seguimiento: string | null; costo_estimado: number | null; factura: string | null;
};

const ESTADOS = [
  { id: 'abiertos', texto: 'Por despachar y en viaje' },
  { id: 'sin_factura', texto: 'Sin factura del transportista' },
  { id: 'entregado', texto: 'Entregados' },
  { id: 'todos', texto: 'Todos' },
];

// Envíos con transportista (0055) y la configuración de la venta directa (0054). Solo internos.
export default async function Envios({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, perfil } = await sesionInterna();
  const esAdmin = perfil.rol === 'admin';
  const f = sp.f ?? 'abiertos';
  const [{ data }, { data: provs }, { data: cfg }] = await Promise.all([
    // todos: los chips, «a facturar» y su estimado los necesitan completos
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_envios').select('id,numero,pedido_id,pedido_numero,destinatario,transportista,transportista_id,deposito,fecha,estado,remito,seguimiento,costo_estimado,factura').order('fecha', { ascending: false }).order('id')).then((data) => ({ data })),
    supabase.from('proveedores').select('id,razon_social,transportista,activo').eq('activo', true).order('razon_social'),
    supabase.from('config_venta_directa').select('*').maybeSingle(),
  ]);
  const todos = (data ?? []) as Envio[];
  const transportistas = (provs ?? []).filter((p) => p.transportista);
  const q = (sp.q ?? '').toLowerCase();
  const filtrados = todos.filter((e) =>
    (!sp.t || e.transportista_id === sp.t)
    && (f === 'todos' || (f === 'abiertos' && ['programado', 'en_viaje'].includes(e.estado))
      || (f === 'sin_factura' && e.estado !== 'anulado' && !e.factura) || (f === 'entregado' && e.estado === 'entregado'))
    && (!q || `${e.numero} ${e.pedido_numero} ${e.destinatario} ${e.transportista} ${e.remito ?? ''}`.toLowerCase().includes(q)));
  const n = (id: string) => todos.filter((e) => (!sp.t || e.transportista_id === sp.t) && (id === 'todos' || (id === 'abiertos' && ['programado', 'en_viaje'].includes(e.estado))
    || (id === 'sin_factura' && e.estado !== 'anulado' && !e.factura) || (id === 'entregado' && e.estado === 'entregado'))).length;
  const href = (cambios: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ f: sp.f, t: sp.t, q: sp.q, ...cambios })) if (v) u.set(k, v);
    return `/envios${u.size ? `?${u}` : ''}`;
  };
  const aFacturar = sp.t ? todos.filter((e) => e.transportista_id === sp.t && e.estado !== 'anulado' && !e.factura) : [];
  const estimado = aFacturar.reduce((a, e) => a + Number(e.costo_estimado ?? 0), 0);

  return (
    <>
      <Encabezado sobre="Red · Ventas" titulo="Envíos" bajada="Pedidos que salen con transportista, su flete y la factura de cada transportista" />
      <Aviso sp={sp} />

      <BarraLista ruta="/envios" params={sp} q={sp.q} placeholder="Buscá por envío, pedido, cliente o remito…"
        total={<>{filtrados.length} envíos</>}
        chips={<>
          {ESTADOS.map((e) => <Chip key={e.id} href={href({ f: e.id === 'abiertos' ? undefined : e.id })} activo={f === e.id}>{e.texto} <span className="tabular-nums">{n(e.id)}</span></Chip>)}
          {transportistas.map((t) => <Chip key={t.id} href={href({ t: sp.t === t.id ? undefined : t.id })} activo={sp.t === t.id}>{t.razon_social}</Chip>)}
        </>} />

      <ListaAdaptable
        vacio={filtrados.length ? undefined : <p className="text-sm text-muted-foreground">No hay envíos con este filtro. Los envíos se asignan desde cada pedido («Envío»).</p>}
        tabla={
          <table className="tabla min-w-full text-sm">
            <thead><tr><th>Envío</th><th>Pedido</th><th>Para</th><th>Transportista</th><th>Fecha</th><th>Estado</th><th className="num">Flete estimado</th><th>Factura</th><th></th></tr></thead>
            <tbody>
              {filtrados.map((e) => (
                <tr key={e.id}>
                  <td className="font-medium">#{e.numero}{e.remito && <div className="text-xs text-muted-foreground">Remito {e.remito}</div>}</td>
                  <td><Link className="link" href={`/pedidos/${e.pedido_id}`}>#{e.pedido_numero}</Link></td>
                  <td>{e.destinatario}</td>
                  <td>{e.transportista}{e.deposito && <div className="text-xs text-muted-foreground">desde {e.deposito}</div>}</td>
                  <td>{fecha(e.fecha)}</td>
                  <td><Insignia tono={tonoEstado(e.estado)}>{et(e.estado)}</Insignia></td>
                  <td className="num">{e.costo_estimado == null ? '—' : pesos(Number(e.costo_estimado))}</td>
                  <td>{e.factura ?? <span className="text-muted-foreground">—</span>}</td>
                  <td>
                    {['programado', 'en_viaje'].includes(e.estado) && (
                      <form action={avanzarEnvio} className="flex gap-1">
                        <input type="hidden" name="envio_id" value={e.id} /><input type="hidden" name="volver" value={href({})} />
                        {e.estado === 'programado' && <BotonValor name="estado" value="en_viaje" className="btn-sec">En viaje</BotonValor>}
                        <BotonValor name="estado" value="entregado" className="btn-sec">Entregado</BotonValor>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={filtrados.map((e) => (
          <li key={e.id}>
            <FilaTarjeta href={`/pedidos/${e.pedido_id}`} titulo={<>Envío #{e.numero} · {e.destinatario}</>}
              detalle={<>{e.transportista} · {fecha(e.fecha)}{e.factura ? ` · Factura ${e.factura}` : ''}</>}
              estado={<Insignia tono={tonoEstado(e.estado)}>{et(e.estado)}</Insignia>} cifra={e.costo_estimado == null ? undefined : pesos(Number(e.costo_estimado))} subcifra={`Pedido #${e.pedido_numero}`} />
          </li>
        ))}
      />

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel titulo="Cargar la factura de un transportista">
          {!sp.t ? (
            <p className="text-sm text-muted-foreground">Elegí el transportista en los filtros de arriba para ver sus envíos sin factura.</p>
          ) : !aFacturar.length ? (
            <p className="text-sm text-muted-foreground">Este transportista no tiene envíos sin factura.</p>
          ) : (
            <form action={facturarEnvios} className="space-y-3">
              <input type="hidden" name="transportista_id" value={sp.t} />
              <fieldset className="space-y-1">
                <legend className="mb-1 text-sm font-medium">Envíos que cubre</legend>
                {aFacturar.map((e) => (
                  <label key={e.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="envio" value={e.id} defaultChecked /> #{e.numero} · pedido #{e.pedido_numero} · {e.destinatario} · {fecha(e.fecha)}
                    {e.costo_estimado != null && <span className="text-muted-foreground"> · {pesos(Number(e.costo_estimado))}</span>}
                  </label>
                ))}
              </fieldset>
              <div className="flex flex-wrap items-end gap-2">
                <Campo etiqueta="N° de factura *"><input name="numero" required className="input" /></Campo>
                <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
                <Campo etiqueta="Importe *" ayuda={estimado ? `Estimado: ${pesos(estimado)}` : undefined}><input name="importe" type="number" min={0.01} step="0.01" required defaultValue={estimado || undefined} className="input w-36" /></Campo>
                <Campo etiqueta="Vencimiento" ayuda="Vacío: según su plazo de pago."><input type="date" name="vencimiento" className="input" /></Campo>
              </div>
              <p className="text-xs text-muted-foreground">Queda en la cuenta del transportista como cualquier factura de proveedor; los fletes estimados de esos envíos dejan de figurar como pendientes.</p>
              <Enviar>Cargar factura</Enviar>
            </form>
          )}
        </Panel>

        <Panel titulo="Venta directa">
          <form action={guardarConfigVentaDirecta} className="space-y-3">
            <fieldset disabled={!esAdmin} className="grid gap-3 sm:grid-cols-2">
              <Campo etiqueta="% para el distribuidor" ayuda="Propuesto al confirmar cada venta; se puede cambiar o dejar en 0."><input name="pct_distribuidor" type="number" min={0} max={100} step="0.5" defaultValue={Number(cfg?.pct_distribuidor ?? 0)} className="input w-full" /></Campo>
              <Campo etiqueta="Días de pago de la cuenta nueva" ayuda="0 = contado."><input name="dias_pago" type="number" min={0} defaultValue={cfg?.dias_pago ?? 0} className="input w-full" /></Campo>
              <Campo etiqueta="Flete automático" ayuda="0 = no se agrega solo."><input name="flete_importe" type="number" min={0} step="0.01" defaultValue={Number(cfg?.flete_importe ?? 0)} className="input w-full" /></Campo>
              <Campo etiqueta="Flete sin cargo desde" ayuda="Total del pedido. Vacío = siempre se cobra."><input name="flete_gratis_desde" type="number" min={0} step="0.01" defaultValue={cfg?.flete_gratis_desde ?? ''} className="input w-full" /></Campo>
            </fieldset>
            {esAdmin ? <Enviar>Guardar</Enviar> : <p className="text-xs text-muted-foreground">Solo un administrador cambia estos valores.</p>}
          </form>
        </Panel>
      </div>

      <Panel titulo="Transportistas" className="mt-6">
        <p className="mb-3 text-sm text-muted-foreground">Un transportista es un proveedor: tiene su cuenta corriente y su depósito (si guarda stock, se le traslada y se entrega desde ahí). Marcá quiénes llevan pedidos.</p>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(provs ?? []).map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
              <Link className="link truncate" href={`/proveedores/${p.id}`}>{p.razon_social}</Link>
              <form action={marcarTransportista}>
                <input type="hidden" name="proveedor_id" value={p.id} />
                <input type="hidden" name="transportista" value={p.transportista ? 'no' : 'si'} />
                <button className={p.transportista ? 'btn-sec' : 'btn-sec opacity-80'} aria-pressed={p.transportista}>{p.transportista ? '✓ Transportista' : 'Marcar'}</button>
              </form>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
