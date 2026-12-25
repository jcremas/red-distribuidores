import { FormOffline } from '@/components/sin-conexion';
import { traerTodo } from '@/lib/traer-todo';
import Link from 'next/link';
import { Grape, Plus, Scale, Hourglass, Truck } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, kg, numero, REGIMENES_UVA, SANIDADES, nf } from '@/lib/format';
import { Aviso, Campo as CampoViejo } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { DatosPesada, type AcuerdoOpcion } from '@/components/bodega-client';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import type { Tono } from '@/components/svi/tonos';
import { CAMPO, Campo, Dato, Hoja, NumeroGrande } from '@/components/svi/hoja';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, armarUrl } from '@/components/svi/lista';
import { anularRecepcion, guardarMuestraRecepcion, registrarRecepcion } from '../../acciones';

// Pesadas de uva (estilo Administración): indicadores de la campaña, chips por estado, uva y campaña,
// tabla (PC) o tarjetas (celular), ficha lateral ?ver= (muestra y anulación) y la pesada nueva en panel
// (?nueva=1; funciona sin conexión como antes).
type Sp = { ok?: string; error?: string; c?: string; estado?: string; regimen?: string; q?: string; ver?: string; nueva?: string };
type R = {
  id: string; numero: number; fecha: string; hora: string | null; regimen: string; productor: string | null; varietal: string; origen: string | null;
  comprobante: string | null; transporte: string | null; bruto_kg: number; tara_kg: number; neto_kg: number; brix: number | null; acidez: number | null; ph: number | null;
  sanidad: string | null; temperatura: number | null; observaciones: string | null; estado: string; anulada: boolean; motivo_anulacion: string | null;
  lote_id: string | null; lote_codigo: string | null; movimiento_estado: string | null; creado_por: string | null;
};
const TONO: Record<string, Tono> = { recibida: 'alerta', encubada: 'ok', anulada: 'neutro' };
const ESTADOS = [['recibida', 'Sin encubar'], ['encubada', 'Encubadas'], ['anulada', 'Anuladas']] as const;
const muestra = (r: R) => [r.brix != null && `${r.brix} °Bx`, r.acidez != null && `Ac ${r.acidez}`, r.ph != null && `pH ${r.ph}`, r.sanidad && et(r.sanidad)].filter(Boolean).join(' · ');
const Estado = ({ r }: { r: R }) => <Insignia tono={TONO[r.estado] ?? 'neutro'} punto>{r.estado === 'recibida' ? 'Sin encubar' : et(r.estado)}</Insignia>;
const quien = (r: R) => (r.regimen === 'propio' ? 'Propia' : `${r.productor ?? '—'} · ${et(r.regimen)}`);

export default async function Recepciones({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, enologo, perfil } = await sesionBodega();
  const actual = Number(hoy().slice(0, 4));
  const c = /^\d{4}$/.test(sp.c ?? '') ? Number(sp.c) : actual;
  const [recs, { data: productores }, { data: acuerdos }] = await Promise.all([
    // Toda la campaña en tandas: una vendimia puede pasar de 1000 pesadas (indicadores y CSV completos).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_recepciones').select('*').eq('campania', c).order('numero', { ascending: false }).order('id')),
    operaBodega ? supabase.rpc('propietarios_bodega') : Promise.resolve({ data: [] }),
    supabase.from('v_acuerdos_uva').select('id,proveedor_id,tipo,varietal,origen,campania,kg_estimados,kg_recibidos').eq('activo', true).eq('campania', actual),
  ]);
  const opcAcuerdos: AcuerdoOpcion[] = (acuerdos ?? []).map((a) => ({
    id: a.id, proveedor_id: a.proveedor_id, tipo: a.tipo,
    etiqueta: [a.varietal ?? 'Uva', a.origen, a.kg_estimados ? `${nf(Number(a.kg_recibidos))} de ${nf(Number(a.kg_estimados))} kg` : null].filter(Boolean).join(' · '),
  }));
  const todas = (recs ?? []) as R[];
  const texto = (sp.q ?? '').trim().toLowerCase();
  const buscadas = todas.filter((r) => !texto || String(r.numero) === texto || [r.varietal, r.origen, r.productor, r.comprobante, r.lote_codigo].some((x) => x?.toLowerCase().includes(texto)));
  const porEstado = buscadas.filter((r) => !sp.estado || r.estado === sp.estado);
  const lista = porEstado.filter((r) => !sp.regimen || r.regimen === sp.regimen);
  const base = { c: sp.c, estado: sp.estado, regimen: sp.regimen, q: sp.q, ver: sp.ver };
  const url = armarUrl('/bodega/vendimia/recepciones', base);
  const cerrar = url({ ver: undefined, nueva: undefined });
  const sel = sp.ver ? todas.find((r) => r.id === sp.ver) : undefined;
  const vigentes = todas.filter((r) => !r.anulada);
  const sinEncubar = vigentes.filter((r) => r.estado === 'recibida');
  const sum = (xs: R[]) => xs.reduce((a, r) => a + Number(r.neto_kg), 0);

  return (
    <div className="font-svi">
      <Encabezado sobre={`Bodega · Vendimia ${c}`} titulo="Pesadas de uva" bajada={<><Link href="/bodega/vendimia" className="text-primary hover:underline">← Vendimia</Link> · cada camión que pasa por la báscula, con su muestra de recepción</>}
        acciones={<>
          <ExportarCSV nombre={`pesadas-${c}`} filas={lista.map((r) => ({ Numero: r.numero, Fecha: r.fecha, Uva: et(r.regimen), Productor: r.productor, Varietal: r.varietal, Origen: r.origen ?? '', Comprobante: r.comprobante ?? '', Bruto: r.bruto_kg, Tara: r.tara_kg, Neto: r.neto_kg, Brix: r.brix ?? '', Acidez: r.acidez ?? '', pH: r.ph ?? '', Sanidad: r.sanidad ?? '', Estado: et(r.estado), Lote: r.lote_codigo ?? '' }))} />
          {operaBodega && c === actual && <Link href={url({ nueva: '1', ver: undefined })} scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Nueva pesada</Link>}
        </>} />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi orden={0} etiqueta="Pesadas" icono={Truck} valor={numero(vigentes.length)} detalle={`campaña ${c}`} />
        <Kpi orden={1} etiqueta="Uva recibida" icono={Scale} valor={numero(Math.round(sum(vigentes)))} unidad="kg" />
        <Kpi orden={2} etiqueta="Sin encubar" icono={Hourglass} valor={numero(Math.round(sum(sinEncubar)))} unidad="kg" tono={sinEncubar.length ? 'alerta' : 'neutro'} detalle={`${sinEncubar.length} pesadas`} href={url({ estado: 'recibida' })} />
        <Kpi orden={3} etiqueta="Encubada" icono={Grape} valor={numero(Math.round(sum(vigentes.filter((r) => r.estado === 'encubada'))))} unidad="kg" href="/bodega/vendimia" />
      </div>

      <BarraLista ruta="/bodega/vendimia/recepciones" params={base} q={sp.q} placeholder="Buscá por número, varietal, origen, productor o lote…"
        total={<>{lista.length} {lista.length === 1 ? 'pesada' : 'pesadas'} · {kg(sum(lista))}</>}
        chips={<>
          {ESTADOS.map(([e, t]) => <Chip key={e} href={url({ estado: sp.estado === e ? undefined : e, ver: undefined })} activo={sp.estado === e}>{t} <span className="tabular-nums opacity-70">{buscadas.filter((r) => r.estado === e).length}</span></Chip>)}
          <span className="mx-1 self-center text-muted-foreground/50" aria-hidden>|</span>
          {REGIMENES_UVA.map((g) => <Chip key={g} href={url({ regimen: sp.regimen === g ? undefined : g, ver: undefined })} activo={sp.regimen === g}>{g === 'propio' ? 'Propia' : et(g)} <span className="tabular-nums opacity-70">{porEstado.filter((r) => r.regimen === g).length}</span></Chip>)}
          <span className="mx-1 self-center text-muted-foreground/50" aria-hidden>|</span>
          {[actual, actual - 1, actual - 2].map((a) => <Chip key={a} href={url({ c: a === actual ? undefined : String(a), ver: undefined })} activo={c === a && a !== actual}>{a}</Chip>)}
        </>} />

      <ListaAdaptable
        vacio={!lista.length ? <Vacio titulo="No hay pesadas" texto={todas.length ? 'Probá con otro filtro o búsqueda.' : `Todavía no hay pesadas en la campaña ${c}.`} /> : undefined}
        tabla={
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border"><th className="px-4 py-3">Nº</th><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Uva</th><th className="px-4 py-3">Varietal</th><th className="px-4 py-3 text-right">Neto</th><th className="px-4 py-3">Muestra</th><th className="px-4 py-3">Estado</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.map((r) => (
                <tr key={r.id} className={`hover:bg-accent/40 ${sel?.id === r.id ? 'bg-primary/5' : ''} ${r.anulada ? 'text-muted-foreground' : ''}`}>
                  <td className="px-4 py-3"><Link href={url({ ver: r.id })} scroll={false} className="font-medium text-primary hover:underline">{r.numero}</Link></td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{fecha(r.fecha)}{r.hora && <span className="text-xs text-muted-foreground"> {String(r.hora).slice(0, 5)}</span>}</td>
                  <td className="px-4 py-3">{quien(r)}</td>
                  <td className="px-4 py-3">{r.varietal}{r.origen && <div className="text-xs text-muted-foreground">{r.origen}</div>}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">{kg(r.neto_kg)}</td>
                  <td className="px-4 py-3 text-xs">{muestra(r) || '—'}</td>
                  <td className="px-4 py-3"><Estado r={r} />{r.lote_codigo && <div className="mt-0.5 text-xs text-muted-foreground">{r.lote_codigo}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={lista.map((r) => (
          <li key={r.id}>
            <FilaTarjeta href={url({ ver: r.id })} activa={sel?.id === r.id}
              titulo={<><span className="font-normal text-muted-foreground">Nº {r.numero} · </span>{r.varietal}</>}
              detalle={[quien(r), r.origen].filter(Boolean).join(' · ')} estado={<Estado r={r} />}
              cifra={kg(r.neto_kg)} subcifra={fecha(r.fecha)} />
          </li>
        ))} />

      {sel && (
        <Hoja cerrar={cerrar} sobre={`Pesada Nº ${sel.numero} · ${fecha(sel.fecha)}${sel.hora ? ` ${String(sel.hora).slice(0, 5)}` : ''}`} titulo={sel.varietal} bajada={quien(sel)} insignias={<Estado r={sel} />}>
          <div className="grid grid-cols-3 gap-3">
            <NumeroGrande etiqueta="Bruto" valor={numero(sel.bruto_kg)} unidad="kg" />
            <NumeroGrande etiqueta="Tara" valor={numero(sel.tara_kg)} unidad="kg" />
            <NumeroGrande etiqueta="Neto" valor={numero(sel.neto_kg)} unidad="kg" />
          </div>
          <dl className="grid grid-cols-2 gap-4">
            <Dato etiqueta="Origen">{sel.origen ?? '—'}</Dato>
            <Dato etiqueta="Comprobante">{sel.comprobante ?? '—'}</Dato>
            <Dato etiqueta="Transporte">{sel.transporte ?? '—'}</Dato>
            <Dato etiqueta="Lote">{sel.lote_id ? <Link href={`/bodega/lotes/${sel.lote_id}`} className="text-primary hover:underline">{sel.lote_codigo}{sel.movimiento_estado === 'pendiente' ? ' (pendiente)' : ''}</Link> : '—'}</Dato>
          </dl>
          {sel.anulada && sel.motivo_anulacion && <p className="text-sm text-destructive">Anulada: {sel.motivo_anulacion}</p>}
          {sel.estado === 'recibida' && operaBodega && <Link href={`/bodega/vendimia/encubar?r=${sel.id}`} className={BOTON.primario}>Encubar esta pesada</Link>}

          {operaBodega && !sel.anulada ? (
            <form action={guardarMuestraRecepcion} className="space-y-3 rounded-xl border border-border p-4">
              <input type="hidden" name="id" value={sel.id} /><input type="hidden" name="volver" value={url({})} />
              <p className="text-sm font-semibold text-foreground">Muestra de recepción</p>
              <div className="grid grid-cols-2 gap-3">
                <Campo etiqueta="°Brix"><input name="brix" inputMode="decimal" defaultValue={sel.brix ?? ''} className={CAMPO} /></Campo>
                <Campo etiqueta="Acidez (g/L)"><input name="acidez" inputMode="decimal" defaultValue={sel.acidez ?? ''} className={CAMPO} /></Campo>
                <Campo etiqueta="pH"><input name="ph" inputMode="decimal" defaultValue={sel.ph ?? ''} className={CAMPO} /></Campo>
                <Campo etiqueta="Temperatura (°C)"><input name="temperatura" inputMode="decimal" defaultValue={sel.temperatura ?? ''} className={CAMPO} /></Campo>
              </div>
              <Campo etiqueta="Sanidad"><select name="sanidad" defaultValue={sel.sanidad ?? ''} className={CAMPO}><option value="">—</option>{SANIDADES.map((s) => <option key={s} value={s}>{et(s)}</option>)}</select></Campo>
              <Campo etiqueta="Observaciones"><input name="observaciones" defaultValue={sel.observaciones ?? ''} className={CAMPO} /></Campo>
              <Enviar variante="secundario">Guardar muestra</Enviar>
            </form>
          ) : (
            <dl className="grid grid-cols-2 gap-4"><Dato etiqueta="Muestra">{muestra(sel) || '—'}</Dato><Dato etiqueta="Observaciones">{sel.observaciones ?? '—'}</Dato></dl>
          )}
          {sel.estado === 'recibida' && (enologo || sel.creado_por === perfil.id) && (
            <form action={anularRecepcion} className="space-y-2 rounded-xl border border-border p-4">
              <input type="hidden" name="id" value={sel.id} /><input type="hidden" name="volver" value={url({})} />
              <Campo etiqueta="Motivo de la anulación"><input name="motivo" required className={CAMPO} /></Campo>
              <Enviar variante="peligro" confirmar={`¿Anular la pesada Nº ${sel.numero}?`}>Anular la pesada</Enviar>
            </form>
          )}
        </Hoja>
      )}

      {operaBodega && sp.nueva === '1' && (
        <Hoja cerrar={cerrar} sobre="Vendimia" titulo="Nueva pesada" ancho="lg" bajada="Si no hay señal, queda guardada en el teléfono y se envía sola al volver.">
          <FormOffline action={registrarRecepcion} tipo="recepcion" etiqueta="Pesada {varietal}: {bruto_kg} kg brutos" ahora={{ hora: 'time' }} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <CampoViejo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} required className="input w-full" /></CampoViejo>
              <CampoViejo label="Hora"><input type="time" name="hora" className="input w-full" /></CampoViejo>
              <CampoViejo label="Varietal"><input name="varietal" required list="varietales" className="input w-full" placeholder="Malbec" /></CampoViejo>
              <CampoViejo label="Origen"><input name="origen" className="input w-full" placeholder="Zona, finca o cuartel" /></CampoViejo>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <DatosPesada productores={(productores ?? []) as { id: string; nombre: string }[]} acuerdos={opcAcuerdos} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <CampoViejo label="°Brix"><input name="brix" inputMode="decimal" className="input w-full" /></CampoViejo>
              <CampoViejo label="Acidez (g/L)"><input name="acidez" inputMode="decimal" className="input w-full" /></CampoViejo>
              <CampoViejo label="pH"><input name="ph" inputMode="decimal" className="input w-full" /></CampoViejo>
              <CampoViejo label="Sanidad"><select name="sanidad" className="input w-full"><option value="">—</option>{SANIDADES.map((s) => <option key={s} value={s}>{et(s)}</option>)}</select></CampoViejo>
              <CampoViejo label="Temperatura (°C)"><input name="temperatura" inputMode="decimal" className="input w-full" /></CampoViejo>
              <CampoViejo label="Ticket / remito / CIU"><input name="comprobante" className="input w-full" /></CampoViejo>
              <CampoViejo label="Transporte / patente"><input name="transporte" className="input w-full" /></CampoViejo>
              <CampoViejo label="Observaciones"><input name="observaciones" className="input w-full" /></CampoViejo>
            </div>
            <datalist id="varietales">
              {['Malbec', 'Cabernet Sauvignon', 'Cabernet Franc', 'Bonarda', 'Syrah', 'Merlot', 'Petit Verdot', 'Pinot Noir', 'Tempranillo', 'Chardonnay', 'Sauvignon Blanc', 'Torrontés', 'Semillón', 'Viognier'].map((v) => <option key={v} value={v} />)}
            </datalist>
            <Enviar>Registrar pesada</Enviar>
          </FormOffline>
        </Hoja>
      )}
    </div>
  );
}
