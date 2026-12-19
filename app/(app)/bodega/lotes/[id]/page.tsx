import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { COLORES_VINO, ESTADOS_LOTE, et, fecha, litros } from '@/lib/format';
import { Aviso, Badge, BotonLink, Campo, Card, PageHeader, Stat, Tabla, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { ComposicionEditor } from '@/components/bodega-client';
import { colorVino } from '@/components/bodega';
import { guardarComposicion, guardarLote } from '../../acciones';

export default async function Lote({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, enologo, operaBodega } = await sesionBodega();
  const [{ data: l }, { data: comp }, { data: ex }, { data: padres }, { data: hijos }, { data: items }] = await Promise.all([
    supabase.from('v_lotes').select('*').eq('id', id).maybeSingle(),
    supabase.from('lote_composicion').select('varietal,anada,origen,pct').eq('lote_id', id).order('pct', { ascending: false }),
    supabase.from('v_existencias').select('vasija_id,saldo,reservado,disponible').eq('lote_id', id),
    supabase.from('lote_padres').select('padre_id,litros').eq('lote_id', id),
    supabase.from('lote_padres').select('lote_id,litros').eq('padre_id', id),
    supabase.from('movimiento_vino_items').select('movimiento_id,vasija_id,litros').eq('lote_id', id),
  ]);
  if (!l) notFound();
  const otros = [...new Set([...(padres ?? []).map((p) => p.padre_id), ...(hijos ?? []).map((h) => h.lote_id), ...(l.lote_padre_id ? [l.lote_padre_id] : [])])];
  const vasIds = [...new Set([...(ex ?? []).map((e) => e.vasija_id), ...(items ?? []).map((i) => i.vasija_id)])];
  const movIds = [...new Set((items ?? []).map((i) => i.movimiento_id))];
  const [{ data: relacionados }, { data: vas }, { data: movs }] = await Promise.all([
    otros.length ? supabase.from('v_lotes').select('id,codigo,nombre,composicion,litros,color').in('id', otros) : Promise.resolve({ data: [] as never[] }),
    vasIds.length ? supabase.from('vasijas').select('id,codigo,capacidad_l').in('id', vasIds) : Promise.resolve({ data: [] as never[] }),
    movIds.length
      ? supabase.from('v_movimientos_vino').select('id,numero,tipo,estado,fecha_efecto,anulado_por_mov,motivo,creado_por_nombre').in('id', movIds).order('numero', { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const rel = new Map((relacionados ?? []).map((x) => [x.id, x]));
  const vasija = new Map((vas ?? []).map((v) => [v.id, v]));
  const enMov = (m: string) => (items ?? []).filter((i) => i.movimiento_id === m);

  return (
    <>
      <PageHeader
        titulo={`Lote ${l.codigo}${l.nombre ? ` · ${l.nombre}` : ''}`}
        sub={<><Link href="/bodega/lotes" className="link">← Lotes</Link> · {et(l.tipo)} · {l.regimen === 'terceros' ? `de ${l.propietario}` : et(l.regimen)} · alta {fecha(l.created_at)}</>}
        acciones={
          operaBodega && Number(l.litros) > 0 && (
            <>
              <BotonLink href={`/bodega/movimientos/nuevo?tipo=trasiego${ex?.[0] ? `&vasija=${ex[0].vasija_id}` : ''}`}>Trasegar</BotonLink>
              <BotonLink href={`/bodega/movimientos/nuevo?tipo=tratamiento${ex?.[0] ? `&vasija=${ex[0].vasija_id}` : ''}`} variante="secundario">Tratamiento</BotonLink>
              <BotonLink href={`/bodega/movimientos/nuevo?tipo=merma${ex?.[0] ? `&vasija=${ex[0].vasija_id}` : ''}`} variante="secundario">Merma</BotonLink>
            </>
          )
        }
      />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Litros" valor={litros(l.litros)} detalle={Number(l.reservado) ? `${litros(l.reservado)} reservados por pendientes` : undefined} />
        <Stat label="Vasijas" valor={l.vasijas} detalle={l.vasijas_codigos ?? undefined} />
        <Stat label="Estado" valor={<span className="text-lg">{et(l.estado)}</span>} />
        <Stat label="Color" valor={<span className="flex items-center gap-2 text-lg"><span className="inline-block h-4 w-4 rounded-full" style={{ background: colorVino(l.color) }} />{et(l.color)}</span>} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card titulo="Dónde está">
          {!ex?.filter((e) => Number(e.saldo) > 0).length ? (
            <Vacio>El lote no tiene vino.</Vacio>
          ) : (
            <Tabla>
              <thead><tr><th>Vasija</th><th className="text-right">Litros</th><th className="text-right">Disponible</th></tr></thead>
              <tbody>
                {ex.filter((e) => Number(e.saldo) > 0).map((e) => (
                  <tr key={e.vasija_id}>
                    <td><Link href={`/bodega/vasijas/${e.vasija_id}`} className="link font-medium">{vasija.get(e.vasija_id)?.codigo}</Link></td>
                    <td className="text-right tabular-nums">{litros(e.saldo)}</td>
                    <td className="text-right tabular-nums">{litros(e.disponible)}</td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
          )}
        </Card>

        <Card titulo="Composición">
          {!comp?.length ? <p className="mb-3 text-sm text-neutral-500">Sin composición cargada.</p> : (
            <div className="mb-3">
              <div className="mb-3 flex h-4 overflow-hidden rounded-full">
                {comp.map((c, i) => (
                  <span key={i} title={`${c.varietal} ${c.pct}%`} style={{ width: `${c.pct}%`, background: ['#6b1f2a', '#a8505f', '#c98a96', '#5b5b66', '#9a9aa5', '#d4c3a3'][i % 6] }} className="border-r-2 border-white last:border-r-0" />
                ))}
              </div>
              <ul className="space-y-1 text-sm">
                {comp.map((c, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>{c.varietal}{c.anada && ` ${c.anada}`}{c.origen && <span className="text-neutral-500"> · {c.origen}</span>}</span>
                    <span className="tabular-nums">{Number(c.pct).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {enologo && (
            <details>
              <summary className="cursor-pointer text-xs link">Corregir composición</summary>
              <form action={guardarComposicion} className="mt-3 space-y-3">
                <input type="hidden" name="lote_id" value={l.id} />
                <ComposicionEditor inicial={(comp ?? []).map((c) => ({ varietal: c.varietal, anada: c.anada ? String(c.anada) : '', origen: c.origen ?? '', pct: String(c.pct) }))} />
                <Enviar variante="secundario">Guardar composición</Enviar>
              </form>
            </details>
          )}
        </Card>
      </div>

      {(!!padres?.length || !!hijos?.length || l.lote_padre_id) && (
        <Card titulo="Genealogía" className="mb-6">
          <div className="grid items-center gap-4 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
            <div className="space-y-2">
              {(padres ?? []).map((p) => {
                const x = rel.get(p.padre_id);
                return <LoteChip key={p.padre_id} id={p.padre_id} codigo={x?.codigo} detalle={`${litros(p.litros)} · ${x?.composicion ?? ''}`} color={x?.color} />;
              })}
              {!padres?.length && l.lote_padre_id && <LoteChip id={l.lote_padre_id} codigo={rel.get(l.lote_padre_id)?.codigo} detalle="lote de origen" color={rel.get(l.lote_padre_id)?.color} />}
              {!padres?.length && !l.lote_padre_id && <span className="text-xs text-neutral-400">Lote de origen</span>}
            </div>
            <span className="text-2xl text-neutral-300">→</span>
            <div className="rounded-lg border-2 border-vino/40 bg-vino-claro px-3 py-2 text-sm">
              <div className="font-semibold">{l.codigo}</div>
              <div className="text-xs text-neutral-600">{l.composicion}</div>
            </div>
            <span className="text-2xl text-neutral-300">→</span>
            <div className="space-y-2">
              {(hijos ?? []).map((h) => {
                const x = rel.get(h.lote_id);
                return <LoteChip key={h.lote_id} id={h.lote_id} codigo={x?.codigo} detalle={`${litros(h.litros)} de este lote`} color={x?.color} />;
              })}
              {!hijos?.length && <span className="text-xs text-neutral-400">Todavía no se usó en otro lote</span>}
            </div>
          </div>
        </Card>
      )}

      <Card titulo="Historial" className="mb-6">
        {!movs?.length ? <Vacio>Sin movimientos.</Vacio> : (
          <Tabla>
            <thead><tr><th>Nº</th><th>Fecha</th><th>Tipo</th><th>Vasijas</th><th>Motivo</th><th>Por</th><th>Estado</th></tr></thead>
            <tbody>
              {movs.map((m) => {
                const anulado = m.estado === 'anulado' || !!m.anulado_por_mov;
                return (
                  <tr key={m.id} className={anulado ? 'text-neutral-400 line-through' : ''}>
                    <td><Link href={`/bodega/movimientos?n=${m.numero}`} className="link">{m.numero}</Link></td>
                    <td>{fecha(m.fecha_efecto)}</td>
                    <td>{et(m.tipo)}</td>
                    <td className="text-xs tabular-nums">
                      {enMov(m.id).map((i) => `${vasija.get(i.vasija_id)?.codigo ?? '?'} ${Number(i.litros) > 0 ? '+' : ''}${Number(i.litros).toLocaleString('es-AR')}`).join(', ')}
                    </td>
                    <td className="text-xs text-neutral-600">{m.motivo}</td>
                    <td className="text-xs text-neutral-500">{m.creado_por_nombre}</td>
                    <td><Badge estado={anulado ? 'anulado' : m.estado}>{anulado ? 'Anulado' : et(m.estado)}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </Tabla>
        )}
      </Card>

      <Card titulo={enologo ? 'Datos del lote' : 'Datos del lote (los edita el enólogo)'}>
        <form action={guardarLote} className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
          <input type="hidden" name="id" value={l.id} />
          <Campo label="Nombre" className="lg:col-span-2"><input name="nombre" defaultValue={l.nombre ?? ''} disabled={!enologo} className="input w-full" /></Campo>
          <Campo label="Estado">
            <select name="estado" defaultValue={l.estado} disabled={!enologo} className="input w-full">{ESTADOS_LOTE.map((e) => <option key={e} value={e}>{et(e)}</option>)}</select>
          </Campo>
          <Campo label="Color">
            <select name="color" defaultValue={l.color ?? ''} disabled={!enologo} className="input w-full"><option value="">—</option>{COLORES_VINO.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
          </Campo>
          <Campo label="Tipificación" className="lg:col-span-2"><input name="tipificacion" defaultValue={l.tipificacion ?? ''} disabled={!enologo} className="input w-full" placeholder="Reserva, joven, base espumante…" /></Campo>
          <Campo label="Notas" className="md:col-span-3 lg:col-span-5"><input name="notas" defaultValue={l.notas ?? ''} disabled={!enologo} className="input w-full" /></Campo>
          {enologo && <div className="flex items-end"><Enviar>Guardar</Enviar></div>}
        </form>
      </Card>
    </>
  );
}

function LoteChip({ id, codigo, detalle, color }: { id: string; codigo?: string; detalle: string; color?: string | null }) {
  return (
    <Link href={`/bodega/lotes/${id}`} className="block rounded-lg border border-neutral-200 px-3 py-2 text-sm hover:border-vino/40">
      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: colorVino(color) }} />
      <span className="font-medium">{codigo ?? '…'}</span>
      <div className="truncate text-xs text-neutral-500">{detalle}</div>
    </Link>
  );
}
