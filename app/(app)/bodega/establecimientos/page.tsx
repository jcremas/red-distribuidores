import { sesionBodega } from '@/lib/auth';
import { traerTodo } from '@/lib/traer-todo';
import { Aviso, Badge, Campo, Card, Vacio, PageHeader } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarEstablecimiento, guardarSector } from '../acciones';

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
      <PageHeader sobre="Bodega · Instalaciones" titulo="Establecimientos" sub="Dónde está el vino: cada establecimiento (propio o de un tercero) se divide en sectores (naves, salas de barricas) y cada sector tiene sus vasijas." />
      <Aviso sp={sp} />

      {enologo && (
        <Card titulo="Nuevo establecimiento" className="mb-6">
          <form action={guardarEstablecimiento} className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Campo label="Nombre" className="lg:col-span-2"><input name="nombre" required className="input w-full" placeholder="Bodega Central" /></Campo>
            <Campo label="Tipo">
              <select name="tipo" className="input w-full"><option value="propio">Propio</option><option value="tercero">De un tercero (guardamos vino ahí)</option></select>
            </Campo>
            <Campo label="Inscripción INV"><input name="inscripcion_inv" className="input w-full" /></Campo>
            <Campo label="Localidad"><input name="localidad" className="input w-full" /></Campo>
            <Campo label="Provincia"><input name="provincia" className="input w-full" defaultValue="Mendoza" /></Campo>
            <Campo label="Domicilio" className="lg:col-span-3"><input name="domicilio" className="input w-full" /></Campo>
            <Campo label="Notas" className="lg:col-span-2"><input name="notas" className="input w-full" /></Campo>
            <div className="flex items-end"><Enviar>Crear</Enviar></div>
          </form>
        </Card>
      )}

      {!ests?.length && <Card><Vacio>Todavía no hay establecimientos.</Vacio></Card>}
      <div className="space-y-6">
        {ests?.map((e) => {
          const sectores = (secs ?? []).filter((s) => s.establecimiento_id === e.id);
          return (
            <Card key={e.id} titulo={<span className="flex items-center gap-2">{e.nombre} <Badge tono={e.tipo === 'propio' ? 'vino' : 'azul'}>{e.tipo === 'propio' ? 'Propio' : 'De un tercero'}</Badge>{!e.activo && <Badge>Inactivo</Badge>}</span>}>
              <form action={guardarEstablecimiento} className="mb-4 grid gap-3 md:grid-cols-3 lg:grid-cols-7">
                <input type="hidden" name="id" value={e.id} />
                <Campo label="Nombre" className="lg:col-span-2"><input name="nombre" defaultValue={e.nombre} required disabled={dis} className="input w-full" /></Campo>
                <Campo label="Tipo">
                  <select name="tipo" defaultValue={e.tipo} disabled={dis} className="input w-full"><option value="propio">Propio</option><option value="tercero">De un tercero</option></select>
                </Campo>
                <Campo label="Inscripción INV"><input name="inscripcion_inv" defaultValue={e.inscripcion_inv ?? ''} disabled={dis} className="input w-full" /></Campo>
                <Campo label="Localidad"><input name="localidad" defaultValue={e.localidad ?? ''} disabled={dis} className="input w-full" /></Campo>
                <Campo label="Provincia"><input name="provincia" defaultValue={e.provincia ?? ''} disabled={dis} className="input w-full" /></Campo>
                <Campo label="Domicilio"><input name="domicilio" defaultValue={e.domicilio ?? ''} disabled={dis} className="input w-full" /></Campo>
                <Campo label="Notas" className="lg:col-span-4"><input name="notas" defaultValue={e.notas ?? ''} disabled={dis} className="input w-full" /></Campo>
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
                      <Campo label="Nombre"><input name="nombre" defaultValue={s.nombre} required disabled={dis} className="input w-56 py-1" /></Campo>
                      <Campo label="Orden"><input name="orden" type="number" defaultValue={s.orden} disabled={dis} className="input w-20 py-1" /></Campo>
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
                    <Campo label="Nuevo sector"><input name="nombre" required className="input w-56 py-1" placeholder="Nave 1, Sala de barricas…" /></Campo>
                    <Campo label="Orden"><input name="orden" type="number" defaultValue={sectores.length + 1} className="input w-20 py-1" /></Campo>
                    <Enviar>Agregar</Enviar>
                  </form>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
