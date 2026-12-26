import { sesion } from '@/lib/auth';
import { et } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { cambiarPassword } from '../acciones';
import { PreferenciaAvisos } from '@/components/avisos';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Campo } from '@/components/svi/hoja';

export default async function MiCuenta({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { perfil, interno, esCliente } = await sesion();
  const que = interno
    ? 'cuando llega un pedido, un pago, una solicitud de apoyo o un pedido de acceso'
    : esCliente
      ? 'cuando cambia el estado de tus pedidos y solicitudes'
      : 'cuando te derivan un pedido de un cliente, la bodega confirma tus pedidos o pagos, o responde tus solicitudes';
  return (
    <>
      <Encabezado sobre="Mi usuario" titulo="Mi usuario" bajada={`${perfil.nombre} · ${perfil.email} · ${et(perfil.rol)}`} />
      <Aviso sp={sp} />
      <Panel titulo="Cambiar contraseña" className="max-w-md">
        <form action={cambiarPassword} className="space-y-3">
          <Campo etiqueta="Nueva contraseña"><input name="password" type="password" minLength={8} required className="input w-full" autoComplete="new-password" /></Campo>
          <Campo etiqueta="Repetila"><input name="password2" type="password" minLength={8} required className="input w-full" autoComplete="new-password" /></Campo>
          <Enviar>Actualizar contraseña</Enviar>
        </form>
      </Panel>
      <PreferenciaAvisos recibe={perfil.recibe_avisos !== false} email={perfil.email} volver="/cuenta" que={que} />
    </>
  );
}
