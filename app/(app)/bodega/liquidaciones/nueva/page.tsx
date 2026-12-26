import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { fecha, hoy, kg, litros, nf } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { liquidarUva } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function NuevaLiquidacion({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; prov?: string; tipo?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesionBodega();
  if (!interno) redirect('/bodega');
  const tipo = sp.tipo === 'elaboracion' ? 'elaboracion' : 'compra';
  const prov = /^[0-9a-f-]{36}$/i.test(sp.prov ?? '') ? sp.prov! : null;
  if (!prov) redirect('/bodega/liquidaciones');
  const [{ data: p }, { data: recs }, { data: vino }] = await Promise.all([
    supabase.from('proveedores').select('id,razon_social,dias_pago').eq('id', prov).maybeSingle(),
    supabase.from('v_uva_a_liquidar').select('*').eq('proveedor_id', prov).eq('regimen', tipo === 'compra' ? 'compra' : 'terceros').order('fecha'),
    tipo === 'elaboracion' ? supabase.from('v_vino_recibido_sin_liquidar').select('*').eq('proveedor_id', prov).order('numero') : Promise.resolve({ data: [] as never[] }),
  ]);
  if (!p) redirect('/bodega/liquidaciones');
  const R = recs ?? [];
  // precio y unidad sugeridos: los del acuerdo si son todos iguales
  const precios = [...new Set(R.map((r) => (tipo === 'compra' ? r.precio_kg : r.precio_servicio)).filter((x) => x != null))];
  const unidades = [...new Set(R.map((r) => r.unidad_servicio).filter(Boolean))];
  const precio = precios.length === 1 ? String(precios[0]) : '';
  const unidad = tipo === 'compra' ? 'kg' : unidades.length === 1 ? unidades[0] : 'kg';
  const totalKg = R.reduce((s, r) => s + Number(r.neto_kg), 0);
  const totalL = R.reduce((s, r) => s + Number(r.litros ?? 0), 0);

  return (
    <>
      <Encabezado sobre="Bodega · Gestión"
        titulo={`${tipo === 'compra' ? 'Liquidar compra de uva' : 'Liquidar servicio de elaboración'} · ${p.razon_social}`}
        bajada={<><Link href="/bodega/liquidaciones" className="link">← Liquidaciones</Link> · {tipo === 'compra' ? 'se registra como factura del productor (le debemos)' : 'el servicio queda a cobrar en su cuenta; si paga con vino, se descuenta'}</>}
      />
      <Aviso sp={sp} />
      {!R.length ? <Panel><Vacio>Este productor no tiene pesadas sin liquidar.</Vacio></Panel> : (
        <form action={liquidarUva} className="space-y-6">
          <input type="hidden" name="tipo" value={tipo} />
          <input type="hidden" name="proveedor_id" value={prov} />
          <Panel titulo="Pesadas">
            <TablaApilada>
              <thead><tr><th></th><th>Nº</th><th>Fecha</th><th>Varietal</th><th className="text-right">Kg</th><th className="text-right">Litros elaborados</th><th>Lote</th></tr></thead>
              <tbody>
                {R.map((r) => (
                  <tr key={r.id}>
                    <td><input type="checkbox" name="recepcion" value={r.id} defaultChecked className="h-4 w-4" aria-label={`Pesada ${r.numero}`} /></td>
                    <td className="font-medium">{r.numero}</td>
                    <td>{fecha(r.fecha)}</td>
                    <td>{r.varietal}{r.origen && <span className="text-xs text-muted-foreground"> · {r.origen}</span>}</td>
                    <td className="text-right tabular-nums">{kg(r.neto_kg)}</td>
                    <td className="text-right tabular-nums">{r.litros != null ? litros(r.litros) : <span className="text-xs text-muted-foreground">sin encubar</span>}</td>
                    <td className="text-xs">{r.lote_codigo ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="font-medium"><td colSpan={4}>Total</td><td className="text-right tabular-nums">{kg(totalKg)}</td><td className="text-right tabular-nums">{totalL ? litros(totalL) : ''}</td><td></td></tr></tfoot>
            </TablaApilada>
          </Panel>

          <Panel titulo="Precio y comprobante">
            <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
              <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
              {tipo === 'elaboracion' && (
                <Campo etiqueta="Se cobra por">
                  <select name="unidad" defaultValue={unidad} className="input w-full"><option value="kg">Kg de uva</option><option value="litro">Litro elaborado</option></select>
                </Campo>
              )}
              <Campo etiqueta={tipo === 'compra' ? 'Precio por kg' : 'Precio del servicio'} ayuda={precio ? 'El del acuerdo' : 'Sin precio en el acuerdo'}>
                <input name="precio" required inputMode="decimal" defaultValue={precio} className="input w-full" />
              </Campo>
              <Campo etiqueta="Comprobante" ayuda="Vacío = número de la liquidación"><input name="comprobante" className="input w-full" /></Campo>
              {tipo === 'compra' && <Campo etiqueta="Vencimiento" ayuda={`Vacío = ${p.dias_pago ?? 0} días`}><input type="date" name="vencimiento" className="input w-full" /></Campo>}
              <Campo etiqueta="Notas" className="lg:col-span-2"><input name="notas" className="input w-full" /></Campo>
            </div>
          </Panel>

          {tipo === 'elaboracion' && (
            <Panel titulo="Pago en vino (opcional)">
              {!vino?.length ? (
                <p className="text-sm text-muted-foreground">No hay vino recibido de este productor. Si paga con vino, el enólogo registra primero el cambio de dueño desde el lote (el vino pasa a la bodega).</p>
              ) : (
                <div className="grid gap-3 md:grid-cols-3">
                  <Campo etiqueta="Vino recibido" className="md:col-span-2">
                    <select name="vino_movimiento_id" className="input w-full">
                      <option value="">— Sin pago en vino —</option>
                      {vino.map((v) => <option key={v.id} value={v.id}>Mov. Nº {v.numero} · {fecha(v.fecha_efecto)} · {nf(Number(v.litros))} L · {v.lote}</option>)}
                    </select>
                  </Campo>
                  <Campo etiqueta="Valor por litro"><input name="vino_precio_l" inputMode="decimal" className="input w-full" /></Campo>
                </div>
              )}
            </Panel>
          )}
          <Enviar>Registrar liquidación</Enviar>
        </form>
      )}
    </>
  );
}
