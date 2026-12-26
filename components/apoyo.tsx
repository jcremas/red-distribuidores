import Link from 'next/link';
import { et, fecha, hoy, TIPOS_APOYO } from '@/lib/format';
import { fechaHora } from '@/lib/portal';
import { Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { crearSolicitudApoyo } from '@/app/(app)/acciones';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export type Solicitud = {
  id: string;
  numero: number;
  distribuidor_id: string;
  cliente_id: string | null;
  solicitado_por: 'cliente' | 'distribuidor' | 'bodega';
  tipo: string;
  descripcion: string;
  fecha_deseada: string | null;
  estado: 'nueva' | 'en_curso' | 'resuelta' | 'rechazada';
  responsable_id: string | null;
  respuesta: string | null;
  gasto_id: string | null;
  resuelto_en: string | null;
  created_at: string;
  clientes?: { razon_social: string } | null;
  distribuidores?: { razon_social: string } | null;
};

export const AYUDA_TIPOS: Record<string, string> = {
  degustacion: 'Una degustación en el local, con o sin personal de la bodega',
  material_pop: 'Exhibidores, cartelería, copas, folletos',
  capacitacion: 'Capacitación sobre los vinos para el equipo de venta',
  fichas_tecnicas: 'Fichas técnicas o información de algún producto',
  muestras: 'Muestras para probar o mostrar',
  otro: 'Cualquier otra cosa',
};

/** Formulario para pedir apoyo comercial (cliente, distribuidor o la bodega cargándolo por otro). */
export function NuevaSolicitud({
  clientes,
  distribuidores,
  titulo = 'Pedir apoyo comercial',
}: {
  clientes?: { id: string; razon_social: string }[];
  distribuidores?: { id: string; razon_social: string }[];
  titulo?: string;
}) {
  return (
    <Panel titulo={titulo}>
      <form action={crearSolicitudApoyo} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Qué necesitás *">
            <select name="tipo" required className="input w-full">
              {TIPOS_APOYO.map((t) => <option key={t} value={t}>{et(t)} — {AYUDA_TIPOS[t]}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Para cuándo"><input type="date" name="fecha_deseada" min={hoy()} className="input w-full" /></Campo>
          {distribuidores && (
            <Campo etiqueta="Distribuidor *">
              <select name="distribuidor_id" required className="input w-full">
                <option value="">Elegí…</option>
                {distribuidores.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
              </select>
            </Campo>
          )}
          {clientes && (
            <Campo etiqueta="Para qué cliente" ayuda="Opcional: si es para un comercio en particular">
              <select name="cliente_id" className="input w-full">
                <option value="">—</option>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.razon_social}</option>)}
              </select>
            </Campo>
          )}
        </div>
        <Campo etiqueta="Detalle *">
          <textarea name="descripcion" required rows={3} className="input w-full" placeholder="Qué, cuánto, dónde y cualquier dato que sirva" />
        </Campo>
        <Enviar>Enviar solicitud</Enviar>
      </form>
    </Panel>
  );
}

/** Lista de solicitudes de apoyo; `base` es la ruta del detalle (/apoyo o /cliente/apoyo). */
export function ListaSolicitudes({ solicitudes, base, conQuien = false }: { solicitudes: Solicitud[]; base: string; conQuien?: boolean }) {
  return (
    <Panel>
      <TablaApilada>
        <thead>
          <tr><th>Solicitud</th><th>Fecha</th><th>Tipo</th>{conQuien && <th>De</th>}<th>Detalle</th><th>Para el</th><th>Estado</th></tr>
        </thead>
        <tbody>
          {solicitudes.map((s) => (
            <tr key={s.id}>
              <td><Link className="link" href={`${base}/${s.id}`}>#{s.numero}</Link></td>
              <td>{fechaHora(s.created_at)}</td>
              <td>{et(s.tipo)}</td>
              {conQuien && (
                <td className="text-sm">
                  {s.clientes?.razon_social ?? s.distribuidores?.razon_social}
                  <div className="text-xs text-muted-foreground">
                    {s.solicitado_por === 'cliente' ? `cliente de ${s.distribuidores?.razon_social}` : s.solicitado_por === 'bodega' ? 'cargada por la bodega' : s.clientes ? `pedida por ${s.distribuidores?.razon_social}` : 'distribuidor'}
                  </div>
                </td>
              )}
              <td className="max-w-md whitespace-normal text-sm">{s.descripcion}</td>
              <td>{s.fecha_deseada ? fecha(s.fecha_deseada) : '—'}</td>
              <td><Insignia tono={tonoEstado(s.estado)}>{et(s.estado)}</Insignia></td>
            </tr>
          ))}
        </tbody>
      </TablaApilada>
      {!solicitudes.length && <Vacio>No hay solicitudes.</Vacio>}
    </Panel>
  );
}

/** Detalle de una solicitud tal como la ve quien la pidió. */
export function DetalleSolicitud({ s }: { s: Solicitud }) {
  return (
    <Panel>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">Tipo</dt><dd>{et(s.tipo)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Estado</dt><dd><Insignia tono={tonoEstado(s.estado)}>{et(s.estado)}</Insignia>{s.resuelto_en && <span className="ml-2 text-xs text-muted-foreground">{fechaHora(s.resuelto_en)}</span>}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Pedida</dt><dd>{fechaHora(s.created_at)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Para el</dt><dd>{s.fecha_deseada ? fecha(s.fecha_deseada) : '—'}</dd></div>
        {s.clientes && <div><dt className="text-xs text-muted-foreground">Cliente</dt><dd>{s.clientes.razon_social}</dd></div>}
        <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Detalle</dt><dd className="whitespace-pre-line">{s.descripcion}</dd></div>
        <div className="sm:col-span-2">
          <dt className="text-xs text-muted-foreground">Respuesta de la bodega</dt>
          <dd className="whitespace-pre-line">{s.respuesta ?? <span className="text-muted-foreground">Todavía sin respuesta</span>}</dd>
        </div>
      </dl>
    </Panel>
  );
}
