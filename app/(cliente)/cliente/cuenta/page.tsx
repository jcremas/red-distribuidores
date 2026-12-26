import { sesionCliente } from '@/lib/auth';
import { Aviso, Campo, Card, PageHeader } from '@/components/ui';
import { Enviar } from '@/components/client';
import { cambiarPassword } from '@/app/(app)/acciones';
import { PreferenciaAvisos } from '@/components/avisos';

export default async function CuentaCliente({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { perfil, cliente } = await sesionCliente();
  return (
    <>
      <PageHeader sobre="Portal de clientes" titulo="Mi usuario" sub={`${perfil.nombre} · ${perfil.email} · ${cliente.razon_social}`} />
      <Aviso sp={sp} />
      <Card titulo="Cambiar contraseña" className="max-w-md">
        <form action={cambiarPassword} className="space-y-3">
          <input type="hidden" name="volver" value="/cliente/cuenta" />
          <Campo label="Nueva contraseña"><input name="password" type="password" minLength={8} required className="input w-full" autoComplete="new-password" /></Campo>
          <Campo label="Repetila"><input name="password2" type="password" minLength={8} required className="input w-full" autoComplete="new-password" /></Campo>
          <Enviar>Actualizar contraseña</Enviar>
        </form>
      </Card>
      <PreferenciaAvisos recibe={perfil.recibe_avisos !== false} email={perfil.email} volver="/cliente/cuenta" que="cuando tu pedido se deriva, se confirma, se entrega o se rechaza, y cuando la bodega responde tus solicitudes de apoyo" />
    </>
  );
}
