import Link from 'next/link';
import { randomUUID } from 'crypto';
import { sesionBodega } from '@/lib/auth';
import { ESTADOS_VASIJA, et, fecha, hoy, litros, numero } from '@/lib/format';
import { Aviso, Badge, Campo, Card, PageHeader, Stat, Tabla, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { actualizarGrupoBarricas, rellenarBarricas } from '../acciones';
import { FormOffline } from '@/components/sin-conexion';

type Sp = { ok?: string; error?: string; g?: string };
const SIN = '__sin';
const dias = (d: string | null) => (d ? Math.floor((Date.parse(hoy()) - Date.parse(d)) / 864e5) : null);

export default async function Barricas({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, enologo, operaBodega } = await sesionBodega();
  const [{ data: bs }, { data: origenes }, { data: rels }] = await Promise.all([
    supabase.from('v_barricas').select('*').eq('activo', true).order('grupo').order('orden').order('codigo'),
    supabase.from('v_vasijas').select('id,codigo,tipo,litros,lote_id,lote_codigo,lotes').gt('litros', 0).eq('activo', true).order('codigo'),
    supabase.from('v_rellenos').select('*').order('numero', { ascending: false }).limit(60),
  ]);
  const todas = bs ?? [];
  const clave = (g: string | null) => g ?? SIN;
  const grupos = [...new Set(todas.map((b) => clave(b.grupo)))].map((g) => {
    const b = todas.filter((x) => clave(x.grupo) === g);
    const llenas = b.filter((x) => Number(x.litros) > 0);
    const ult = b.map((x) => x.ultimo_relleno).filter(Boolean).sort().at(-1) ?? null;
    return {
      g, nombre: g === SIN ? 'Sin grupo' : g, n: b.length, llenas: llenas.length,
      litros: b.reduce((s, x) => s + Number(x.litros), 0),
      lotes: [...new Set(llenas.map((x) => x.lote_codigo).filter(Boolean))].join(', '),
      ultimo: ult as string | null,
      evap: llenas.length ? llenas.reduce((s, x) => s + Number(x.evaporacion_pct ?? 0), 0) / llenas.length : 0,
    };
  });
  const sel = sp.g && grupos.some((x) => x.g === sp.g) ? sp.g : null;
  const delGrupo = sel ? todas.filter((b) => clave(b.grupo) === sel) : [];
  const loteGrupo = (() => {
    const m = new Map<string, number>();
    for (const b of delGrupo) if (b.lote_id && Number(b.lotes) === 1) m.set(b.lote_id, (m.get(b.lote_id) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  })();
  const ids = new Set(delGrupo.map((b) => b.id));
  const opcionesOrigen = (origenes ?? [])
    .filter((o) => Number(o.lotes) === 1 && !ids.has(o.id))
    .sort((a, b) => Number(b.lote_id === loteGrupo) - Number(a.lote_id === loteGrupo) || Number(b.litros) - Number(a.litros));
  const conVino = todas.filter((b) => Number(b.litros) > 0);
  const sinRelleno = conVino.filter((b) => (dias(b.ultimo_relleno) ?? 999) > 30).length;
  const evapMedia = conVino.length ? conVino.reduce((s, b) => s + Number(b.evaporacion_pct ?? 0), 0) / conVino.length : 0;
  const ruta = sel ? `/bodega/barricas?g=${encodeURIComponent(sel)}` : '/bodega/barricas';
  const rellenos = (rels ?? []).filter((r) => !sel || (sel === SIN ? !r.grupos : (r.grupos ?? '').split(', ').includes(sel)));

  return (
    <>
      <PageHeader titulo="Barricas y rellenos" sub="Las barricas por grupo, su vino y la evaporación. El relleno se registra de una vez para todo el grupo." />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Barricas" valor={numero(todas.length)} detalle={`${numero(conVino.length)} con vino`} />
        <Stat label="Vino en barrica" valor={litros(conVino.reduce((s, b) => s + Number(b.litros), 0))} />
        <Stat label="Evaporación (12 meses)" valor={`${evapMedia.toFixed(1)}%`} detalle="promedio de lo rellenado sobre la capacidad" />
        <Stat label="Sin relleno hace +30 días" valor={numero(sinRelleno)} tono={sinRelleno ? 'alerta' : 'ok'} />
      </div>

      <Card titulo="Grupos" className="mb-6">
        {!grupos.length ? (
          <Vacio>No hay barricas cargadas. Se dan de alta en <Link href="/bodega/vasijas" className="link">Vasijas</Link> (tipo barrica, con su grupo).</Vacio>
        ) : (
          <Tabla>
            <thead><tr><th>Grupo</th><th className="text-right">Barricas</th><th className="text-right">Litros</th><th>Lotes</th><th>Último relleno</th><th className="text-right">Evaporación 12 m</th></tr></thead>
            <tbody>
              {grupos.map((x) => {
                const d = dias(x.ultimo);
                return (
                  <tr key={x.g} className={x.g === sel ? 'bg-vino-claro/40' : ''}>
                    <td><Link href={`/bodega/barricas?g=${encodeURIComponent(x.g)}`} className="link font-medium">{x.nombre}</Link></td>
                    <td className="text-right tabular-nums">{numero(x.llenas)} / {numero(x.n)}</td>
                    <td className="text-right tabular-nums">{litros(x.litros)}</td>
                    <td>{x.lotes || '—'}</td>
                    <td>{x.ultimo ? <>{fecha(x.ultimo)} {d !== null && d > 30 && x.llenas > 0 ? <Badge tono="ambar">hace {d} días</Badge> : <span className="text-neutral-500">· hace {d} días</span>}</> : x.llenas ? <Badge tono="ambar">nunca</Badge> : '—'}</td>
                    <td className="text-right tabular-nums">{x.llenas ? `${x.evap.toFixed(1)}%` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </Tabla>
        )}
      </Card>

      {sel && (
        <Card titulo={`${sel === SIN ? 'Barricas sin grupo' : sel}: registrar relleno`} className="mb-6">
          <FormOffline action={rellenarBarricas} tipo="relleno" etiqueta={`Relleno de ${sel === SIN ? 'barricas' : sel}`} ahora={{ fecha: 'date' }} className="space-y-4">
            <input type="hidden" name="volver" value={ruta} />
            <input type="hidden" name="id_cliente" value={randomUUID()} />
            {operaBodega && (
              <div className="grid gap-3 sm:grid-cols-4">
                <Campo label="Vino de origen (mismo lote)">
                  <select name="origen" required className="input w-full">
                    <option value="">— Vasija —</option>
                    {opcionesOrigen.map((o) => (
                      <option key={o.id} value={o.id}>{o.codigo} · {o.lote_codigo} · {litros(o.litros)}{o.lote_id === loteGrupo ? ' ✓' : ''}</option>
                    ))}
                  </select>
                </Campo>
                <Campo label="Litros por barrica" ayuda="Para las tildadas sin un valor propio"><input name="litros_todas" type="number" step="0.1" min="0" inputMode="decimal" className="input w-full" /></Campo>
                <Campo label="Fecha"><input name="fecha" type="date" defaultValue={hoy()} className="input w-full" /></Campo>
                <Campo label="Notas"><input name="notas" className="input w-full" /></Campo>
              </div>
            )}
            <Tabla>
              <thead><tr>{operaBodega && <th></th>}<th>Barrica</th><th>Lote</th><th className="text-right">Litros</th><th>Año · usos · tonelero</th><th>Último relleno</th><th className="text-right">Evap. 12 m</th>{operaBodega && <th className="text-right">Litros a rellenar</th>}</tr></thead>
              <tbody>
                {delGrupo.map((b) => {
                  const d = dias(b.ultimo_relleno);
                  const puede = Number(b.litros) > 0 && Number(b.lotes) === 1;
                  return (
                    <tr key={b.id}>
                      {operaBodega && <td><input type="checkbox" name="b" value={b.id} defaultChecked={puede && b.lote_id === loteGrupo} disabled={!puede} aria-label={`Rellenar ${b.codigo}`} /></td>}
                      <td><Link href={`/bodega/vasijas/${b.id}`} className="link font-medium">{b.codigo}</Link> {b.estado !== 'operativa' && <Badge tono="ambar">{et(b.estado)}</Badge>}</td>
                      <td>{b.lote_codigo ?? <span className="text-neutral-400">vacía{b.limpia ? '' : ' · sin lavar'}</span>}</td>
                      <td className="text-right tabular-nums">{litros(b.litros)}<div className="text-xs text-neutral-500">de {litros(b.capacidad_l)}</div></td>
                      <td className="text-sm text-neutral-600">{[b.anio, b.usos != null ? `${b.usos} usos` : null, b.tonelero, b.tostado].filter(Boolean).join(' · ') || '—'}</td>
                      <td>{b.ultimo_relleno ? `${fecha(b.ultimo_relleno)} (${d} d)` : '—'}</td>
                      <td className="text-right tabular-nums">{Number(b.litros_12m) ? `${litros(b.litros_12m)} · ${Number(b.evaporacion_pct).toFixed(1)}%` : '—'}</td>
                      {operaBodega && <td className="text-right">{puede && <input name={`litros_${b.id}`} type="number" step="0.1" min="0" inputMode="decimal" className="input w-24" aria-label={`Litros para ${b.codigo}`} />}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </Tabla>
            {operaBodega && (
              <div className="flex flex-wrap items-center gap-3">
                <Enviar>Registrar relleno</Enviar>
                <span className="text-xs text-neutral-500">
                  Se registra como una merma por evaporación en la vasija de origen (las barricas vuelven a quedar llenas). Solo con el mismo lote.
                </span>
              </div>
            )}
          </FormOffline>
        </Card>
      )}

      {sel && sel !== SIN && enologo && (
        <Card titulo="Cambiar todo el grupo" className="mb-6">
          <form action={actualizarGrupoBarricas} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="grupo" value={sel} />
            <input type="hidden" name="volver" value={ruta} />
            <Campo label="Estado">
              <select name="estado" className="input"><option value="">— Sin cambio —</option>{ESTADOS_VASIJA.map((e) => <option key={e} value={e}>{et(e)}</option>)}</select>
            </Campo>
            <Campo label="Limpieza">
              <select name="limpia" className="input"><option value="">— Sin cambio —</option><option value="si">Lavadas</option><option value="no">Sin lavar</option></select>
            </Campo>
            <Campo label="Renombrar grupo"><input name="nuevo_grupo" className="input" placeholder={sel} /></Campo>
            <Enviar variante="secundario" confirmar={`¿Aplicar el cambio a todas las barricas de ${sel}?`}>Aplicar</Enviar>
          </form>
        </Card>
      )}

      <Card titulo={sel ? 'Rellenos del grupo' : 'Últimos rellenos'}>
        {!rellenos.length ? (
          <Vacio>Sin rellenos.</Vacio>
        ) : (
          <Tabla>
            <thead><tr><th>Nº</th><th>Fecha</th><th>Origen</th><th>Lote</th><th>Grupos</th><th className="text-right">Barricas</th><th className="text-right">Litros</th><th>Movimiento</th><th>Por</th></tr></thead>
            <tbody>
              {rellenos.map((r) => (
                <tr key={r.id} className={r.estado === 'anulado' ? 'text-neutral-400 line-through' : ''}>
                  <td>{r.numero}</td>
                  <td>{fecha(r.fecha)}</td>
                  <td>{r.origen}</td>
                  <td><Link href={`/bodega/lotes/${r.lote_id}`} className="link">{r.lote_codigo}</Link></td>
                  <td>{r.grupos ?? '—'}</td>
                  <td className="text-right tabular-nums">{numero(r.barricas)}</td>
                  <td className="text-right tabular-nums">{litros(r.litros)}</td>
                  <td>{r.movimiento_numero ? <Link href={`/bodega/movimientos?n=${r.movimiento_numero}`} className="link">Nº {r.movimiento_numero}</Link> : '—'} <Badge estado={r.estado ?? undefined}>{et(r.estado)}</Badge></td>
                  <td className="text-neutral-500">{r.creado_por_nombre}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
