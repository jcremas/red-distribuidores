import { sesion } from '@/lib/auth';
import { et, TIPOS_RECURSO } from '@/lib/format';
import { conEnlaces, type Recurso } from '@/lib/material';
import { Aviso, Campo, Card, PageHeader } from '@/components/ui';
import { Enviar } from '@/components/client';
import { SubirArchivo } from '@/components/subir-archivo';
import { ListaMaterial } from '@/components/material';
import { activarRecurso, borrarRecurso, crearRecurso } from '../acciones';

export default async function Material({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const [{ data }, { data: productos }] = await Promise.all([
    supabase.from('recursos').select('*').order('titulo'),
    supabase.from('productos').select('id,nombre').eq('activo', true).order('nombre'),
  ]);
  const recursos = await conEnlaces(supabase, (data ?? []) as Recurso[]);
  const nombres = Object.fromEntries((productos ?? []).map((p) => [p.id, p.nombre]));

  return (
    <>
      <PageHeader sobre={interno ? 'Red · Ventas' : 'Comercial'}
        titulo="Material descargable"
        sub={interno ? 'Fichas técnicas, fotos, logos y presentaciones para distribuidores y clientes del portal' : 'Fichas técnicas, fotos, logos y presentaciones de la bodega'}
      />
      <Aviso sp={sp} />
      {interno && (
        <Card titulo="Publicar material" className="mb-6">
          <form action={crearRecurso} className="space-y-3">
            <div className="grid-form">
              <Campo label="Título *"><input name="titulo" required className="input w-full" placeholder="Ficha técnica Traje Negro Malbec 2023" /></Campo>
              <Campo label="Tipo">
                <select name="tipo" className="input w-full">{TIPOS_RECURSO.map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
              </Campo>
              <Campo label="Producto" ayuda="Vacío = material general">
                <select name="producto_id" className="input w-full">
                  <option value="">General</option>
                  {productos?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </Campo>
              <Campo label="Quién lo ve">
                <select name="visible_para" className="input w-full">
                  <option value="todos">Todo el portal (distribuidores y clientes)</option>
                  <option value="distribuidores">Solo distribuidores y revendedores directos</option>
                </select>
              </Campo>
              <Campo label="Descripción"><input name="descripcion" className="input w-full" /></Campo>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Archivo (hasta 50 MB)" ayuda="Se sube al elegirlo; esperá a que diga Listo">
                <SubirArchivo bucket="recursos" />
              </Campo>
              <Campo label="…o un link" ayuda="Google Drive, YouTube, Dropbox (si no subís archivo)">
                <input name="url" type="url" className="input w-full" placeholder="https://" />
              </Campo>
            </div>
            <Enviar>Publicar</Enviar>
          </form>
        </Card>
      )}
      <ListaMaterial
        recursos={recursos}
        productos={nombres}
        acciones={
          interno
            ? (r) => (
                <div className="flex gap-2">
                  <form action={activarRecurso}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="activo" value={String(!r.activo)} />
                    <button className="text-xs text-muted-foreground hover:underline">{r.activo ? 'Ocultar' : 'Mostrar'}</button>
                  </form>
                  <form action={borrarRecurso}>
                    <input type="hidden" name="id" value={r.id} />
                    <Enviar variante="peligro" confirmar={`¿Borrar "${r.titulo}"?`}>Borrar</Enviar>
                  </form>
                </div>
              )
            : undefined
        }
      />
    </>
  );
}
