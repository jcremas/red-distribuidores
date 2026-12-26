import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros, numero } from '@/lib/format';
import { Aviso, BotonLink, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { anularInventario, cerrarInventario } from '../../acciones';
import { FormMedir } from '../form-medir';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';

type Sp = { ok?: string; error?: string; f?: string };

export default async function Inventario({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Sp> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, enologo, operaBodega } = await sesionBodega();
  const [{ data: inv }, { data: its }] = await Promise.all([
    supabase.from('v_inventarios_vino').select('*').eq('id', id).maybeSingle(),
    supabase.from('v_inventario_vino_items').select('*').eq('inventario_id', id)
      .order('establecimiento').order('sector_orden').order('orden').order('codigo'),
  ]);
  if (!inv) notFound();
  const abierto = inv.estado === 'abierto';
  const items = its ?? [];
  const necesitaLotes = abierto && items.some((i) => Number(i.saldo_actual) === 0);
  const [{ data: lotes }, { data: conAforo }] = await Promise.all([
    necesitaLotes
      ? supabase.from('v_lotes').select('id,codigo,nombre').gt('litros', 0).order('codigo')
      : Promise.resolve({ data: [] as { id: string; codigo: string; nombre: string | null }[] }),
    abierto && items.length
      ? supabase.from('vasijas').select('id').not('aforo_fecha', 'is', null)
      : Promise.resolve({ data: [] as { id: string }[] }),
  ]);
  const aforadas = new Set((conAforo ?? []).map((v) => v.id));

  const filtro = sp.f === 'pendientes' ? 'pendientes' : sp.f === 'diferencias' ? 'diferencias' : 'todas';
  const filas = items.filter((i) =>
    filtro === 'pendientes' ? i.litros_medidos == null : filtro === 'diferencias' ? i.dif != null && Number(i.dif) !== 0 : true,
  );
  const medidas = items.filter((i) => i.litros_medidos != null).length;
  const difNeta = items.reduce((s, i) => s + Number(i.dif ?? 0), 0);
  const movidas = items.filter((i) => i.movida_despues).map((i) => i.codigo);
  const alcance = inv.sector ? `${inv.establecimiento} · ${inv.sector}` : inv.establecimiento ?? 'Toda la bodega';
  const ruta = `/bodega/inventario/${id}${filtro !== 'todas' ? `?f=${filtro}` : ''}`;

  return (
    <>
      <Encabezado sobre="Bodega · Instalaciones"
        titulo={`Inventario #${inv.numero}`}
        bajada={<><Link href="/bodega/inventario" className="link">← Inventarios</Link> · {fecha(inv.fecha)} · {alcance}{inv.notas ? ` · ${inv.notas}` : ''}</>}
        acciones={
          <>
            <Insignia tono={tonoEstado(inv.estado)}>{et(inv.estado)}</Insignia>
            <ExportarCSV
              nombre={`inventario-${inv.numero}`}
              filas={items.map((i) => ({
                Vasija: i.codigo, Sector: i.sector, Capacidad_L: i.capacidad_l, Lote: i.lote_codigo ?? i.lote_hallado ?? '',
                Sistema_al_abrir: i.litros_sistema, Sistema: abierto ? i.saldo_actual : i.saldo_cierre, Medido: i.litros_medidos ?? '',
                Diferencia: i.dif ?? '', Metodo: i.metodo ? et(i.metodo) : '', Nota: i.nota ?? '', Medido_por: i.medido_por_nombre ?? '',
              }))}
            />
          </>
        }
      />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="Vasijas medidas" valor={`${numero(medidas)} / ${numero(items.length)}`} tono={abierto && medidas < items.length ? 'peligro' : 'ok'} href={`/bodega/inventario/${id}?f=pendientes`} />
        <Kpi etiqueta="Según el sistema" valor={litros(items.reduce((s, i) => s + Number(abierto ? i.saldo_actual : i.saldo_cierre ?? i.litros_sistema), 0))} detalle={abierto ? 'saldo actual' : 'al cerrar'} />
        <Kpi etiqueta="Medido" valor={litros(items.reduce((s, i) => s + Number(i.litros_medidos ?? 0), 0))} />
        <Kpi etiqueta="Diferencia neta" valor={`${difNeta > 0 ? '+' : ''}${litros(difNeta)}`} detalle={inv.ajuste_numero ? `ajuste Nº ${inv.ajuste_numero}` : abierto ? 'de lo medido hasta ahora' : 'sin ajuste'} tono={difNeta ? 'peligro' : 'ok'} href={`/bodega/inventario/${id}?f=diferencias`} />
      </div>

      {abierto && movidas.length > 0 && (
        <p className="mb-4 rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-sm text-warning-foreground">
          Se movió vino después de medir en {movidas.join(', ')}: volvé a medirlas antes de cerrar.
        </p>
      )}

      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        {(['todas', 'pendientes', 'diferencias'] as const).map((f) => (
          <Link key={f} href={`/bodega/inventario/${id}${f === 'todas' ? '' : `?f=${f}`}`} className={`rounded-full border px-3 py-1 ${filtro === f ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`}>
            {f === 'todas' ? 'Todas' : f === 'pendientes' ? 'Sin medir' : 'Con diferencia'}
          </Link>
        ))}
      </div>

      <Panel className="mb-6">
        {!filas.length ? (
          <Vacio>{filtro === 'pendientes' ? 'Ya están todas medidas.' : filtro === 'diferencias' ? 'Sin diferencias.' : 'Sin vasijas.'}</Vacio>
        ) : (
          <TablaApilada>
            <thead>
              <tr>
                <th>Vasija</th><th>Lote</th><th className="text-right">Sistema</th><th className="text-right">Medido</th><th className="text-right">Diferencia</th>
                {abierto && operaBodega ? <th>Cargar medición</th> : <th>Cómo / nota</th>}
              </tr>
            </thead>
            <tbody>
              {filas.map((i) => {
                const sistema = Number(abierto ? i.saldo_actual : i.saldo_cierre ?? i.litros_sistema);
                const dif = i.dif == null ? null : Number(i.dif);
                return (
                  <tr key={i.vasija_id}>
                    <td>
                      <Link href={`/bodega/vasijas/${i.vasija_id}`} className="link font-medium">{i.codigo}</Link>
                      <div className="text-xs text-muted-foreground">{i.sector} · {litros(i.capacidad_l)}</div>
                    </td>
                    <td>{i.lote_codigo ?? (i.lote_hallado ? <span>{i.lote_hallado} <span className="text-xs text-muted-foreground">(hallado)</span></span> : <span className="text-muted-foreground">vacía</span>)}{Number(i.lotes) > 1 && <span className="text-xs text-muted-foreground"> +{Number(i.lotes) - 1}</span>}</td>
                    <td className="text-right tabular-nums">
                      {litros(sistema)}
                      {abierto && Number(i.litros_sistema) !== sistema && <div className="text-xs text-muted-foreground">al abrir {litros(i.litros_sistema)}</div>}
                    </td>
                    <td className="text-right tabular-nums">{i.litros_medidos == null ? '—' : litros(i.litros_medidos)}{i.movida_despues && <div><Insignia tono="alerta">Volver a medir</Insignia></div>}</td>
                    <td className={`text-right tabular-nums ${dif ? (dif > 0 ? 'text-success' : 'text-destructive') : ''}`}>
                      {dif === null ? '—' : `${dif > 0 ? '+' : ''}${litros(dif)}`}
                      {dif !== null && sistema > 0 && dif !== 0 && <div className="text-xs">{((dif * 100) / sistema).toFixed(1)}%</div>}
                    </td>
                    <td>
                      {abierto && operaBodega ? (
                        <FormMedir
                          inventarioId={id} vasijaId={i.vasija_id} codigo={i.codigo} medido={i.litros_medidos == null ? null : Number(i.litros_medidos)}
                          metodo={i.metodo} nota={i.nota} loteId={i.lote_id} vacia={Number(i.saldo_actual) === 0}
                          lotes={lotes ?? []} volver={ruta} compacto aforo={aforadas.has(i.vasija_id)}
                        />
                      ) : (
                        <span className="text-sm text-muted-foreground">
                          {i.metodo ? et(i.metodo) : '—'}{i.nota ? ` · ${i.nota}` : ''}
                          {i.medido_por_nombre && <span className="block text-xs text-muted-foreground">{i.medido_por_nombre}</span>}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TablaApilada>
        )}
      </Panel>

      {abierto && enologo && (
        <div className="grid gap-6 md:grid-cols-2">
          <Panel titulo="Cerrar el inventario">
            <p className="mb-3 text-sm text-muted-foreground">
              Se compara lo medido con el saldo de ahora. Las diferencias entran como un solo movimiento de <b>ajuste</b> confirmado
              (en una vasija con varios lotes, se reparten según sus litros). Las vasijas sin medir quedan como están.
            </p>
            <form action={cerrarInventario}>
              <input type="hidden" name="id" value={id} />
              <Enviar confirmar={`¿Cerrar el inventario #${inv.numero}? Se ajustan ${numero(medidas)} vasijas medidas (diferencia neta ${litros(difNeta)}).`}>Cerrar y ajustar</Enviar>
            </form>
          </Panel>
          <Panel titulo="Anular">
            <form action={anularInventario} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={id} />
              <input name="motivo" required placeholder="Motivo" className="input flex-1" aria-label="Motivo de la anulación" />
              <Enviar variante="peligro" confirmar="¿Anular el inventario? Se descarta lo medido.">Anular</Enviar>
            </form>
          </Panel>
        </div>
      )}
      {!abierto && inv.estado === 'cerrado' && (
        <p className="text-sm text-muted-foreground">
          Cerrado {inv.cerrado_por_nombre ? `por ${inv.cerrado_por_nombre}` : ''}{inv.ajuste_numero ? <> · <Link href={`/bodega/movimientos?n=${inv.ajuste_numero}`} className="link">ajuste Nº {inv.ajuste_numero}</Link> (si hubo un error, se anula desde Movimientos)</> : ' sin diferencias'}.
        </p>
      )}
      {inv.estado === 'anulado' && <p className="text-sm text-muted-foreground">Anulado: {inv.motivo_anulacion}</p>}
      {abierto && <div className="mt-6"><BotonLink href="/bodega/vasijas/etiquetas" variante="secundario">Imprimir etiquetas QR</BotonLink></div>}
    </>
  );
}
