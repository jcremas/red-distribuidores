import { FormOffline } from '@/components/sin-conexion';
import { traerTodo } from '@/lib/traer-todo';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { COLORES_VINO, ESTADOS_LOTE, et, hoy, REGIMENES, TIPOS_MERMA, TIPOS_MOV_VINO, nf } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { ComposicionEditor, RenglonesVino, type ExistenciaOpcion, type VasijaOpcion } from '@/components/bodega-client';
import { registrarMovimientoVino } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Campo } from '@/components/svi/hoja';

const AYUDA: Record<string, string> = {
  ingreso: 'Entra vino (o mosto) nuevo a la bodega: se crea un lote con su composición y dueño.',
  trasiego: 'Un lote pasa de una vasija a otra (o se reparte en varias). Lo que sale es igual a lo que entra.',
  corte: 'Se juntan dos o más lotes del mismo dueño en un lote nuevo. La composición se calcula sola según los litros.',
  division: 'Una parte de un lote pasa a ser un sublote propio (hereda composición y dueño).',
  tratamiento: 'Se registra lo que se le hizo al vino (producto y dosis). No mueve litros.',
  merma: 'Pérdida de vino: evaporación, borras, derrame, muestras de análisis.',
  salida: 'Sale vino de la bodega: fraccionamiento, venta a granel, devolución al productor.',
  ajuste: 'Corrección de saldo por diferencia de medición (solo enólogo, con motivo).',
  saldo_inicial: 'Carga del vino que ya estaba en la bodega al empezar a usar el sistema (solo enólogo).',
};

export default async function NuevoMovimiento({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tipo?: string; vasija?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, enologo } = await sesionBodega();
  if (!operaBodega) redirect('/bodega/movimientos?error=' + encodeURIComponent('Tu usuario puede ver la bodega pero no registrar movimientos'));
  const tipos = TIPOS_MOV_VINO.filter((t) => enologo || (t !== 'ajuste' && t !== 'saldo_inicial'));
  const tipo = tipos.includes(sp.tipo ?? '') ? sp.tipo! : 'trasiego';

  const [{ data: ex }, { data: vs }, { data: lotes }, { data: duenos }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_existencias').select('lote_id,vasija_id,saldo,disponible').gt('saldo', 0).order('lote_id').order('vasija_id')).then((data) => ({ data })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_vasijas').select('id,codigo,tipo,capacidad_l,litros,reservado,estado,establecimiento,sector,lote_codigo').eq('activo', true).order('establecimiento').order('sector_orden').order('orden').order('codigo').order('id')).then((data) => ({ data })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_lotes').select('id,codigo,nombre,propietario').gt('litros', 0).order('id')).then((data) => ({ data })),
    supabase.rpc('propietarios_bodega'),
  ]);
  const { data: insumosBodega } = tipo === 'tratamiento' ? await supabase.rpc('insumos_bodega') : { data: [] };
  const lote = new Map((lotes ?? []).map((l) => [l.id, l]));
  const vas = new Map((vs ?? []).map((v) => [v.id, v]));
  const existencias: ExistenciaOpcion[] = (ex ?? [])
    .map((e) => {
      const l = lote.get(e.lote_id);
      const v = vas.get(e.vasija_id);
      return {
        lote_id: e.lote_id,
        vasija_id: e.vasija_id,
        lote: l?.codigo ?? '',
        disponible: Number(e.disponible),
        etiqueta: `${v?.codigo ?? '?'} · ${l?.codigo ?? '?'}${l?.nombre ? ` ${l.nombre}` : ''}${l?.propietario && l.propietario !== 'Bodega' ? ` (${l.propietario})` : ''} · ${nf(Number(e.disponible))} L`,
      };
    })
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta));
  const vasijas: VasijaOpcion[] = (vs ?? []).map((v) => {
    const libre = Math.max(0, Number(v.capacidad_l) - Number(v.litros));
    return {
      id: v.id,
      codigo: v.codigo,
      tipo: v.tipo ?? null,
      capacidad: v.capacidad_l == null ? null : Number(v.capacidad_l),
      litros: v.litros == null ? null : Number(v.litros),
      operativa: v.estado === 'operativa',
      libre,
      etiqueta: `${v.codigo} · ${v.sector} · ${v.estado !== 'operativa' ? et(v.estado) : Number(v.litros) ? `${v.lote_codigo}, libre ${nf(libre)} L` : `vacía, ${nf(Number(v.capacidad_l))} L`}`,
    };
  });
  const loteNuevo = ['ingreso', 'saldo_inicial', 'corte', 'division'].includes(tipo);
  const conComposicion = tipo === 'ingreso' || tipo === 'saldo_inicial';

  return (
    <>
      <Encabezado sobre="Bodega · Vino" titulo="Registrar movimiento" bajada={<Link href="/bodega/movimientos" className="link">← Movimientos</Link>} />
      <Aviso sp={sp} />

      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {tipos.map((t) => (
          <Link key={t} href={`?tipo=${t}${sp.vasija ? `&vasija=${sp.vasija}` : ''}`} className={t === tipo ? 'btn' : 'btn-sec'}>{et(t)}</Link>
        ))}
      </div>

      <Panel titulo={et(tipo)}>
        <p className="mb-4 text-sm text-muted-foreground">{AYUDA[tipo]}</p>
        <FormOffline action={registrarMovimientoVino} tipo="movimiento" etiqueta={`${et(tipo)} ({fecha_efecto})`} className="space-y-5" key={tipo}>
          <input type="hidden" name="tipo" value={tipo} />

          {loteNuevo && (
            <div className="rounded-lg border border-border p-3">
              <div className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">Lote nuevo</div>
              <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
                <Campo etiqueta="Nombre (opcional)" ayuda="El código se pone solo (L27-0001)"><input name="lote_nombre" className="input w-full" placeholder={tipo === 'corte' ? 'Blend Reserva' : 'Malbec Valle de Uco'} /></Campo>
                {conComposicion && (
                  <>
                    <Campo etiqueta="Régimen">
                      <select name="regimen" className="input w-full" defaultValue="propio">
                        {REGIMENES.map((r) => <option key={r} value={r}>{r === 'terceros' ? 'De terceros (elaboramos para un productor)' : r === 'compra' ? 'Compra (vino/uva comprada, es nuestro)' : et(r)}</option>)}
                      </select>
                    </Campo>
                    <Campo etiqueta="Dueño (solo de terceros)">
                      <select name="propietario_id" className="input w-full" defaultValue="">
                        <option value="">— Bodega —</option>
                        {((duenos ?? []) as { id: string; nombre: string }[]).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                      </select>
                    </Campo>
                  </>
                )}
                <Campo etiqueta="Color">
                  <select name="color" className="input w-full" defaultValue={tipo === 'corte' || tipo === 'division' ? '' : 'tinto'}>
                    <option value="">{tipo === 'division' ? 'Igual al lote de origen' : '—'}</option>
                    {COLORES_VINO.map((c) => <option key={c} value={c}>{et(c)}</option>)}
                  </select>
                </Campo>
                <Campo etiqueta="Estado">
                  <select name="estado" className="input w-full" defaultValue="">
                    <option value="">{tipo === 'division' ? 'Igual al lote de origen' : 'Vino nuevo'}</option>
                    {ESTADOS_LOTE.filter((e) => e !== 'agotado').map((e) => <option key={e} value={e}>{et(e)}</option>)}
                  </select>
                </Campo>
              </div>
              {conComposicion && (
                <div className="mt-4">
                  <div className="mb-2 text-xs font-medium text-muted-foreground">Composición</div>
                  <ComposicionEditor />
                </div>
              )}
            </div>
          )}

          <RenglonesVino tipo={tipo} existencias={existencias} vasijas={vasijas} vasijaInicial={sp.vasija} />

          {tipo === 'tratamiento' && (
            <div className="grid gap-3 md:grid-cols-3">
              <Campo etiqueta="Producto"><input name="producto" required className="input w-full" placeholder="Metabisulfito, bentonita…" /></Campo>
              <Campo etiqueta="Dosis"><input name="dosis" className="input w-full" placeholder="3" /></Campo>
              <Campo etiqueta="Unidad"><input name="unidad_dosis" className="input w-full" placeholder="g/hL" /></Campo>
              <Campo etiqueta="Insumo de bodega usado" ayuda="Opcional: descuenta el stock y suma al costo del lote" className="md:col-span-2">
                <select name="insumo_id" className="input w-full">
                  <option value="">—</option>
                  {((insumosBodega ?? []) as { id: string; nombre: string; unidad: string; stock: number | null }[]).map((i) => (
                    <option key={i.id} value={i.id}>{i.nombre} ({i.unidad}){i.stock != null ? ` · stock ${nf(Number(i.stock))}` : ''}</option>
                  ))}
                </select>
              </Campo>
              <Campo etiqueta="Cantidad total usada"><input name="insumo_cantidad" type="number" step="any" min={0} className="input w-full" /></Campo>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
            <Campo etiqueta="Fecha"><input name="fecha_efecto" type="date" defaultValue={hoy()} max={hoy()} className="input w-full" /></Campo>
            {tipo === 'merma' && (
              <Campo etiqueta="Tipo de merma">
                <select name="merma_tipo" required className="input w-full">{TIPOS_MERMA.map((m) => <option key={m} value={m}>{et(m)}</option>)}</select>
              </Campo>
            )}
            <Campo etiqueta={tipo === 'ajuste' || tipo === 'salida' ? 'Motivo (obligatorio)' : 'Motivo'} className="lg:col-span-2">
              <input name="motivo" required={tipo === 'ajuste' || tipo === 'salida'} className="input w-full" placeholder={tipo === 'salida' ? 'Fraccionamiento, venta a granel…' : ''} />
            </Campo>
            <Campo etiqueta="Notas" className="lg:col-span-2"><input name="notas" className="input w-full" /></Campo>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {enologo ? (
              <>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirmar" defaultChecked /> Confirmar ahora</label>
                {(tipo === 'trasiego' || tipo === 'ajuste') && (
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="permite_mezcla" /> Permite que queden dos lotes en una vasija</label>
                )}
              </>
            ) : (
              <span className="text-sm text-muted-foreground">Queda pendiente hasta que el enólogo lo confirme (mientras tanto, esos litros quedan reservados).</span>
            )}
            <Enviar>Registrar</Enviar>
          </div>
        </FormOffline>
      </Panel>
    </>
  );
}
