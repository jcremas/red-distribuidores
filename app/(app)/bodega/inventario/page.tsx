import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, litros, numero } from '@/lib/format';
import { Aviso, Badge, BotonLink, Campo, Card, PageHeader, Tabla, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { abrirInventario } from '../acciones';

export default async function Inventarios({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  const [{ data: invs }, { data: ests }, { data: secs }] = await Promise.all([
    supabase.from('v_inventarios_vino').select('*').order('numero', { ascending: false }).limit(100),
    supabase.from('establecimientos').select('id,nombre').eq('activo', true).order('nombre'),
    supabase.from('sectores').select('id,nombre,establecimiento_id').eq('activo', true).order('orden'),
  ]);
  const abiertos = (invs ?? []).filter((i) => i.estado === 'abierto');

  return (
    <>
      <PageHeader
        titulo="Inventario físico"
        sub="Recuento de las vasijas: se mide cada una (varilla, caudalímetro…) y al cerrar, las diferencias con el sistema entran como un ajuste."
        acciones={<BotonLink href="/bodega/vasijas/etiquetas" variante="secundario">Etiquetas QR</BotonLink>}
      />
      <Aviso sp={sp} />

      {abiertos.length > 0 && (
        <Card titulo="En curso" className="mb-6">
          <ul className="space-y-2 text-sm">
            {abiertos.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3">
                <Link href={`/bodega/inventario/${i.id}`} className="link font-medium">Inventario #{i.numero}</Link>
                <span className="text-neutral-600">{i.sector ? `${i.establecimiento} · ${i.sector}` : i.establecimiento ?? 'Toda la bodega'}</span>
                <span className="tabular-nums text-neutral-600">{numero(i.medidas)} de {numero(i.vasijas)} vasijas medidas</span>
                <span className="h-2 w-40 rounded bg-neutral-100">
                  <span className="block h-2 rounded bg-vino" style={{ width: `${Math.round((Number(i.medidas) * 100) / Math.max(1, Number(i.vasijas)))}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {enologo && (
        <Card titulo="Abrir un inventario" className="mb-6">
          <form action={abrirInventario} className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_auto] sm:items-end">
            <Campo label="Qué se cuenta">
              <select name="alcance" className="input w-full">
                <option value="">Toda la bodega</option>
                {(ests ?? []).map((e) => (
                  <optgroup key={e.id} label={e.nombre}>
                    <option value={`e:${e.id}`}>{e.nombre} (todo el establecimiento)</option>
                    {(secs ?? []).filter((s) => s.establecimiento_id === e.id).map((s) => (
                      <option key={s.id} value={`s:${s.id}`}>{e.nombre} · {s.nombre}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Campo>
            <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
            <Campo label="Notas"><input name="notas" className="input w-full" placeholder="Cierre de ejercicio, control mensual…" /></Campo>
            <Enviar>Abrir</Enviar>
          </form>
          <p className="mt-2 text-xs text-neutral-500">Se copia el saldo de cada vasija. Mientras esté abierto no conviene mover vino de una vasija ya medida (si pasa, hay que volver a medirla).</p>
        </Card>
      )}

      <Card titulo="Inventarios">
        {!invs?.length ? (
          <Vacio>Todavía no se hizo ningún inventario.</Vacio>
        ) : (
          <Tabla>
            <thead>
              <tr><th>Nº</th><th>Fecha</th><th>Alcance</th><th>Estado</th><th className="text-right">Medidas</th><th className="text-right">Sistema</th><th className="text-right">Medido</th><th className="text-right">Diferencia</th><th>Ajuste</th><th>Por</th></tr>
            </thead>
            <tbody>
              {invs.map((i) => {
                const dif = i.estado === 'cerrado' ? Number(i.diferencia ?? 0) : null;
                return (
                  <tr key={i.id} className={i.estado === 'anulado' ? 'text-neutral-400' : ''}>
                    <td><Link href={`/bodega/inventario/${i.id}`} className="link font-medium">{i.numero}</Link></td>
                    <td>{fecha(i.fecha)}</td>
                    <td>{i.sector ? `${i.establecimiento} · ${i.sector}` : i.establecimiento ?? 'Toda la bodega'}</td>
                    <td><Badge estado={i.estado}>{et(i.estado)}</Badge></td>
                    <td className="text-right tabular-nums">{numero(i.medidas)} / {numero(i.vasijas)}</td>
                    <td className="text-right tabular-nums">{litros(i.litros_sistema)}</td>
                    <td className="text-right tabular-nums">{i.litros_medidos == null ? '—' : litros(i.litros_medidos)}</td>
                    <td className={`text-right tabular-nums ${dif ? (dif > 0 ? 'text-emerald-700' : 'text-red-700') : ''}`}>{dif === null ? '—' : `${dif > 0 ? '+' : ''}${litros(dif)}`}</td>
                    <td>{i.ajuste_numero ? <Link href={`/bodega/movimientos?n=${i.ajuste_numero}`} className="link">Nº {i.ajuste_numero}</Link> : '—'}</td>
                    <td className="text-neutral-500">{i.creado_por_nombre}</td>
                  </tr>
                );
              })}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
