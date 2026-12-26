import Link from 'next/link';
import { sesionInterna } from '@/lib/auth';
import { et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { registrarPagoEmitido } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

const MEDIOS_PROPIOS = ['transferencia', 'deposito', 'efectivo', 'cheque', 'echeq', 'otro'];

export default async function NuevoPago({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; proveedor?: string; pendiente?: string; factura?: string }>;
}) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const [{ data: proveedores }, { data: cartera }, { data: pend }, { data: fac }] = await Promise.all([
    supabase.from('proveedores').select('id,razon_social').eq('activo', true).order('razon_social'),
    supabase.from('v_cheques').select('*').eq('tipo', 'tercero').eq('estado', 'en_cartera').order('fecha_pago'),
    sp.pendiente ? supabase.from('v_pendientes_pago').select('*').eq('id', sp.pendiente).maybeSingle() : Promise.resolve({ data: null }),
    sp.factura ? supabase.from('v_facturas_proveedores').select('*').eq('id', sp.factura).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const proveedor = fac?.proveedor_id ?? sp.proveedor ?? '';
  const importe = pend ? Number(pend.saldo) : fac ? Number(fac.importe) - Number(fac.aplicado_manual) : undefined;
  const volver = `/pagos/nuevo?${new URLSearchParams(Object.entries({ proveedor: sp.proveedor, pendiente: sp.pendiente, factura: sp.factura }).filter(([, v]) => v) as [string, string][])}`;

  return (
    <>
      <Encabezado sobre="Administración · Finanzas"
        titulo="Registrar pago"
        bajada={<><Link href="/pagos?v=pagos" className="link">← Pagos y pendientes</Link> · Después de registrarlo indicás a qué se aplica (una o varias facturas, pendientes o gastos)</>}
      />
      <Aviso sp={sp} />
      {(pend || fac) && (
        <p className="mb-4 rounded-md bg-info/10 px-4 py-2 text-sm text-info">
          Para: <strong>{pend ? `${pend.concepto}${pend.cuota ? ` (cuota ${pend.cuota}/${pend.cuotas})` : ''}` : `Factura ${fac!.comprobante} · ${fac!.proveedor}`}</strong> — saldo {pesos(importe)}, vence {fecha(pend?.vencimiento ?? fac?.vencimiento)}. Al registrar el pago se propone aplicarlo ahí.
        </p>
      )}
      <form action={registrarPagoEmitido} className="grid gap-6 lg:grid-cols-2">
        <input type="hidden" name="volver" value={volver} />
        {sp.pendiente && <input type="hidden" name="destino_pendiente" value={sp.pendiente} />}
        {sp.factura && <input type="hidden" name="destino_factura" value={sp.factura} />}
        <Panel titulo="A quién y cuándo">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Proveedor" ayuda="Si es un proveedor, el pago entra en su cuenta corriente.">
              <select name="proveedor_id" defaultValue={proveedor} className="input w-full">
                <option value="">— No es un proveedor —</option>
                {proveedores?.map((p) => <option key={p.id} value={p.id}>{p.razon_social}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="A quién (si no es proveedor)"><input name="beneficiario" defaultValue={pend?.beneficiario ?? ''} className="input w-full" placeholder="ARCA, inmobiliaria, sueldos…" /></Campo>
            <Campo etiqueta="Fecha del pago"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
            <Campo etiqueta="Notas"><input name="notas" className="input w-full" /></Campo>
          </div>
        </Panel>

        <Panel titulo="Con qué se paga">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Tipo de pago">
              <select name="medio" className="input w-full">
                {MEDIOS_PROPIOS.map((m) => <option key={m} value={m}>{m === 'cheque' ? 'Cheque propio' : m === 'echeq' ? 'eCheq propio' : et(m)}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Importe"><input type="number" name="importe" step="0.01" min={0.01} defaultValue={importe ?? ''} className="input w-full" /></Campo>
            <Campo etiqueta="Número" ayuda="N° de cheque u operación. Obligatorio en cheques."><input name="numero" className="input w-full" /></Campo>
            <Campo etiqueta="Banco"><input name="banco" className="input w-full" /></Campo>
            <Campo etiqueta="Vencimiento del cheque" ayuda="Fecha en que se debita. Obligatoria en cheques propios."><input type="date" name="fecha_acreditacion" className="input w-full" /></Campo>
          </div>
        </Panel>

        <Panel titulo={`O con cheques de terceros de la cartera (${cartera?.length ?? 0})`} className="lg:col-span-2">
          {cartera?.length ? (
            <TablaApilada>
              <thead><tr><th></th><th>Se cobra</th><th>Número</th><th>Banco</th><th>Recibido de</th><th className="num">Importe</th></tr></thead>
              <tbody>
                {cartera.map((c) => (
                  <tr key={c.id}>
                    <td><input type="checkbox" name="cheque" value={c.id} aria-label={`Endosar cheque ${c.numero}`} /></td>
                    <td>{fecha(c.fecha_pago)} <span className="text-xs text-muted-foreground">{c.dias >= 0 ? `en ${c.dias} días` : 'ya se puede cobrar'}</span></td>
                    <td className="text-xs">{c.numero} {c.echeq && <Insignia tono="info">eCheq</Insignia>}</td>
                    <td className="text-xs">{c.banco ?? '—'}</td>
                    <td className="text-xs">{c.distribuidor ?? c.librador ?? '—'}</td>
                    <td className="num">{pesos(c.importe)}</td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          ) : (
            <Vacio>No hay cheques de terceros en cartera.</Vacio>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Si marcás cheques, el pago es el endoso de esos cheques: el importe es la suma de los marcados y se ignoran el tipo, importe y número de arriba.</p>
        </Panel>
        <div><Enviar confirmar="¿Registrar el pago? Un pago no se puede editar; sus aplicaciones sí.">Registrar pago</Enviar></div>
      </form>
    </>
  );
}
