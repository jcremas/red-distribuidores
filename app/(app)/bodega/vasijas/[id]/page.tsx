import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { notFound } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros } from '@/lib/format';
import { Aviso, BotonLink, Vacio } from '@/components/ui';
import { VasijaDibujo, type VasijaMapa } from '@/components/bodega';
import { FormVasija, type Sector } from '../form-vasija';
import { FormMedir } from '../../inventario/form-medir';
import { TablaAforo, type PuntoAforo } from '../aforo';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoDeColor, tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';

export default async function Vasija({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; cm?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, enologo, operaBodega } = await sesionBodega();
  const [{ data: v }, { data: raw }, { data: ex }, { data: secs }, { data: items }, { data: enInv }, { data: aforo }] = await Promise.all([
    supabase.from('v_vasijas').select('*').eq('id', id).maybeSingle(),
    supabase.from('vasijas').select('*').eq('id', id).maybeSingle(),
    supabase.from('v_existencias').select('lote_id,saldo,reservado,disponible').eq('vasija_id', id),
    supabase.from('sectores').select('id,nombre,establecimientos(nombre)').eq('activo', true).order('orden'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('movimiento_vino_items').select('id,movimiento_id,lote_id,litros').eq('vasija_id', id).order('id')).then((data) => ({ data })),
    supabase.from('inventario_vino_items').select('inventario_id,litros_medidos,metodo,nota,lote_id,inventarios_vino!inner(numero,estado)')
      .eq('vasija_id', id).eq('inventarios_vino.estado', 'abierto').maybeSingle(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('vasijas_aforo').select('altura_cm,litros').eq('vasija_id', id).order('altura_cm')).then((data) => ({ data })),
  ]);
  // Conversión de varilla a litros con la tabla de aforo (0046)
  const cmPedido = sp.cm?.trim() ? Number(sp.cm.replace(',', '.')) : null;
  let convertido: number | null = null;
  let errorConv: string | null = null;
  if (cmPedido !== null && (aforo?.length ?? 0) > 1) {
    const { data: l, error: e } = await supabase.rpc('litros_aforo', { p_vasija: id, p_cm: cmPedido });
    if (e) errorConv = e.message; else convertido = Number(l);
  }
  if (!v || !raw) notFound();
  const vacia = Number(v.litros) === 0;
  const { data: lotesVivos } = enInv && vacia && operaBodega
    ? await supabase.from('v_lotes').select('id,codigo,nombre').gt('litros', 0).order('codigo')
    : { data: [] as { id: string; codigo: string; nombre: string | null }[] };
  const inv = enInv ? (enInv.inventarios_vino as unknown as { numero: number }) : null;
  const sectores: Sector[] = (secs ?? []).map((s) => ({ id: s.id, nombre: s.nombre, establecimiento: (s.establecimientos as unknown as { nombre: string } | null)?.nombre ?? '' }));
  const movIds = [...new Set((items ?? []).map((i) => i.movimiento_id))];
  const loteIds = [...new Set([...(ex ?? []).map((e) => e.lote_id), ...(items ?? []).map((i) => i.lote_id)])];
  const [{ data: movs }, { data: lotes }] = await Promise.all([
    movIds.length
      ? supabase.from('v_movimientos_vino').select('id,numero,tipo,estado,fecha_efecto,anulado_por_mov,creado_por_nombre').in('id', movIds).order('numero', { ascending: false }).limit(100)
      : Promise.resolve({ data: [] as never[] }),
    loteIds.length ? supabase.from('v_lotes').select('id,codigo,nombre,estado,color,propietario,composicion').in('id', loteIds) : Promise.resolve({ data: [] as never[] }),
  ]);
  const lote = new Map((lotes ?? []).map((l) => [l.id, l]));
  const litrosMov = (m: string) => (items ?? []).filter((i) => i.movimiento_id === m).reduce((s, i) => s + Number(i.litros), 0);

  return (
    <>
      <Encabezado sobre="Bodega · Instalaciones"
        titulo={`Vasija ${v.codigo}`}
        bajada={<><Link href="/bodega/vasijas" className="link">← Vasijas</Link> · {v.establecimiento} · {v.sector} · {et(v.tipo)}</>}
        acciones={operaBodega && <BotonLink href={`/bodega/movimientos/nuevo?tipo=trasiego&vasija=${v.id}`}>Mover vino desde acá</BotonLink>}
      />
      <Aviso sp={sp} />

      {enInv && inv && operaBodega && (
        <Panel titulo={`Inventario #${inv.numero}: ${enInv.litros_medidos == null ? 'medí esta vasija' : `medida en ${litros(enInv.litros_medidos)}`}`} className="mb-6 border-primary/40">
          <FormMedir
            inventarioId={enInv.inventario_id} vasijaId={v.id} codigo={v.codigo} medido={enInv.litros_medidos == null ? null : Number(enInv.litros_medidos)}
            metodo={enInv.metodo} nota={enInv.nota} loteId={enInv.lote_id} vacia={vacia} lotes={lotesVivos ?? []}
            volver={`/bodega/vasijas/${v.id}`} aforo={(aforo?.length ?? 0) > 1}
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Según el sistema tiene {litros(v.litros)}. <Link href={`/bodega/inventario/${enInv.inventario_id}?f=pendientes`} className="link">Ver las que faltan medir</Link>
          </p>
        </Panel>
      )}

      <div className="mb-6 grid gap-6 lg:grid-cols-[auto_1fr]">
        <Panel>
          <div className="flex items-center gap-6">
            <VasijaDibujo v={v as VasijaMapa} ancho={v.tipo === 'barrica' ? 150 : 110} />
            <div className="space-y-1 text-sm">
              <div className="text-2xl font-semibold tabular-nums">{litros(v.litros)}</div>
              <div className="text-muted-foreground">de {litros(v.capacidad_l)} · {Math.round(Number(v.ocupacion_pct))}%</div>
              <div className="text-muted-foreground">Libre: {litros(Math.max(0, Number(v.capacidad_l) - Number(v.litros)))}</div>
              <div className="flex flex-wrap gap-1 pt-1">
                <Insignia tono={tonoDeColor(v.estado === 'operativa' ? 'verde' : 'ambar')}>{et(v.estado)}</Insignia>
                {Number(v.litros) === 0 && <Insignia tono={tonoDeColor(v.limpia ? 'verde' : 'gris')}>{v.limpia ? 'Limpia' : 'Sin lavar'}</Insignia>}
                {v.control_temperatura && <Insignia tono="info">Con frío</Insignia>}
              </div>
            </div>
          </div>
        </Panel>
        <Panel titulo="Contenido">
          {!ex?.length ? (
            <Vacio>Vacía.</Vacio>
          ) : (
            <TablaApilada>
              <thead><tr><th>Lote</th><th>Composición</th><th>Dueño</th><th>Estado</th><th className="text-right">Litros</th><th className="text-right">Reservado</th></tr></thead>
              <tbody>
                {ex.map((e) => {
                  const l = lote.get(e.lote_id);
                  return (
                    <tr key={e.lote_id}>
                      <td><Link href={`/bodega/lotes/${e.lote_id}`} className="link font-medium">{l?.codigo}</Link>{l?.nombre && <span className="text-muted-foreground"> · {l.nombre}</span>}</td>
                      <td className="text-muted-foreground">{l?.composicion ?? '—'}</td>
                      <td>{l?.propietario}</td>
                      <td>{et(l?.estado)}</td>
                      <td className="text-right tabular-nums">{litros(e.saldo)}</td>
                      <td className="text-right tabular-nums">{Number(e.reservado) ? litros(e.reservado) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </TablaApilada>
          )}
        </Panel>
      </div>

      <Panel titulo="Historial de la vasija" className="mb-6">
        {!movs?.length ? (
          <Vacio>Sin movimientos.</Vacio>
        ) : (
          <TablaApilada>
            <thead><tr><th>Nº</th><th>Fecha</th><th>Tipo</th><th>Lotes</th><th className="text-right">Litros en esta vasija</th><th>Por</th><th>Estado</th></tr></thead>
            <tbody>
              {movs.map((m) => {
                const n = litrosMov(m.id);
                const ls = [...new Set((items ?? []).filter((i) => i.movimiento_id === m.id).map((i) => lote.get(i.lote_id)?.codigo))].join(', ');
                return (
                  <tr key={m.id} className={m.estado === 'anulado' || m.anulado_por_mov ? 'text-muted-foreground line-through' : ''}>
                    <td><Link href={`/bodega/movimientos?n=${m.numero}`} className="link">{m.numero}</Link></td>
                    <td>{fecha(m.fecha_efecto)}</td>
                    <td>{et(m.tipo)}</td>
                    <td>{ls}</td>
                    <td className={`text-right tabular-nums ${n > 0 ? 'text-success' : n < 0 ? 'text-destructive' : ''}`}>{n > 0 ? '+' : ''}{litros(n)}</td>
                    <td className="text-muted-foreground">{m.creado_por_nombre}</td>
                    <td><Insignia tono={tonoEstado(m.anulado_por_mov ? 'anulado' : m.estado)}>{m.anulado_por_mov ? 'Anulado' : et(m.estado)}</Insignia></td>
                  </tr>
                );
              })}
            </tbody>
          </TablaApilada>
        )}
      </Panel>

      <Panel titulo="Tabla de aforo" className="mb-6">
        <TablaAforo
          vasijaId={v.id} capacidad={Number(raw.capacidad_l)} puntos={(aforo ?? []) as PuntoAforo[]}
          medida={raw.aforo_medida === 'vacio' ? 'vacio' : 'altura'} alturaTotal={raw.aforo_altura_cm == null ? null : Number(raw.aforo_altura_cm)}
          fechaAforo={raw.aforo_fecha} origen={raw.aforo_origen} cm={sp.cm} resultado={convertido} errorConv={errorConv} editable={enologo}
        />
      </Panel>

      <Panel titulo={enologo ? 'Datos de la vasija' : 'Datos de la vasija (los edita el enólogo)'}>
        <FormVasija v={raw} sectores={sectores} editable={enologo} />
        <p className="mt-3 text-xs text-muted-foreground">Código QR interno: {raw.qr} · <Link href={`/bodega/vasijas/etiquetas?s=${raw.sector_id}`} className="link">Imprimir etiquetas</Link></p>
      </Panel>
    </>
  );
}
