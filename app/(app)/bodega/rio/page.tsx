import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { hoy, litros } from '@/lib/format';
import { Vacio } from '@/components/ui';
import { CATEGORIAS_RIO, COLOR_VINO, Rio, resumenRio, type RioDatos } from '@/components/rio-vino';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

// Río del vino (0045): los lotes como cauces en el tiempo, con afluentes y efluentes.
export default async function RioVino({ searchParams }: { searchParams: Promise<{ desde?: string; hasta?: string; periodo?: string; lote?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionBodega();
  const h = hoy();
  const valida = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  const hace = (dias: number) => new Date(Date.parse(h) - dias * 864e5).toISOString().slice(0, 10);
  const periodo = ['semana', 'mes', 'trimestre'].includes(sp.periodo ?? '') ? sp.periodo! : 'mes';
  const desde = valida(sp.desde) ?? `${hace(330).slice(0, 7)}-01`;
  const hasta = valida(sp.hasta) ?? h;
  const lote = sp.lote && /^[0-9a-f-]{36}$/i.test(sp.lote) ? sp.lote : null;
  const { data, error } = await supabase.rpc('rio_vino', { p_desde: desde, p_hasta: hasta, p_periodo: periodo, p_lote: lote });
  const datos = data as RioDatos | null;
  const loteSel = lote ? datos?.lotes.find((l) => l.id === lote) : null;
  const filas = datos ? resumenRio(datos) : [];
  const cats = datos ? [...new Set(datos.flujos.flatMap((f) => [f.de, f.a]).filter((x) => x.startsWith('f:') || x.startsWith('s:')).map((x) => x.slice(2)))] : [];
  const colores = datos ? [...new Set(datos.lotes.map((l) => l.color ?? ''))] : [];
  const q = (o: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const v = { desde, hasta, periodo, lote, ...o };
    for (const [k, x] of Object.entries(v)) if (x) p.set(k, x);
    return `/bodega/rio?${p}`;
  };
  const rapidos = [
    { t: 'Últimos 3 meses', d: hace(90), p: 'semana' },
    { t: 'Últimos 12 meses', d: `${hace(330).slice(0, 7)}-01`, p: 'mes' },
    { t: 'Desde la vendimia', d: `${Number(h.slice(5, 7)) >= 3 ? h.slice(0, 4) : Number(h.slice(0, 4)) - 1}-02-01`, p: 'mes' },
    { t: 'Últimos 3 años', d: `${Number(h.slice(0, 4)) - 3}-01-01`, p: 'trimestre' },
  ];

  return (
    <>
      <Encabezado sobre="Bodega · Mapa"
        titulo={loteSel ? `Río del lote ${loteSel.codigo}` : 'Río del vino'}
        bajada={
          loteSel ? (
            <>De dónde vino y a dónde fue el vino de <Link href={`/bodega/lotes/${lote}`} className="link">{loteSel.codigo}</Link>: sus antecesores, sus descendientes y lo que entró y salió. <Link href={q({ lote: null })} className="link">Ver toda la bodega</Link></>
          ) : (
            'Cada lote es un cauce: su ancho son los litros. Los afluentes entran desde arriba, los efluentes salen hacia abajo y los cortes juntan cauces.'
          )
        }
      />

      <Panel className="mb-6">
        <form className="flex flex-wrap items-end gap-3 text-sm">
          {lote && <input type="hidden" name="lote" value={lote} />}
          <Campo etiqueta="Desde"><input type="date" name="desde" defaultValue={desde} className="input" /></Campo>
          <Campo etiqueta="Hasta"><input type="date" name="hasta" defaultValue={hasta} className="input" /></Campo>
          <Campo etiqueta="Agrupar por">
            <select name="periodo" defaultValue={periodo} className="input">
              <option value="semana">Semana</option>
              <option value="mes">Mes</option>
              <option value="trimestre">Trimestre</option>
            </select>
          </Campo>
          <button className="btn-sec">Ver</button>
          <span className="flex flex-wrap gap-2">
            {rapidos.map((r) => (
              <Link key={r.t} href={q({ desde: r.d, hasta: h, periodo: r.p })} className={`rounded-full border px-3 py-1 ${r.d === desde && hasta === h && r.p === periodo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`}>{r.t}</Link>
            ))}
          </span>
        </form>
      </Panel>

      {error || !datos ? (
        <Vacio>No se pudo armar el río: {error?.message}</Vacio>
      ) : (
        <>
          <Panel className="mb-6">
            <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
              {colores.map((c) => (
                <span key={c} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-4 rounded-sm" style={{ background: COLOR_VINO[c] ?? 'oklch(var(--gold))' }} />{c ? `Vino ${c}` : 'Sin color'}</span>
              ))}
              {cats.map((c) => (
                <span key={c} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-4 rounded-sm opacity-70" style={{ background: CATEGORIAS_RIO[c]?.color ?? 'oklch(var(--muted-foreground) / 0.5)' }} />{CATEGORIAS_RIO[c]?.etiqueta ?? c}</span>
              ))}
            </div>
            <Rio datos={datos} resaltar={lote ?? undefined} />
            <p className="mt-2 text-xs text-muted-foreground">Pasá el mouse por un cauce para ver los litros. Los trasiegos y tratamientos no cambian los cauces. Lo pendiente y lo anulado no cuenta.</p>
          </Panel>

          <Panel titulo="Por lote">
            {!filas.length ? <Vacio>Sin lotes en el período.</Vacio> : (
              <TablaApilada>
                <thead><tr><th>Lote</th><th>Estado</th><th className="text-right">Al inicio</th><th className="text-right">Afluentes</th><th className="text-right">De otros lotes</th><th className="text-right">A otros lotes</th><th className="text-right">Efluentes</th><th className="text-right">Al final</th><th></th></tr></thead>
                <tbody>
                  {filas.map((l) => (
                    <tr key={l.id}>
                      <td><Link href={`/bodega/lotes/${l.id}`} className="link font-medium">{l.codigo}</Link>{l.nombre && <span className="text-xs text-muted-foreground"> · {l.nombre}</span>}</td>
                      <td className="text-xs">{l.estado.replace(/_/g, ' ')}</td>
                      <td className="text-right tabular-nums">{litros(l.inicio)}</td>
                      <td className="text-right tabular-nums">{l.afluentes ? litros(l.afluentes) : '—'}</td>
                      <td className="text-right tabular-nums">{l.deLotes ? litros(l.deLotes) : '—'}</td>
                      <td className="text-right tabular-nums">{l.aLotes ? litros(l.aLotes) : '—'}</td>
                      <td className="text-right tabular-nums">{l.efluentes ? litros(l.efluentes) : '—'}</td>
                      <td className="text-right tabular-nums font-medium">{litros(l.fin)}</td>
                      <td className="text-right"><Link href={q({ lote: l.id })} className="link text-xs">Su río</Link></td>
                    </tr>
                  ))}
                </tbody>
              </TablaApilada>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
