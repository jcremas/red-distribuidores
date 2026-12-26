import { sesionBodega } from '@/lib/auth';
import { traerTodo } from '@/lib/traer-todo';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarEstablecimiento, guardarSector } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { Campo } from '@/components/svi/hoja';

export default async function Establecimientos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  const [{ data: ests }, { data: secs }, { data: vs }] = await Promise.all([
    supabase.from('establecimientos').select('*').order('activo', { ascending: false }).order('nombre'),
    supabase.from('sectores').select('*').order('orden').order('nombre'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_vasijas').select('sector_id,capacidad_l,litros').eq('activo', true).order('id')).then((data) => ({ data })),
  ]);
  const porSector = new Map<string, { n: number; cap: number; l: number }>();
  for (const v of vs ?? []) {
    const x = porSector.get(v.sector_id) ?? { n: 0, cap: 0, l: 0 };
    porSector.set(v.sector_id, { n: x.n + 1, cap: x.cap + Number(v.capacidad_l), l: x.l + Number(v.litros) });
  }
  const dis = !enologo;

  return (
    <>
      <Encabezado sobre="Bodega · Instalaciones" titulo="Establecimientos" bajada="Dónde está el vino: cada establecimiento (propio o de un tercero) se divide en sectores (naves, salas de barricas) y cada sector tiene sus vasijas." />
      <Aviso sp={sp} />

      {enologo && (
        <Panel titulo="Nuevo establecimiento" className="mb-6">
          <form action={guardarEstablecimiento} className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Campo etiqueta="Nombre" className="lg:col-span-2"><input name="nombre" required className="input w-full" placeholder="Bodega Central" /></Campo>
            <Campo etiqueta="Tipo">
              <select name="tipo" className="input w-full"><option value="propio">Propio</option><option value="tercero">De un tercero (guardamos vino ahí)</option></select>
            </Campo>
            <Campo etiqueta="Inscripción INV"><input name="inscripcion_inv" className="input w-full" /></Campo>
            <Campo etiqueta="Localidad"><input name="localidad" className="input w-full" /></Campo>
            <Campo etiqueta="Provincia"><input name="provincia" className="input w-full" defaultValue="Mendoza" /></Campo>
            <Campo etiqueta="Domicilio" className="lg:col-span-3"><input name="domicilio" className="input w-full" /></Campo>
            <Campo etiqueta="Notas" className="lg:col-span-2"><input name="notas" className="input w-full" /></Campo>
            <div className="flex items-end"><Enviar>Crear</Enviar></div>
          </form>
        </Panel>
      )}

      {!ests?.length && <Panel><Vacio>Todavía no hay establecimientos.</Vacio></Panel>}
      <div className="space-y-6">
        {ests?.map((e) => {
          const sectores = (secs ?? []).filter((s) => s.establecimiento_id === e.id);
          return (
            <Panel key={e.id} titulo={<span className="flex items-center gap-2">{e.nombre} <Insignia tono={tonoDeColor(e.tipo === 'propio' ? 'vino' : 'azul')}>{e.tipo === 'propio' ? 'Propio' : 'De un tercero'}</Insignia>{!e.activo && <Insignia>Inactivo</Insignia>}</span>}>
              <form action={guardarEstablecimiento} className="mb-4 grid gap-3 md:grid-cols-3 lg:grid-cols-7">
                <input type="hidden" name="id" value={e.id} />
                <Campo etiqueta="Nombre" className="lg:col-span-2"><input name="nombre" defaultValue={e.nombre} required disabled={dis} className="input w-full" /></Campo>
                <Campo etiqueta="Tipo">
                  <select name="tipo" defaultValue={e.tipo} disabled={dis} className="input w-full"><option value="propio">Propio</option><option value="tercero">De un tercero</option></select>
                </Campo>
                <Campo etiqueta="Inscripción INV"><input name="inscripcion_inv" defaultValue={e.inscripcion_inv ?? ''} disabled={dis} className="input w-full" /></Campo>
                <Campo etiqueta="Localidad"><input name="localidad" defaultValue={e.localidad ?? ''} disabled={dis} className="input w-full" /></Campo>
                <Campo etiqueta="Provincia"><input name="provincia" defaultValue={e.provincia ?? ''} disabled={dis} className="input w-full" /></Campo>
                <Campo etiqueta="Domicilio"><input name="domicilio" defaultValue={e.domicilio ?? ''} disabled={dis} className="input w-full" /></Campo>
                <Campo etiqueta="Notas" className="lg:col-span-4"><input name="notas" defaultValue={e.notas ?? ''} disabled={dis} className="input w-full" /></Campo>
                {enologo && (
                  <div className="flex items-end gap-3 lg:col-span-3">
                    <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" name="activo" defaultChecked={e.activo} /> Activo</label>
                    <Enviar variante="secundario">Guardar</Enviar>
                  </div>
                )}
              </form>

              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Sectores</h3>
              <div className="divide-y divide-border">
                {sectores.map((s) => {
                  const x = porSector.get(s.id);
                  return (
                    <form key={s.id} action={guardarSector} className="flex flex-wrap items-end gap-3 py-2">
                      <input type="hidden" name="id" value={s.id} />
                      <Campo etiqueta="Nombre"><input name="nombre" defaultValue={s.nombre} required disabled={dis} className="input w-56 py-1" /></Campo>
                      <Campo etiqueta="Orden"><input name="orden" type="number" defaultValue={s.orden} disabled={dis} className="input w-20 py-1" /></Campo>
                      <span className="pb-1.5 text-xs text-muted-foreground">{x ? `${x.n} vasijas · ${Math.round(x.l)} de ${Math.round(x.cap)} L` : 'Sin vasijas'}</span>
                      {enologo && (
                        <>
                          <label className="flex items-center gap-1 pb-1.5 text-sm"><input type="checkbox" name="activo" defaultChecked={s.activo} /> Activo</label>
                          <Enviar variante="secundario">Guardar</Enviar>
                        </>
                      )}
                    </form>
                  );
                })}
                {enologo && (
                  <form action={guardarSector} className="flex flex-wrap items-end gap-3 py-2">
                    <input type="hidden" name="establecimiento_id" value={e.id} />
                    <Campo etiqueta="Nuevo sector"><input name="nombre" required className="input w-56 py-1" placeholder="Nave 1, Sala de barricas…" /></Campo>
                    <Campo etiqueta="Orden"><input name="orden" type="number" defaultValue={sectores.length + 1} className="input w-20 py-1" /></Campo>
                    <Enviar>Agregar</Enviar>
                  </form>
                )}
              </div>
            </Panel>
          );
        })}
      </div>
    </>
  );
}
