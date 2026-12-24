import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/server';
import { Enviar } from '@/components/client';

// Página pública (el middleware deja pasar /login/*). La persona no tiene sesión y `anon` no tiene
// permisos en la base: la solicitud se guarda desde el servidor con registrar_solicitud_registro(),
// que solo puede ejecutar la clave secreta y le avisa a todos los administradores.

const v = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

async function solicitar(f: FormData) {
  'use server';
  const volver = (error: string) => redirect('/login/solicitar?error=' + encodeURIComponent(error));
  // Trampas para robots: un campo oculto que una persona no completa y un tiempo mínimo de llenado
  const inicio = Number(v(f, 't'));
  if (v(f, 'sitio_web') || !inicio || Date.now() - inicio < 3000) redirect('/login/solicitar?enviada=1');
  const { error } = await createAdminClient().rpc('registrar_solicitud_registro', {
    p_nombre: v(f, 'nombre'),
    p_email: v(f, 'email'),
    p_telefono: v(f, 'telefono'),
    p_empresa: v(f, 'empresa'),
    p_cuit: v(f, 'cuit'),
    p_localidad: v(f, 'localidad'),
    p_tipo: v(f, 'tipo'),
    p_distribuidor: v(f, 'distribuidor'),
    p_mensaje: v(f, 'mensaje'),
  });
  if (error) volver(error.message);
  redirect('/login/solicitar?enviada=1');
}

export default async function Solicitar({ searchParams }: { searchParams: Promise<{ error?: string; enviada?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-sidebar p-6">
      <div className="w-full max-w-md space-y-4 rounded-2xl bg-card p-8 shadow-xl">
        <div className="flex flex-col items-center text-center">
          <Image src="/logo-descomunal.png" alt="Descomunal" width={56} height={56} priority />
          <h1 className="mt-3 text-xl font-semibold text-foreground">Solicitar acceso</h1>
          <p className="mt-1 text-sm text-muted-foreground">Dejanos tus datos: el equipo de Descomunal revisa la solicitud y te contacta.</p>
        </div>
        {sp.enviada ? (
          <div className="space-y-4">
            <p className="rounded-lg bg-success/10 px-3 py-3 text-sm text-success">
              ¡Listo! Recibimos tu solicitud. Cuando la aprobemos te vamos a mandar tu usuario y tu contraseña inicial.
            </p>
            <Link href="/login" className="block text-center text-sm font-medium text-primary hover:underline">Volver al ingreso</Link>
          </div>
        ) : (
          <form action={solicitar} className="space-y-3">
            {sp.error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{sp.error}</p>}
            <input type="hidden" name="t" value={Date.now()} />
            <input name="sitio_web" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
            <input name="nombre" required minLength={2} maxLength={120} placeholder="Nombre y apellido" className="input w-full" autoComplete="name" />
            <input name="email" type="email" required maxLength={160} placeholder="Email" className="input w-full" autoComplete="email" />
            <input name="telefono" maxLength={40} placeholder="Teléfono (opcional)" className="input w-full" autoComplete="tel" />
            <select name="tipo" defaultValue="distribuidor" className="input w-full">
              <option value="distribuidor">Soy distribuidor o quiero serlo</option>
              <option value="cliente">Soy cliente de un distribuidor de Descomunal</option>
              <option value="otro">Otro</option>
            </select>
            <div className="grid grid-cols-2 gap-3">
              <input name="empresa" maxLength={160} placeholder="Empresa / comercio" className="input w-full" autoComplete="organization" />
              <input name="cuit" maxLength={20} placeholder="CUIT" className="input w-full" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input name="localidad" maxLength={120} placeholder="Localidad" className="input w-full" />
              <input name="distribuidor" maxLength={160} placeholder="Tu distribuidor (si sos cliente)" className="input w-full" />
            </div>
            <textarea name="mensaje" maxLength={1000} rows={3} placeholder="Mensaje (opcional)" className="input w-full" />
            <div className="[&>button]:w-full">
              <Enviar>Enviar solicitud</Enviar>
            </div>
            <Link href="/login" className="block text-center text-sm text-muted-foreground hover:underline">Ya tengo usuario</Link>
          </form>
        )}
      </div>
    </main>
  );
}
