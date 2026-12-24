import Image from 'next/image';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Enviar } from '@/components/client';

// "Olvidé mi contraseña": Supabase Auth manda un email con un link que vuelve a /auth/confirmar
// y de ahí a /login/nueva-clave. Siempre se responde igual (no revela si el email tiene usuario).
async function recuperar(f: FormData) {
  'use server';
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect('/login/recuperar?error=' + encodeURIComponent('El email no es válido'));
  const h = await headers();
  const origen = process.env.NEXT_PUBLIC_SITE_URL || `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origen.replace(/\/$/, '')}/auth/confirmar?next=/login/nueva-clave` });
  redirect('/login/recuperar?enviado=1');
}

export default async function Recuperar({ searchParams }: { searchParams: Promise<{ error?: string; enviado?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-sidebar p-6">
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-card p-8 shadow-xl">
        <div className="flex flex-col items-center text-center">
          <Image src="/logo-descomunal.png" alt="Descomunal" width={56} height={56} priority />
          <h1 className="mt-3 text-xl font-semibold text-foreground">Recuperar contraseña</h1>
          <p className="mt-1 text-sm text-muted-foreground">Te mandamos un link a tu email para que elijas una nueva.</p>
        </div>
        {sp.enviado ? (
          <p className="rounded-lg bg-success/10 px-3 py-3 text-sm text-success">
            Si el email tiene un usuario, en unos minutos te llega el link (revisá también el correo no deseado). El link vence en 1 hora.
          </p>
        ) : (
          <form action={recuperar} className="space-y-3">
            {sp.error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{sp.error}</p>}
            <input name="email" type="email" required placeholder="Tu email" className="input w-full" autoComplete="email" />
            <div className="[&>button]:w-full"><Enviar>Mandarme el link</Enviar></div>
          </form>
        )}
        <Link href="/login" className="block text-center text-sm text-muted-foreground hover:underline">Volver al ingreso</Link>
      </div>
    </main>
  );
}
