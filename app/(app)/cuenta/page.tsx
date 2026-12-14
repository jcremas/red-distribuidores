import { sesion } from '@/lib/auth';
import { et } from '@/lib/format';
import { Aviso, Campo, Card, PageHeader } from '@/components/ui';
import { Enviar } from '@/components/client';
import { cambiarPassword } from '../acciones';

export default async function MiCuenta({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { perfil } = await sesion();
  return (
    <>
      <PageHeader titulo="Mi usuario" sub={`${perfil.nombre} · ${perfil.email} · ${et(perfil.rol)}`} />
      <Aviso sp={sp} />
      <Card titulo="Cambiar contraseña" className="max-w-md">
        <form action={cambiarPassword} className="space-y-3">
          <Campo label="Nueva contraseña"><input name="password" type="password" minLength={8} required className="input w-full" autoComplete="new-password" /></Campo>
          <Campo label="Repetila"><input name="password2" type="password" minLength={8} required className="input w-full" autoComplete="new-password" /></Campo>
          <Enviar>Actualizar contraseña</Enviar>
        </form>
      </Card>
    </>
  );
}
