import { fecha, pesos } from '@/lib/format';

import { Enviar } from '@/components/client';
import { Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export type CambioLista = {
  producto_id: string;
  producto: string;
  accion: 'alta' | 'cambio' | 'baja';
  precio_anterior: number | null;
  precio_nuevo: number | null;
  publico_anterior: number | null;
  publico_nuevo: number | null;
};

// Tarjeta "Avisar cambios de precios": muestra lo que cambió desde el último aviso y
// manda un solo email con todo a los que tienen la lista.
export function AvisarCambios({ accion, listaId, cambios, avisadoHasta, destinatarios }: {
  accion: (f: FormData) => Promise<void>;
  listaId: string;
  cambios: CambioLista[];
  avisadoHasta: string | null;
  destinatarios: string;
}) {
  const desde = avisadoHasta ? `desde el último aviso (${fecha(avisadoHasta.slice(0, 10))})` : 'de los últimos 30 días';
  return (
    <Panel titulo="Avisar cambios de precios por email" className="mt-6 print:hidden">
      <div className="p-4">
        {!cambios.length ? (
          <p className="text-sm text-muted-foreground">No hay cambios de precios {desde} para avisar.</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-foreground/80">
              {cambios.length === 1 ? 'Hay 1 producto que cambió' : `Hay ${cambios.length} productos que cambiaron`} {desde}. El email lo reciben {destinatarios}, con todos los cambios juntos.
            </p>
            <TablaApilada>
              <thead><tr><th>Producto</th><th className="num">Antes</th><th className="num">Ahora</th><th className="num">Variación</th></tr></thead>
              <tbody>
                {cambios.map((c) => (
                  <tr key={c.producto_id}>
                    <td>{c.producto}</td>
                    <td className="num">{c.accion === 'alta' ? 'Nuevo' : pesos(c.precio_anterior)}</td>
                    <td className="num">{c.accion === 'baja' ? 'Ya no está' : pesos(c.precio_nuevo)}</td>
                    <td className="num">{c.accion === 'cambio' && c.precio_anterior && c.precio_nuevo ? `${((Number(c.precio_nuevo) / Number(c.precio_anterior) - 1) * 100).toFixed(1)}%` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
            <form action={accion} className="mt-4 flex flex-wrap items-end gap-3">
              <input type="hidden" name="lista_id" value={listaId} />
              <Campo etiqueta="Mensaje (opcional)" className="min-w-72 flex-1"><input name="mensaje" className="input w-full" maxLength={500} placeholder="Ej.: rigen desde el lunes 5" /></Campo>
              <Enviar confirmar="¿Mandar el email con estos cambios?">Avisar por email</Enviar>
            </form>
          </>
        )}
      </div>
    </Panel>
  );
}
