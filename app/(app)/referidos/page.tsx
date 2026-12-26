import { sesion } from '@/lib/auth';
import { CANALES, et, fecha } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { actualizarReferido, crearReferido } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

const ESTADOS = ['nuevo', 'contactado', 'en_negociacion', 'convertido', 'perdido'];

export default async function Referidos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const [{ data: refs }, { data: ds }] = await Promise.all([
    supabase.from('referidos').select('*, distribuidores(razon_social)').order('fecha', { ascending: false }),
    supabase.from('distribuidores').select('id,razon_social').eq('activo', true).order('razon_social'),
  ]);
  const R = refs ?? [];
  const cerrados = R.filter((r) => ['convertido', 'perdido'].includes(r.estado));
  const conv = R.filter((r) => r.estado === 'convertido').length;
  const dias = (t: string) => Math.floor((Date.now() - new Date(t).getTime()) / 86400000);

  return (
    <>
      <Encabezado sobre={interno ? 'Red · Ventas' : 'Comercial'}
        titulo="Referidos"
        bajada={interno ? 'Clientes potenciales que le derivás a cada distribuidor, y qué hizo con ellos' : 'Clientes potenciales que te derivamos. Actualizá el estado de cada uno.'}
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Kpi etiqueta="Abiertos" valor={R.length - cerrados.length} />
        <Kpi etiqueta="Convertidos" valor={conv} tono="ok" />
        <Kpi etiqueta="Tasa de conversión" valor={cerrados.length ? `${Math.round((100 * conv) / cerrados.length)}%` : '—'} detalle="sobre referidos cerrados" />
        <Kpi etiqueta="Sin gestión +7 días" valor={R.filter((r) => ['nuevo', 'contactado'].includes(r.estado) && dias(r.fecha_ultimo_estado) > 7).length} tono="peligro" />
      </div>
      <Panel>
        <TablaApilada>
          <thead><tr><th>Referido</th>{interno && <th>Distribuidor</th>}<th>Canal</th><th>Contacto</th><th>Derivado</th><th>Estado</th><th>Actualizar</th></tr></thead>
          <tbody>
            {R.map((r) => {
              const quieto = ['nuevo', 'contactado'].includes(r.estado) && dias(r.fecha_ultimo_estado) > 7;
              return (
                <tr key={r.id}>
                  <td>{r.nombre}<div className="text-xs text-muted-foreground">{r.localidad}</div></td>
                  {interno && <td>{r.distribuidores?.razon_social}</td>}
                  <td>{et(r.canal)}</td>
                  <td className="text-xs">{r.contacto}<div className="text-muted-foreground">{r.telefono} {r.email}</div></td>
                  <td>{fecha(r.fecha)}</td>
                  <td>
                    <Insignia tono={tonoEstado(r.estado)}>{et(r.estado)}</Insignia>
                    <div className={`text-xs ${quieto ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>hace {dias(r.fecha_ultimo_estado)} d</div>
                  </td>
                  <td>
                    {r.estado === 'convertido' ? (
                      <span className="text-xs text-success">Ya es cliente</span>
                    ) : (
                      <form action={actualizarReferido} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <select name="estado" defaultValue={r.estado} className="input py-1">
                          {ESTADOS.map((e) => <option key={e} value={e}>{et(e)}</option>)}
                        </select>
                        <input name="notas" defaultValue={r.notas ?? ''} placeholder="Notas / motivo" className="input w-48 py-1" />
                        <input type="hidden" name="motivo_perdida" value={r.motivo_perdida ?? ''} />
                        <Enviar variante="secundario">OK</Enviar>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TablaApilada>
        {!R.length && <Vacio>No hay referidos.</Vacio>}
      </Panel>

      {interno && (
        <Panel titulo="Derivar un cliente potencial" className="mt-6">
          <form action={crearReferido} className="space-y-3">
            <div className="grid-form">
              <Campo etiqueta="Distribuidor que lo atiende *">
                <select name="distribuidor_id" required className="input w-full"><option value="">Elegí…</option>{ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}</select>
              </Campo>
              <Campo etiqueta="Nombre del comercio *"><input name="nombre" required className="input w-full" /></Campo>
              <Campo etiqueta="Canal"><select name="canal" className="input w-full">{CANALES.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select></Campo>
              <Campo etiqueta="Provincia"><input name="provincia" className="input w-full" /></Campo>
              <Campo etiqueta="Localidad"><input name="localidad" className="input w-full" /></Campo>
              <Campo etiqueta="Contacto"><input name="contacto" className="input w-full" /></Campo>
              <Campo etiqueta="Teléfono"><input name="telefono" className="input w-full" /></Campo>
              <Campo etiqueta="Email"><input name="email" type="email" className="input w-full" /></Campo>
              <Campo etiqueta="Notas"><input name="notas" className="input w-full" placeholder="Qué busca, quién lo contactó…" /></Campo>
            </div>
            <Enviar>Derivar</Enviar>
            <p className="text-xs text-muted-foreground">Cuando el distribuidor lo marque como “Convertido”, se crea automáticamente como su cliente (origen: referido).</p>
          </form>
        </Panel>
      )}
    </>
  );
}
