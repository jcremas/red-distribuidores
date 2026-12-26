import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { redirect } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { COLORES_VINO, et, fecha, hoy, kg, nf } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { VasijasEncubado, type VasijaOpcion } from '@/components/bodega-client';
import { encubarUva } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Encubar({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; r?: string | string[] }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, enologo } = await sesionBodega();
  if (!operaBodega) redirect('/bodega/vendimia?error=' + encodeURIComponent('Tu usuario puede ver la bodega pero no encubar'));
  const ids = (Array.isArray(sp.r) ? sp.r : sp.r ? [sp.r] : []).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  if (!ids.length) redirect('/bodega/vendimia?error=' + encodeURIComponent('Tildá las pesadas que querés encubar'));

  const [{ data: recs }, { data: vs }, { data: ferm }] = await Promise.all([
    supabase.from('v_recepciones').select('id,numero,fecha,regimen,proveedor_id,productor,varietal,origen,neto_kg,brix,estado').in('id', ids).order('numero'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_vasijas').select('id,codigo,capacidad_l,litros,estado,sector,lote_codigo').eq('activo', true).order('establecimiento').order('sector_orden').order('orden').order('codigo').order('id')).then((data) => ({ data })),
    supabase.from('v_fermentaciones').select('lote_id,codigo,nombre,regimen,propietario,vasijas_codigos,litros').order('codigo'),
  ]);
  const R = recs ?? [];
  const totalKg = R.reduce((s, r) => s + Number(r.neto_kg), 0);
  const noDisponibles = R.filter((r) => r.estado !== 'recibida');
  const terceros = R.filter((r) => r.regimen === 'terceros');
  const mezclaMal = terceros.length > 0 && (terceros.length !== R.length || new Set(terceros.map((r) => r.proveedor_id)).size > 1);
  const regimen = terceros.length ? 'terceros' : R.some((r) => r.regimen === 'compra') ? 'compra' : 'propio';
  const dueno = terceros[0]?.productor;
  // lotes en elaboración a los que se puede sumar esta uva (mismo dueño)
  const lotes = (ferm ?? []).filter((l) => (regimen === 'terceros' ? l.regimen === 'terceros' && l.propietario === dueno : l.regimen !== 'terceros'));
  const varietales = [...new Set(R.map((r) => r.varietal))].join(', ');
  const vasijas: VasijaOpcion[] = (vs ?? []).map((v) => {
    const libre = Math.max(0, Number(v.capacidad_l) - Number(v.litros));
    return {
      id: v.id,
      operativa: v.estado === 'operativa',
      libre,
      etiqueta: `${v.codigo} · ${v.sector} · ${Number(v.litros) ? `${v.lote_codigo}, libre ${nf(libre)} L` : `vacía, ${nf(Number(v.capacidad_l))} L`}`,
    };
  });

  return (
    <>
      <Encabezado sobre="Bodega · Elaboración"
        titulo="Encubar uva"
        bajada={<><Link href="/bodega/vendimia" className="link">← Vendimia</Link> · la uva se convierte en mosto y entra a una o varias vasijas como un lote</>}
      />
      <Aviso sp={sp} />

      <Panel titulo={`Uva que se encuba: ${kg(totalKg)}`} className="mb-6">
        {!R.length ? <Vacio>No se encontraron las pesadas.</Vacio> : (
          <TablaApilada>
            <thead><tr><th>Nº</th><th>Fecha</th><th>Uva</th><th>Varietal</th><th className="text-right">Neto</th><th className="text-right">°Brix</th><th>Estado</th></tr></thead>
            <tbody>
              {R.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{r.numero}</td>
                  <td>{fecha(r.fecha)}</td>
                  <td>{r.regimen === 'propio' ? 'Propia' : `${r.productor} · ${et(r.regimen)}`}</td>
                  <td>{r.varietal}{r.origen && <span className="text-xs text-muted-foreground"> · {r.origen}</span>}</td>
                  <td className="text-right tabular-nums">{kg(r.neto_kg)}</td>
                  <td className="text-right tabular-nums">{r.brix ?? '—'}</td>
                  <td className={r.estado !== 'recibida' ? 'text-destructive' : ''}>{et(r.estado)}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        )}
        <p className="mt-3 text-sm text-muted-foreground">
          {regimen === 'terceros'
            ? <>Uva de <b>{dueno}</b>: el lote queda <b>a su nombre</b> y nunca se mezcla con vino de otro dueño.</>
            : regimen === 'compra'
              ? <>Incluye uva comprada: el lote es de la bodega, régimen <b>compra</b>.</>
              : <>Uva propia: el lote es de la bodega.</>}
        </p>
      </Panel>

      {noDisponibles.length > 0 || mezclaMal ? (
        <Panel>
          <p className="text-sm text-destructive">
            {noDisponibles.length > 0
              ? `Las pesadas ${noDisponibles.map((r) => r.numero).join(', ')} no están disponibles (ya encubadas o anuladas).`
              : 'La uva de un productor que elaboramos a su nombre va sola: no se junta con uva propia, comprada ni de otro productor.'}{' '}
            <Link href="/bodega/vendimia" className="link">Volver y elegir de nuevo</Link>
          </p>
        </Panel>
      ) : (
        <form action={encubarUva}>
          {R.map((r) => <input key={r.id} type="hidden" name="recepcion" value={r.id} />)}
          <Panel titulo="A qué lote va" className="mb-6">
            <div className="space-y-5">
              <div>
                <label className="flex items-center gap-2 text-sm font-medium"><input type="radio" name="destino" value="nuevo" defaultChecked /> Lote nuevo</label>
                <div className="mt-2 grid gap-3 pl-6 md:grid-cols-3">
                  <Campo etiqueta="Nombre"><input name="nombre" defaultValue={`${varietales} ${R[0]?.fecha?.slice(0, 4) ?? ''}`.trim()} className="input w-full" /></Campo>
                  <Campo etiqueta="Color">
                    <select name="color" defaultValue="tinto" className="input w-full">{COLORES_VINO.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
                  </Campo>
                  <Campo etiqueta="Arranca como">
                    <select name="estado" defaultValue="mosto" className="input w-full"><option value="mosto">Mosto</option><option value="en_fermentacion">En fermentación</option></select>
                  </Campo>
                </div>
              </div>
              {lotes.length > 0 && (
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="radio" name="destino" value="existente" /> Sumar a un lote que se está encubando
                    <span className="font-normal text-muted-foreground">(la pileta se llena con varios camiones)</span>
                  </label>
                  <div className="mt-2 pl-6">
                    <select name="lote_id" aria-label="Lote al que se suma" className="input w-full md:w-96">
                      {lotes.map((l) => <option key={l.lote_id} value={l.lote_id}>{l.codigo}{l.nombre ? ` · ${l.nombre}` : ''} · {l.vasijas_codigos ?? 'sin vasija'} · {nf(Number(l.litros))} L</option>)}
                    </select>
                  </div>
                </div>
              )}
            </div>
          </Panel>
          <Panel titulo="A qué vasijas entra el mosto" className="mb-6">
            <VasijasEncubado vasijas={vasijas} kg={totalKg} />
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
              <Campo etiqueta="Notas" className="md:col-span-2"><input name="notas" className="input w-full" placeholder="Despalillado, sulfitado, enzimas…" /></Campo>
            </div>
          </Panel>
          <div className="flex flex-wrap items-center gap-4">
            {enologo && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirmar" defaultChecked className="h-4 w-4" /> Confirmar en el acto</label>
            )}
            {!enologo && <span className="text-sm text-muted-foreground">Queda pendiente hasta que lo confirme el enólogo.</span>}
            <Enviar>Encubar</Enviar>
          </div>
        </form>
      )}
    </>
  );
}
