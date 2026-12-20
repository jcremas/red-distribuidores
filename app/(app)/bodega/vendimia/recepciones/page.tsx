import { FormOffline } from '@/components/sin-conexion';
import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, kg, REGIMENES_UVA, SANIDADES } from '@/lib/format';
import { Aviso, Badge, Campo, Card, Filtros, PageHeader, Tabla, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { DatosPesada, type AcuerdoOpcion } from '@/components/bodega-client';
import { anularRecepcion, guardarMuestraRecepcion, registrarRecepcion } from '../../acciones';

type Sp = { ok?: string; error?: string; c?: string; estado?: string; regimen?: string; q?: string };

export default async function Recepciones({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, enologo, perfil } = await sesionBodega();
  const actual = Number(hoy().slice(0, 4));
  const c = /^\d{4}$/.test(sp.c ?? '') ? Number(sp.c) : actual;
  let q = supabase.from('v_recepciones').select('*').eq('campania', c).order('numero', { ascending: false }).limit(500);
  if (sp.estado && ['recibida', 'encubada', 'anulada'].includes(sp.estado)) q = q.eq('estado', sp.estado);
  if (sp.regimen && REGIMENES_UVA.includes(sp.regimen)) q = q.eq('regimen', sp.regimen);
  const [{ data: recs }, { data: productores }, { data: acuerdos }] = await Promise.all([
    q,
    supabase.rpc('propietarios_bodega'),
    supabase.from('v_acuerdos_uva').select('id,proveedor_id,tipo,varietal,origen,campania,kg_estimados,kg_recibidos').eq('activo', true).eq('campania', actual),
  ]);
  const opcAcuerdos: AcuerdoOpcion[] = (acuerdos ?? []).map((a) => ({
    id: a.id,
    proveedor_id: a.proveedor_id,
    tipo: a.tipo,
    etiqueta: [a.varietal ?? 'Uva', a.origen, a.kg_estimados ? `${Number(a.kg_recibidos).toLocaleString('es-AR')} de ${Number(a.kg_estimados).toLocaleString('es-AR')} kg` : null].filter(Boolean).join(' · '),
  }));
  const ruta = `/bodega/vendimia/recepciones${c !== actual ? `?c=${c}` : ''}`;
  const lista = recs ?? [];

  return (
    <>
      <PageHeader
        titulo="Pesadas de uva"
        sub={<><Link href="/bodega/vendimia" className="link">← Vendimia</Link> · cada camión que pasa por la báscula, con su muestra de recepción</>}
        acciones={
          <ExportarCSV
            nombre={`pesadas-${c}`}
            filas={lista.map((r) => ({ Numero: r.numero, Fecha: r.fecha, Uva: et(r.regimen), Productor: r.productor, Varietal: r.varietal, Origen: r.origen ?? '', Comprobante: r.comprobante ?? '', Bruto: r.bruto_kg, Tara: r.tara_kg, Neto: r.neto_kg, Brix: r.brix ?? '', Acidez: r.acidez ?? '', pH: r.ph ?? '', Sanidad: r.sanidad ?? '', Estado: et(r.estado), Lote: r.lote_codigo ?? '' }))}
          />
        }
      />
      <Aviso sp={sp} />

      {operaBodega && (
        <Card titulo="Nueva pesada" className="mb-6">
          <FormOffline action={registrarRecepcion} tipo="recepcion" etiqueta="Pesada {varietal}: {bruto_kg} kg brutos" ahora={{ hora: 'time' }} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
              <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} required className="input w-full" /></Campo>
              <Campo label="Hora"><input type="time" name="hora" className="input w-full" /></Campo>
              <Campo label="Varietal" className="lg:col-span-2"><input name="varietal" required list="varietales" className="input w-full" placeholder="Malbec" /></Campo>
              <Campo label="Origen" className="lg:col-span-2"><input name="origen" className="input w-full" placeholder="Zona, finca o cuartel" /></Campo>
            </div>
            <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
              <DatosPesada productores={(productores ?? []) as { id: string; nombre: string }[]} acuerdos={opcAcuerdos} />
            </div>
            <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
              <Campo label="°Brix"><input name="brix" inputMode="decimal" className="input w-full" /></Campo>
              <Campo label="Acidez (g/L)"><input name="acidez" inputMode="decimal" className="input w-full" /></Campo>
              <Campo label="pH"><input name="ph" inputMode="decimal" className="input w-full" /></Campo>
              <Campo label="Sanidad">
                <select name="sanidad" className="input w-full"><option value="">—</option>{SANIDADES.map((s) => <option key={s} value={s}>{et(s)}</option>)}</select>
              </Campo>
              <Campo label="Temperatura (°C)"><input name="temperatura" inputMode="decimal" className="input w-full" /></Campo>
              <Campo label="Ticket / remito / CIU"><input name="comprobante" className="input w-full" /></Campo>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <Campo label="Transporte / patente"><input name="transporte" className="input w-full" /></Campo>
              <Campo label="Observaciones" className="md:col-span-2"><input name="observaciones" className="input w-full" /></Campo>
            </div>
            <datalist id="varietales">
              {['Malbec', 'Cabernet Sauvignon', 'Cabernet Franc', 'Bonarda', 'Syrah', 'Merlot', 'Petit Verdot', 'Pinot Noir', 'Tempranillo', 'Chardonnay', 'Sauvignon Blanc', 'Torrontés', 'Semillón', 'Viognier'].map((v) => <option key={v} value={v} />)}
            </datalist>
            <Enviar>Registrar pesada</Enviar>
          </FormOffline>
        </Card>
      )}

      <Filtros>
        <Campo label="Campaña"><input name="c" defaultValue={c} inputMode="numeric" className="input w-24" /></Campo>
        <Campo label="Estado">
          <select name="estado" defaultValue={sp.estado ?? ''} className="input"><option value="">Todas</option><option value="recibida">Sin encubar</option><option value="encubada">Encubadas</option><option value="anulada">Anuladas</option></select>
        </Campo>
        <Campo label="Uva">
          <select name="regimen" defaultValue={sp.regimen ?? ''} className="input"><option value="">Toda</option>{REGIMENES_UVA.map((r) => <option key={r} value={r}>{et(r)}</option>)}</select>
        </Campo>
        <button className="btn-sec">Filtrar</button>
      </Filtros>

      <Card>
        {!lista.length ? (
          <Vacio>No hay pesadas con ese filtro.</Vacio>
        ) : (
          <Tabla>
            <thead><tr><th>Nº</th><th>Fecha</th><th>Uva</th><th>Varietal</th><th className="text-right">Bruto</th><th className="text-right">Tara</th><th className="text-right">Neto</th><th>Muestra</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {lista.map((r) => (
                <tr key={r.id} className={r.anulada ? 'text-neutral-400' : ''}>
                  <td className="font-medium">{r.numero}</td>
                  <td>{fecha(r.fecha)}{r.hora && <span className="text-xs text-neutral-500"> {String(r.hora).slice(0, 5)}</span>}</td>
                  <td>{r.regimen === 'propio' ? 'Propia' : <>{r.productor}<div className="text-xs text-neutral-500">{et(r.regimen)}</div></>}</td>
                  <td>{r.varietal}{r.origen && <div className="text-xs text-neutral-500">{r.origen}</div>}</td>
                  <td className="text-right tabular-nums">{Number(r.bruto_kg).toLocaleString('es-AR')}</td>
                  <td className="text-right tabular-nums">{Number(r.tara_kg).toLocaleString('es-AR')}</td>
                  <td className="text-right font-medium tabular-nums">{kg(r.neto_kg)}</td>
                  <td className="text-xs">
                    {[r.brix != null && `${r.brix} °Bx`, r.acidez != null && `Ac ${r.acidez}`, r.ph != null && `pH ${r.ph}`, r.sanidad && et(r.sanidad)].filter(Boolean).join(' · ') || '—'}
                    {r.observaciones && <div className="text-neutral-500">{r.observaciones}</div>}
                  </td>
                  <td>
                    <Badge estado={r.estado}>{et(r.estado)}</Badge>
                    {r.lote_id && <div className="text-xs"><Link href={`/bodega/lotes/${r.lote_id}`} className="link">{r.lote_codigo}</Link>{r.movimiento_estado === 'pendiente' && ' (pendiente)'}</div>}
                    {r.anulada && r.motivo_anulacion && <div className="text-xs">{r.motivo_anulacion}</div>}
                  </td>
                  <td>
                    {operaBodega && !r.anulada && (
                      <details>
                        <summary className="cursor-pointer text-xs link">Editar</summary>
                        <form action={guardarMuestraRecepcion} className="mt-2 grid w-64 grid-cols-2 gap-2">
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="volver" value={ruta} />
                          <input name="brix" defaultValue={r.brix ?? ''} placeholder="°Brix" className="input py-1" />
                          <input name="acidez" defaultValue={r.acidez ?? ''} placeholder="Acidez" className="input py-1" />
                          <input name="ph" defaultValue={r.ph ?? ''} placeholder="pH" className="input py-1" />
                          <input name="temperatura" defaultValue={r.temperatura ?? ''} placeholder="°C" className="input py-1" />
                          <select name="sanidad" defaultValue={r.sanidad ?? ''} className="input col-span-2 py-1"><option value="">Sanidad —</option>{SANIDADES.map((s) => <option key={s} value={s}>{et(s)}</option>)}</select>
                          <input name="observaciones" defaultValue={r.observaciones ?? ''} placeholder="Observaciones" className="input col-span-2 py-1" />
                          <div className="col-span-2"><Enviar variante="secundario">Guardar muestra</Enviar></div>
                        </form>
                        {r.estado === 'recibida' && (enologo || r.creado_por === perfil.id) && (
                          <form action={anularRecepcion} className="mt-3 flex items-end gap-2">
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="volver" value={ruta} />
                            <input name="motivo" required placeholder="Motivo" className="input w-32 py-1" />
                            <Enviar variante="peligro" confirmar={`¿Anular la pesada Nº ${r.numero}?`}>Anular</Enviar>
                          </form>
                        )}
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
