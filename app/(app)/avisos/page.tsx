import { redirect } from 'next/navigation';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { sesion } from '@/lib/auth';
import { fechaHora } from '@/lib/portal';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarConfigAvisos, probarAvisos, reintentarAvisos } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

type Estado = {
  activo: boolean;
  remitente: string;
  responder_a: string | null;
  url_app: string;
  clave_cargada: boolean;
  envio_programado: boolean;
  pendientes: number;
  enviados_7d: number;
  errores: number;
};

const TIPOS: Record<string, string> = {
  pedido_cliente_nuevo: 'Pedido de cliente nuevo',
  pedido_cliente_derivado: 'Pedido de cliente derivado',
  pedido_cliente_recordatorio: 'Recordatorio 48 h',
  pedido_cliente_confirmado: 'Pedido de cliente confirmado',
  pedido_cliente_entregado: 'Pedido de cliente entregado',
  pedido_cliente_rechazado: 'Pedido de cliente rechazado',
  pedido_cliente_cancelado: 'Pedido de cliente cancelado',
  apoyo_nuevo: 'Solicitud de apoyo',
  apoyo_resuelta: 'Apoyo resuelto',
  apoyo_rechazada: 'Apoyo rechazado',
  acceso_solicitado: 'Pedido de acceso',
  registro_solicitado: 'Solicitud desde el login',
  orden_trabajo: 'Orden de trabajo de bodega',
  solicitud_compra: 'Solicitud de compra para aprobar',
  solicitud_compra_resuelta: 'Solicitud de compra resuelta',
  solicitud_compra_aprobada: 'Solicitud de compra aprobada (a compras)',
  orden_compra: 'Orden de compra al proveedor',
  pedido_solicitado: 'Pedido de distribuidor',
  pedido_confirmado: 'Pedido confirmado',
  pedido_entregado: 'Pedido entregado',
  pago_informado: 'Pago informado',
  pago_confirmado: 'Pago confirmado',
  pago_rechazado: 'Pago rechazado',
  lista_precios_asignada: 'Lista asignada a distribuidor',
  lista_precios_cambio: 'Cambios en lista de distribuidor',
  lista_cliente_asignada: 'Lista asignada a cliente',
  lista_cliente_cambio: 'Cambios en lista de cliente',
  prueba: 'Prueba',
};
const ESTADOS: Record<string, { label: string; tono: 'verde' | 'ambar' | 'rojo' | 'azul' }> = {
  enviado: { label: 'Enviado', tono: 'verde' },
  pendiente: { label: 'En cola', tono: 'ambar' },
  enviando: { label: 'Enviando', tono: 'azul' },
  error: { label: 'Error', tono: 'rojo' },
};

export default async function Avisos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; estado?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, admin } = await sesion();
  if (!admin) redirect('/');
  const pagina = numeroPagina(sp.pagina);
  let q = supabase.from('avisos').select('id,tipo,email,asunto,estado,intentos,error,created_at,enviado_en', { count: 'exact' }).order('id', { ascending: false }).range(...rangoPagina(pagina));
  if (sp.estado && ESTADOS[sp.estado]) q = q.eq('estado', sp.estado);
  const [{ data: est, error }, { data: avisos, count: totalAvisos }] = await Promise.all([supabase.rpc('estado_avisos'), q]);
  const e = (est ?? {}) as Estado;

  return (
    <>
      <Encabezado sobre="Administración · Configuración"
        titulo="Avisos por email"
        bajada="La app avisa sola por email a quien tiene que actuar: pedidos de clientes, pedidos y pagos de distribuidores, solicitudes de apoyo y de acceso"
      />
      <Aviso sp={sp} />
      {error && <Aviso sp={{ error: error.message }} />}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="Estado" valor={e.activo ? 'Activos' : 'Desactivados'} tono={e.activo ? 'ok' : 'peligro'} detalle={e.clave_cargada ? 'API key cargada' : 'Falta la API key'} />
        <Kpi etiqueta="Enviados (7 días)" valor={e.enviados_7d ?? 0} />
        <Kpi etiqueta="En cola" valor={e.pendientes ?? 0} href="/avisos?estado=pendiente" />
        <Kpi etiqueta="Con error" valor={e.errores ?? 0} tono={e.errores ? 'peligro' : 'neutro'} href="/avisos?estado=error" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel titulo="Configuración">
          <form action={guardarConfigAvisos} className="space-y-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="activo" defaultChecked={e.activo} /> Avisos activos
            </label>
            <Campo etiqueta="Remitente" ayuda="Nombre y email desde el que salen. El dominio tiene que estar verificado en Resend; mientras tanto usá onboarding@resend.dev (solo llega a tu propia casilla).">
              <input name="remitente" defaultValue={e.remitente} required className="input w-full" placeholder="Descomunal <avisos@tudominio.com>" />
            </Campo>
            <Campo etiqueta="Responder a (opcional)" ayuda="Si alguien responde el email, le llega a esta casilla.">
              <input name="responder_a" type="email" defaultValue={e.responder_a ?? ''} className="input w-full" placeholder="ventas@tudominio.com" />
            </Campo>
            <Campo etiqueta="Dirección de la app" ayuda="Para los botones de los emails.">
              <input name="url_app" defaultValue={e.url_app} required className="input w-full" />
            </Campo>
            <Campo
              etiqueta={e.clave_cargada ? 'API key de Resend (ya cargada; completá solo para cambiarla)' : 'API key de Resend'}
              ayuda="Empieza con re_. Se guarda cifrada en la base (Supabase Vault) y no se vuelve a mostrar."
            >
              <input name="api_key" type="password" autoComplete="off" className="input w-full font-mono" placeholder={e.clave_cargada ? '••••••••' : 're_...'} />
            </Campo>
            <Enviar>Guardar</Enviar>
          </form>
        </Panel>

        <Panel titulo="Probar y reintentar">
          <p className="mb-3 text-sm text-muted-foreground">Te manda un email de prueba a tu casilla (aunque los avisos estén desactivados). Llega en menos de un minuto; si no, mirá el error en la lista de abajo.</p>
          <form action={probarAvisos} className="mb-6">
            <Enviar variante="secundario">Enviarme un email de prueba</Enviar>
          </form>
          {!!e.errores && (
            <>
              <p className="mb-3 text-sm text-muted-foreground">Los que fallaron 5 veces quedan con error. Después de corregir la configuración, podés volver a mandarlos.</p>
              <form action={reintentarAvisos} className="mb-6">
                <Enviar variante="secundario">Reintentar los {e.errores} con error</Enviar>
              </form>
            </>
          )}
          <div className="space-y-1 text-xs text-muted-foreground">
            <p>Quién recibe qué:</p>
            <ul className="list-disc space-y-1 pl-4">
              <li>Admins y el vendedor del distribuidor: pedidos de clientes nuevos, rechazados o cancelados; pedidos y pagos de distribuidores; solicitudes de apoyo; pedidos de acceso (solo admins).</li>
              <li>Distribuidor: pedidos de clientes derivados (y recordatorio a las 48 h sin confirmar), sus pedidos confirmados o entregados, sus pagos confirmados o rechazados, respuesta a sus solicitudes de apoyo.</li>
              <li>Cliente: su pedido derivado, confirmado (con el total), entregado o rechazado, y la respuesta a sus solicitudes de apoyo.</li>
              <li>Nunca se avisa a quien hizo la acción. Cada usuario puede darse de baja desde Mi usuario.</li>
            </ul>
            {!e.envio_programado && <p className="text-destructive">El envío programado (pg_cron + pg_net) no está instalado en esta base.</p>}
          </div>
        </Panel>
      </div>

      <Panel titulo={`Avisos (${totalAvisos ?? 0})${sp.estado && ESTADOS[sp.estado] ? ` · ${ESTADOS[sp.estado].label}` : ''}`} className="mt-6">
        {!avisos?.length ? (
          <Vacio>Todavía no hay avisos.</Vacio>
        ) : (
          <TablaApilada>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Para</th>
                <th>Asunto</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {avisos.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap">{fechaHora(a.enviado_en ?? a.created_at)}</td>
                  <td className="whitespace-nowrap">{TIPOS[a.tipo] ?? a.tipo}</td>
                  <td>{a.email}</td>
                  <td>
                    {a.asunto}
                    {a.error && <div className="mt-1 max-w-md break-words text-xs text-destructive">{a.error}</div>}
                  </td>
                  <td className="whitespace-nowrap">
                    <Insignia tono={tonoDeColor(ESTADOS[a.estado]?.tono ?? 'gris')}>{ESTADOS[a.estado]?.label ?? a.estado}</Insignia>
                    {a.intentos > 1 && <span className="ml-1 text-xs text-muted-foreground">{a.intentos} intentos</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        )}
        <Paginador total={totalAvisos ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => armarUrl('/avisos', { estado: sp.estado })({ pagina: n > 1 ? String(n) : undefined })} />
      </Panel>
    </>
  );
}
