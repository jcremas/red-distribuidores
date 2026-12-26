
import { Enviar } from '@/components/client';
import { cambiarRecibeAvisos } from '@/app/(app)/acciones';
import { Panel } from '@/components/svi/pagina';

// Preferencia de cada usuario: recibir o no los avisos por email
export function PreferenciaAvisos({ recibe, email, volver, que }: { recibe: boolean; email: string | null; volver: string; que: string }) {
  return (
    <Panel titulo="Avisos por email" className="mt-6 max-w-md">
      <p className="mb-3 text-sm text-muted-foreground">
        {recibe ? (
          <>Te avisamos a <b>{email ?? 'tu email'}</b> {que}.</>
        ) : (
          <>No estás recibiendo avisos por email. Activalos para enterarte {que}.</>
        )}
      </p>
      <form action={cambiarRecibeAvisos}>
        <input type="hidden" name="volver" value={volver} />
        <input type="hidden" name="recibe" value={recibe ? 'false' : 'true'} />
        <Enviar variante={recibe ? 'secundario' : 'primario'}>{recibe ? 'Dejar de recibir avisos' : 'Recibir avisos por email'}</Enviar>
      </form>
    </Panel>
  );
}
